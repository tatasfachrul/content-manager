import Link from "next/link";
import type { ReactNode } from "react";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas text-text-primary">
      <header className="border-b border-border-subtle bg-surface">
        <div className="mx-auto flex w-full max-w-[760px] items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <Link
            href="/login"
            className="inline-flex min-h-[40px] items-center gap-2.5 rounded-[8px] pr-1 text-sm font-semibold tracking-[-0.01em] text-text-primary transition-colors duration-150 ease-out hover:text-accent"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect
                x="5"
                y="2.5"
                width="14"
                height="19"
                rx="3"
                stroke="var(--text-primary)"
                strokeWidth="1.75"
              />
              <rect
                x="8"
                y="5.5"
                width="8"
                height="2"
                rx="1"
                fill="var(--accent-primary)"
              />
              <path
                d="M10.25 10.5L14.5 13L10.25 15.5V10.5Z"
                fill="var(--text-primary)"
              />
            </svg>
            <span>Content Studio</span>
          </Link>

          <nav aria-label="Legal navigation" className="flex items-center gap-1 sm:gap-2">
            <Link
              href="/privacy"
              className="inline-flex min-h-[40px] items-center rounded-[8px] px-3 text-[14px] font-medium text-text-secondary transition-colors duration-150 ease-out hover:bg-elevated hover:text-text-primary"
            >
              Privacy
            </Link>
            <Link
              href="/terms"
              className="inline-flex min-h-[40px] items-center rounded-[8px] px-3 text-[14px] font-medium text-text-secondary transition-colors duration-150 ease-out hover:bg-elevated hover:text-text-primary"
            >
              Terms
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-[40px] items-center rounded-[8px] border border-border-control bg-elevated px-3.5 text-[14px] font-medium text-text-primary transition-colors duration-150 ease-out hover:border-border-control-hover hover:bg-elevated-hover"
            >
              Sign in
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[760px] flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {children}
      </main>

      <footer className="border-t border-border-subtle bg-surface">
        <div className="mx-auto flex w-full max-w-[760px] flex-wrap items-center justify-between gap-3 px-4 py-5 text-[12px] text-text-muted sm:px-6">
          <p>Content Studio</p>
          <div className="flex items-center gap-4">
            <Link
              href="/privacy"
              className="transition-colors duration-150 ease-out hover:text-text-primary hover:underline underline-offset-4"
            >
              Privacy Policy
            </Link>
            <Link
              href="/terms"
              className="transition-colors duration-150 ease-out hover:text-text-primary hover:underline underline-offset-4"
            >
              Terms of Service
            </Link>
            <Link
              href="/login"
              className="transition-colors duration-150 ease-out hover:text-text-primary hover:underline underline-offset-4"
            >
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
