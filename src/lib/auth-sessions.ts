import { createHmac } from "node:crypto";
import { prisma } from "./prisma.ts";

export const AUTH_SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;
const ACTIVITY_UPDATE_INTERVAL_MS = 5 * 60 * 1000;

export type AuthDeviceDetails = {
  deviceName: string;
  browser: string;
  operatingSystem: string;
};

export type AuthSessionRevocationReason = "USER_REVOKED" | "OTHER_DEVICES_REVOKED" | "SIGNED_OUT";
export type AuthLoginFailureReason =
  | "INVALID_CREDENTIALS"
  | "EMAIL_NOT_VERIFIED"
  | "PASSWORD_SIGN_IN_UNAVAILABLE"
  | "SECOND_FACTOR_REQUIRED"
  | "INVALID_SECOND_FACTOR"
  | "SECOND_FACTOR_UNAVAILABLE"
  | "RATE_LIMITED";

type SessionRecordForValidation = {
  id: string;
  userId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  sessionVersion: number;
  user: { role: string; sessionVersion: number };
};

export function describeAuthDevice(userAgent: string | null | undefined): AuthDeviceDetails {
  const value = (userAgent || "").slice(0, 512);
  const operatingSystem = /iPhone|iPad|iPod/i.test(value)
    ? "iOS"
    : /Android/i.test(value)
      ? "Android"
      : /Windows NT/i.test(value)
        ? "Windows"
        : /Macintosh|Mac OS X/i.test(value)
          ? "macOS"
          : /Linux/i.test(value)
            ? "Linux"
            : "Unknown OS";
  const browser = /Edg\//i.test(value)
    ? "Microsoft Edge"
    : /OPR\//i.test(value)
      ? "Opera"
      : /Firefox\//i.test(value)
        ? "Firefox"
        : /Chrome\//i.test(value) && !/Chromium\//i.test(value)
          ? "Chrome"
          : /Safari\//i.test(value) && !/Chrome\//i.test(value)
            ? "Safari"
            : "Unknown browser";
  const deviceName = operatingSystem === "Android"
    ? (/Mobile/i.test(value) ? "Android phone" : "Android tablet")
    : operatingSystem === "iOS"
      ? (/iPad/i.test(value) ? "iPad" : "iPhone")
      : operatingSystem === "Unknown OS"
        ? "Unknown device"
        : `${operatingSystem} computer`;

  return { deviceName, browser, operatingSystem };
}

export function authSessionDeviceKey(userId: string, userAgent: string | null | undefined) {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET_NOT_CONFIGURED");
  const normalizedUserAgent = (userAgent || "unknown").slice(0, 512).trim().toLowerCase();
  return createHmac("sha256", secret)
    .update(`auth-device:${userId}:${normalizedUserAgent}`)
    .digest("hex");
}

export function isAuthSessionCurrent(
  record: SessionRecordForValidation | null,
  sessionId: string,
  userId: string,
  tokenVersion: unknown,
  now = new Date()
) {
  return Boolean(
    record &&
    record.id === sessionId &&
    record.userId === userId &&
    record.revokedAt === null &&
    record.expiresAt > now &&
    Number.isInteger(tokenVersion) &&
    record.sessionVersion === tokenVersion &&
    record.user.sessionVersion === tokenVersion
  );
}

export async function registerAuthSession(
  id: string,
  userId: string,
  sessionVersion: number,
  headers: Headers,
  expiresAt = new Date(Date.now() + AUTH_SESSION_MAX_AGE_SECONDS * 1000)
) {
  const userAgent = headers.get("user-agent")?.slice(0, 512) ?? null;
  const device = describeAuthDevice(userAgent);
  const now = new Date();

  await prisma.$transaction(async tx => {
    const inserted = await tx.authSession.createMany({
      data: [{
        id,
        userId,
        deviceKey: authSessionDeviceKey(userId, userAgent),
        deviceName: device.deviceName,
        browser: device.browser,
        operatingSystem: device.operatingSystem,
        sessionVersion,
        location: null,
        createdAt: now,
        lastSeenAt: now,
        expiresAt
      }],
      skipDuplicates: true
    });

    if (inserted.count === 0) {
      const existing = await tx.authSession.findUnique({ where: { id }, select: { userId: true } });
      if (!existing || existing.userId !== userId) throw new Error("AUTH_SESSION_ID_COLLISION");
      return;
    }

    await tx.auditEvent.create({
      data: {
        userId,
        action: "AUTH_SESSION_CREATED",
        resource: "AuthSession",
        resourceId: id,
        details: JSON.stringify({ deviceName: device.deviceName, browser: device.browser, operatingSystem: device.operatingSystem })
      }
    });
  });
}

