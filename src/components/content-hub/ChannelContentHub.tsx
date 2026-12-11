"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Film,
  Link2,
  RefreshCw,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  PLATFORM_META,
  PlatformBadge,
  PlatformMark,
} from "@/components/layout/PlatformBadge";
import { AccountSwitchModal } from "@/components/settings/AccountSwitchModal";
import {
  ChannelContentFilters,
  EMPTY_CHANNEL_HUB_FILTERS,
  hasActiveChannelFilters,
  type ChannelHubFiltersState,
} from "./ChannelContentFilters";
import { LinkExternalModal } from "./LinkExternalModal";
import type {
  ChannelContentResponse,
  ChannelContentStatus,
  MergedChannelItem,
  PendingAccountSwitch,
  PlatformSyncResult,
  SocialPlatform,
} from "@/types/content";

const NUMBER_FORMATTER = new Intl.NumberFormat("en-US");
const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatDateTime(
  iso: string | null,
  useLocalTimezone: boolean
): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";

  if (useLocalTimezone) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())} ${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}`;
}

function formatMetric(value: number | null): string {
  if (value === null) return "-";
  return NUMBER_FORMATTER.format(value);
}

function formatEngagementRate(rate: number | null): string | null {
  if (rate === null || !Number.isFinite(rate)) return null;
  return `${(rate * 100).toFixed(1)}%`;
}

function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const STATUS_BADGE_VARIANT: Record<
  ChannelContentStatus,
  "published" | "scheduled" | "processing" | "failed"
> = {
  published: "published",
  scheduled: "scheduled",
  processing: "processing",
  failed: "failed",
};

const STATUS_LABELS: Record<ChannelContentStatus, string> = {
  published: "Published",
  scheduled: "Scheduled",
  processing: "Processing",
  failed: "Failed",
};

function formatCompactSyncTime(
  iso: string | null,
  useLocalTimezone: boolean
): string {
  if (!iso) return "Not synced yet";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not synced yet";
  if (useLocalTimezone) {
    return `Synced ${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }
  return `Synced ${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())} ${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}`;
}

function formatVisibilityLabel(
  visibility: string | null | undefined
): string | null {
  if (visibility === "private") return "Private";
  if (visibility === "unlisted") return "Unlisted";
  return null;
}

function buildApiUrl(filters: ChannelHubFiltersState): string {
  const params = new URLSearchParams();
  if (filters.source !== "all") params.set("source", filters.source);
  if (filters.status !== "all") params.set("status", filters.status);
  if (filters.platform) params.set("platform", filters.platform);
  if (filters.search.trim()) params.set("search", filters.search.trim());
  if (filters.sort !== "date_desc") params.set("sort", filters.sort);
  const query = params.toString();
  return query ? `/api/channel-content?${query}` : "/api/channel-content";
}

export interface ChannelContentHubProps {
  initialData: ChannelContentResponse;
  initialError?: string | null;
}

