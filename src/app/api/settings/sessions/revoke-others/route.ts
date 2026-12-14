import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { revokeOtherAuthSessions } from "@/lib/auth-sessions";
import { consumeRateLimit, requestRateLimitKey } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ message: "Request rejected." }, { status: 403 });
  const session = await auth();
  if (!session?.user?.id || !session.sessionId) return NextResponse.json({ message: "Sign in required." }, { status: 401 });

  try {
    if (!(await consumeRateLimit(requestRateLimitKey(request, "auth-session-revoke-others", session.user.id), 5, 600))) {
      return NextResponse.json({ message: "Too many session changes. Try again later." }, { status: 429 });
    }
  } catch {
    return NextResponse.json({ message: "Security service unavailable." }, { status: 503 });
  }

  const count = await revokeOtherAuthSessions(session.user.id, session.sessionId);
  return NextResponse.json({
    revokedCount: count,
    message: count === 0 ? "No other active sessions were found." : `${count} other session${count === 1 ? "" : "s"} signed out. This device stays signed in.`
  });
}
