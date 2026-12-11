"use client";

import { useSyncExternalStore } from "react";
import { AlertCircle, CheckCircle2, Clock, Terminal } from "lucide-react";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import type { PublishLog } from "@/types/content";

export interface PublishLogListProps {
  platformPostId: string;
  platformName: string;
  logs: PublishLog[];
}

function getLogBadgeVariant(status: string): BadgeVariant {
  const normalized = status.toLowerCase();
  if (
    normalized === "published" ||
    normalized === "success" ||
    normalized === "succeeded" ||
    normalized === "finished" ||
    normalized === "ok"
  ) {
    return "published";
  }
  if (normalized === "failed" || normalized === "error") {
    return "failed";
  }
  if (
    normalized === "processing" ||
    normalized === "polling" ||
    normalized === "in_progress"
  ) {
    return "processing";
  }
  if (normalized === "scheduled" || normalized === "queued") {
    return "scheduled";
  }
  return "neutral";
}

function formatActionLabel(action: string): string {
  return action
    .replaceAll("_", " ")
    .replaceAll("-", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatTimestamp(iso: string, useLocalTime: boolean): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }

  if (!useLocalTime) {
    return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

function formatResponseSummary(
  summary: Record<string, unknown> | null,
): string | null {
  if (!summary || Object.keys(summary).length === 0) {
    return null;
  }

  try {
    const serialized = JSON.stringify(summary);
    if (serialized.length <= 240) {
      return serialized;
    }
    return `${serialized.slice(0, 237)}...`;
  } catch {
    return null;
  }
}

const subscribeNoop = () => () => {};

export function PublishLogList({
  platformPostId,
  platformName,
  logs,
}: PublishLogListProps) {
  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  const filteredLogs = logs.filter(
    (log) => log.platform_post_id === platformPostId,
  );

  return (
    <Card surface="card" padding="lg">
      <CardHeader className="flex-row items-center justify-between gap-3">
        <div className="min-w-0">
          <CardTitle>Publish Log</CardTitle>
          <CardDescription>
            Recent execution history and API responses for {platformName}.
          </CardDescription>
        </div>
        {filteredLogs.length > 0 ? (
          <Badge variant="neutral" className="font-mono tabular-nums shrink-0">
            {filteredLogs.length} {filteredLogs.length === 1 ? "event" : "events"}
          </Badge>
        ) : null}
      </CardHeader>

      {filteredLogs.length === 0 ? (
        <div className="mt-4 rounded-[8px] border border-border-subtle bg-canvas px-4 py-5 text-sm text-text-secondary">
          <div className="flex items-start gap-3">
            <Clock
              className="mt-0.5 h-4 w-4 shrink-0 text-text-muted"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-medium text-text-primary">
                No publish events recorded yet
              </p>
              <p className="text-xs leading-[1.5] text-text-muted">
                Scheduled runs and manual publishing attempts for {platformName} will
                appear here with timestamps, execution IDs, and API status details.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-border-subtle border-t border-border-subtle">
          {filteredLogs.map((log) => {
            const variant = getLogBadgeVariant(log.status);
            const summaryText = formatResponseSummary(log.response_summary);
            const statusIcon =
              variant === "published" ? (
                <CheckCircle2
                  className="h-3 w-3 text-status-published-icon"
                  strokeWidth={1.75}
                />
              ) : variant === "failed" ? (
                <AlertCircle
                  className="h-3 w-3 text-status-failed-icon"
                  strokeWidth={1.75}
                />
              ) : (
                <Clock
                  className="h-3 w-3 text-text-secondary"
                  strokeWidth={1.75}
                />
              );

            return (
              <li key={log.id} className="py-3.5 first:pt-3.5 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="text-sm font-medium text-text-primary">
                      {formatActionLabel(log.action)}
                    </span>
                    <Badge variant={variant} icon={statusIcon}>
                      {formatActionLabel(log.status)}
                    </Badge>
                  </div>
                  <time
                    dateTime={log.created_at}
                    className="font-mono text-xs text-text-muted tabular-nums"
                  >
                    {formatTimestamp(log.created_at, mounted)}
                  </time>
                </div>

                {log.execution_id ? (
                  <p className="mt-1.5 font-mono text-xs text-text-muted tabular-nums break-all">
                    Execution ID: {log.execution_id}
                  </p>
                ) : null}

                {log.error_message ? (
                  <div
                    role="alert"
                    className="mt-2 rounded-[6px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg px-3 py-2 text-xs leading-[1.5] text-status-failed-fg break-words"
                  >
                    {log.error_message}
                  </div>
                ) : null}

                {summaryText ? (
                  <div className="mt-2 flex items-start gap-2 rounded-[6px] border border-border-subtle bg-canvas px-3 py-2">
                    <Terminal
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-text-muted"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <code className="block min-w-0 font-mono text-xs leading-[1.5] text-text-secondary break-all">
                      {summaryText}
                    </code>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
