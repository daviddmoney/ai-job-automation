import { clerkMiddleware } from "@clerk/nextjs/server";

export default clerkMiddleware();

export const config = {
  matcher: ["/clerk-test/:path*", "/__clerk/:path*"],
};
