"use client";

import {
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
  ExternalLink,
  Film,
  FolderOpen,
  SlidersHorizontal,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  PLATFORM_META,
  PlatformBadge,
  PlatformMark,
} from "@/components/layout/PlatformBadge";
import {
  EMPTY_LIBRARY_FILTERS,
  STAGE_LABELS,
  TableFilters,
  hasActiveLibraryFilters,
  type LibraryFilters,
} from "./TableFilters";
import {
  SOCIAL_PLATFORMS,
  type ContentItemWithPlatforms,
  type ContentStage,
  type PlatformPost,
  type SocialPlatform,
} from "@/types/content";

const PLATFORM_ORDER = new Map<SocialPlatform, number>(
  SOCIAL_PLATFORMS.map((platform, index) => [platform, index])
);

const NUMBER_FORMATTER = new Intl.NumberFormat("en-US");

const STAGE_BADGE_CLASSES: Record<ContentStage, string> = {
  idea: "bg-elevated text-text-secondary border-border-subtle",
  scripting: "bg-elevated text-text-primary border-border-subtle",
  filming:
    "bg-status-processing-bg text-status-processing-fg border-status-processing-border",
  editing: "bg-elevated text-text-primary border-border-hover",
  ready:
    "bg-status-scheduled-bg text-status-scheduled-fg border-status-scheduled-border",
  posted:
    "bg-status-published-bg text-status-published-fg border-status-published-border",
};

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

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

function normalizeItems(items: ContentItemWithPlatforms[]): ContentItemWithPlatforms[] {
  return items.map((item) => ({
    ...item,
    tags: Array.isArray(item.tags) ? item.tags : [],
    platform_posts: sortPlatformPosts(item.platform_posts),
  }));
}

