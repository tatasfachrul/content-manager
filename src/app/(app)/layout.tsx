import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { OwnerAuthError, requireOwner } from "@/lib/auth/owner";
import { AppShell } from "@/components/layout/AppShell";

function AppShellSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-dvh flex flex-col lg:flex-row bg-canvas text-text-primary"
    >
      <div className="hidden lg:flex lg:w-56 lg:shrink-0 lg:flex-col border-r border-border-subtle bg-surface p-4 gap-6">
        <div className="h-7 w-36 rounded-[8px] bg-elevated" />
        <div className="flex flex-col gap-2">
          <div className="h-9 w-full rounded-[8px] bg-elevated" />
          <div className="h-9 w-full rounded-[8px] bg-elevated" />
          <div className="h-9 w-full rounded-[8px] bg-elevated" />
          <div className="h-9 w-full rounded-[8px] bg-elevated" />
        </div>
      </div>

      <div className="lg:hidden flex h-14 items-center justify-between border-b border-border-subtle bg-surface px-4">
        <div className="h-9 w-20 rounded-[8px] bg-elevated" />
        <div className="h-5 w-28 rounded-[6px] bg-elevated" />
      </div>

      <div className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <p className="text-sm text-text-secondary">
          Loading studio workspace...
        </p>
        <div className="mt-6 h-8 w-56 rounded-[8px] bg-surface border border-border-subtle" />
        <div className="mt-4 h-48 w-full max-w-4xl rounded-[12px] bg-surface border border-border-subtle" />
      </div>
    </div>
  );
}

async function OwnerShellGuard({ children }: { children: ReactNode }) {
  let ownerEmail = "";

  try {
    const user = await requireOwner();
    ownerEmail = user.email ?? "";
  } catch (error) {
    if (error instanceof OwnerAuthError) {
      redirect(error.status === 403 ? "/login?error=unauthorized" : "/login");
    }
    throw error;
  }

  return <AppShell ownerEmail={ownerEmail}>{children}</AppShell>;
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<AppShellSkeleton />}>
      <OwnerShellGuard>{children}</OwnerShellGuard>
    </Suspense>
  );
}