export async function getCurrentAuthSession(sessionId: string, userId: string) {
  const record = await prisma.authSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      userId: true,
      expiresAt: true,
      revokedAt: true,
      lastSeenAt: true,
      sessionVersion: true,
      user: { select: { role: true, sessionVersion: true } }
    }
  });

  if (!record || record.userId !== userId || record.revokedAt || record.expiresAt <= new Date()) return null;

  if (record.lastSeenAt.getTime() <= Date.now() - ACTIVITY_UPDATE_INTERVAL_MS) {
    await prisma.$executeRaw`
      UPDATE "AuthSession"
      SET "lastSeenAt" = (clock_timestamp() AT TIME ZONE 'UTC')
      WHERE "id" = ${sessionId}
        AND "userId" = ${userId}
        AND "revokedAt" IS NULL
        AND "expiresAt" > (clock_timestamp() AT TIME ZONE 'UTC')
        AND "lastSeenAt" <= (clock_timestamp() AT TIME ZONE 'UTC') - INTERVAL '5 minutes'
    `;
  }

  return record;
}

export async function recordAuthLoginFailure(
  userId: string,
  reason: AuthLoginFailureReason,
  userAgent: string | null | undefined
) {
  const device = describeAuthDevice(userAgent);
  try {
    await prisma.auditEvent.create({
      data: {
        userId,
        action: "AUTH_LOGIN_FAILED",
        resource: "User",
        resourceId: userId,
        details: JSON.stringify({ reason, ...device })
      }
    });
  } catch {
    console.error(JSON.stringify({
      event: "security_audit_write_failed",
      action: "AUTH_LOGIN_FAILED"
    }));
  }
}

export async function recordAuthLoginFailureForEmail(
  email: string,
  reason: AuthLoginFailureReason,
  userAgent: string | null | undefined
) {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) return;

  try {
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true }
    });
    if (user) await recordAuthLoginFailure(user.id, reason, userAgent);
  } catch {
    console.error(JSON.stringify({
      event: "security_audit_lookup_failed",
      action: "AUTH_LOGIN_FAILED"
    }));
  }
}

export async function revokeAuthSession(
  userId: string,
  sessionId: string,
  reason: AuthSessionRevocationReason
) {
  const now = new Date();
  return prisma.$transaction(async tx => {
    const changed = await tx.authSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now, revocationReason: reason }
    });

    if (changed.count !== 1) return false;
    await tx.auditEvent.create({
      data: {
        userId,
        action: "AUTH_SESSION_REVOKED",
        resource: "AuthSession",
        resourceId: sessionId,
        details: JSON.stringify({ reason })
      }
    });
    return true;
  });
}

export async function revokeOtherAuthSessions(userId: string, currentSessionId: string) {
  const now = new Date();
  return prisma.$transaction(async tx => {
    const updated = await tx.authSession.updateManyAndReturn({
      where: {
        userId,
        id: { not: currentSessionId },
        revokedAt: null,
        expiresAt: { gt: now }
      },
      data: { revokedAt: now, revocationReason: "OTHER_DEVICES_REVOKED" },
      select: { id: true }
    });

    if (updated.length === 0) return 0;
    await tx.auditEvent.createMany({
      data: updated.map(session => ({
        userId,
        action: "AUTH_SESSION_REVOKED",
        resource: "AuthSession",
        resourceId: session.id,
        details: JSON.stringify({ reason: "OTHER_DEVICES_REVOKED" })
      }))
    });
    return updated.length;
  });
}