function collectUniqueTags(
  items: ContentItemWithPlatforms[],
  existing: string[] = []
): string[] {
  const tagSet = new Set<string>(existing);
  for (const item of items) {
    if (!Array.isArray(item.tags)) {
      continue;
    }
    for (const rawTag of item.tags) {
      const trimmed = rawTag.trim();
      if (trimmed) {
        tagSet.add(trimmed);
      }
    }
  }
  return Array.from(tagSet).sort((a, b) => a.localeCompare(b));
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatDuration(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) {
    return null;
  }
  const rounded = Math.round(seconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${pad2(mins)}:${pad2(secs)}`;
}

function formatDateTime(iso: string | null, useLocalTimezone: boolean): string | null {
  if (!iso) {
    return null;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  if (useLocalTimezone) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())} ${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}`;
}

function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

interface MetricSummary {
  hasAny: boolean;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
}

function summarizeMetrics(posts: PlatformPost[]): MetricSummary {
  let viewsSum = 0;
  let likesSum = 0;
  let commentsSum = 0;
  let sharesSum = 0;

  let hasViews = false;
  let hasLikes = false;
  let hasComments = false;
  let hasShares = false;

  for (const post of posts) {
    if (typeof post.views === "number") {
      viewsSum += post.views;
      hasViews = true;
    }
    if (typeof post.likes === "number") {
      likesSum += post.likes;
      hasLikes = true;
    }
    if (typeof post.comments === "number") {
      commentsSum += post.comments;
      hasComments = true;
    }
    if (typeof post.shares === "number") {
      sharesSum += post.shares;
      hasShares = true;
    }
  }

  return {
    hasAny: hasViews || hasLikes || hasComments || hasShares,
    views: hasViews ? viewsSum : null,
    likes: hasLikes ? likesSum : null,
    comments: hasComments ? commentsSum : null,
    shares: hasShares ? sharesSum : null,
  };
}

function formatMetricValue(value: number | null): string {
  if (value === null) {
    return "-";
  }
  return NUMBER_FORMATTER.format(value);
}

function getVisiblePosts(
  item: ContentItemWithPlatforms,
  platformFilter: SocialPlatform | ""
): PlatformPost[] {
  const sorted = sortPlatformPosts(item.platform_posts);
  if (!platformFilter) {
    return sorted;
  }
  return sorted.filter((post) => post.platform === platformFilter);
}

function buildContentQueryUrl(filters: LibraryFilters): string {
  const params = new URLSearchParams();
  const trimmedSearch = filters.search.trim();
  const trimmedTag = filters.tag.trim();

  if (filters.stage) {
    params.set("stage", filters.stage);
  }
  if (filters.platform) {
    params.set("platform", filters.platform);
  }
  if (filters.status) {
    params.set("status", filters.status);
  }
  if (trimmedTag) {
    params.set("tag", trimmedTag);
  }
  if (trimmedSearch) {
    params.set("search", trimmedSearch);
  }

  const query = params.toString();
  return query ? `/api/content?${query}` : "/api/content";
}

function StageBadge({ stage }: { stage: ContentStage }) {
  return (
    <Badge className={STAGE_BADGE_CLASSES[stage]}>{STAGE_LABELS[stage]}</Badge>
  );
}

function MetricsReadout({ summary }: { summary: MetricSummary }) {
  if (!summary.hasAny) {
    return <span className="font-mono text-xs text-text-muted">-</span>;
  }

  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 min-w-[164px]">
      <div className="flex items-baseline justify-between gap-2">
        <dt className="text-[11px] font-medium text-text-muted">Views</dt>
        <dd className="font-mono tabular-nums text-xs text-text-primary">
          {formatMetricValue(summary.views)}
        </dd>
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <dt className="text-[11px] font-medium text-text-muted">Likes</dt>
        <dd className="font-mono tabular-nums text-xs text-text-primary">
          {formatMetricValue(summary.likes)}
        </dd>
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <dt className="text-[11px] font-medium text-text-muted">Comments</dt>
        <dd className="font-mono tabular-nums text-xs text-text-primary">
          {formatMetricValue(summary.comments)}
        </dd>
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <dt className="text-[11px] font-medium text-text-muted">Shares</dt>
        <dd className="font-mono tabular-nums text-xs text-text-primary">
          {formatMetricValue(summary.shares)}
        </dd>
      </div>
    </dl>
  );
}

export interface ContentTableProps {
  initialItems: ContentItemWithPlatforms[];
  initialError?: string | null;
}

