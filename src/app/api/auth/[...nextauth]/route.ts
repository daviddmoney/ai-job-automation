import { NextRequest, NextResponse } from "next/server";
import { handlers } from "@/auth";
import { recordAuthLoginFailureForEmail } from "@/lib/auth-sessions";
import { consumeCredentialsLoginEndpointLimit, consumeOAuthInitiationEndpointLimit } from "@/lib/rate-limit";
import { createLoginRateLimitPass } from "@/lib/request-identity";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  if (url.pathname.endsWith("/signin/google")) {
    try {
      const limit = await consumeOAuthInitiationEndpointLimit(request);
      if (!limit.identityVerified) return NextResponse.json({ message: "Sign-in is temporarily unavailable." }, { status: 503 });
      if (!limit.allowed) return NextResponse.json({ message: "Too many sign-in attempts. Please wait before trying again." }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } });
    } catch {
      return NextResponse.json({ message: "Sign-in is temporarily unavailable." }, { status: 503 });
    }
  }
  return handlers.GET(request);
}

export async function POST(request: NextRequest) {
  const url = new URL(request.url);
  if (url.pathname.endsWith("/signin/google")) {
    try {
      const limit = await consumeOAuthInitiationEndpointLimit(request);
      if (!limit.identityVerified) return NextResponse.json({ message: "Sign-in is temporarily unavailable." }, { status: 503 });
      if (!limit.allowed) return NextResponse.json({ message: "Too many sign-in attempts. Please wait before trying again." }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } });
      return handlers.POST(request);
    } catch {
      return NextResponse.json({ message: "Sign-in is temporarily unavailable." }, { status: 503 });
    }
  }
  if (!url.pathname.endsWith("/callback/credentials")) return handlers.POST(request);

  let email = "";
  try {
    const form = await request.clone().formData();
    email = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 254);
  } catch {
    return NextResponse.json({ message: "Invalid sign-in request." }, { status: 400 });
  }

  try {
    const limit = await consumeCredentialsLoginEndpointLimit(request, email);
    if (!limit.identityVerified) {
      return NextResponse.json({ message: "Sign-in is temporarily unavailable." }, { status: 503 });
    }
    if (!limit.allowed) {
      await recordAuthLoginFailureForEmail(email, "RATE_LIMITED", request.headers.get("user-agent"));
      return NextResponse.json(
        { message: "Too many sign-in attempts. Please wait before trying again." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    // The signed, short-lived marker prevents authorize() from consuming the same
    // request twice. A caller cannot forge it without AUTH_SECRET.
    const headers = new Headers(request.headers);
    headers.set("x-internal-login-rate-limit-pass", createLoginRateLimitPass(email));
    return handlers.POST(new NextRequest(request, { headers }));
  } catch {
    return NextResponse.json({ message: "Sign-in is temporarily unavailable." }, { status: 503 });
  }
}
