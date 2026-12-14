import nodemailer from "nodemailer";

type EmailProvider = "resend" | "postmark" | "sendgrid" | "gmail";
interface EmailMessage { from: string; to: string; subject: string; text: string; html: string; }
const timeout = () => AbortSignal.timeout(15000);

async function providerFailure(response: Response, provider: EmailProvider): Promise<Error> {
 let code = "provider_rejected_request";
 try {
  const body: unknown = await response.json();
  if (body && typeof body === "object") {
   const record = body as Record<string, unknown>;
   const candidate = [record.name, record.code, record.ErrorCode].find(value => typeof value === "string" || typeof value === "number");
   if (candidate !== undefined) {
    const safe = String(candidate);
    if (/^[A-Za-z0-9_.-]{1,60}$/.test(safe)) code = safe;
   }
  }
 } catch { /* Provider returned a non-JSON error body. */ }
 const error = new Error(provider + " rejected email request");
 Object.assign(error, { provider, providerStatus: response.status, providerCode: code });
 return error;
}

async function sendResend(message: EmailMessage) {
 const key = process.env.RESEND_API_KEY; if (!key) throw new Error("not configured");
 const response = await fetch("https://api.resend.com/emails", {
  method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
  body: JSON.stringify({ from: message.from, to: [message.to], subject: message.subject, text: message.text, html: message.html }), signal: timeout()
 });
 if (!response.ok) throw await providerFailure(response, "resend");
}
async function sendPostmark(message: EmailMessage) {
 const key = process.env.POSTMARK_SERVER_TOKEN; if (!key) throw new Error("not configured");
 const response = await fetch("https://api.postmarkapp.com/email", {
  method: "POST", headers: { "X-Postmark-Server-Token": key, "Content-Type": "application/json", Accept: "application/json" },
  body: JSON.stringify({ From: message.from, To: message.to, Subject: message.subject, TextBody: message.text, HtmlBody: message.html }), signal: timeout()
 });
 if (!response.ok) throw await providerFailure(response, "postmark");
}
async function sendSendGrid(message: EmailMessage) {
 const key = process.env.SENDGRID_API_KEY; if (!key) throw new Error("not configured");
 const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
  method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
  body: JSON.stringify({ personalizations: [{ to: [{ email: message.to }] }], from: { email: message.from }, subject: message.subject,
   content: [{ type: "text/plain", value: message.text }, { type: "text/html", value: message.html }] }), signal: timeout()
 });
 if (!response.ok) throw await providerFailure(response, "sendgrid");
}
async function sendGmail(message: EmailMessage) {
 const user = process.env.GMAIL_SMTP_USER?.trim();
 const password = process.env.GMAIL_SMTP_APP_PASSWORD?.replace(/\s/g, "");
 if (!user || !password) throw new Error("GMAIL_SMTP_NOT_CONFIGURED");
 const transport = nodemailer.createTransport({
  host: "smtp.gmail.com",
  port: 465,
  secure: true,
  auth: { user, pass: password },
  connectionTimeout: 15000,
  greetingTimeout: 15000,
  socketTimeout: 15000
 });
 try {
  await transport.sendMail({
   from: message.from,
   to: message.to,
   subject: message.subject,
   text: message.text,
   html: message.html
  });
 } finally {
  transport.close();
 }
}
const senders: Record<EmailProvider, (message: EmailMessage) => Promise<void>> = {
 resend: sendResend,
 postmark: sendPostmark,
 sendgrid: sendSendGrid,
 gmail: sendGmail
};
function configured(provider: EmailProvider) {
 if (provider === "resend") return Boolean(process.env.RESEND_API_KEY);
 if (provider === "postmark") return Boolean(process.env.POSTMARK_SERVER_TOKEN);
 if (provider === "sendgrid") return Boolean(process.env.SENDGRID_API_KEY);
 return Boolean(process.env.GMAIL_SMTP_USER?.trim() && process.env.GMAIL_SMTP_APP_PASSWORD?.replace(/\s/g, ""));
}
async function sendEmail(message: Omit<EmailMessage, "from">) {
 const order = (process.env.EMAIL_PROVIDER_ORDER || "gmail,resend,postmark,sendgrid").split(",").map(x => x.trim().toLowerCase()).filter((x): x is EmailProvider => ["resend","postmark","sendgrid","gmail"].includes(x));
 const tried: string[] = [];
 let missingSender = false;
 for (const provider of [...new Set(order)]) {
  if (!configured(provider)) continue;
  const from = process.env.EMAIL_FROM?.trim() || (provider === "gmail" ? process.env.GMAIL_SMTP_USER?.trim() : undefined);
  if (!from) { missingSender = true; continue; }
  tried.push(provider);
  try { await senders[provider]({ ...message, from }); return; }
  catch (error) {
   const detail = error && typeof error === "object" ? error as { providerStatus?: number; providerCode?: string } : {};
   // Never log recipient addresses, message bodies, OTPs, API credentials or raw provider responses.
   console.error("[email] provider delivery failed", {
    provider,
    status: detail.providerStatus ?? null,
    code: detail.providerCode ?? (error instanceof Error && error.name === "TimeoutError" ? "timeout" : "request_failed")
   });
  }
 }
 if (!tried.length && missingSender) throw new Error("EMAIL_FROM_NOT_CONFIGURED");
 throw new Error(tried.length ? "EMAIL_PROVIDERS_UNAVAILABLE" : "EMAIL_DELIVERY_NOT_CONFIGURED");
}
export async function sendVerificationCode(to: string, code: string) {
 await sendEmail({ to, subject: "Verify your AI Job Automation account",
  text: "Your verification code is " + code + ". It expires in 5 minutes. If you did not request this, ignore this email.",
  html: "<p>Your AI Job Automation verification code is:</p><p style=\"font-size:28px;font-weight:bold;letter-spacing:6px\">" + code + "</p><p>This code expires in 5 minutes.</p>" });
}
export async function sendEmailVerifiedNotice(to: string) {
 await sendEmail({ to, subject: "Your email has been verified",
  text: "Your email address has been successfully verified for your AI Job Automation account. You can now sign in. If you did not verify this email address, contact support.",
  html: "<p>Your email address has been successfully verified for your AI Job Automation account.</p><p>You can now sign in.</p><p>If you did not verify this email address, contact support.</p>" });
}
export async function sendSecondFactorCode(to: string, code: string) {
 await sendEmail({ to, subject: "Your AI Job Automation sign-in code",
  text: "Your sign-in verification code is " + code + ". It expires in 5 minutes. If you did not try to sign in, secure your account.",
  html: "<p>Your sign-in verification code is:</p><p style=\"font-size:28px;font-weight:bold;letter-spacing:6px\">" + code + "</p><p>This code expires in 5 minutes.</p>" });
}

export async function sendAccountRecoveryCode(to: string, code: string) {
  await sendEmail({
    to,
    subject: "Your AI Job Automation account recovery code",
    text: "Your account recovery code is " + code + ". It expires in 10 minutes. If you did not request this, secure your email account and contact support.",
    html: "<p>Your account recovery code is:</p><p style=\"font-size:28px;font-weight:bold;letter-spacing:6px\">" + code + "</p><p>This code expires in 10 minutes.</p>"
  });
}

export async function sendPasswordResetLink(to: string, url: string) {
  const htmlUrl = url
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  await sendEmail({
    to,
    subject: "Reset your AI Job Automation password",
    text: "Use this one-time link to reset your password: " + url + ". It expires in 15 minutes. If you did not request this, ignore this email.",
    html: "<p>Use this one-time link to reset your password:</p><p><a href=\"" + htmlUrl + "\">Reset password</a></p><p>This link expires in 15 minutes. If you did not request this, ignore this email.</p>"
  });
}