import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { verify } from "argon2";
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  AUTH_SESSION_MAX_AGE_SECONDS,
  recordAuthLoginFailure,
  recordAuthLoginFailureForEmail,
  type AuthLoginFailureReason,
  getCurrentAuthSession,
  isAuthSessionCurrent,
  registerAuthSession,
  revokeAuthSession
} from "@/lib/auth-sessions";
import { isSessionVersionCurrent } from "@/lib/session-security";
import { isVerifiedGoogleEmail } from "@/lib/oauth-security";
import { decryptTotpSecret, otpDigest, emailSecondFactorDigest, verifyTotpCounter, consumeEmailSecondFactorCode } from "@/lib/two-factor";
import { consumeCredentialsLoginEndpointLimit, consumeLoginRateLimitPass } from "@/lib/rate-limit";

class LoginRateLimitError extends CredentialsSignin { code = "rate_limited"; }

type CredentialLoginResult =
  | { ok: true; user: { id: string; name: string | null; email: string | null; role: "USER" | "STAFF"; sessionVersion: number } }
  | { ok: false; userId: string | null; reason: AuthLoginFailureReason | null };

const credentialsSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(256),
  secondFactorMethod: z.enum(["EMAIL", "TOTP"]).optional(),
  secondFactorCode: z.union([z.string().regex(/^[0-9]{6}$/), z.string().regex(/^[A-Fa-f0-9]{16}$/), z.literal("")]).optional()
});