export function ChannelContentHub({
  initialData,
  initialError = null,
}: ChannelContentHubProps) {
  const isClient = useIsClient();
  const [data, setData] = useState<ChannelContentResponse>(initialData);
  const [filters, setFilters] = useState<ChannelHubFiltersState>(
    EMPTY_CHANNEL_HUB_FILTERS
  );
  const [searchInput, setSearchInput] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [isLoading, setIsLoading] = useState(false);
  const [syncingPlatform, setSyncingPlatform] = useState<
    SocialPlatform | "all" | null
  >(null);
  const isSyncing = syncingPlatform !== null;
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [syncWarnings, setSyncWarnings] = useState<string[]>([]);
  const [linkingItem, setLinkingItem] = useState<MergedChannelItem | null>(null);
  const [activeSwitchPrompt, setActiveSwitchPrompt] = useState<{
    platform: SocialPlatform;
    pendingSwitch: PendingAccountSwitch;
  } | null>(null);

  const filtersRef = useRef<ChannelHubFiltersState>(EMPTY_CHANNEL_HUB_FILTERS);
  const searchRef = useRef<string>("");
  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const timezoneLabel = useMemo(() => {
    if (!isClient) return "UTC";
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "Local";
    } catch {
      return "Local";
    }
  }, [isClient]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const fetchContent = useCallback(async (nextFilters: ChannelHubFiltersState) => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await fetch(buildApiUrl(nextFilters), {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "no-store",
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          body?.error || `Request failed with status ${response.status}.`
        );
      }

      const payload = (await response.json()) as ChannelContentResponse;
      if (abortRef.current === controller) {
        setData(payload);
        setIsLoading(false);
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      if (abortRef.current === controller) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Unable to load channel content."
        );
        setIsLoading(false);
      }
    }
  }, []);

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearchInput(value);
      searchRef.current = value;

      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        const nextFilters: ChannelHubFiltersState = {
          ...filtersRef.current,
          search: value,
        };
        filtersRef.current = nextFilters;
        setFilters(nextFilters);
        void fetchContent(nextFilters);
      }, 250);
    },
    [fetchContent]
  );

  const handleFilterChange = useCallback(
    <K extends keyof Omit<ChannelHubFiltersState, "search">>(
      key: K,
      value: ChannelHubFiltersState[K]
    ) => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      const nextFilters: ChannelHubFiltersState = {
        ...filtersRef.current,
        search: searchRef.current,
        [key]: value,
      };
      filtersRef.current = nextFilters;
      setFilters(nextFilters);
      void fetchContent(nextFilters);
    },
    [fetchContent]
  );

  const handleClearFilters = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    searchRef.current = "";
    filtersRef.current = EMPTY_CHANNEL_HUB_FILTERS;
    setSearchInput("");
    setFilters(EMPTY_CHANNEL_HUB_FILTERS);
    void fetchContent(EMPTY_CHANNEL_HUB_FILTERS);
  }, [fetchContent]);

  const handleSyncChannels = useCallback(
    async (targetPlatform?: SocialPlatform) => {
      setSyncingPlatform(targetPlatform ?? "all");
      setErrorMessage(null);
      setSyncNotice(null);
      setSyncWarnings([]);

      try {
        const response = await fetch("/api/channel-content/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            targetPlatform ? { platform: targetPlatform } : {}
          ),
        });

        const payload = (await response.json().catch(() => null)) as {
          results?: PlatformSyncResult[];
          error?: string;
        } | null;

        if (!response.ok) {
          throw new Error(payload?.error || "Channel sync failed.");
        }

        const results = Array.isArray(payload?.results) ? payload.results : [];
        const syncedChannels = results.filter((r) => r.status === "synced");
        const errorChannels = results.filter((r) => r.status === "error");
        const collectedWarnings: string[] = [];

        for (const r of results) {
          if (r.status === "synced") {
            for (const w of r.warnings) {
              collectedWarnings.push(w);
            }
          } else if (r.status === "error" && r.error) {
            collectedWarnings.push(
              `${PLATFORM_META[r.platform].name}: ${r.error}`
            );
          }
        }

        setSyncWarnings(collectedWarnings);
        if (syncedChannels.length > 0) {
          const summaryParts = syncedChannels.map(
            (r) =>
              `${PLATFORM_META[r.platform].name}: ${r.fetchedCount} synced (${r.matchedCount} matched, ${r.externalCount} native)`
          );
          setSyncNotice(summaryParts.join(" | "));
        } else if (errorChannels.length === 0) {
          setSyncNotice(
            "No connected channels to sync yet. Connect an account in Connections."
          );
        }

        await fetchContent({
          ...filtersRef.current,
          search: searchRef.current,
        });
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? error.message : "Failed to sync channels."
        );
      } finally {
        setSyncingPlatform(null);
      }
    },
    [fetchContent]
  );

  function toggleExpand(itemId: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  }

  const connectedChannelCount = data.channels.filter(
    (c) => c.accountStatus === "connected"
  ).length;

  const channelScopeWarnings = data.channels
    .map((c) => c.scopeWarning)
    .filter((w): w is string => Boolean(w));

  const channelSyncErrorWarnings = data.channels
    .filter((c) => c.lastSyncError)
    .map((c) => `${PLATFORM_META[c.platform].name}: ${c.lastSyncError}`);

  const allWarnings = Array.from(
    new Set([
      ...syncWarnings,
      ...channelSyncErrorWarnings,
      ...channelScopeWarnings,
    ])
  );

  const pendingSwitches = data.channels
    .filter((c) => c.pendingAccountSwitch)
    .map((c) => ({
      platform: c.platform,
      pendingSwitch: c.pendingAccountSwitch as PendingAccountSwitch,
    }));

  const filtersActive = hasActiveChannelFilters({
    ...filters,
    search: searchInput,
  });

  return (
    <div className="flex flex-col gap-5">
      {/* 4-Card KPI Strip */}
      <section
        aria-label="Channel content summary"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <Card padding="md" className="flex flex-col gap-1">
          <span className="text-xs font-medium text-text-muted">Published</span>
          <span className="font-mono tabular-nums text-2xl font-semibold text-text-primary">
            {NUMBER_FORMATTER.format(data.summary.publishedCount)}
          </span>
          <span className="text-xs text-text-secondary">
            {data.summary.appManagedCount} app, {data.summary.externalCount}{" "}
            native
          </span>
        </Card>

        <Card padding="md" className="flex flex-col gap-1">
          <span className="text-xs font-medium text-text-muted">Scheduled</span>
          <span className="font-mono tabular-nums text-2xl font-semibold text-text-primary">
            {NUMBER_FORMATTER.format(data.summary.scheduledCount)}
          </span>
          <span className="text-xs text-text-secondary">
            Across {connectedChannelCount} connected{" "}
            {connectedChannelCount === 1 ? "channel" : "channels"}
          </span>
        </Card>

        <Card padding="md" className="flex flex-col gap-1">
          <span className="text-xs font-medium text-text-muted">
            Total Views
          </span>
          <span className="font-mono tabular-nums text-2xl font-semibold text-text-primary">
            {NUMBER_FORMATTER.format(data.summary.totalViews)}
          </span>
          <span className="text-xs text-text-secondary">
            Merged across visible rows
          </span>
        </Card>

        <Card padding="md" className="flex flex-col gap-1">
          <span className="text-xs font-medium text-text-muted">
            Total Engagement
          </span>
          <span className="font-mono tabular-nums text-2xl font-semibold text-text-primary">
            {NUMBER_FORMATTER.format(data.summary.totalEngagement)}
          </span>
          <span className="text-xs text-text-secondary">
            <span className="font-mono tabular-nums">
              {NUMBER_FORMATTER.format(data.summary.totalComments)}
            </span>{" "}
            comments included
          </span>
        </Card>
      </section>

      {/* Channel Sync Status Bar */}
      <Card surface="panel" padding="md" className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {data.channels.map((channel) => {
              const meta = PLATFORM_META[channel.platform];
              const isConnected = channel.accountStatus === "connected";
              const isExpired = channel.accountStatus === "expired";
              const isThisSyncing =
                syncingPlatform === channel.platform ||
                syncingPlatform === "all";

              return (
                <div
                  key={channel.platform}
                  className="inline-flex items-center gap-2 rounded-[8px] border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs"
                >
                  <PlatformMark platform={channel.platform} size={14} />
                  <span className="font-medium text-text-primary">
                    {meta.shortLabel}
                  </span>
                  {isConnected ? (
                    <>
                      <span className="text-status-published-fg">
                        {channel.accountHandle ||
                          channel.accountName ||
                          "Connected"}
                      </span>
                      <span
                        className="font-mono tabular-nums text-[11px] text-text-muted"
                        title={channel.lastSyncedAt ?? undefined}
                      >
                        {formatCompactSyncTime(channel.lastSyncedAt, isClient)}
                      </span>
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => void handleSyncChannels(channel.platform)}
                        aria-label={`Sync ${meta.name}`}
                        className="inline-flex min-h-7 items-center gap-1 rounded-[6px] border border-border-control bg-surface px-2 py-0.5 text-[11px] font-medium text-text-primary transition-colors duration-150 ease-out hover:border-border-control-hover hover:bg-elevated disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${isThisSyncing ? "animate-spin" : ""}`}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>Sync {meta.shortLabel}</span>
                      </button>
                    </>
                  ) : isExpired ? (
                    <span className="text-status-failed-fg">Expired</span>
                  ) : (
                    <span className="text-text-muted">Not connected</span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/settings"
              className="inline-flex min-h-11 lg:min-h-10 items-center justify-center rounded-[8px] border border-border-control bg-elevated px-3 text-xs font-medium text-text-primary transition-colors duration-150 ease-out hover:border-border-control-hover hover:bg-elevated-hover"
            >
              Manage Connections
            </Link>
            <Button
              variant="primary"
              size="md"
              loading={isSyncing}
              onClick={() => void handleSyncChannels()}
            >
              <RefreshCw
                className={`h-4 w-4 ${isSyncing ? "animate-spin" : ""}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{isSyncing ? "Syncing..." : "Sync Channels"}</span>
            </Button>
          </div>
        </div>

        {syncNotice ? (
          <p
            role="status"
            className="text-xs font-medium text-status-published-fg"
          >
            {syncNotice}
          </p>
        ) : null}

        {data.migrationWarning ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-[8px] border border-status-processing-border border-l-[3px] border-l-status-processing-icon bg-status-processing-bg px-3.5 py-2.5 text-xs leading-[1.5] text-status-processing-fg"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-status-processing-icon"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{data.migrationWarning}</span>
          </div>
        ) : null}

        {allWarnings.length > 0 ? (
          <div className="flex flex-col gap-1.5 rounded-[8px] border border-border-subtle bg-canvas px-3 py-2.5 text-xs text-text-secondary">
            {allWarnings.map((warning) => (
              <div key={warning} className="flex items-start gap-2">
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-processing-icon"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{warning}</span>
              </div>
            ))}
          </div>
        ) : null}

        {pendingSwitches.length > 0 ? (
          <div className="flex flex-col gap-2">
            {pendingSwitches.map(({ platform, pendingSwitch }) => (
              <div
                key={platform}
                role="status"
                className="flex flex-col gap-2 rounded-[8px] border border-status-processing-border border-l-[3px] border-l-status-processing-icon bg-status-processing-bg px-3.5 py-2.5 text-xs leading-[1.5] text-status-processing-fg sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-status-processing-icon"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>
                    Different {PLATFORM_META[platform].name} account connected (
                    {pendingSwitch.cachedPostCount} cached native{" "}
                    {pendingSwitch.cachedPostCount === 1 ? "post" : "posts"}{" "}
                    from previous account). Review whether to remove old DB
                    cache.
                  </span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    setActiveSwitchPrompt({ platform, pendingSwitch })
                  }
                  className="shrink-0 self-start sm:self-center"
                >
                  Review switch
                </Button>
              </div>
            ))}
          </div>
        ) : null}
      </Card>

      {/* Filter & Sort Bar */}
      <ChannelContentFilters
        filters={filters}
        searchInput={searchInput}
        itemCount={data.items.length}
        isLoading={isLoading}
        timezoneLabel={timezoneLabel}
        onSearchChange={handleSearchChange}
        onFilterChange={handleFilterChange}
        onClearFilters={handleClearFilters}
      />

      {/* Error State */}
      {errorMessage ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-[8px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg px-4 py-3 text-status-failed-fg sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-status-failed-icon"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-medium">
                Could not load channel content
              </p>
              <p className="mt-0.5 text-xs text-status-failed-fg/90 break-words">
                {errorMessage}
              </p>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              void fetchContent({
                ...filtersRef.current,
                search: searchRef.current,
              })
            }
          >
            Retry
          </Button>
        </div>
      ) : null}

      {/* Empty State */}
      {data.items.length === 0 && !errorMessage ? (
        <Card surface="panel" padding="lg" className="py-12">
          <div className="mx-auto flex max-w-md flex-col items-center text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-border-subtle bg-elevated text-text-secondary">
              <Film className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-[16px] font-semibold text-text-primary">
              {filtersActive
                ? "No content matches your current filters"
                : "No published or scheduled content yet"}
            </h2>
            <p className="mt-1.5 text-sm leading-[1.6] text-text-secondary">
              {filtersActive
                ? "Adjust your search, status, origin, or channel filters to see more items."
                : connectedChannelCount > 0
                  ? "Sync your connected channels to pull in existing posts, or schedule a video from the Production Board."
                  : "Connect YouTube, Instagram, Facebook, or TikTok in Connections, or schedule a post from the Production Board."}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {filtersActive ? (
                <Button variant="secondary" size="md" onClick={handleClearFilters}>
                  Reset filters
                </Button>
              ) : connectedChannelCount > 0 ? (
                <Button
                  variant="primary"
                  size="md"
                  loading={isSyncing}
                  onClick={() => void handleSyncChannels()}
                >
                  Sync Channels
                </Button>
              ) : (
                <Link
                  href="/settings"
                  className="inline-flex min-h-11 lg:min-h-10 items-center justify-center rounded-[8px] bg-accent px-4 text-sm font-semibold text-accent-ink transition-colors duration-150 ease-out hover:bg-accent-hover"
                >
                  Connect Channels
                </Link>
              )}
            </div>
          </div>
        </Card>
      ) : null}

      {/* Data Views */}
      {data.items.length > 0 ? (
        <div
          aria-busy={isLoading || undefined}
          className={`transition-opacity duration-150 ease-out ${isLoading ? "opacity-60" : "opacity-100"}`}
        >
          {/* Desktop Expandable Table (>= md) */}
          <Card
            surface="panel"
            padding="none"
            className="hidden md:block overflow-hidden"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-border-subtle bg-surface">
                    <th
                      scope="col"
                      className="px-4 py-3 text-xs font-semibold text-text-secondary whitespace-nowrap"
                    >
                      Content &amp; Origin
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-xs font-semibold text-text-secondary whitespace-nowrap"
                    >
                      Channels &amp; Status
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-xs font-semibold text-text-secondary whitespace-nowrap"
                    >
                      Date
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-xs font-semibold text-text-secondary whitespace-nowrap text-right"
                    >
                      Views
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-xs font-semibold text-text-secondary whitespace-nowrap text-right"
                    >
                      Engagement
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-xs font-semibold text-text-secondary whitespace-nowrap text-right"
                    >
                      Comments
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-xs font-semibold text-text-secondary whitespace-nowrap text-right"
                    >
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {data.items.map((item) => {
                    const isExpanded =
                      item.expandable && expandedIds.has(item.id);
                    const breakdownId = `breakdown-${item.id}`;
                    const engRate = formatEngagementRate(
                      item.metrics.engagementRate
                    );

                    return (
                      <Fragment key={item.id}>
                        <tr className="align-top transition-colors duration-150 ease-out hover:bg-elevated/60">
                          <td className="px-4 py-3.5 max-w-[320px]">
                            <div className="flex items-start gap-2.5">
                              {item.expandable ? (
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(item.id)}
                                  aria-expanded={isExpanded}
                                  aria-controls={breakdownId}
                                  aria-label={
                                    isExpanded
                                      ? `Collapse platform metrics for ${item.title}`
                                      : `Expand platform metrics for ${item.title}`
                                  }
                                  className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-border-subtle bg-canvas text-text-secondary transition-colors duration-150 ease-out hover:border-border-hover hover:text-text-primary"
                                >
                                  {isExpanded ? (
                                    <ChevronDown
                                      className="h-4 w-4"
                                      strokeWidth={1.75}
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <ChevronRight
                                      className="h-4 w-4"
                                      strokeWidth={1.75}
                                      aria-hidden="true"
                                    />
                                  )}
                                </button>
                              ) : isSafeHttpUrl(item.thumbnailUrl) ? (
                                <div className="h-12 w-7 shrink-0 overflow-hidden rounded-[6px] border border-border-subtle bg-media-matte">
                                  {/* External channel thumbnail URLs come from dynamic social CDNs. */}
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={item.thumbnailUrl}
                                    alt=""
                                    className="h-full w-full object-cover"
                                  />
                                </div>
                              ) : (
                                <span
                                  aria-hidden="true"
                                  className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-border-subtle bg-elevated text-text-muted"
                                >
                                  <Film className="h-3.5 w-3.5" strokeWidth={1.75} />
                                </span>
                              )}

                              <div className="flex min-w-0 flex-col gap-1">
                                {item.contentItemId ? (
                                  <Link
                                    href={`/content/${item.contentItemId}`}
                                    className="text-sm font-semibold leading-[1.4] text-text-primary hover:text-accent break-words"
                                  >
                                    {item.title}
                                  </Link>
                                ) : isSafeHttpUrl(item.publishedUrl) ? (
                                  <a
                                    href={item.publishedUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-sm font-semibold leading-[1.4] text-text-primary hover:text-accent break-words"
                                  >
                                    {item.title}
                                  </a>
                                ) : (
                                  <span className="text-sm font-semibold leading-[1.4] text-text-primary break-words">
                                    {item.title}
                                  </span>
                                )}

                                <div className="flex flex-wrap items-center gap-1.5">
                                  {item.source === "app" ? (
                                    <Badge variant="neutral">App-managed</Badge>
                                  ) : (
                                    <Badge variant="neutral">
                                      {item.originRemark ?? "Posted via native app"}
                                    </Badge>
                                  )}

                                  {item.mediaType ? (
                                    <span className="rounded-[6px] border border-border-subtle bg-canvas px-1.5 py-0.5 text-[11px] font-medium capitalize text-text-muted">
                                      {item.mediaType}
                                    </span>
                                  ) : null}

                                  {formatVisibilityLabel(item.visibility) ? (
                                    <Badge variant="neutral">
                                      {formatVisibilityLabel(item.visibility)}
                                    </Badge>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="flex flex-col gap-1.5">
                              <Badge
                                variant={STATUS_BADGE_VARIANT[item.status]}
                                className="self-start"
                              >
                                {STATUS_LABELS[item.status]}
                              </Badge>

                              <div className="flex flex-wrap items-center gap-1">
                                {item.source === "app"
                                  ? item.breakdown.map((entry) => (
                                      <PlatformBadge
                                        key={entry.platformPostId}
                                        platform={entry.platform}
                                        status={entry.status}
                                      />
                                    ))
                                  : item.platforms.map((platform) => (
                                      <PlatformBadge
                                        key={platform}
                                        platform={platform}
                                      />
                                    ))}
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="flex flex-col gap-0.5">
                              <span className="text-[11px] font-medium uppercase tracking-wide text-text-muted">
                                {item.primaryTimestampKind}
                              </span>
                              <span className="font-mono tabular-nums text-xs text-text-primary">
                                {formatDateTime(item.primaryTimestamp, isClient)}
                              </span>
                            </div>
                          </td>

                          <td className="px-4 py-3.5 text-right font-mono tabular-nums text-sm font-medium text-text-primary whitespace-nowrap">
                            {formatMetric(item.metrics.views)}
                          </td>

                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <div className="flex flex-col items-end gap-0.5">
                              <span className="font-mono tabular-nums text-sm font-medium text-text-primary">
                                {formatMetric(item.metrics.engagement)}
                              </span>
                              {engRate ? (
                                <span className="font-mono tabular-nums text-[11px] text-text-muted">
                                  {engRate} rate
                                </span>
                              ) : null}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 text-right font-mono tabular-nums text-sm font-medium text-text-primary whitespace-nowrap">
                            {formatMetric(item.metrics.comments)}
                          </td>

                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {item.source === "app" && item.contentItemId ? (
                                <Link
                                  href={`/content/${item.contentItemId}`}
                                  className="inline-flex min-h-8 items-center rounded-[6px] border border-border-subtle bg-canvas px-2.5 text-xs font-medium text-text-primary transition-colors duration-150 ease-out hover:border-border-hover hover:text-accent"
                                >
                                  Open
                                </Link>
                              ) : null}

                              {item.source === "external" ? (
                                <>
                                  {isSafeHttpUrl(item.publishedUrl) ? (
                                    <a
                                      href={item.publishedUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      aria-label={`Open live post for ${item.title}`}
                                      className="inline-flex min-h-8 items-center gap-1 rounded-[6px] border border-border-subtle bg-canvas px-2.5 text-xs font-medium text-text-primary transition-colors duration-150 ease-out hover:border-border-hover hover:text-accent"
                                    >
                                      <span>View</span>
                                      <ExternalLink
                                        className="h-3 w-3"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                      />
                                    </a>
                                  ) : null}

                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => setLinkingItem(item)}
                                    className="min-h-8 px-2.5 text-xs"
                                  >
                                    <Link2
                                      className="h-3 w-3"
                                      strokeWidth={1.75}
                                      aria-hidden="true"
                                    />
                                    <span>Link</span>
                                  </Button>
                                </>
                              ) : null}
                            </div>
                          </td>
                        </tr>

                        {isExpanded ? (
                          <tr
                            id={breakdownId}
                            className="bg-canvas border-l-[3px] border-l-accent"
                          >
                            <td colSpan={7} className="px-6 py-4">
                              <div className="flex flex-col gap-2">
                                <div className="flex items-center justify-between">
                                  <p className="text-xs font-semibold text-text-secondary">
                                    Per-platform metrics breakdown
                                  </p>
                                  <span className="text-xs text-text-muted">
                                    Engagement = Likes + Comments + Shares
                                  </span>
                                </div>

                                <div className="overflow-x-auto rounded-[8px] border border-border-subtle bg-surface">
                                  <table className="w-full border-collapse text-left text-xs">
                                    <thead>
                                      <tr className="border-b border-border-subtle bg-elevated/60 text-text-secondary">
                                        <th className="px-3 py-2 font-semibold">
                                          Platform
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                          Status
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                          Timestamp
                                        </th>
                                        <th className="px-3 py-2 font-semibold text-right">
                                          Views
                                        </th>
                                        <th className="px-3 py-2 font-semibold text-right">
                                          Likes
                                        </th>
                                        <th className="px-3 py-2 font-semibold text-right">
                                          Comments
                                        </th>
                                        <th className="px-3 py-2 font-semibold text-right">
                                          Shares
                                        </th>
                                        <th className="px-3 py-2 font-semibold text-right">
                                          Engagement
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                          Source
                                        </th>
                                        <th className="px-3 py-2 font-semibold text-right">
                                          Links
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-subtle">
                                      {item.breakdown.map((entry) => {
                                        const meta =
                                          PLATFORM_META[entry.platform];
                                        const timeIso =
                                          entry.publishedAt ?? entry.scheduledAt;

                                        return (
                                          <tr
                                            key={entry.platformPostId}
                                            className="hover:bg-elevated/40"
                                          >
                                            <td className="px-3 py-2.5 whitespace-nowrap">
                                              <span className="inline-flex items-center gap-1.5 font-medium text-text-primary">
                                                <PlatformMark
                                                  platform={entry.platform}
                                                  size={14}
                                                />
                                                <span>{meta.name}</span>
                                              </span>
                                            </td>
                                            <td className="px-3 py-2.5 whitespace-nowrap">
                                              <div className="inline-flex items-center gap-1.5">
                                                <PlatformBadge
                                                  platform={entry.platform}
                                                  status={entry.status}
                                                />
                                                {formatVisibilityLabel(
                                                  entry.visibility
                                                ) ? (
                                                  <Badge variant="neutral">
                                                    {formatVisibilityLabel(
                                                      entry.visibility
                                                    )}
                                                  </Badge>
                                                ) : null}
                                              </div>
                                            </td>
                                            <td className="px-3 py-2.5 font-mono tabular-nums text-text-secondary whitespace-nowrap">
                                              {formatDateTime(timeIso, isClient)}
                                            </td>
                                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-text-primary">
                                              {formatMetric(entry.metrics.views)}
                                            </td>
                                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-text-primary">
                                              {formatMetric(entry.metrics.likes)}
                                            </td>
                                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-text-primary">
                                              {formatMetric(
                                                entry.metrics.comments
                                              )}
                                            </td>
                                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-text-primary">
                                              {formatMetric(entry.metrics.shares)}
                                            </td>
                                            <td className="px-3 py-2.5 text-right font-mono tabular-nums font-medium text-text-primary">
                                              {formatMetric(
                                                entry.metrics.engagement
                                              )}
                                            </td>
                                            <td className="px-3 py-2.5 whitespace-nowrap">
                                              <span className="rounded-[6px] border border-border-subtle bg-canvas px-1.5 py-0.5 text-[11px] font-medium capitalize text-text-secondary">
                                                {entry.metricsSource}
                                              </span>
                                            </td>
                                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                              <div className="inline-flex items-center gap-2">
                                                {isSafeHttpUrl(
                                                  entry.publishedUrl
                                                ) ? (
                                                  <a
                                                    href={entry.publishedUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
                                                  >
                                                    <span>Live</span>
                                                    <ExternalLink
                                                      className="h-3 w-3"
                                                      strokeWidth={1.75}
                                                      aria-hidden="true"
                                                    />
                                                  </a>
                                                ) : null}
                                                {item.contentItemId ? (
                                                  <Link
                                                    href={`/content/${item.contentItemId}?platform=${entry.platform}`}
                                                    className="font-medium text-text-secondary hover:text-text-primary"
                                                  >
                                                    Edit
                                                  </Link>
                                                ) : null}
                                              </div>
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Cards (< md) */}
          <div className="flex flex-col gap-3 md:hidden">
            {data.items.map((item) => {
              const isExpanded = item.expandable && expandedIds.has(item.id);

              return (
                <Card key={item.id} padding="md" className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-col gap-1">
                      {item.contentItemId ? (
                        <Link
                          href={`/content/${item.contentItemId}`}
                          className="text-sm font-semibold text-text-primary hover:text-accent break-words"
                        >
                          {item.title}
                        </Link>
                      ) : (
                        <span className="text-sm font-semibold text-text-primary break-words">
                          {item.title}
                        </span>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={STATUS_BADGE_VARIANT[item.status]}>
                          {STATUS_LABELS[item.status]}
                        </Badge>
                        {item.source === "app" ? (
                          <Badge variant="neutral">App-managed</Badge>
                        ) : (
                          <Badge variant="neutral">
                            {item.originRemark ?? "Posted via native app"}
                          </Badge>
                        )}
                        {formatVisibilityLabel(item.visibility) ? (
                          <Badge variant="neutral">
                            {formatVisibilityLabel(item.visibility)}
                          </Badge>
                        ) : null}
                      </div>
                    </div>

                    {item.expandable ? (
                      <button
                        type="button"
                        onClick={() => toggleExpand(item.id)}
                        aria-expanded={isExpanded}
                        aria-label={
                          isExpanded
                            ? `Collapse breakdown for ${item.title}`
                            : `Expand breakdown for ${item.title}`
                        }
                        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[8px] border border-border-control bg-elevated text-text-primary"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4" strokeWidth={1.75} />
                        ) : (
                          <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
                        )}
                      </button>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-[8px] border border-border-subtle bg-canvas p-2.5 text-xs">
                    <div>
                      <p className="text-text-muted">Views</p>
                      <p className="font-mono tabular-nums font-semibold text-text-primary">
                        {formatMetric(item.metrics.views)}
                      </p>
                    </div>
                    <div>
                      <p className="text-text-muted">Engagement</p>
                      <p className="font-mono tabular-nums font-semibold text-text-primary">
                        {formatMetric(item.metrics.engagement)}
                      </p>
                    </div>
                    <div>
                      <p className="text-text-muted">Comments</p>
                      <p className="font-mono tabular-nums font-semibold text-text-primary">
                        {formatMetric(item.metrics.comments)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
                    <span className="font-mono tabular-nums">
                      {formatDateTime(item.primaryTimestamp, isClient)}
                    </span>

                    <div className="flex items-center gap-2">
                      {item.source === "external" &&
                      isSafeHttpUrl(item.publishedUrl) ? (
                        <a
                          href={item.publishedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 items-center gap-1 rounded-[8px] border border-border-control bg-surface px-3 font-medium text-text-primary"
                        >
                          <span>View</span>
                          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </a>
                      ) : null}
                      {item.source === "external" ? (
                        <Button
                          variant="secondary"
                          size="md"
                          onClick={() => setLinkingItem(item)}
                        >
                          Link
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  {isExpanded ? (
                    <div className="flex flex-col gap-2 border-t border-border-subtle pt-3">
                      {item.breakdown.map((entry) => (
                        <div
                          key={entry.platformPostId}
                          className="flex flex-col gap-1.5 rounded-[8px] border border-border-subtle bg-canvas p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <PlatformBadge
                              platform={entry.platform}
                              status={entry.status}
                            />
                            {isSafeHttpUrl(entry.publishedUrl) ? (
                              <a
                                href={entry.publishedUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-accent"
                              >
                                <span>Live</span>
                                <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                              </a>
                            ) : null}
                          </div>
                          <div className="grid grid-cols-4 gap-2 pt-1 font-mono tabular-nums">
                            <div>
                              <span className="block font-sans text-[11px] text-text-muted">
                                Views
                              </span>
                              <span>{formatMetric(entry.metrics.views)}</span>
                            </div>
                            <div>
                              <span className="block font-sans text-[11px] text-text-muted">
                                Likes
                              </span>
                              <span>{formatMetric(entry.metrics.likes)}</span>
                            </div>
                            <div>
                              <span className="block font-sans text-[11px] text-text-muted">
                                Comments
                              </span>
                              <span>{formatMetric(entry.metrics.comments)}</span>
                            </div>
                            <div>
                              <span className="block font-sans text-[11px] text-text-muted">
                                Shares
                              </span>
                              <span>{formatMetric(entry.metrics.shares)}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </Card>
              );
            })}
          </div>
        </div>
      ) : null}

      <LinkExternalModal
        open={linkingItem !== null}
        item={linkingItem}
        options={data.linkableContentItems}
        onClose={() => setLinkingItem(null)}
        onLinked={() =>
          void fetchContent({
            ...filtersRef.current,
            search: searchRef.current,
          })
        }
      />

      {activeSwitchPrompt ? (
        <AccountSwitchModal
          open
          platform={activeSwitchPrompt.platform}
          pendingSwitch={activeSwitchPrompt.pendingSwitch}
          onClose={() => setActiveSwitchPrompt(null)}
          onResolved={() =>
            void fetchContent({
              ...filtersRef.current,
              search: searchRef.current,
            })
          }
        />
      ) : null}
    </div>
  );
}
