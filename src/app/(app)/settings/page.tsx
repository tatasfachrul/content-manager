import type { Metadata } from "next";
import { SOCIAL_PLATFORMS, type SocialPlatform } from "@/types/content";
import { PlatformBadge } from "@/components/layout/PlatformBadge";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";

export const metadata: Metadata = {
  title: "Channel Connections",
};

const CHANNEL_SPECS: Record<
  SocialPlatform,
  {
    api: string;
    scopeSummary: string;
  }
> = {
  instagram: {
    api: "Meta Graph API (Instagram Reels)",
    scopeSummary:
      "Publishes 9:16 Reels via short-lived Cloudflare R2 media URLs and polls container encoding status.",
  },
  youtube: {
    api: "YouTube Data API v3 (Shorts)",
    scopeSummary:
      "Streams vertical clips directly from R2 via resumable uploads with configurable visibility and metadata.",
  },
  facebook: {
    api: "Meta Graph API (Facebook Reels)",
    scopeSummary:
      "Publishes Reels to a linked Facebook Page using the phased upload and status polling workflow.",
  },
  tiktok: {
    api: "TikTok Content Posting API v2",
    scopeSummary:
      "Supports both Direct Post and TikTok Drafts (Inbox) delivery with PKCE OAuth token management.",
  },
};

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-text-primary">
          Channel Connections
        </h1>
        <p className="max-w-2xl text-sm leading-[1.6] text-text-secondary">
          Connect Instagram Reels, YouTube Shorts, Facebook Reels, and TikTok
          independently as developer credentials become ready. Unconfigured
          channels stay isolated without blocking the rest of the workspace.
        </p>
      </header>

      <Card surface="panel" padding="lg">
        <h2 className="text-[16px] font-semibold leading-[1.35] text-text-primary">
          OAuth & encrypted token storage arrive in Phase 3
        </h2>
        <p className="mt-1.5 max-w-2xl text-sm leading-[1.6] text-text-secondary">
          Environment readiness checklists, OAuth connect and disconnect
          controls, and AES-256-GCM server-side token persistence will activate
          on these four cards in Phase 3.
        </p>
      </Card>

      <section
        aria-label="Target publishing platforms"
        className="grid grid-cols-1 gap-4 md:grid-cols-2"
      >
        {SOCIAL_PLATFORMS.map((platform) => {
          const spec = CHANNEL_SPECS[platform];
          return (
            <Card key={platform} padding="lg" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <PlatformBadge platform={platform} labelMode="full" />
                <Badge variant="neutral">Phase 3</Badge>
              </div>

              <div className="flex flex-col gap-1">
                <h2 className="text-[15px] font-semibold leading-[1.4] text-text-primary">
                  {spec.api}
                </h2>
                <p className="text-sm leading-[1.6] text-text-secondary">
                  {spec.scopeSummary}
                </p>
              </div>
            </Card>
          );
        })}
      </section>
    </div>
  );
}
