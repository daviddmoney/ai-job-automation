import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { consumeRateLimit, requestRateLimitKey } from "@/lib/rate-limit";
import { readLimitedJson } from "@/lib/request-body";
import { isSameOriginRequest } from "@/lib/request-security";

export const runtime = "nodejs";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ message: "Sign in required." }, { status: 401 });
  const account = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { name: true, email: true, emailVerified: true, createdAt: true, role: true }
  });
  if (!account) return NextResponse.json({ message: "Account not found." }, { status: 404 });
  return NextResponse.json({ account });
}

export async function PUT(request: NextRequest) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ message: "Request rejected." }, { status: 403 });
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ message: "Sign in required." }, { status: 401 });

  try {
    if (!(await consumeRateLimit(requestRateLimitKey(request, "account-profile-update", session.user.id), 10, 3600))) {
      return NextResponse.json({ message: "Too many profile updates. Try again later." }, { status: 429 });
    }
  } catch {
    return NextResponse.json({ message: "Security service unavailable." }, { status: 503 });
  }

  const body = await readLimitedJson(request, 4 * 1024);
  if (!body.ok) return NextResponse.json({ message: body.message }, { status: body.status });
  const parsed = z.object({ name: z.string().trim().min(2).max(80) }).strict().safeParse(body.data);
  if (!parsed.success) return NextResponse.json({ message: "Enter a name between 2 and 80 characters." }, { status: 400 });

  const updated = await prisma.$transaction(async tx => {
    const account = await tx.user.update({
      where: { id: session.user.id },
      data: { name: parsed.data.name },
      select: { name: true, email: true, emailVerified: true, createdAt: true, role: true }
    });
    await tx.auditEvent.create({
      data: {
        userId: session.user.id,
        actorEmail: session.user.email ?? undefined,
        action: "ACCOUNT_PROFILE_UPDATED",
        resource: "User",
        resourceId: session.user.id
      }
    });
    return account;
  });

  return NextResponse.json({ message: "Account profile saved.", account: updated });
}
