import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { ContentEditor } from "@/components/editor/ContentEditor";
import { OwnerAuthError, requireOwner } from "@/lib/auth/owner";
import { createClient } from "@/lib/supabase/server";
import {
  SOCIAL_PLATFORMS,
  type ContentItemWithPlatforms,
  type PlatformPost,
  type PublishLog,
  type SocialPlatform,
} from "@/types/content";

export const metadata: Metadata = {
  title: "Content Editor",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidSocialPlatform(
  value: string | undefined,
): value is SocialPlatform {
  return (
    typeof value === "string" &&
    (SOCIAL_PLATFORMS as readonly string[]).includes(value)
  );
}

function sortPlatformPosts(posts: PlatformPost[]): PlatformPost[] {
  const byPlatform = new Map(posts.map((post) => [post.platform, post]));
  return SOCIAL_PLATFORMS.map((platform) => byPlatform.get(platform)).filter(
    (post): post is PlatformPost => Boolean(post),
  );
}

function EditorSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto max-w-[1440px] space-y-6"
    >
      <p className="text-sm text-text-secondary">Loading content editor...</p>

      <div className="rounded-[12px] border border-border-subtle bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2.5">
            <div className="h-5 w-36 rounded-[6px] bg-elevated" />
            <div className="h-7 w-72 max-w-full rounded-[8px] bg-elevated" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-10 w-24 rounded-[8px] bg-elevated" />
            <div className="h-10 w-32 rounded-[8px] bg-elevated" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5">
          <div className="h-[460px] rounded-[12px] border border-border-subtle bg-surface p-5">
            <div className="h-5 w-32 rounded-[6px] bg-elevated" />
            <div className="mt-4 space-y-3">
              <div className="h-10 w-full rounded-[8px] bg-elevated" />
              <div className="h-10 w-full rounded-[8px] bg-elevated" />
              <div className="h-24 w-full rounded-[8px] bg-elevated" />
              <div className="h-36 w-full rounded-[8px] bg-elevated" />
            </div>
          </div>
          <div className="rounded-[10px] border border-border-subtle bg-surface p-5">
            <div className="mx-auto aspect-[9/16] w-full max-w-[260px] rounded-[10px] border border-border-subtle bg-[#0B0C0E]" />
          </div>
        </div>

        <div className="space-y-6 lg:col-span-7">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="h-20 rounded-[10px] border border-border-subtle bg-surface" />
            <div className="h-20 rounded-[10px] border border-border-subtle bg-surface" />
            <div className="h-20 rounded-[10px] border border-border-subtle bg-surface" />
            <div className="h-20 rounded-[10px] border border-border-subtle bg-surface" />
          </div>
          <div className="h-[520px] rounded-[12px] border border-border-subtle bg-surface p-5">
            <div className="h-6 w-44 rounded-[6px] bg-elevated" />
            <div className="mt-5 space-y-4">
              <div className="h-11 w-full rounded-[8px] bg-elevated" />
              <div className="h-36 w-full rounded-[8px] bg-elevated" />
              <div className="h-11 w-full rounded-[8px] bg-elevated" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

async function ContentEditorLoader({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ platform?: string | string[] }>;
}) {
  const [{ id }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);

  let userId: string;
  try {
    const user = await requireOwner();
    userId = user.id;
  } catch (error) {
    if (error instanceof OwnerAuthError) {
      redirect(error.status === 403 ? "/login?error=unauthorized" : "/login");
    }
    throw error;
  }

  if (!UUID_REGEX.test(id)) {
    notFound();
  }

  const supabase = await createClient();
  const { data: contentRow, error: contentError } = await supabase
    .from("content_items")
    .select("*, platform_posts(*)")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (contentError) {
    console.error(
      "[content/[id]] Failed to load content item:",
      contentError.message,
    );
    return (
      <div className="mx-auto max-w-xl py-8">
        <div
          role="alert"
          className="rounded-[12px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg p-5 text-status-failed-fg space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-status-failed-icon"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h1 className="text-base font-semibold">
                Unable to load content item
              </h1>
              <p className="text-sm leading-[1.5]">
                The database query returned an error. Return to the board or
                refresh the page to try again.
              </p>
            </div>
          </div>
          <Link
            href="/board"
            className="inline-flex min-h-11 lg:min-h-9 items-center gap-1.5 rounded-[8px] border border-border-control bg-elevated px-3.5 text-sm font-medium text-text-primary transition-colors duration-150 ease-out hover:bg-[#2A2E36]"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Back to Board</span>
          </Link>
        </div>
      </div>
    );
  }

  if (!contentRow) {
    notFound();
  }

  const rawItem = contentRow as unknown as ContentItemWithPlatforms;
  const sortedPosts = sortPlatformPosts(rawItem.platform_posts ?? []);
  const item: ContentItemWithPlatforms = {
    ...rawItem,
    platform_posts: sortedPosts,
  };

  let publishLogs: PublishLog[] = [];
  const platformPostIds = sortedPosts.map((post) => post.id);
  if (platformPostIds.length > 0) {
    const { data: logsData, error: logsError } = await supabase
      .from("publish_logs")
      .select("*")
      .eq("user_id", userId)
      .in("platform_post_id", platformPostIds)
      .order("created_at", { ascending: false })
      .limit(50);

    if (logsError) {
      console.error(
        "[content/[id]] Failed to load publish logs:",
        logsError.message,
      );
    } else if (logsData) {
      publishLogs = logsData as unknown as PublishLog[];
    }
  }

  const rawPlatformParam = Array.isArray(resolvedSearchParams.platform)
    ? resolvedSearchParams.platform[0]
    : resolvedSearchParams.platform;
  const initialPlatform = isValidSocialPlatform(rawPlatformParam)
    ? rawPlatformParam
    : undefined;

  return (
    <ContentEditor
      initialItem={item}
      initialLogs={publishLogs}
      initialPlatform={initialPlatform}
    />
  );
}

export default function ContentEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ platform?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<EditorSkeleton />}>
      <ContentEditorLoader params={params} searchParams={searchParams} />
    </Suspense>
  );
}
