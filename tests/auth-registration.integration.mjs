import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/lib/prisma.ts";
import { registerAccount, verifyAccountEmail } from "../src/lib/registration.ts";

after(async () => {
  await prisma.$disconnect();
});

test("registration creates a USER and a delivered verification code verifies the account", async () => {
  const suffix = randomUUID();
  const email = `auth-registration-${suffix}@example.invalid`;
  const previous = {
    providerOrder: process.env.EMAIL_PROVIDER_ORDER,
    sender: process.env.EMAIL_FROM,
    resendKey: process.env.RESEND_API_KEY,
    fetch: globalThis.fetch
  };
  let deliveredCode = "";
  const deliveredSubjects = [];

  process.env.EMAIL_PROVIDER_ORDER = "resend";
  process.env.EMAIL_FROM = "registration-test@example.invalid";
  process.env.RESEND_API_KEY = "integration-only-resend-key";
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://api.resend.com/emails");
    const body = JSON.parse(options.body);
    deliveredSubjects.push(body.subject);
    if (body.subject === "Verify your AI Job Automation account") {
      const match = body.text.match(/verification code is (\d{6})/);
      assert.ok(match);
      deliveredCode = match[1];
    } else {
      assert.equal(body.subject, "Your email has been verified");
      assert.match(body.text, /successfully verified/);
    }
    return new Response(JSON.stringify({ id: "integration-message" }), { status: 200 });
  };

  try {
    const registered = await registerAccount({
      name: "Integration User",
      email,
      password: "A-strong-test-password-123",
      role: "STAFF"
    });

    assert.equal(registered.ok, true);
    assert.match(deliveredCode, /^\d{6}$/);
    const pending = await prisma.user.findUniqueOrThrow({ where: { email } });
    assert.equal(pending.role, "USER");
    assert.equal(pending.emailVerified, null);

    const verified = await verifyAccountEmail({ email, code: deliveredCode });
    assert.equal(verified.ok, true);
    assert.match(verified.message, /confirmation email was sent/);
    assert.deepEqual(deliveredSubjects, ["Verify your AI Job Automation account", "Your email has been verified"]);
    const account = await prisma.user.findUniqueOrThrow({ where: { email } });
    assert.ok(account.emailVerified);
    assert.equal(account.emailVerificationCodeHash, null);
    assert.equal(account.emailVerificationExpiresAt, null);
  } finally {
    globalThis.fetch = previous.fetch;
    for (const [key, value] of [
      ["EMAIL_PROVIDER_ORDER", previous.providerOrder],
      ["EMAIL_FROM", previous.sender],
      ["RESEND_API_KEY", previous.resendKey]
    ]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await prisma.user.deleteMany({ where: { email } });
  }
});
