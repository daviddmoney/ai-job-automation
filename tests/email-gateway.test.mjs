import test from "node:test";
import assert from "node:assert/strict";
import nodemailer from "nodemailer";
import { sendSecondFactorCode } from "../src/lib/email.ts";

const emailEnvKeys = [
  "EMAIL_PROVIDER_ORDER",
  "EMAIL_FROM",
  "GMAIL_SMTP_USER",
  "GMAIL_SMTP_APP_PASSWORD",
  "RESEND_API_KEY",
  "POSTMARK_SERVER_TOKEN",
  "SENDGRID_API_KEY"
];

test("Gmail SMTP sends through Nodemailer when an earlier API provider has no sender", async () => {
  const originalEnv = Object.fromEntries(emailEnvKeys.map(key => [key, process.env[key]]));
  const originalCreateTransport = nodemailer.createTransport;
  let transportOptions;
  let sentMessage;
  let closed = false;

  process.env.EMAIL_PROVIDER_ORDER = "resend,gmail";
  delete process.env.EMAIL_FROM;
  process.env.RESEND_API_KEY = "test-api-key";
  process.env.GMAIL_SMTP_USER = "  sender@gmail.com  ";
  process.env.GMAIL_SMTP_APP_PASSWORD = "abcd efgh ijkl mnop";
  delete process.env.POSTMARK_SERVER_TOKEN;
  delete process.env.SENDGRID_API_KEY;
  nodemailer.createTransport = options => {
    transportOptions = options;
    return {
      async sendMail(message) { sentMessage = message; },
      close() { closed = true; }
    };
  };

  try {
    await sendSecondFactorCode("recipient@example.test", "123456");
    assert.equal(transportOptions.host, "smtp.gmail.com");
    assert.equal(transportOptions.port, 465);
    assert.equal(transportOptions.secure, true);
    assert.deepEqual(transportOptions.auth, { user: "sender@gmail.com", pass: "abcdefghijklmnop" });
    assert.equal(sentMessage.from, "sender@gmail.com");
    assert.equal(sentMessage.to, "recipient@example.test");
    assert.match(sentMessage.text, /123456/);
    assert.equal(closed, true);
  } finally {
    nodemailer.createTransport = originalCreateTransport;
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("Gmail SMTP failure falls back to a configured API provider without logging private details", async () => {
  const originalEnv = Object.fromEntries(emailEnvKeys.map(key => [key, process.env[key]]));
  const originalCreateTransport = nodemailer.createTransport;
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  let request;
  let closed = false;
  const logs = [];

  process.env.EMAIL_PROVIDER_ORDER = "gmail,resend";
  process.env.EMAIL_FROM = "verified@example.test";
  process.env.RESEND_API_KEY = "test-api-key";
  process.env.GMAIL_SMTP_USER = "sender@gmail.com";
  process.env.GMAIL_SMTP_APP_PASSWORD = "abcd efgh ijkl mnop";
  delete process.env.POSTMARK_SERVER_TOKEN;
  delete process.env.SENDGRID_API_KEY;
  nodemailer.createTransport = () => ({
    async sendMail() { throw new Error("private recipient and SMTP credentials"); },
    close() { closed = true; }
  });
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return new Response(null, { status: 202 });
  };
  console.error = (...args) => logs.push(args);

  try {
    await sendSecondFactorCode("recipient@example.test", "654321");
    assert.equal(closed, true);
    assert.equal(request.url, "https://api.resend.com/emails");
    const body = JSON.parse(request.options.body);
    assert.equal(body.from, "verified@example.test");
    assert.deepEqual(body.to, ["recipient@example.test"]);
    assert.match(body.text, /654321/);
    assert.doesNotMatch(JSON.stringify(logs), /recipient@example\.test|654321|private recipient|abcd/);
  } finally {
    nodemailer.createTransport = originalCreateTransport;
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
