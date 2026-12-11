"use client";

import type { DragEvent } from "react";
import { Plus } from "lucide-react";
import type { ContentItemWithPlatforms, ContentStage } from "@/types/content";
import { ContentCard } from "@/components/board/ContentCard";

export interface KanbanColumnProps {
  stage: ContentStage;
  label: string;
  description: string;
  items: ContentItemWithPlatforms[];
  isDropTarget: boolean;
  draggingItemId: string | null;
  updatingIds: ReadonlySet<string>;
  onAddContent: (stage: ContentStage) => void;
  onCardDragStart: (event: DragEvent<HTMLElement>, itemId: string) => void;
  onCardDragEnd: () => void;
  onColumnDragOver: (event: DragEvent<HTMLElement>, stage: ContentStage) => void;
  onColumnDragLeave: (event: DragEvent<HTMLElement>, stage: ContentStage) => void;
  onColumnDrop: (event: DragEvent<HTMLElement>, stage: ContentStage) => void;
  onStageChange: (itemId: string, nextStage: ContentStage) => void;
}

export function KanbanColumn({
  stage,
  label,
  description,
  items,
  isDropTarget,
  draggingItemId,
  updatingIds,
  onAddContent,
  onCardDragStart,
  onCardDragEnd,
  onColumnDragOver,
  onColumnDragLeave,
  onColumnDrop,
  onStageChange,
}: KanbanColumnProps) {
  return (
    <section
      aria-label={`${label} stage column`}
      onDragOver={(event) => onColumnDragOver(event, stage)}
      onDragLeave={(event) => onColumnDragLeave(event, stage)}
      onDrop={(event) => onColumnDrop(event, stage)}
      className={[
        "flex w-[288px] min-w-[272px] shrink-0 snap-start flex-col rounded-[12px] border bg-surface transition-colors duration-150 ease-out",
        isDropTarget
          ? "border-accent bg-accent-soft"
          : "border-border-subtle",
      ].join(" ")}
    >
      <header className="sticky top-0 z-10 flex items-start justify-between gap-2 rounded-t-[12px] border-b border-border-subtle bg-surface px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-[16px] font-semibold leading-[1.35] text-text-primary">
              {label}
            </h2>
            <span
              aria-label={`${items.length} ${items.length === 1 ? "item" : "items"} in ${label}`}
              className="inline-flex min-w-6 items-center justify-center rounded-[6px] border border-border-subtle bg-elevated px-1.5 py-0.5 font-mono text-xs font-medium leading-[1.2] text-text-secondary"
            >
              {items.length}
            </span>
          </div>
          <p className="mt-0.5 text-xs leading-[1.4] text-text-muted">
            {description}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onAddContent(stage)}
          aria-label={`Add content to ${label}`}
          title={`Add content to ${label}`}
          className="inline-flex min-h-11 min-w-11 lg:min-h-8 lg:min-w-8 shrink-0 items-center justify-center rounded-[8px] border border-border-control bg-elevated text-text-secondary transition-colors duration-150 ease-out hover:border-border-control-hover hover:bg-elevated-hover hover:text-text-primary active:scale-[0.99]"
        >
          <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </header>

      <div className="flex min-h-[220px] flex-1 flex-col gap-3 p-3">
        {items.length > 0 ? (
          items.map((item) => (
            <ContentCard
              key={item.id}
              item={item}
              isDragging={draggingItemId === item.id}
              isUpdating={updatingIds.has(item.id)}
              onDragStart={onCardDragStart}
              onDragEnd={onCardDragEnd}
              onStageChange={onStageChange}
            />
          ))
        ) : (
          <div
            className={[
              "flex flex-1 flex-col items-center justify-center gap-2 rounded-[10px] border border-dashed px-4 py-8 text-center transition-colors duration-150 ease-out",
              isDropTarget
                ? "border-accent text-text-primary"
                : "border-border-subtle text-text-muted",
            ].join(" ")}
          >
            <p className="text-xs leading-[1.5]">
              {isDropTarget
                ? `Drop card to move to ${label}`
                : `No videos in ${label} yet.`}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
