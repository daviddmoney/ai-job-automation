import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import {
  recordAuthLoginFailure,
  recordAuthLoginFailureForEmail,
  revokeAuthSession,
  revokeOtherAuthSessions
} from "../src/lib/auth-sessions.ts";
import { getSecurityHistoryEvents, getSessionHistory } from "../src/lib/session-management.ts";

const databaseUrl = process.env.DATABASE_URL;
test("session revocation is owner-scoped, audited and preserves the current session", {
  skip: !databaseUrl ? "DATABASE_URL is required for PostgreSQL integration tests" : false
}, async () => {
  const prisma = new PrismaClient();
  const suffix = randomUUID();
  const firstEmail = `session-owner-${suffix}@example.test`;
  const otherEmail = `session-other-${suffix}@example.test`;
  const ids = {
    current: randomUUID(),
    otherOne: randomUUID(),
    otherTwo: randomUUID(),
    anotherUser: randomUUID(),
    expired: randomUUID()
  };

  try {
    const [owner, other] = await Promise.all([
      prisma.user.create({ data: { email: firstEmail, sessionVersion: 2 } }),
      prisma.user.create({ data: { email: otherEmail, sessionVersion: 2 } })
    ]);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await prisma.authSession.createMany({
      data: [
        { id: ids.current, userId: owner.id, deviceKey: "a", deviceName: "Windows computer", browser: "Chrome", operatingSystem: "Windows", sessionVersion: 2, expiresAt },
        { id: ids.otherOne, userId: owner.id, deviceKey: "a", deviceName: "Windows computer", browser: "Chrome", operatingSystem: "Windows", sessionVersion: 2, expiresAt },
        { id: ids.otherTwo, userId: owner.id, deviceKey: "c", deviceName: "Mac computer", browser: "Safari", operatingSystem: "macOS", sessionVersion: 2, expiresAt },
        { id: ids.anotherUser, userId: other.id, deviceKey: "d", deviceName: "Linux computer", browser: "Firefox", operatingSystem: "Linux", sessionVersion: 2, expiresAt },
        { id: ids.expired, userId: owner.id, deviceKey: "e", deviceName: "Old device", browser: "Unknown browser", operatingSystem: "Unknown OS", sessionVersion: 2, expiresAt: new Date(Date.now() - 1000) }
      ]
    });

    assert.equal(await revokeAuthSession(owner.id, ids.anotherUser, "USER_REVOKED"), false);
    assert.equal(await revokeAuthSession(owner.id, ids.expired, "USER_REVOKED"), false);
    const concurrentRevocationCounts = await Promise.all([
      revokeOtherAuthSessions(owner.id, ids.current),
      revokeOtherAuthSessions(owner.id, ids.current)
    ]);
    assert.equal(concurrentRevocationCounts.reduce((total, count) => total + count, 0), 2);

    const records = await prisma.authSession.findMany({
      where: { id: { in: Object.values(ids) } },
      orderBy: { id: "asc" }
    });
    const byId = new Map(records.map(record => [record.id, record]));
    assert.equal(byId.get(ids.current)?.revokedAt, null);
    assert.equal(byId.get(ids.otherOne)?.revocationReason, "OTHER_DEVICES_REVOKED");
    assert.equal(byId.get(ids.otherTwo)?.revocationReason, "OTHER_DEVICES_REVOKED");
    assert.equal(byId.get(ids.anotherUser)?.revokedAt, null);
    assert.equal(byId.get(ids.expired)?.revokedAt, null);
    const revocationEvents = await prisma.auditEvent.findMany({
      where: { userId: owner.id, action: "AUTH_SESSION_REVOKED" },
      select: { resourceId: true, details: true }
    });
    assert.deepEqual(
      new Set(revocationEvents.map(event => event.resourceId)),
      new Set([ids.otherOne, ids.otherTwo])
    );
    assert.ok(revocationEvents.every(event => event.details === JSON.stringify({ reason: "OTHER_DEVICES_REVOKED" })));
    const history = await getSessionHistory(owner.id, ids.current, 2);
    assert.equal(history.activeCount, 1);
    assert.equal(history.devicesSeen, 3);
    assert.equal(history.totalCount, 4);
    assert.ok(history.sessions.every(session => session.location === null));

    await recordAuthLoginFailure(
      owner.id,
      "INVALID_CREDENTIALS",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"
    );
    await recordAuthLoginFailureForEmail(
      firstEmail,
      "RATE_LIMITED",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"
    );
    await recordAuthLoginFailureForEmail(
      `unknown-${suffix}@example.test`,
      "RATE_LIMITED",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"
    );
    const ownerEvents = await getSecurityHistoryEvents(owner.id);
    const failedLogins = ownerEvents.filter(event => event.label === "Failed sign-in attempt");
    assert.equal(failedLogins.length, 2);
    assert.ok(failedLogins.some(event => event.context === "Credentials were rejected"));
    assert.ok(failedLogins.some(event => event.context === "Sign-in rate limit was reached"));
    const failedLogin = failedLogins.find(event => event.context === "Credentials were rejected");
    assert.equal(failedLogin?.deviceName, "Windows computer");
    assert.equal(failedLogin?.browser, "Chrome");
    assert.deepEqual(await getSecurityHistoryEvents(other.id), []);
  } finally {
    const testUsers = await prisma.user.findMany({
      where: { email: { in: [firstEmail, otherEmail] } },
      select: { id: true }
    });
    await prisma.auditEvent.deleteMany({
      where: {
        OR: [
          { resource: "AuthSession", resourceId: { in: Object.values(ids) } },
          { userId: { in: testUsers.map(user => user.id) } }
        ]
      }
    });
    await prisma.user.deleteMany({ where: { email: { in: [firstEmail, otherEmail] } } });
    await prisma.$disconnect();
  }
});
