import type { HTMLAttributes, ReactNode } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Send,
} from "lucide-react";
import type { PublishStatus } from "@/types/content";

export type BadgeVariant =
  | "neutral"
  | "draft"
  | "scheduled"
  | "queued"
  | "processing"
  | "published"
  | "failed";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  icon?: ReactNode;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-elevated text-text-secondary border-border-subtle",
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

export function Badge({
  variant = "neutral",
  icon,
  className = "",
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-xs font-medium leading-[1.3] whitespace-nowrap",
        VARIANT_CLASSES[variant],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {icon ? (
        <span className="inline-flex shrink-0 items-center" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <span>{children}</span>
    </span>
  );
}

const PUBLISH_STATUS_META: Record<
  PublishStatus,
  { label: string; icon: ReactNode }
> = {
  draft: {
    label: "Draft",
    icon: <FileText className="h-3 w-3 text-text-secondary" strokeWidth={1.75} />,
  },
  scheduled: {
    label: "Scheduled",
    icon: <Clock className="h-3 w-3 text-status-scheduled-icon" strokeWidth={1.75} />,
  },
  queued: {
    label: "Queued",
    icon: <Send className="h-3 w-3 text-status-scheduled-icon" strokeWidth={1.75} />,
  },
  processing: {
    label: "Processing",
    icon: <Loader2 className="h-3 w-3 text-status-processing-icon" strokeWidth={1.75} />,
  },
  published: {
    label: "Published",
    icon: (
      <CheckCircle2 className="h-3 w-3 text-status-published-icon" strokeWidth={1.75} />
    ),
  },
  failed: {
    label: "Failed",
    icon: <AlertCircle className="h-3 w-3 text-status-failed-icon" strokeWidth={1.75} />,
  },
};

export function StatusBadge({
  status,
  className = "",
}: {
  status: PublishStatus;
  className?: string;
}) {
  const meta = PUBLISH_STATUS_META[status];
  return (
    <Badge variant={status} icon={meta.icon} className={className}>
      {meta.label}
    </Badge>
  );
}
