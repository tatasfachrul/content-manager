import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/LoginForm";
import { getOwnerUser } from "@/lib/auth/owner";

export const metadata: Metadata = {
  title: "Sign In | Content Studio",
  description:
    "Sign in to the single-owner Short-Form Content Manager workspace.",
};

interface LoginPageProps {
  searchParams: Promise<{
    error?: string | string[];
  }>;
}

function LoginCardSkeleton() {
  return (
    <section
      aria-label="Loading sign-in form"
      aria-busy="true"
      className="w-full rounded-[12px] border border-[var(--border-subtle,#2B2F38)] bg-[var(--bg-surface,#191B1F)] p-6"
    >
      <div className="h-7 w-48 rounded-[6px] bg-[var(--bg-elevated,#22252B)]" />
      <div className="mt-3 h-4 w-full rounded-[6px] bg-[var(--bg-elevated,#22252B)]" />
      <div className="mt-6 space-y-4">
        <div className="space-y-2">
          <div className="h-3.5 w-24 rounded-[4px] bg-[var(--bg-elevated,#22252B)]" />
          <div className="h-11 w-full rounded-[8px] bg-[var(--bg-elevated,#22252B)]" />
        </div>
        <div className="space-y-2">
          <div className="h-3.5 w-20 rounded-[4px] bg-[var(--bg-elevated,#22252B)]" />
          <div className="h-11 w-full rounded-[8px] bg-[var(--bg-elevated,#22252B)]" />
        </div>
        <div className="h-11 w-full rounded-[8px] bg-[var(--bg-elevated,#22252B)]" />
      </div>
      <p className="sr-only">Loading sign-in form</p>
    </section>
  );
}

const LOGIN_ERROR_MESSAGES: Record<string, string> = {
  unauthorized: "Authentication required. Sign in with your Supabase account.",
  oauth_cancelled: "Google sign-in was cancelled. Try again when ready.",
  signup_disabled: "Sign-in is restricted to approved Supabase accounts.",
  oauth_failed:
    "Could not complete Google sign-in. Try again or verify Google provider settings in Supabase.",
};

async function LoginCardLoader({ searchParams }: LoginPageProps) {
  let isAuthenticated = false;
  try {
    const user = await getOwnerUser();
    isAuthenticated = Boolean(user);
  } catch {
    // Render login form if Supabase env is not configured
  }

  if (isAuthenticated) {
    redirect("/board");
  }

  const params = await searchParams;
  const rawError = Array.isArray(params.error) ? params.error[0] : params.error;
  const initialError = rawError ? (LOGIN_ERROR_MESSAGES[rawError] ?? null) : null;

  return <LoginForm key={initialError ?? "clean"} initialError={initialError} />;
}

export default function LoginPage({ searchParams }: LoginPageProps) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas,#111214)] px-4 py-12 text-[var(--text-primary,#F4F5F7)]">
      <div className="w-full max-w-[400px]">
        <Suspense fallback={<LoginCardSkeleton />}>
          <LoginCardLoader searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
