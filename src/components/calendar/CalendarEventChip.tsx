import Link from "next/link";
import { PLATFORM_META, PlatformMark } from "@/components/layout/PlatformBadge";
import type { PublishStatus, SocialPlatform } from "@/types/content";

export interface CalendarEvent {
  id: string;
  contentId: string;
  contentTitle: string;
  platform: SocialPlatform;
  status: PublishStatus;
  timestampIso: string;
  localDateKey: string;
  localTimeLabel: string;
  sortMs: number;
}

const STATUS_META: Record<
  PublishStatus,
  {
    label: string;
    shortLabel: string;
    dotClass: string;
    textClass: string;
    badgeClass: string;
  }
> = {
  draft: {
    label: "Draft",
    shortLabel: "Draft",
    dotClass: "bg-text-secondary",
    textClass: "text-text-secondary",
    badgeClass: "bg-surface text-text-secondary border-border-subtle",
  },
  scheduled: {
    label: "Scheduled",
    shortLabel: "Sched",
    dotClass: "bg-status-scheduled-icon",
    textClass: "text-status-scheduled-fg",
    badgeClass:
      "bg-status-scheduled-bg text-status-scheduled-fg border-status-scheduled-border",
  },
  queued: {
    label: "Queued",
    shortLabel: "Queued",
    dotClass: "bg-status-scheduled-icon",
    textClass: "text-status-scheduled-fg",
    badgeClass:
      "bg-status-scheduled-bg text-status-scheduled-fg border-status-scheduled-border",
  },
  processing: {
    label: "Processing",
    shortLabel: "Proc",
    dotClass: "bg-status-processing-icon",
    textClass: "text-status-processing-fg",
    badgeClass:
      "bg-status-processing-bg text-status-processing-fg border-status-processing-border",
  },
  published: {
    label: "Published",
    shortLabel: "Live",
    dotClass: "bg-status-published-icon",
    textClass: "text-status-published-fg",
    badgeClass:
      "bg-status-published-bg text-status-published-fg border-status-published-border",
  },
  failed: {
    label: "Failed",
    shortLabel: "Failed",
    dotClass: "bg-status-failed-icon",
    textClass: "text-status-failed-fg",
    badgeClass: "bg-status-failed-bg text-status-failed-fg border-status-failed-border",
  },
};

export interface CalendarEventChipProps {
  event: CalendarEvent;
  variant?: "compact" | "detailed";
}

export function CalendarEventChip({
  event,
  variant = "compact",
}: CalendarEventChipProps) {
  const platformMeta = PLATFORM_META[event.platform];
  const statusMeta = STATUS_META[event.status];
  const href = `/content/${event.contentId}?platform=${event.platform}`;

  if (variant === "detailed") {
    return (
      <Link
        href={href}
        aria-label={`${platformMeta.name}, ${event.localTimeLabel}, ${event.contentTitle}, ${statusMeta.label}`}
        style={{ borderLeftColor: platformMeta.colorHex }}
        className="group flex min-h-11 flex-col gap-1.5 rounded-[8px] border border-border-subtle border-l-[3px] bg-elevated px-3 py-2.5 transition-colors duration-150 ease-out hover:border-border-hover hover:bg-elevated-hover active:scale-[0.99]"
      >
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <PlatformMark platform={event.platform} size={14} />
            <span className="text-xs font-medium text-text-secondary">
              {platformMeta.shortLabel}
            </span>
            <span className="font-mono text-xs font-medium text-text-primary tabular-nums">
              {event.localTimeLabel}
            </span>
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-[6px] border px-1.5 py-0.5 text-[11px] font-medium leading-[1.2] ${statusMeta.badgeClass}`}
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusMeta.dotClass}`}
              aria-hidden="true"
            />
            <span>{statusMeta.label}</span>
          </span>
        </div>

        <p className="truncate text-sm font-medium leading-[1.35] text-text-primary">
          {event.contentTitle}
        </p>
      </Link>
    );
  }

  return (
    <Link
      href={href}
      aria-label={`${platformMeta.name}, ${event.localTimeLabel}, ${event.contentTitle}, ${statusMeta.label}`}
      style={{ borderLeftColor: platformMeta.colorHex }}
      className="group flex flex-col gap-0.5 rounded-[6px] border border-border-subtle border-l-[3px] bg-elevated px-2 py-1.5 transition-colors duration-150 ease-out hover:border-border-hover hover:bg-elevated-hover active:scale-[0.99] min-w-0"
    >
      <div className="flex items-center justify-between gap-1.5 min-w-0">
        <div className="flex items-center gap-1 min-w-0">
          <PlatformMark platform={event.platform} size={12} />
          <span className="font-mono text-[11px] font-medium leading-[1.2] text-text-secondary tabular-nums">
            {event.localTimeLabel}
          </span>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1 text-[11px] font-medium leading-[1.2] ${statusMeta.textClass}`}
        >
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusMeta.dotClass}`}
            aria-hidden="true"
          />
          <span>{statusMeta.shortLabel}</span>
        </span>
      </div>

      <span className="truncate text-xs font-medium leading-[1.35] text-text-primary">
        {event.contentTitle}
      </span>
    </Link>
  );
}
