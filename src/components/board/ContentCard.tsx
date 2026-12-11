"use client";

import type { DragEvent } from "react";
import Link from "next/link";
import { Film, GripVertical, VideoOff } from "lucide-react";
import {
  CONTENT_STAGES,
  SOCIAL_PLATFORMS,
  type ContentItemWithPlatforms,
  type ContentStage,
  type PlatformPost,
} from "@/types/content";
import { PlatformBadge } from "@/components/layout/PlatformBadge";

const STAGE_LABELS: Record<ContentStage, string> = {
  idea: "Idea",
  scripting: "Scripting",
  filming: "Filming",
  editing: "Editing",
  ready: "Ready",
  posted: "Posted",
};

export interface ContentCardProps {
  item: ContentItemWithPlatforms;
  isDragging: boolean;
  isUpdating: boolean;
  onDragStart: (event: DragEvent<HTMLElement>, itemId: string) => void;
  onDragEnd: () => void;
  onStageChange: (itemId: string, nextStage: ContentStage) => void;
}

export function ContentCard({
  item,
  isDragging,
  isUpdating,
  onDragStart,
  onDragEnd,
  onStageChange,
}: ContentCardProps) {
  const hasVideo = Boolean(item.video_key);
  const visibleTags = item.tags.slice(0, 3);
  const overflowTagCount = Math.max(0, item.tags.length - visibleTags.length);

  const postByPlatform = new Map<string, PlatformPost>();
  for (const post of item.platform_posts) {
    postByPlatform.set(post.platform, post);
  }

  return (
    <article
      draggable={!isUpdating}
      onDragStart={(event) => onDragStart(event, item.id)}
      onDragEnd={onDragEnd}
      aria-busy={isUpdating || undefined}
      className={[
        "group flex flex-col gap-3 rounded-[10px] border bg-surface p-4 transition-colors duration-150 ease-out",
        isDragging
          ? "border-accent opacity-60"
          : "border-border-subtle hover:border-border-hover hover:bg-elevated",
        isUpdating ? "opacity-75" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 flex-1 text-[15px] font-semibold leading-[1.4] text-text-primary">
          <Link
            href={`/content/${item.id}`}
            draggable={false}
            className="block rounded-[4px] break-words transition-colors duration-150 ease-out hover:text-accent"
          >
            {item.title}
          </Link>
        </h3>
        <span
          aria-hidden="true"
          title="Drag to move stage"
          className="mt-0.5 inline-flex shrink-0 cursor-grab items-center justify-center rounded-[6px] p-1 text-text-muted transition-colors duration-150 ease-out group-hover:text-text-secondary active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4" strokeWidth={1.75} />
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {hasVideo ? (
          <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-status-published-border bg-status-published-bg px-2 py-0.5 text-xs font-medium leading-[1.3] text-status-published-fg">
            <Film
              className="h-3.5 w-3.5 shrink-0 text-status-published-icon"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>Video ready</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-border-subtle bg-canvas px-2 py-0.5 text-xs font-medium leading-[1.3] text-text-muted">
            <VideoOff
              className="h-3.5 w-3.5 shrink-0 text-text-muted"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>No video</span>
          </span>
        )}

        {visibleTags.map((tag) => (
          <span
            key={tag}
            className="max-w-[128px] truncate rounded-[6px] border border-border-subtle bg-elevated px-2 py-0.5 text-xs font-medium leading-[1.3] text-text-secondary"
            title={tag}
          >
            #{tag}
          </span>
        ))}

        {overflowTagCount > 0 ? (
          <span className="rounded-[6px] border border-border-subtle bg-canvas px-2 py-0.5 font-mono text-xs font-medium leading-[1.3] text-text-muted">
            +{overflowTagCount}
          </span>
        ) : null}
      </div>

      <div
        className="flex flex-wrap gap-1.5"
        aria-label="Platform publish statuses"
      >
        {SOCIAL_PLATFORMS.map((platform) => {
          const post = postByPlatform.get(platform);
          const isEnabled = post ? post.enabled : false;

          if (!isEnabled) {
            return (
              <PlatformBadge
                key={platform}
                platform={platform}
                className="border-border-subtle bg-canvas text-text-muted opacity-55"
              />
            );
          }

          return (
            <PlatformBadge
              key={platform}
              platform={platform}
              status={post?.status ?? "draft"}
            />
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border-subtle pt-2.5">
        <span className="text-xs font-medium text-text-muted">Stage</span>
        <select
          aria-label={`Move ${item.title} to stage`}
          value={item.stage}
          disabled={isUpdating}
          onChange={(event) => {
            const nextStage = event.target.value as ContentStage;
            if (nextStage !== item.stage) {
              onStageChange(item.id, nextStage);
            }
          }}
          className="min-h-11 lg:min-h-8 min-w-[124px] rounded-[8px] border border-border-control bg-surface px-2.5 py-1 text-xs font-medium text-text-primary transition-colors duration-150 ease-out hover:border-border-control-hover disabled:opacity-50"
        >
          {CONTENT_STAGES.map((stageOption) => (
            <option key={stageOption} value={stageOption}>
              {STAGE_LABELS[stageOption]}
            </option>
          ))}
        </select>
      </div>
    </article>
  );
}
