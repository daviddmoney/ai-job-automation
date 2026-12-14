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
  const preferences = await prisma.userSettings.findUnique({
    where: { userId: session.user.id },
    select: { emailJobAlerts: true, applicationUpdates: true }
  });
  return NextResponse.json({ preferences: preferences ?? { emailJobAlerts: true, applicationUpdates: true } });
}

export async function PUT(request: NextRequest) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ message: "Request rejected." }, { status: 403 });
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ message: "Sign in required." }, { status: 401 });

  try {
    if (!(await consumeRateLimit(requestRateLimitKey(request, "notification-preferences", session.user.id), 10, 3600))) {
      return NextResponse.json({ message: "Too many preference updates. Try again later." }, { status: 429 });
    }
  } catch {
    return NextResponse.json({ message: "Security service unavailable." }, { status: 503 });
  }

  const body = await readLimitedJson(request, 4 * 1024);
  if (!body.ok) return NextResponse.json({ message: body.message }, { status: body.status });
  const parsed = z.object({
    emailJobAlerts: z.boolean(),
    applicationUpdates: z.boolean()
  }).strict().safeParse(body.data);
  if (!parsed.success) return NextResponse.json({ message: "Invalid notification preferences." }, { status: 400 });

  const preferences = await prisma.userSettings.upsert({
    where: { userId: session.user.id },
    create: { userId: session.user.id, ...parsed.data },
    update: parsed.data,
    select: { emailJobAlerts: true, applicationUpdates: true }
  });
  return NextResponse.json({ message: "Notification preferences saved.", preferences });
}
