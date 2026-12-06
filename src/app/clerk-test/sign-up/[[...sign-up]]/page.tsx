import { SignUp } from "@clerk/nextjs";
import { Suspense } from "react";

export default function ClerkTestSignUpPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <Suspense fallback={<p>Loading Clerk sign-up...</p>}>
        <SignUp
          signInUrl="/clerk-test/sign-in"
          forceRedirectUrl="/clerk-test/session"
        />
      </Suspense>
    </main>
  );
}
