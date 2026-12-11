import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ScheduleCalendar } from "@/components/calendar/ScheduleCalendar";
import { Card } from "@/components/ui/Card";
import { OwnerAuthError, requireOwner } from "@/lib/auth/owner";
import { createClient } from "@/lib/supabase/server";
import type {
  ContentItemWithPlatforms,
  PlatformPost,
  SocialPlatform,
} from "@/types/content";

export const metadata: Metadata = {
  title: "Calendar",
};

const PLATFORM_ORDER: Record<SocialPlatform, number> = {
  instagram: 0,
  youtube: 1,
  facebook: 2,
  tiktok: 3,
};

const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function sortPlatformPosts(posts: PlatformPost[] | null | undefined): PlatformPost[] {
  if (!Array.isArray(posts)) {
    return [];
  }
  return [...posts].sort(
    (a, b) => (PLATFORM_ORDER[a.platform] ?? 99) - (PLATFORM_ORDER[b.platform] ?? 99)
  );
}

function CalendarSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <div className="h-8 w-52 rounded-[8px] bg-surface border border-border-subtle" />
          <p className="text-sm text-text-secondary">
            Loading publishing schedule...
          </p>
        </div>
        <div className="h-8 w-44 rounded-[6px] bg-surface border border-border-subtle" />
      </div>

      <div className="flex flex-col gap-3 rounded-[12px] border border-border-subtle bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="h-10 w-64 rounded-[8px] bg-elevated" />
          <div className="h-10 w-40 rounded-[8px] bg-elevated" />
        </div>
        <div className="flex flex-wrap gap-2 border-t border-border-subtle pt-3">
          <div className="h-9 w-16 rounded-[6px] bg-elevated" />
          <div className="h-9 w-16 rounded-[6px] bg-elevated" />
          <div className="h-9 w-16 rounded-[6px] bg-elevated" />
          <div className="h-9 w-16 rounded-[6px] bg-elevated" />
          <div className="h-9 w-16 rounded-[6px] bg-elevated" />
        </div>
      </div>

      <Card
        surface="panel"
        padding="none"
        className="hidden md:block overflow-hidden"
      >
        <div className="grid grid-cols-7 border-b border-border-subtle bg-elevated/60">
          {WEEKDAY_LABELS.map((day) => (
            <div
              key={day}
              className="border-r border-border-subtle px-3 py-2.5 text-xs font-medium text-text-secondary last:border-r-0"
            >
              {day}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {Array.from({ length: 14 }).map((_, idx) => (
            <div
              key={idx}
              className="min-h-[132px] border-r border-b border-border-subtle p-2.5 [&:nth-child(7n)]:border-r-0"
            >
              <div className="h-5 w-6 rounded-[6px] bg-elevated" />
            </div>
          ))}
        </div>
      </Card>

      <div className="flex flex-col gap-3 md:hidden">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="h-24 rounded-[10px] border border-border-subtle bg-surface p-3"
          >
            <div className="h-4 w-32 rounded-[6px] bg-elevated" />
            <div className="mt-3 h-10 w-full rounded-[8px] bg-elevated" />
          </div>
        ))}
      </div>
    </div>
  );
}

async function CalendarLoader() {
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

  const initialDateKey = new Date().toISOString().slice(0, 10);

  if (error) {
    return (
      <ScheduleCalendar
        initialItems={[]}
        initialDateKey={initialDateKey}
        initialError="Database query failed while loading your scheduled posts. Please try again."
      />
    );
  }

  const rawItems = (data ?? []) as ContentItemWithPlatforms[];
  const initialItems: ContentItemWithPlatforms[] = rawItems.map((item) => ({
    ...item,
    platform_posts: sortPlatformPosts(item.platform_posts),
  }));

  return (
    <ScheduleCalendar
      initialItems={initialItems}
      initialDateKey={initialDateKey}
    />
  );
}

export default function CalendarPage() {
  return (
    <Suspense fallback={<CalendarSkeleton />}>
      <CalendarLoader />
    </Suspense>
  );
}