const providers = [
  Credentials({
    name: "Email and password",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
      secondFactorMethod: { label: "Second-factor method", type: "text" },
      secondFactorCode: { label: "Second-factor code", type: "text" }
    },
    async authorize(rawCredentials, request) {
      const parsed = credentialsSchema.safeParse(rawCredentials);
      if (!parsed.success) return null;
      const email = parsed.data.email.trim().toLowerCase();
      const marker = await consumeLoginRateLimitPass(request, email).catch(() => null);
      if (marker === false) {
        await recordAuthLoginFailureForEmail(email, "RATE_LIMITED", request.headers.get("user-agent"));
        throw new LoginRateLimitError();
      }
      if (marker === null) {
        let limit;
        try { limit = await consumeCredentialsLoginEndpointLimit(request, email); } catch { return null; }
        if (!limit.identityVerified) return null;
        if (!limit.allowed) {
          await recordAuthLoginFailureForEmail(email, "RATE_LIMITED", request.headers.get("user-agent"));
          throw new LoginRateLimitError();
        }
      }

      try {
        const result = await prisma.$transaction<CredentialLoginResult>(async (tx) => {
          const failed = (userId: string | null, reason: AuthLoginFailureReason | null): CredentialLoginResult => ({
            ok: false,
            userId,
            reason
          });
          // Serialize password/second-factor verification with security changes.
          const locked = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "id" FROM "User" WHERE "email" = ${email} FOR UPDATE
          `;
          if (locked.length !== 1) return failed(null, null);

          const user = await tx.user.findUnique({ where: { email } });
          if (!user) return failed(null, null);
          if (!user.passwordHash) return failed(user.id, "PASSWORD_SIGN_IN_UNAVAILABLE");
          if (!user.emailVerified) return failed(user.id, "EMAIL_NOT_VERIFIED");
          let passwordMatches = false;
          try {
            passwordMatches = await verify(user.passwordHash, parsed.data.password);
          } catch {
            return failed(user.id, "INVALID_CREDENTIALS");
          }
          if (!passwordMatches) return failed(user.id, "INVALID_CREDENTIALS");

          if (user.twoFactorEnabled) {
            const code = parsed.data.secondFactorCode;
            if (!code || !parsed.data.secondFactorMethod || parsed.data.secondFactorMethod !== user.twoFactorMethod) {
              return failed(user.id, "SECOND_FACTOR_REQUIRED");
            }
            if (user.twoFactorMethod === "TOTP") {
              if (!user.twoFactorSecretCipher) return failed(user.id, "SECOND_FACTOR_UNAVAILABLE");
              let secret: string;
              try {
                secret = decryptTotpSecret(user.twoFactorSecretCipher);
              } catch {
                return failed(user.id, "SECOND_FACTOR_UNAVAILABLE");
              }
              if (/^\d{6}$/.test(code)) {
                let counter: number | null;
                try {
                  counter = verifyTotpCounter(secret, code);
                } catch {
                  return failed(user.id, "SECOND_FACTOR_UNAVAILABLE");
                }
                if (counter === null) return failed(user.id, "INVALID_SECOND_FACTOR");
                const consumed = await tx.user.updateMany({
                  where: {
                    id: user.id,
                    twoFactorEnabled: true,
                    twoFactorMethod: "TOTP",
                    twoFactorSecretCipher: user.twoFactorSecretCipher,
                    sessionVersion: user.sessionVersion,
                    OR: [{ twoFactorLastTotpCounter: null }, { twoFactorLastTotpCounter: { lt: BigInt(counter) } }]
                  },
                  data: { twoFactorLastTotpCounter: BigInt(counter) }
                });
                if (consumed.count !== 1) return failed(user.id, "INVALID_SECOND_FACTOR");
              } else {
                const digest = otpDigest(code.toUpperCase());
                const consumed = await tx.$executeRaw`
                  UPDATE "User"
                  SET "recoveryCodeHashes" = array_remove("recoveryCodeHashes", ${digest}),
                      "updatedAt" = (clock_timestamp() AT TIME ZONE 'UTC')
                  WHERE "id" = ${user.id}
                    AND "twoFactorEnabled" = TRUE
                    AND "twoFactorMethod" = 'TOTP'
                    AND "sessionVersion" = ${user.sessionVersion}
                    AND ${digest} = ANY("recoveryCodeHashes")
                `;
                if (consumed !== 1) return failed(user.id, "INVALID_SECOND_FACTOR");
                await tx.auditEvent.create({
                  data: {
                    userId: user.id,
                    actorEmail: user.email ?? undefined,
                    action: "TOTP_RECOVERY_CODE_USED",
                    resource: "User",
                    resourceId: user.id
                  }
                });
              }
            } else if (user.twoFactorMethod === "EMAIL") {
              if (!/^\d{6}$/.test(code)) return failed(user.id, "INVALID_SECOND_FACTOR");
              try {
                if (!(await consumeEmailSecondFactorCode(tx, user.id, emailSecondFactorDigest(code, user.id)))) {
                  return failed(user.id, "INVALID_SECOND_FACTOR");
                }
              } catch {
                return failed(user.id, "SECOND_FACTOR_UNAVAILABLE");
              }
            }
          }
          return {
            ok: true,
            user: {
              id: user.id,
              name: user.name,
              email: user.email,
              role: user.role,
              sessionVersion: user.sessionVersion
            }
          };
        });
        if (!result.ok) {
          if (result.userId && result.reason) {
            await recordAuthLoginFailure(result.userId, result.reason, request.headers.get("user-agent"));
          }
          return null;
        }
        return result.user;
      } catch {
        return null;
      }
    }
  }),
  ...(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET
    ? [Google({ clientId: process.env.AUTH_GOOGLE_ID, clientSecret: process.env.AUTH_GOOGLE_SECRET, allowDangerousEmailAccountLinking: false })]
    : [])
];

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  providers,
  session: { strategy: "jwt", maxAge: AUTH_SESSION_MAX_AGE_SECONDS },
  useSecureCookies: process.env.NODE_ENV === "production",
  trustHost: true,
  pages: { signIn: "/signin" },
  callbacks: {
    async signIn({ user, account, profile }) {
      // Do not let an unverified Google address establish a verified app account.
      if (account?.provider === "google") {
        const googleProfile = profile as { email_verified?: unknown } | undefined;
        if (!isVerifiedGoogleEmail(googleProfile)) return false;
      }
      if (account?.provider !== "credentials" && user.email) {
        const existing = await prisma.user.findUnique({ where: { email: user.email.toLowerCase() }, select: { twoFactorEnabled: true, emailVerified: true } });
        if (existing?.twoFactorEnabled || (existing && !existing.emailVerified)) return false;
      }
      return true;
    },
    async jwt({ token, user }) {
      const userId = user?.id ?? token.sub;
      if (!userId) return token;
      try {
        const sessionId = user
          ? randomUUID()
          : typeof token.sessionId === "string"
            ? token.sessionId
            : randomUUID();
        const tokenVersion = user && typeof user.sessionVersion === "number"
          ? user.sessionVersion
          : token.sessionVersion;

        if (typeof tokenVersion !== "number" || !Number.isInteger(tokenVersion)) {
          delete token.sub;
          delete token.role;
          delete token.sessionVersion;
          delete token.sessionId;
          return token;
        }

        if (user || typeof token.sessionId !== "string") {
          const requestHeaders = await headers();
          await registerAuthSession(
            sessionId,
            userId,
            tokenVersion,
            new Headers(requestHeaders),
            new Date(Date.now() + AUTH_SESSION_MAX_AGE_SECONDS * 1000)
          );
          token.sessionId = sessionId;
        }

        const current = await getCurrentAuthSession(sessionId, userId);
        if (!current ||
          !isAuthSessionCurrent(current, sessionId, userId, tokenVersion) ||
          (user && typeof user.sessionVersion === "number" && user.sessionVersion !== current.user.sessionVersion) ||
          (!user && !isSessionVersionCurrent(token.sessionVersion, current.user.sessionVersion))) {
          delete token.sub;
          delete token.role;
          delete token.sessionVersion;
          delete token.sessionId;
          return token;
        }
        token.sub = userId;
        token.role = current.user.role;
        token.sessionVersion = current.user.sessionVersion;
      } catch {
        delete token.sub;
        delete token.role;
        delete token.sessionVersion;
        delete token.sessionId;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
        session.user.role = token.role === "STAFF" ? "STAFF" : "USER";
        if (typeof token.sessionId === "string") session.sessionId = token.sessionId;
      }
      return session;
    }
  },
  events: {
    async signOut(message) {
      if (!("token" in message) || !message.token) return;
      const { sessionId, sub } = message.token;
      if (typeof sessionId === "string" && typeof sub === "string") {
        await revokeAuthSession(sub, sessionId, "SIGNED_OUT");
      }
    }
  }
});
