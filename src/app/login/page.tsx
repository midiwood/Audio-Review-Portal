import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser, homePathFor } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect(homePathFor(user));

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-8">
        <div>
          <p className="type-brand">Audio Review</p>
          <h1 className="mt-2 text-3xl font-medium">Sign in</h1>
          <p className="mt-2 text-sm text-mute">Create projects, upload versions, and share a review link.</p>
        </div>
        <LoginForm />
        <p className="text-center text-sm text-mute">
          New here?{" "}
          <Link href="/signup" className="text-brass hover:underline">
            Create account
          </Link>
        </p>
      </div>
    </div>
  );
}
