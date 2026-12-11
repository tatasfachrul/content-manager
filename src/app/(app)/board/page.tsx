import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertCircle } from "lucide-react";
import {
  CONTENT_STAGES,
  SOCIAL_PLATFORMS,
  type ContentItemWithPlatforms,
  type PlatformPost,
} from "@/types/content";
import { OwnerAuthError, requireOwner } from "@/lib/auth/owner";
import { createClient } from "@/lib/supabase/server";
import { KanbanBoard } from "@/components/board/KanbanBoard";

export const metadata: Metadata = {
  title: "Board",
};

const PLATFORM_ORDER = new Map<string, number>(
  SOCIAL_PLATFORMS.map((platform, index) => [platform, index]),
);

function sortPlatformPosts(posts: PlatformPost[] | null | undefined): PlatformPost[] {
  if (!Array.isArray(posts)) return [];
  return [...posts].sort(
    (a, b) =>
      (PLATFORM_ORDER.get(a.platform) ?? 99) -
      (PLATFORM_ORDER.get(b.platform) ?? 99),
  );
}

function BoardSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-2">
          <p className="text-sm text-text-secondary">
            Loading production board...
          </p>
          <div className="h-7 w-48 rounded-[8px] border border-border-subtle bg-surface" />
          <div className="h-4 w-72 rounded-[6px] bg-elevated" />
        </div>
        <div className="h-10 w-36 rounded-[8px] bg-elevated" />
      </div>

      <div className="flex gap-4 overflow-x-auto pb-3">
        {CONTENT_STAGES.map((stage) => (
          <div
            key={stage}
            className="flex w-[288px] min-w-[272px] shrink-0 flex-col rounded-[12px] border border-border-subtle bg-surface"
          >
            <div className="border-b border-border-subtle px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="h-5 w-24 rounded-[6px] bg-elevated" />
                <div className="h-8 w-8 rounded-[8px] bg-elevated" />
              </div>
              <div className="mt-2 h-3.5 w-44 rounded-[6px] bg-elevated" />
            </div>
            <div className="flex flex-col gap-3 p-3">
              <div className="h-36 rounded-[10px] border border-border-subtle bg-canvas" />
              <div className="h-32 rounded-[10px] border border-border-subtle bg-canvas" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function BoardLoadError({ message }: { message: string }) {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-text-primary">
          Production Board
        </h1>
      </header>

      <div
        role="alert"
        className="flex flex-col items-start justify-between gap-4 rounded-[12px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg p-5 sm:flex-row sm:items-center"
      >
        <div className="flex items-start gap-3">
          <AlertCircle
            className="mt-0.5 h-5 w-5 shrink-0 text-status-failed-icon"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div className="flex flex-col gap-1">
            <h2 className="text-[16px] font-semibold leading-[1.35] text-status-failed-fg">
              Could not load your production board
            </h2>
            <p className="text-sm leading-[1.6] text-status-failed-fg">
              {message}
            </p>
          </div>
        </div>

        <Link
          href="/board"
          className="inline-flex min-h-11 lg:min-h-10 shrink-0 items-center justify-center rounded-[8px] border border-status-failed-icon bg-canvas px-4 text-sm font-medium text-text-primary transition-colors duration-150 ease-out hover:bg-elevated"
        >
          Retry
        </Link>
      </div>
    </div>
  );
}

async function BoardDataLoader() {
  let userId = "";

  try {
    const user = await requireOwner();
    userId = user.id;
  } catch (error) {
    if (error instanceof OwnerAuthError) {
      redirect(error.status === 403 ? "/login?error=unauthorized" : "/login");
    }
    throw error;
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("content_items")
    .select("*, platform_posts(*)")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });

  if (error) {
    return (
      <BoardLoadError message="Database query failed while loading content items. Refresh the page or check your Supabase connection." />
    );
  }

  const items: ContentItemWithPlatforms[] = (
    (data ?? []) as ContentItemWithPlatforms[]
  ).map((row) => ({
    ...row,
    tags: Array.isArray(row.tags) ? row.tags : [],
    platform_posts: sortPlatformPosts(row.platform_posts),
  }));

  return <KanbanBoard initialItems={items} />;
}

export default function BoardPage() {
  return (
    <Suspense fallback={<BoardSkeleton />}>
      <BoardDataLoader />
    </Suspense>
  );
}
