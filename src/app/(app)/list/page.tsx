import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OwnerAuthError, requireOwner } from "@/lib/auth/owner";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/Card";
import { ContentTable } from "@/components/list/ContentTable";
import {
  SOCIAL_PLATFORMS,
  type ContentItemWithPlatforms,
  type PlatformPost,
  type SocialPlatform,
} from "@/types/content";

export const metadata: Metadata = {
  title: "Library",
};

const PLATFORM_ORDER = new Map<SocialPlatform, number>(
  SOCIAL_PLATFORMS.map((platform, index) => [platform, index])
);

function sortPlatformPosts(posts: PlatformPost[] | null | undefined): PlatformPost[] {
  if (!Array.isArray(posts)) {
    return [];
  }
  return [...posts].sort((a, b) => {
    const orderA = PLATFORM_ORDER.get(a.platform) ?? 99;
    const orderB = PLATFORM_ORDER.get(b.platform) ?? 99;
    return orderA - orderB;
  });
}

function ListSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col gap-4"
    >
      <p className="text-xs font-medium text-text-secondary">
        Loading content library...
      </p>

      <Card surface="panel" padding="md" className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="h-16 rounded-[8px] bg-elevated sm:col-span-2 lg:col-span-2" />
          <div className="h-16 rounded-[8px] bg-elevated" />
          <div className="h-16 rounded-[8px] bg-elevated" />
          <div className="h-16 rounded-[8px] bg-elevated" />
          <div className="h-16 rounded-[8px] bg-elevated" />
        </div>
        <div className="flex items-center justify-between border-t border-border-subtle pt-3">
          <div className="h-4 w-36 rounded-[6px] bg-elevated" />
          <div className="h-9 w-28 rounded-[8px] bg-elevated" />
        </div>
      </Card>

      <Card surface="panel" padding="none" className="overflow-hidden">
        <div className="border-b border-border-subtle bg-surface px-4 py-3">
          <div className="h-4 w-72 rounded-[6px] bg-elevated" />
        </div>
        <div className="divide-y divide-border-subtle">
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="grid grid-cols-1 gap-3 px-4 py-4 md:grid-cols-5"
            >
              <div className="h-12 rounded-[6px] bg-elevated" />
              <div className="h-7 w-20 rounded-[6px] bg-elevated" />
              <div className="h-12 rounded-[6px] bg-elevated" />
              <div className="h-8 w-24 rounded-[6px] bg-elevated" />
              <div className="h-12 rounded-[6px] bg-elevated" />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

async function ListContentLoader() {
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
      <ContentTable
        initialItems={[]}
        initialError={
          error.message || "Unable to load content items from the database."
        }
      />
    );
  }

  const rows = (data ?? []) as ContentItemWithPlatforms[];
  const initialItems: ContentItemWithPlatforms[] = rows.map((item) => ({
    ...item,
    tags: Array.isArray(item.tags) ? item.tags : [],
    platform_posts: sortPlatformPosts(item.platform_posts),
  }));

  return <ContentTable initialItems={initialItems} />;
}

export default function ListPage() {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-text-primary">
          Content Library
        </h1>
        <p className="max-w-2xl text-sm leading-[1.6] text-text-secondary">
          Search and filter every short-form clip by workflow stage, target
          channel, publish status, or tag, and review live URLs alongside manual
          performance metrics.
        </p>
      </header>

      <Suspense fallback={<ListSkeleton />}>
        <ListContentLoader />
      </Suspense>
    </div>
  );
}
