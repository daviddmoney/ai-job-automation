import { createHmac } from "node:crypto";

export function createPasswordResetUrl(baseUrl: string, email: string, token: string) {
  const url = new URL("/reset-password", baseUrl);
  url.hash = new URLSearchParams({ email, token }).toString();
  return url.toString();
}

export function parsePasswordResetLink(search: string, hash: string) {
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  return {
    email: fragment.get("email") || query.get("email") || "",
    token: fragment.get("token") || query.get("token") || ""
  };
}

export function passwordResetTokenDigest(token: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET_NOT_CONFIGURED");
  return createHmac("sha256", secret).update(`password-reset:v1:${token}`, "utf8").digest("hex");
}
