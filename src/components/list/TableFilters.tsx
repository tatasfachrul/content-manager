"use client";

import { RefreshCw, X } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { PLATFORM_META } from "@/components/layout/PlatformBadge";
import {
  CONTENT_STAGES,
  PUBLISH_STATUSES,
  SOCIAL_PLATFORMS,
  type ContentStage,
  type PublishStatus,
  type SocialPlatform,
} from "@/types/content";

export interface LibraryFilters {
  search: string;
  stage: ContentStage | "";
  platform: SocialPlatform | "";
  status: PublishStatus | "";
  tag: string;
}

export const EMPTY_LIBRARY_FILTERS: LibraryFilters = {
  search: "",
  stage: "",
  platform: "",
  status: "",
  tag: "",
};

export const STAGE_LABELS: Record<ContentStage, string> = {
  idea: "Idea",
  scripting: "Scripting",
  filming: "Filming",
  editing: "Editing",
  ready: "Ready",
  posted: "Posted",
};

const PUBLISH_STATUS_LABELS: Record<PublishStatus, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  queued: "Queued",
  processing: "Processing",
  published: "Published",
  failed: "Failed",
};

export function hasActiveLibraryFilters(filters: LibraryFilters): boolean {
  return Boolean(
    filters.search.trim() ||
      filters.stage ||
      filters.platform ||
      filters.status ||
      filters.tag
  );
}

export interface TableFiltersProps {
  filters: LibraryFilters;
  searchInput: string;
  availableTags: string[];
  itemCount: number;
  isLoading: boolean;
  timezoneLabel: string;
  onSearchInputChange: (value: string) => void;
  onFilterChange: <K extends keyof Omit<LibraryFilters, "search">>(
    key: K,
    value: LibraryFilters[K]
  ) => void;
  onClearFilters: () => void;
  onRefresh: () => void;
}

export function TableFilters({
  filters,
  searchInput,
  availableTags,
  itemCount,
  isLoading,
  timezoneLabel,
  onSearchInputChange,
  onFilterChange,
  onClearFilters,
  onRefresh,
}: TableFiltersProps) {
  const hasActiveFilters =
    hasActiveLibraryFilters(filters) || searchInput.trim().length > 0;

  const tagOptions =
    filters.tag && !availableTags.includes(filters.tag)
      ? [filters.tag, ...availableTags]
      : availableTags;

  return (
    <Card surface="panel" padding="md" className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="sm:col-span-2 lg:col-span-2">
          <Input
            label="Search"
            type="search"
            value={searchInput}
            onChange={(event) => onSearchInputChange(event.target.value)}
            placeholder="Search title, hook, or tag..."
            autoComplete="off"
          />
        </div>

        <Select
          label="Stage"
          value={filters.stage}
          onChange={(event) =>
            onFilterChange("stage", event.target.value as ContentStage | "")
          }
        >
          <option value="">All stages</option>
          {CONTENT_STAGES.map((stage) => (
            <option key={stage} value={stage}>
              {STAGE_LABELS[stage]}
            </option>
          ))}
        </Select>

        <Select
          label="Platform"
          value={filters.platform}
          onChange={(event) =>
            onFilterChange(
              "platform",
              event.target.value as SocialPlatform | ""
            )
          }
        >
          <option value="">All platforms</option>
          {SOCIAL_PLATFORMS.map((platform) => (
            <option key={platform} value={platform}>
              {PLATFORM_META[platform].name}
            </option>
          ))}
        </Select>

        <Select
          label="Publish status"
          value={filters.status}
          onChange={(event) =>
            onFilterChange("status", event.target.value as PublishStatus | "")
          }
        >
          <option value="">All statuses</option>
          {PUBLISH_STATUSES.map((status) => (
            <option key={status} value={status}>
              {PUBLISH_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>

        <Select
          label="Tag"
          value={filters.tag}
          onChange={(event) => onFilterChange("tag", event.target.value)}
        >
          <option value="">All tags</option>
          {tagOptions.map((tag) => (
            <option key={tag} value={tag}>
              #{tag}
            </option>
          ))}
        </Select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3">
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary"
          aria-live="polite"
        >
          <span className="font-mono tabular-nums text-text-primary">
            {itemCount} {itemCount === 1 ? "item" : "items"}
          </span>
          {hasActiveFilters ? (
            <span className="text-text-muted">Filtered view</span>
          ) : null}
          {isLoading ? (
            <span className="font-mono text-status-processing-fg">
              Updating...
            </span>
          ) : null}
          <span className="font-mono text-text-muted">
            Times: {timezoneLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onClearFilters}
            disabled={!hasActiveFilters}
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Clear filters
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={onRefresh}
            loading={isLoading}
          >
            <RefreshCw
              className="h-3.5 w-3.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            {isLoading ? "Refreshing..." : "Refresh"}
          </Button>
        </div>
      </div>
    </Card>
  );
}
