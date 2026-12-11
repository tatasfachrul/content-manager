"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface LoginFormProps {
  initialError?: string | null;
}

export function LoginForm({ initialError = null }: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const errorMessage = hasSubmitted ? submitError : submitError ?? initialError;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setHasSubmitted(true);
    setSubmitError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setSubmitError("Enter both your email address and password.");
      return;
    }

    setIsSubmitting(true);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        const message = error.message.toLowerCase();
        if (message.includes("invalid login credentials")) {
          setSubmitError(
            "Invalid email or password. Check your credentials and try again."
          );
        } else {
          setSubmitError(error.message);
        }
        setIsSubmitting(false);
        return;
      }

      router.replace("/board");
      router.refresh();
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : "Unable to sign in right now. Try again."
      );
      setIsSubmitting(false);
    }
  }

  return (
    <section
      aria-labelledby="login-heading"
      className="w-full rounded-[12px] border border-[var(--border-subtle,#2B2F38)] bg-[var(--bg-surface,#191B1F)] p-6"
    >
      <header className="mb-6">
        <p className="text-[12px] font-medium leading-[1.3] text-[var(--text-muted,#949CAB)]">
          Content Studio
        </p>
        <h1
          id="login-heading"
          className="mt-1.5 text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-[var(--text-primary,#F4F5F7)]"
        >
          Sign in to your workspace
        </h1>
        <p className="mt-2 text-[14px] leading-[1.6] text-[var(--text-secondary,#A7AEBC)]">
          Owner access for planning, uploading, and scheduling short-form videos.
        </p>
      </header>

      {errorMessage ? (
        <div
          role="alert"
          aria-live="assertive"
          className="mb-5 flex items-start gap-2.5 rounded-[8px] border border-[#5C2329] border-l-[3px] border-l-[#F87171] bg-[var(--status-failed-bg,#331518)] px-3.5 py-3 text-[13px] leading-[1.5] text-[var(--status-failed-fg,#FCA5A5)]"
        >
          <AlertCircle
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]"
            strokeWidth={1.75}
          />
          <p>{errorMessage}</p>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label
            htmlFor="login-email"
            className="mb-1.5 block text-[12px] font-medium leading-[1.3] text-[var(--text-secondary,#A7AEBC)]"
          >
            Email address
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            disabled={isSubmitting}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="email@example.com"
            className="min-h-[44px] w-full rounded-[8px] border border-[var(--border-control,#687082)] bg-[var(--bg-canvas,#111214)] px-3 py-2.5 text-[14px] text-[var(--text-primary,#F4F5F7)] placeholder:text-[var(--text-muted,#949CAB)] transition-[border-color] duration-150 ease-out hover:border-[#848EA3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary,#F5A524)] disabled:cursor-not-allowed disabled:opacity-60"
          />
        </div>

        <div>
          <label
            htmlFor="login-password"
            className="mb-1.5 block text-[12px] font-medium leading-[1.3] text-[var(--text-secondary,#A7AEBC)]"
          >
            Password
          </label>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            disabled={isSubmitting}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Enter your password"
            className="min-h-[44px] w-full rounded-[8px] border border-[var(--border-control,#687082)] bg-[var(--bg-canvas,#111214)] px-3 py-2.5 text-[14px] text-[var(--text-primary,#F4F5F7)] placeholder:text-[var(--text-muted,#949CAB)] transition-[border-color] duration-150 ease-out hover:border-[#848EA3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary,#F5A524)] disabled:cursor-not-allowed disabled:opacity-60"
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          aria-busy={isSubmitting}
          className="mt-2 inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-[8px] bg-[var(--accent-primary,#F5A524)] px-4 py-2.5 text-[14px] font-semibold text-[var(--accent-ink,#111214)] transition-[background-color,transform] duration-150 ease-out hover:bg-[var(--accent-hover,#FFB743)] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary,#F5A524)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </section>
  );
}
