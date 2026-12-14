import "next-auth";

declare module "next-auth" {
  interface Session {
    sessionId?: string;
    user: {
      id: string;
      role: "USER" | "STAFF";
      name?: string | null;
      email?: string | null;
      image?: string | null;
    };
  }
  interface User { role?: "USER" | "STAFF"; sessionVersion?: number; }
}

declare module "next-auth/jwt" {
  interface JWT { role?: "USER" | "STAFF"; sessionVersion?: number; sessionId?: string; }
}
