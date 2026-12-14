import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { revokeAuthSession } from "@/lib/auth-sessions";
import { consumeRateLimit, requestRateLimitKey } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ message: "Request rejected." }, { status: 403 });
  const session = await auth();
  if (!session?.user?.id || !session.sessionId) return NextResponse.json({ message: "Sign in required." }, { status: 401 });

  try {
    if (!(await consumeRateLimit(requestRateLimitKey(request, "auth-session-revoke", session.user.id), 10, 600))) {
      return NextResponse.json({ message: "Too many session changes. Try again later." }, { status: 429 });
    }
  } catch {
    return NextResponse.json({ message: "Security service unavailable." }, { status: 503 });
  }

  const { sessionId } = await params;
  if (!z.string().uuid().safeParse(sessionId).success) {
    return NextResponse.json({ message: "Session not found." }, { status: 404 });
  }

  const revoked = await revokeAuthSession(session.user.id, sessionId, "USER_REVOKED");
  if (!revoked) return NextResponse.json({ message: "Session not found or already ended." }, { status: 404 });
  return NextResponse.json({
    message: sessionId === session.sessionId ? "This session has been signed out." : "Session signed out.",
    current: sessionId === session.sessionId
  });
}
