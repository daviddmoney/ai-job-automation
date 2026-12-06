import { SignIn } from "@clerk/nextjs";
import { Suspense } from "react";

export default function ClerkTestSignInPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <Suspense fallback={<p>Loading Clerk sign-in...</p>}>
        <SignIn
          signUpUrl="/clerk-test/sign-up"
          forceRedirectUrl="/clerk-test/session"
        />
      </Suspense>
    </main>
  );
}