export function ContentTable({
  initialItems,
  initialError = null,
}: ContentTableProps) {
  const isClient = useIsClient();
  const normalizedInitial = useMemo(
    () => normalizeItems(initialItems),
    [initialItems]
  );

  const [items, setItems] = useState<ContentItemWithPlatforms[]>(normalizedInitial);
  const [knownTags, setKnownTags] = useState<string[]>(() =>
    collectUniqueTags(normalizedInitial)
  );
  const [filters, setFilters] = useState<LibraryFilters>(EMPTY_LIBRARY_FILTERS);
  const [searchInput, setSearchInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);

  const filtersRef = useRef<LibraryFilters>(EMPTY_LIBRARY_FILTERS);
  const searchInputRef = useRef<string>("");
  const abortControllerRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const timezoneLabel = useMemo(() => {
    if (!isClient) {
      return "UTC";
    }
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "Local";
    } catch {
      return "Local";
    }
  }, [isClient]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const fetchItems = useCallback(async (nextFilters: LibraryFilters) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const url = buildContentQueryUrl(nextFilters);
      const response = await fetch(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "no-store",
      });

      if (!response.ok) {
        let detail = `Request failed with status ${response.status}.`;
        try {
          const payload = (await response.json()) as { error?: unknown };
          if (typeof payload.error === "string" && payload.error.trim()) {
            detail = payload.error;
          }
        } catch {
          // Keep status message fallback when body is not JSON.
        }
        throw new Error(detail);
      }

      const payload = (await response.json()) as {
        items?: ContentItemWithPlatforms[];
      };
      const nextItems = normalizeItems(
        Array.isArray(payload.items) ? payload.items : []
      );

      if (abortControllerRef.current === controller) {
        setItems(nextItems);
        setKnownTags((previous) => collectUniqueTags(nextItems, previous));
        setIsLoading(false);
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return;
      }
      if (abortControllerRef.current === controller) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Unable to load content items right now."
        );
        setIsLoading(false);
      }
    }
  }, []);

  const handleSearchInputChange = useCallback(
    (value: string) => {
      setSearchInput(value);
      searchInputRef.current = value;

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      debounceTimerRef.current = setTimeout(() => {
        const nextFilters: LibraryFilters = {
          ...filtersRef.current,
          search: value,
        };
        filtersRef.current = nextFilters;
        setFilters(nextFilters);
        void fetchItems(nextFilters);
      }, 250);
    },
    [fetchItems]
  );

  const handleFilterChange = useCallback(
    <K extends keyof Omit<LibraryFilters, "search">>(
      key: K,
      value: LibraryFilters[K]
    ) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      const nextFilters: LibraryFilters = {
        ...filtersRef.current,
        search: searchInputRef.current,
        [key]: value,
      };
      filtersRef.current = nextFilters;
      setFilters(nextFilters);
      void fetchItems(nextFilters);
    },
    [fetchItems]
  );

  const handleTagChipClick = useCallback(
    (tag: string) => {
      const nextTag = filtersRef.current.tag === tag ? "" : tag;
      handleFilterChange("tag", nextTag);
    },
    [handleFilterChange]
  );

  const handleClearFilters = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    searchInputRef.current = "";
    filtersRef.current = EMPTY_LIBRARY_FILTERS;
    setSearchInput("");
    setFilters(EMPTY_LIBRARY_FILTERS);
    void fetchItems(EMPTY_LIBRARY_FILTERS);
  }, [fetchItems]);

  const handleRefresh = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const currentFilters: LibraryFilters = {
      ...filtersRef.current,
      search: searchInputRef.current,
    };
    filtersRef.current = currentFilters;
    setFilters(currentFilters);
    void fetchItems(currentFilters);
  }, [fetchItems]);

  const filtersActive = hasActiveLibraryFilters(filters);

  return (
    <div className="flex flex-col gap-4">
      <TableFilters
        filters={filters}
        searchInput={searchInput}
        availableTags={knownTags}
        itemCount={items.length}
        isLoading={isLoading}
        timezoneLabel={timezoneLabel}
        onSearchInputChange={handleSearchInputChange}
        onFilterChange={handleFilterChange}
        onClearFilters={handleClearFilters}
        onRefresh={handleRefresh}
      />

      {errorMessage ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-[8px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg px-4 py-3 text-status-failed-fg sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-status-failed-icon"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium leading-[1.4]">
                Could not load library items
              </p>
              <p className="mt-0.5 text-xs leading-[1.5] text-status-failed-fg/90 break-words">
                {errorMessage}
              </p>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleRefresh}
            className="shrink-0 self-start sm:self-center"
          >
            Retry
          </Button>
        </div>
      ) : null}

      {items.length === 0 && !errorMessage ? (
        <Card surface="panel" padding="lg" className="py-12">
          <div className="mx-auto flex max-w-md flex-col items-center text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-border-subtle bg-elevated text-text-secondary">
              {filtersActive ? (
                <SlidersHorizontal
                  className="h-5 w-5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              ) : (
                <FolderOpen
                  className="h-5 w-5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              )}
            </div>

            <h2 className="mt-4 text-[16px] font-semibold leading-[1.35] text-text-primary">
              {filtersActive
                ? "No content matches your current filters"
                : "No short-form content in your library yet"}
            </h2>
            <p className="mt-1.5 text-sm leading-[1.6] text-text-secondary">
              {filtersActive
                ? "Adjust the search query, stage, platform, publish status, or tag selection, or reset all filters to view your full library."
                : "Start a new short-form piece on the Production Board to track scripts, R2 video uploads, per-platform schedules, and live metrics."}
            </p>

            <div className="mt-5">
              {filtersActive ? (
                <Button variant="secondary" size="md" onClick={handleClearFilters}>
                  Clear filters
                </Button>
              ) : (
                <Link
                  href="/board"
                  className="inline-flex min-h-11 lg:min-h-10 items-center justify-center rounded-[8px] bg-accent px-4 text-sm font-semibold text-accent-ink transition-colors duration-150 ease-out hover:bg-accent-hover active:scale-[0.99]"
                >
                  Create content on Board
                </Link>
              )}
            </div>
          </div>
        </Card>
      ) : null}

      {items.length > 0 ? (
        <div
          aria-busy={isLoading || undefined}
          className={[
            "transition-opacity duration-150 ease-out",
            isLoading ? "opacity-60" : "opacity-100",
          ].join(" ")}
        >
          {/* Desktop Table (>= md) */}
          <Card
            surface="panel"
            padding="none"
            className="hidden md:block overflow-hidden"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-border-subtle bg-surface">
                    <th
                      scope="col"
                      className="px-4 py-3 text-xs font-semibold leading-[1.3] text-text-secondary whitespace-nowrap"
                    >
                      Content
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-xs font-semibold leading-[1.3] text-text-secondary whitespace-nowrap"
                    >
                      Stage
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-xs font-semibold leading-[1.3] text-text-secondary whitespace-nowrap"
                    >
                      Platforms &amp; Schedule
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-xs font-semibold leading-[1.3] text-text-secondary whitespace-nowrap"
                    >
                      Live URLs
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-xs font-semibold leading-[1.3] text-text-secondary whitespace-nowrap"
                    >
                      Manual Metrics
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {items.map((item) => {
                    const visiblePosts = getVisiblePosts(item, filters.platform);
                    const livePosts = visiblePosts.filter((post) =>
                      isSafeHttpUrl(post.published_url)
                    );
                    const metrics = summarizeMetrics(visiblePosts);
                    const duration = formatDuration(item.video_duration_sec);

                    return (
                      <tr
                        key={item.id}
                        className="align-top transition-colors duration-150 ease-out hover:bg-elevated"
                      >
                        <td className="px-4 py-3.5 max-w-[280px]">
                          <div className="flex flex-col gap-1.5 min-w-0">
                            <Link
                              href={`/content/${item.id}`}
                              className="text-sm font-semibold leading-[1.4] text-text-primary hover:text-accent transition-colors duration-150 ease-out break-words"
                            >
                              {item.title}
                            </Link>

                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              {item.video_key ? (
                                <span className="inline-flex items-center gap-1 text-status-published-fg">
                                  <Film
                                    className="h-3.5 w-3.5 shrink-0 text-status-published-icon"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                  <span>Video</span>
                                  {duration ? (
                                    <span className="font-mono tabular-nums text-text-muted">
                                      ({duration})
                                    </span>
                                  ) : null}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-text-muted">
                                  <Film
                                    className="h-3.5 w-3.5 shrink-0"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                  <span>No video</span>
                                </span>
                              )}
                            </div>

                            {item.tags.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                {item.tags.slice(0, 4).map((tag) => {
                                  const isSelectedTag = filters.tag === tag;
                                  return (
                                    <button
                                      key={tag}
                                      type="button"
                                      onClick={() => handleTagChipClick(tag)}
                                      aria-pressed={isSelectedTag}
                                      className={[
                                        "rounded-[6px] border px-1.5 py-0.5 text-[11px] font-medium leading-[1.3] transition-colors duration-150 ease-out",
                                        isSelectedTag
                                          ? "border-accent bg-accent/15 text-accent"
                                          : "border-border-subtle bg-canvas text-text-secondary hover:border-border-hover hover:text-text-primary",
                                      ].join(" ")}
                                    >
                                      #{tag}
                                    </button>
                                  );
                                })}
                                {item.tags.length > 4 ? (
                                  <span className="font-mono text-[11px] text-text-muted">
                                    +{item.tags.length - 4}
                                  </span>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <StageBadge stage={item.stage} />
                        </td>

                        <td className="px-4 py-3.5">
                          {visiblePosts.length > 0 ? (
                            <ul className="flex flex-col gap-1.5">
                              {visiblePosts.map((post) => {
                                const timestampIso =
                                  post.published_at ?? post.scheduled_at;
                                const formattedTime = formatDateTime(
                                  timestampIso,
                                  isClient
                                );
                                const timePrefix = post.published_at
                                  ? "Pub"
                                  : post.scheduled_at
                                    ? "Sch"
                                    : null;

                                return (
                                  <li
                                    key={post.id}
                                    className="flex flex-wrap items-center gap-2"
                                  >
                                    <Link
                                      href={`/content/${item.id}?platform=${post.platform}`}
                                      aria-label={`Edit ${PLATFORM_META[post.platform].name} settings for ${item.title}`}
                                      className="inline-flex rounded-[6px] transition-opacity duration-150 ease-out hover:opacity-90"
                                    >
                                      <PlatformBadge
                                        platform={post.platform}
                                        status={post.status}
                                        className={
                                          !post.enabled && post.status === "draft"
                                            ? "opacity-75"
                                            : ""
                                        }
                                      />
                                    </Link>
                                    {formattedTime && timePrefix ? (
                                      <span
                                        className="font-mono tabular-nums text-xs text-text-muted whitespace-nowrap"
                                        title={timestampIso ?? undefined}
                                      >
                                        {timePrefix} {formattedTime}
                                      </span>
                                    ) : (
                                      <span className="font-mono text-xs text-text-muted">
                                        -
                                      </span>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          ) : (
                            <span className="font-mono text-xs text-text-muted">
                              -
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3.5">
                          {livePosts.length > 0 ? (
                            <ul className="flex flex-col gap-1.5">
                              {livePosts.map((post) => {
                                const meta = PLATFORM_META[post.platform];
                                return (
                                  <li key={post.id}>
                                    <a
                                      href={post.published_url ?? undefined}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      aria-label={`Open live ${meta.name} post for ${item.title}`}
                                      className="inline-flex items-center gap-1.5 rounded-[6px] border border-border-subtle bg-canvas px-2 py-1 text-xs font-medium text-text-primary transition-colors duration-150 ease-out hover:border-border-hover hover:text-accent whitespace-nowrap"
                                    >
                                      <PlatformMark
                                        platform={post.platform}
                                        size={13}
                                      />
                                      <span>{meta.shortLabel}</span>
                                      <ExternalLink
                                        className="h-3 w-3 shrink-0 text-text-secondary"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                      />
                                    </a>
                                  </li>
                                );
                              })}
                            </ul>
                          ) : (
                            <span className="font-mono text-xs text-text-muted">
                              -
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3.5">
                          <MetricsReadout summary={metrics} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Card Stack (< md) */}
          <div className="flex flex-col gap-3 md:hidden">
            {items.map((item) => {
              const visiblePosts = getVisiblePosts(item, filters.platform);
              const livePosts = visiblePosts.filter((post) =>
                isSafeHttpUrl(post.published_url)
              );
              const metrics = summarizeMetrics(visiblePosts);
              const duration = formatDuration(item.video_duration_sec);

              return (
                <Card
                  key={item.id}
                  surface="card"
                  padding="md"
                  className="flex flex-col gap-3.5 min-w-0"
                >
                  <div className="flex items-start justify-between gap-3 min-w-0">
                    <Link
                      href={`/content/${item.id}`}
                      className="min-w-0 flex-1 text-[15px] font-semibold leading-[1.4] text-text-primary hover:text-accent transition-colors duration-150 ease-out break-words"
                    >
                      {item.title}
                    </Link>
                    <StageBadge stage={item.stage} />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {item.video_key ? (
                      <span className="inline-flex items-center gap-1 text-status-published-fg">
                        <Film
                          className="h-3.5 w-3.5 shrink-0 text-status-published-icon"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>Video</span>
                        {duration ? (
                          <span className="font-mono tabular-nums text-text-muted">
                            ({duration})
                          </span>
                        ) : null}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-text-muted">
                        <Film
                          className="h-3.5 w-3.5 shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>No video</span>
                      </span>
                    )}

                    {item.tags.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.tags.slice(0, 4).map((tag) => {
                          const isSelectedTag = filters.tag === tag;
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => handleTagChipClick(tag)}
                              aria-pressed={isSelectedTag}
                              className={[
                                "min-h-8 rounded-[6px] border px-2 py-1 text-xs font-medium leading-[1.3] transition-colors duration-150 ease-out",
                                isSelectedTag
                                  ? "border-accent bg-accent/15 text-accent"
                                  : "border-border-subtle bg-canvas text-text-secondary hover:border-border-hover hover:text-text-primary",
                              ].join(" ")}
                            >
                              #{tag}
                            </button>
                          );
                        })}
                        {item.tags.length > 4 ? (
                          <span className="font-mono text-xs text-text-muted">
                            +{item.tags.length - 4}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-2 border-t border-border-subtle pt-3">
                    <span className="text-xs font-medium text-text-secondary">
                      Platforms &amp; Schedule
                    </span>
                    {visiblePosts.length > 0 ? (
                      <ul className="flex flex-col gap-2">
                        {visiblePosts.map((post) => {
                          const timestampIso =
                            post.published_at ?? post.scheduled_at;
                          const formattedTime = formatDateTime(
                            timestampIso,
                            isClient
                          );
                          const timePrefix = post.published_at
                            ? "Pub"
                            : post.scheduled_at
                              ? "Sch"
                              : null;

                          return (
                            <li
                              key={post.id}
                              className="flex flex-wrap items-center justify-between gap-2"
                            >
                              <Link
                                href={`/content/${item.id}?platform=${post.platform}`}
                                aria-label={`Edit ${PLATFORM_META[post.platform].name} settings for ${item.title}`}
                                className="inline-flex min-h-11 items-center"
                              >
                                <PlatformBadge
                                  platform={post.platform}
                                  status={post.status}
                                  className={
                                    !post.enabled && post.status === "draft"
                                      ? "opacity-75"
                                      : ""
                                  }
                                />
                              </Link>
                              {formattedTime && timePrefix ? (
                                <span
                                  className="font-mono tabular-nums text-xs text-text-muted"
                                  title={timestampIso ?? undefined}
                                >
                                  {timePrefix} {formattedTime}
                                </span>
                              ) : (
                                <span className="font-mono text-xs text-text-muted">
                                  -
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <span className="font-mono text-xs text-text-muted">-</span>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 border-t border-border-subtle pt-3">
                    <span className="text-xs font-medium text-text-secondary">
                      Live URLs
                    </span>
                    {livePosts.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {livePosts.map((post) => {
                          const meta = PLATFORM_META[post.platform];
                          return (
                            <a
                              key={post.id}
                              href={post.published_url ?? undefined}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open live ${meta.name} post for ${item.title}`}
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-border-control bg-canvas px-3 py-2 text-xs font-medium text-text-primary transition-colors duration-150 ease-out hover:border-border-hover hover:text-accent"
                            >
                              <PlatformMark platform={post.platform} size={14} />
                              <span>{meta.shortLabel}</span>
                              <ExternalLink
                                className="h-3.5 w-3.5 shrink-0 text-text-secondary"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            </a>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="font-mono text-xs text-text-muted">-</span>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 border-t border-border-subtle pt-3">
                    <span className="text-xs font-medium text-text-secondary">
                      Manual Metrics
                    </span>
                    <MetricsReadout summary={metrics} />
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
