import { auth } from "@clerk/nextjs/server";

export default async function ClerkTestSessionPage() {
  const { userId } = await auth();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold">Clerk Session Verification</h1>
      {userId ? (
        <>
          <p className="text-green-600 font-semibold">SUCCESS: Clerk session is active.</p>
          <p>Clerk user ID: {userId}</p>
          <a href="/clerk-test/sign-in">Return to sign-in test</a>
        </>
      ) : (
        <>
          <p className="text-red-600 font-semibold">NO ACTIVE CLERK SESSION</p>
          <a href="/clerk-test/sign-in">Try signing in again</a>
        </>
      )}
    </main>
  );
}
