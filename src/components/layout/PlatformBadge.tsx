import type { PublishStatus, SocialPlatform } from "@/types/content";

export interface PlatformMeta {
  id: SocialPlatform;
  name: string;
  shortLabel: string;
  colorClass: string;
  colorHex: string;
}

export const PLATFORM_META: Record<SocialPlatform, PlatformMeta> = {
  instagram: {
    id: "instagram",
    name: "Instagram Reels",
    shortLabel: "IG",
    colorClass: "text-platform-instagram",
    colorHex: "#C02674",
  },
  youtube: {
    id: "youtube",
    name: "YouTube Shorts",
    shortLabel: "YT",
    colorClass: "text-platform-youtube",
    colorHex: "#CC2936",
  },
  facebook: {
    id: "facebook",
    name: "Facebook Reels",
    shortLabel: "FB",
    colorClass: "text-platform-facebook",
    colorHex: "#2864B4",
  },
  tiktok: {
    id: "tiktok",
    name: "TikTok",
    shortLabel: "TT",
    colorClass: "text-platform-tiktok",
    colorHex: "#0F766E",
  },
};

const STATUS_LABELS: Record<PublishStatus, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  queued: "Queued",
  processing: "Processing",
  published: "Published",
  failed: "Failed",
};

const STATUS_SURFACE_CLASSES: Record<PublishStatus, string> = {
  draft: "bg-elevated text-text-secondary border-border-subtle",
  scheduled:
    "bg-status-scheduled-bg text-status-scheduled-fg border-status-scheduled-border",
  queued:
    "bg-status-scheduled-bg text-status-scheduled-fg border-status-scheduled-border",
  processing:
    "bg-status-processing-bg text-status-processing-fg border-status-processing-border",
  published:
    "bg-status-published-bg text-status-published-fg border-status-published-border",
  failed:
    "bg-status-failed-bg text-status-failed-fg border-status-failed-border",
};

export function PlatformMark({
  platform,
  size = 15,
  className = "",
}: {
  platform: SocialPlatform;
  size?: number;
  className?: string;
}) {
  const color = PLATFORM_META[platform].colorHex;

  switch (platform) {
    case "instagram":
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 20 20"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 ${className}`.trim()}
        >
          <rect
            x="2.5"
            y="2.5"
            width="15"
            height="15"
            rx="4.25"
            stroke={color}
            strokeWidth="1.75"
          />
          <circle cx="10" cy="10" r="3.4" stroke={color} strokeWidth="1.75" />
          <circle cx="14.3" cy="5.7" r="1.1" fill={color} />
        </svg>
      );
    case "youtube":
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 20 20"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 ${className}`.trim()}
        >
          <rect
            x="2"
            y="4"
            width="16"
            height="12"
            rx="3.5"
            stroke={color}
            strokeWidth="1.75"
          />
          <path d="M8.5 7.4L13.1 10L8.5 12.6V7.4Z" fill={color} />
        </svg>
      );
    case "facebook":
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 20 20"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 ${className}`.trim()}
        >
          <rect
            x="2.5"
            y="2.5"
            width="15"
            height="15"
            rx="4"
            stroke={color}
            strokeWidth="1.75"
          />
          <path
            d="M11.2 17V10.8H13.3L13.65 8.4H11.2V6.95C11.2 6.25 11.45 5.8 12.45 5.8H13.75V3.65C13.45 3.6 12.75 3.55 11.95 3.55C10.1 3.55 8.9 4.65 8.9 6.7V8.4H6.9V10.8H8.9V17"
            fill={color}
          />
        </svg>
      );
    case "tiktok":
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 20 20"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 ${className}`.trim()}
        >
          <path
            d="M11.5 3.25V12.2C11.5 14.05 10.05 15.5 8.2 15.5C6.35 15.5 4.9 14.05 4.9 12.2C4.9 10.35 6.35 8.9 8.2 8.9C8.6 8.9 8.98 8.97 9.33 9.1"
            stroke={color}
            strokeWidth="1.85"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M11.5 3.25C11.95 5.35 13.4 6.85 15.4 7.15"
            stroke={color}
            strokeWidth="1.85"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
}

export interface PlatformBadgeProps {
  platform: SocialPlatform;
  status?: PublishStatus;
  labelMode?: "short" | "full";
  className?: string;
}

export function PlatformBadge({
  platform,
  status,
  labelMode = "short",
  className = "",
}: PlatformBadgeProps) {
  const meta = PLATFORM_META[platform];
  const label = labelMode === "full" ? meta.name : meta.shortLabel;
  const statusText = status ? STATUS_LABELS[status] : null;
  const surfaceClasses = status
    ? STATUS_SURFACE_CLASSES[status]
    : "bg-elevated text-text-primary border-border-subtle";

  return (
    <span
      className={[
        "inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-1 text-xs font-medium leading-[1.3] whitespace-nowrap",
        surfaceClasses,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <PlatformMark platform={platform} size={14} />
      <span>{label}</span>
      {statusText ? (
        <span className="font-normal opacity-95">{statusText}</span>
      ) : null}
    </span>
  );
}
