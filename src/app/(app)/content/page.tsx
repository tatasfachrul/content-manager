import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OwnerAuthError, requireOwner } from "@/lib/auth/owner";
import { getMergedChannelContent } from "@/lib/channel-content/merge";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/Card";
import { ChannelContentHub } from "@/components/content-hub/ChannelContentHub";
import type { ChannelContentResponse } from "@/types/content";

export const metadata: Metadata = {
  title: "Content",
};

const EMPTY_RESPONSE: ChannelContentResponse = {
  items: [],
  summary: {
    totalItems: 0,
    appManagedCount: 0,
    externalCount: 0,
    publishedCount: 0,
    scheduledCount: 0,
    totalViews: 0,
    totalEngagement: 0,
    totalComments: 0,
  },
  channels: [],
  linkableContentItems: [],
  migrationWarning: null,
};

function ChannelContentSkeleton() {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-5">
      <p className="text-xs font-medium text-text-secondary">
        Loading unified channel content...
      </p>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <Card key={idx} padding="md" className="flex flex-col gap-2">
            <div className="h-3.5 w-20 rounded-[6px] bg-elevated" />
            <div className="h-7 w-24 rounded-[6px] bg-elevated" />
            <div className="h-3 w-32 rounded-[6px] bg-elevated" />
          </Card>
        ))}
      </div>

      <Card surface="panel" padding="md" className="h-16" />
      <Card surface="panel" padding="md" className="h-28" />
      <Card surface="panel" padding="none" className="h-72" />
    </div>
  );
}

async function ChannelContentLoader() {
  let userId = "";

  try {
    const user = await requireOwner();
    userId = user.id;
  } catch (error) {
    if (error instanceof OwnerAuthError) {
      redirect("/login");
    }
    throw error;
  }

  let initialData: ChannelContentResponse = EMPTY_RESPONSE;
  let initialError: string | null = null;

  try {
    const supabase = await createClient();
    initialData = await getMergedChannelContent({
      supabase,
      userId,
    });
  } catch (error) {
    initialError =
      error instanceof Error
        ? error.message
        : "Unable to load channel content.";
  }

  return (
    <ChannelContentHub
      initialData={initialData}
      initialError={initialError}
    />
  );
}

export default function ContentHubPage() {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-text-primary">
          Channel Content
        </h1>
        <p className="max-w-3xl text-sm leading-[1.6] text-text-secondary">
          Merged view of all published and scheduled videos across your
          connected YouTube, Instagram, Facebook, and TikTok channels. Expand
          app-managed rows for per-platform views and engagement, or link
          native-app uploads into your studio library.
        </p>
      </header>

      <Suspense fallback={<ChannelContentSkeleton />}>
        <ChannelContentLoader />
      </Suspense>
    </div>
  );
}
