import { prisma } from "./prisma.ts";

export type ManagedSession = {
  id: string;
  deviceName: string;
  browser: string;
  operatingSystem: string;
  location: string | null;
  createdAt: string;
  lastSeenAt: string;
  lastActiveLabel: string;
  loginTimeLabel: string;
  expiresAt: string;
  status: "Active" | "Expired" | "Revoked";
  revocationReason: string | null;
  current: boolean;
};

function relativeLastActive(lastSeenAt: Date, now: Date) {
  const minutes = Math.max(0, Math.floor((now.getTime() - lastSeenAt.getTime()) / 60_000));
  if (minutes === 0) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  return lastSeenAt.toISOString().slice(0, 10);
}

function utcLabel(date: Date) {
  return `${date.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

function toManagedSession(
  session: {
    id: string;
    deviceName: string;
    browser: string;
    operatingSystem: string;
    location: string | null;
    createdAt: Date;
    lastSeenAt: Date;
    expiresAt: Date;
    sessionVersion: number;
    revokedAt: Date | null;
    revocationReason: string | null;
  },
  currentSessionId: string,
  currentSessionVersion: number,
  now: Date
): ManagedSession {
  const status = session.revokedAt
    ? "Revoked"
    : session.expiresAt <= now
      ? "Expired"
      : session.sessionVersion !== currentSessionVersion
        ? "Revoked"
        : "Active";
  return {
    id: session.id,
    deviceName: session.deviceName,
    browser: session.browser,
    operatingSystem: session.operatingSystem,
    location: session.location,
    createdAt: session.createdAt.toISOString(),
    lastSeenAt: session.lastSeenAt.toISOString(),
    lastActiveLabel: relativeLastActive(session.lastSeenAt, now),
    loginTimeLabel: utcLabel(session.createdAt),
    expiresAt: session.expiresAt.toISOString(),
    status,
    revocationReason: session.revocationReason ?? (session.sessionVersion !== currentSessionVersion ? "SECURITY_CHANGE" : null),
    current: session.id === currentSessionId
  };
}

export type SecurityHistoryEvent = {
  id: string;
  label: string;
  context: string | null;
  occurredAt: string;
  deviceName: string | null;
  browser: string | null;
  operatingSystem: string | null;
};

const securityEventLabels: Record<string, string> = {
  AUTH_LOGIN_FAILED: "Failed sign-in attempt",
  AUTH_SESSION_CREATED: "Session started",
  AUTH_SESSION_REVOKED: "Session revoked",
  TOTP_RECOVERY_CODE_USED: "Authenticator recovery code used",
  TWO_FACTOR_RECOVERED: "Two-factor access recovered",
  TWO_FACTOR_RECOVERY_CODES_ROTATED: "Recovery codes regenerated",
  PASSWORD_RESET: "Password reset completed",
  TWO_FACTOR_ENABLED_TOTP: "Authenticator app enabled",
  TWO_FACTOR_ENABLED_EMAIL: "Email two-factor authentication enabled",
  TWO_FACTOR_DISABLED: "Two-factor authentication disabled"
};

const loginFailureReasons: Record<string, string> = {
  INVALID_CREDENTIALS: "Credentials were rejected",
  EMAIL_NOT_VERIFIED: "Email address was not verified",
  PASSWORD_SIGN_IN_UNAVAILABLE: "Password sign-in is unavailable",
  SECOND_FACTOR_REQUIRED: "A second factor was required",
  INVALID_SECOND_FACTOR: "Second-factor code was rejected",
  SECOND_FACTOR_UNAVAILABLE: "Second-factor verification was unavailable",
  RATE_LIMITED: "Sign-in rate limit was reached"
};

function eventDetails(value: string | null): Record<string, unknown> | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

function detailText(value: unknown) {
  return typeof value === "string" && value.length <= 120 ? value : null;
}

export async function getSessionOverview(userId: string, currentSessionId: string, currentSessionVersion: number) {
  const now = new Date();
  const [activeCount, seenDevices, totalCount, sessions] = await Promise.all([
    prisma.authSession.count({ where: { userId, sessionVersion: currentSessionVersion, revokedAt: null, expiresAt: { gt: now } } }),
    prisma.authSession.groupBy({ by: ["deviceKey"], where: { userId } }),
    prisma.authSession.count({ where: { userId } }),
    prisma.authSession.findMany({
      where: { userId, sessionVersion: currentSessionVersion, revokedAt: null, expiresAt: { gt: now } },
      orderBy: { lastSeenAt: "desc" },
      take: 100,
      select: {
        id: true,
        deviceName: true,
        browser: true,
        operatingSystem: true,
        location: true,
        createdAt: true,
        lastSeenAt: true,
        expiresAt: true,
        sessionVersion: true,
        revokedAt: true,
        revocationReason: true
      }
    })
  ]);
  return {
    activeCount,
    devicesSeen: seenDevices.length,
    totalCount,
    sessions: sessions.map(session => toManagedSession(session, currentSessionId, currentSessionVersion, now))
  };
}

export async function getSessionHistory(userId: string, currentSessionId: string, currentSessionVersion: number) {
  const now = new Date();
  const [activeCount, seenDevices, totalCount, sessions] = await Promise.all([
    prisma.authSession.count({ where: { userId, sessionVersion: currentSessionVersion, revokedAt: null, expiresAt: { gt: now } } }),
    prisma.authSession.groupBy({ by: ["deviceKey"], where: { userId } }),
    prisma.authSession.count({ where: { userId } }),
    prisma.authSession.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        deviceName: true,
        browser: true,
        operatingSystem: true,
        location: true,
        createdAt: true,
        lastSeenAt: true,
        expiresAt: true,
        sessionVersion: true,
        revokedAt: true,
        revocationReason: true
      }
    })
  ]);
  return {
    activeCount,
    devicesSeen: seenDevices.length,
    totalCount,
    sessions: sessions.map(session => toManagedSession(session, currentSessionId, currentSessionVersion, now))
  };
}

export async function getSecurityHistoryEvents(userId: string): Promise<SecurityHistoryEvent[]> {
  const events = await prisma.auditEvent.findMany({
    where: {
      userId,
      action: { in: Object.keys(securityEventLabels) }
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, action: true, createdAt: true, details: true }
  });

  return events.map(event => {
    const details = eventDetails(event.details);
    const reason = detailText(details?.reason);
    const context = event.action === "AUTH_LOGIN_FAILED"
      ? (reason ? loginFailureReasons[reason] ?? "Sign-in was not completed" : "Sign-in was not completed")
      : event.action === "AUTH_SESSION_REVOKED" && reason
        ? `Reason: ${reason.replace(/_/g, " ").toLowerCase()}`
        : null;
    return {
      id: event.id,
      label: securityEventLabels[event.action] ?? "Security event",
      context,
      occurredAt: event.createdAt.toISOString(),
      deviceName: detailText(details?.deviceName),
      browser: detailText(details?.browser),
      operatingSystem: detailText(details?.operatingSystem)
    };
  });
}
