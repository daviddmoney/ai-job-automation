import test from "node:test";
import assert from "node:assert/strict";
import {
  authSessionDeviceKey,
  describeAuthDevice,
  isAuthSessionCurrent
} from "../src/lib/auth-sessions.ts";

test("auth session device details recognise common browsers and operating systems", () => {
  assert.deepEqual(describeAuthDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"), {
    deviceName: "Windows computer",
    browser: "Chrome",
    operatingSystem: "Windows"
  });
  assert.deepEqual(describeAuthDevice("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36"), {
    deviceName: "Android phone",
    browser: "Chrome",
    operatingSystem: "Android"
  });
  assert.deepEqual(describeAuthDevice(null), {
    deviceName: "Unknown device",
    browser: "Unknown browser",
    operatingSystem: "Unknown OS"
  });
});

test("device profiles are keyed, stable for one account and isolated between accounts", () => {
  const previous = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "test-auth-secret-with-at-least-thirty-two-characters";
  try {
    const first = authSessionDeviceKey("user-a", "Chrome on Windows");
    assert.equal(first, authSessionDeviceKey("user-a", "Chrome on Windows"));
    assert.notEqual(first, authSessionDeviceKey("user-b", "Chrome on Windows"));
    assert.notEqual(first, authSessionDeviceKey("user-a", "Firefox on Windows"));
  } finally {
    if (previous === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = previous;
  }
});

test("session validation rejects expired, revoked, cross-user and stale-version records", () => {
  const now = new Date("2026-12-12T12:00:00.000Z");
  const current = {
    id: "session-a",
    userId: "user-a",
    expiresAt: new Date("2026-12-12T13:00:00.000Z"),
    revokedAt: null,
    sessionVersion: 4,
    user: { role: "USER", sessionVersion: 4 }
  };
  assert.equal(isAuthSessionCurrent(current, "session-a", "user-a", 4, now), true);
  assert.equal(isAuthSessionCurrent(current, "session-a", "user-b", 4, now), false);
  assert.equal(isAuthSessionCurrent(current, "session-a", "user-a", 3, now), false);
  assert.equal(isAuthSessionCurrent({ ...current, expiresAt: now }, "session-a", "user-a", 4, now), false);
  assert.equal(isAuthSessionCurrent({ ...current, revokedAt: now }, "session-a", "user-a", 4, now), false);
});
