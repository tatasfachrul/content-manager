"use client";

import { RotateCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PLATFORM_META } from "@/components/layout/PlatformBadge";
import {
  SOCIAL_PLATFORMS,
  type ChannelContentSort,
  type ChannelContentSource,
  type ChannelContentStatus,
  type SocialPlatform,
} from "@/types/content";

export interface ChannelHubFiltersState {
  search: string;
  source: "all" | ChannelContentSource;
  status: "all" | ChannelContentStatus;
  platform: "" | SocialPlatform;
  sort: ChannelContentSort;
}

export const EMPTY_CHANNEL_HUB_FILTERS: ChannelHubFiltersState = {
  search: "",
  source: "all",
  status: "all",
  platform: "",
  sort: "date_desc",
};

export function hasActiveChannelFilters(filters: ChannelHubFiltersState): boolean {
  return (
    filters.search.trim().length > 0 ||
    filters.source !== "all" ||
    filters.status !== "all" ||
    filters.platform !== "" ||
    filters.sort !== "date_desc"
  );
}

export interface ChannelContentFiltersProps {
  filters: ChannelHubFiltersState;
  searchInput: string;
  itemCount: number;
  isLoading: boolean;
  timezoneLabel: string;
  onSearchChange: (value: string) => void;
  onFilterChange: <K extends keyof Omit<ChannelHubFiltersState, "search">>(
    key: K,
    value: ChannelHubFiltersState[K]
  ) => void;
  onClearFilters: () => void;
}

const CONTROL_BASE_CLASSES =
  "w-full min-h-11 lg:min-h-10 rounded-[8px] border border-border-control bg-surface px-3 text-sm text-text-primary transition-colors duration-150 ease-out hover:border-border-control-hover focus:outline-none";

export function ChannelContentFilters({
  filters,
  searchInput,
  itemCount,
  isLoading,
  timezoneLabel,
  onSearchChange,
  onFilterChange,
  onClearFilters,
}: ChannelContentFiltersProps) {
  const filtersActive = hasActiveChannelFilters({
    ...filters,
    search: searchInput,
  });

  return (
    <Card surface="panel" padding="md" className="flex flex-col gap-3.5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label
            htmlFor="channel-hub-search"
            className="text-xs font-medium leading-[1.3] text-text-secondary"
          >
            Search title, caption, or tag
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              id="channel-hub-search"
              type="search"
              value={searchInput}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Filter by title, caption, tag, or remark..."
              className={`${CONTROL_BASE_CLASSES} pl-9 pr-3 placeholder:text-text-muted`}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="channel-hub-status"
            className="text-xs font-medium leading-[1.3] text-text-secondary"
          >
            Status
          </label>
          <select
            id="channel-hub-status"
            value={filters.status}
            onChange={(event) =>
              onFilterChange(
                "status",
                event.target.value as ChannelHubFiltersState["status"]
              )
            }
            className={CONTROL_BASE_CLASSES}
          >
            <option value="all">All statuses</option>
            <option value="published">Published</option>
            <option value="scheduled">Scheduled</option>
            <option value="processing">Processing</option>
            <option value="failed">Failed</option>
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="channel-hub-source"
            className="text-xs font-medium leading-[1.3] text-text-secondary"
          >
            Origin
          </label>
          <select
            id="channel-hub-source"
            value={filters.source}
            onChange={(event) =>
              onFilterChange(
                "source",
                event.target.value as ChannelHubFiltersState["source"]
              )
            }
            className={CONTROL_BASE_CLASSES}
          >
            <option value="all">All sources</option>
            <option value="app">App-managed</option>
            <option value="external">Native app only</option>
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="channel-hub-platform"
            className="text-xs font-medium leading-[1.3] text-text-secondary"
          >
            Channel
          </label>
          <select
            id="channel-hub-platform"
            value={filters.platform}
            onChange={(event) =>
              onFilterChange(
                "platform",
                event.target.value as ChannelHubFiltersState["platform"]
              )
            }
            className={CONTROL_BASE_CLASSES}
          >
            <option value="">All channels</option>
            {SOCIAL_PLATFORMS.map((platform) => (
              <option key={platform} value={platform}>
                {PLATFORM_META[platform].name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="channel-hub-sort"
            className="text-xs font-medium leading-[1.3] text-text-secondary"
          >
            Sort by
          </label>
          <select
            id="channel-hub-sort"
            value={filters.sort}
            onChange={(event) =>
              onFilterChange(
                "sort",
                event.target.value as ChannelHubFiltersState["sort"]
              )
            }
            className={CONTROL_BASE_CLASSES}
          >
            <option value="date_desc">Newest first</option>
            <option value="date_asc">Oldest first</option>
            <option value="views_desc">Most views</option>
            <option value="engagement_desc">Most engagement</option>
            <option value="comments_desc">Most comments</option>
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3 text-xs text-text-muted">
        <div className="flex flex-wrap items-center gap-3">
          <span>
            Showing{" "}
            <span className="font-mono tabular-nums font-medium text-text-primary">
              {itemCount}
            </span>{" "}
            {itemCount === 1 ? "item" : "items"}
          </span>
          <span aria-hidden="true">|</span>
          <span>
            Times in{" "}
            <span className="font-mono text-text-secondary">{timezoneLabel}</span>
          </span>
          {isLoading ? (
            <>
              <span aria-hidden="true">|</span>
              <span className="text-accent font-medium">Updating...</span>
            </>
          ) : null}
        </div>

        {filtersActive ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={onClearFilters}
            className="gap-1.5"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Reset filters</span>
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
