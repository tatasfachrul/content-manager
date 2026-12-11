"use client";

import { useMemo, useState, type DragEvent } from "react";
import { AlertCircle, Plus, X } from "lucide-react";
import {
  CONTENT_STAGES,
  SOCIAL_PLATFORMS,
  type ContentItemWithPlatforms,
  type ContentStage,
} from "@/types/content";
import { Button } from "@/components/ui/Button";
import { KanbanColumn } from "@/components/board/KanbanColumn";
import { NewContentModal } from "@/components/board/NewContentModal";

const STAGE_DETAILS: Record<
  ContentStage,
  { label: string; description: string }
> = {
  idea: {
    label: "Idea",
    description: "Unshaped concepts and hook notes.",
  },
  scripting: {
    label: "Scripting",
    description: "Spoken lines, pacing, and callouts.",
  },
  filming: {
    label: "Filming",
    description: "Vertical 9:16 footage queued to shoot.",
  },
  editing: {
    label: "Editing",
    description: "Cuts, captions, and sound mix in progress.",
  },
  ready: {
    label: "Ready",
    description: "Final clips uploaded and ready to schedule.",
  },
  posted: {
    label: "Posted",
    description: "Live across enabled channels.",
  },
};

const DRAG_MIME_TYPE = "application/x-content-item-id";

function sortPlatformPostsCanonical(
  item: ContentItemWithPlatforms,
): ContentItemWithPlatforms {
  const order = new Map<string, number>(
    SOCIAL_PLATFORMS.map((platform, index) => [platform, index]),
  );

  return {
    ...item,
    platform_posts: [...item.platform_posts].sort(
      (a, b) => (order.get(a.platform) ?? 99) - (order.get(b.platform) ?? 99),
    ),
  };
}

export interface KanbanBoardProps {
  initialItems: ContentItemWithPlatforms[];
}

export function KanbanBoard({ initialItems }: KanbanBoardProps) {
  const [items, setItems] = useState<ContentItemWithPlatforms[]>(initialItems);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalDefaultStage, setModalDefaultStage] =
    useState<ContentStage>("idea");
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  const [dropStage, setDropStage] = useState<ContentStage | null>(null);
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(() => new Set());
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const itemsByStage = useMemo(() => {
    const grouped: Record<ContentStage, ContentItemWithPlatforms[]> = {
      idea: [],
      scripting: [],
      filming: [],
      editing: [],
      ready: [],
      posted: [],
    };

    for (const item of items) {
      grouped[item.stage].push(item);
    }

    return grouped;
  }, [items]);

  const readyCount = itemsByStage.ready.length;
  const postedCount = itemsByStage.posted.length;
  const withVideoCount = useMemo(
    () => items.filter((item) => Boolean(item.video_key)).length,
    [items],
  );

  function openNewContentModal(stage: ContentStage = "idea") {
    setModalDefaultStage(stage);
    setModalOpen(true);
  }

  function handleCreated(createdItem: ContentItemWithPlatforms) {
    const normalized = sortPlatformPostsCanonical(createdItem);
    setItems((prev) => [normalized, ...prev]);
    setModalOpen(false);
    setErrorMessage(null);
  }

  async function handleStageChange(itemId: string, nextStage: ContentStage) {
    const currentItem = items.find((entry) => entry.id === itemId);
    if (!currentItem || currentItem.stage === nextStage) {
      return;
    }

    const previousStage = currentItem.stage;
    const previousUpdatedAt = currentItem.updated_at;
    const optimisticUpdatedAt = new Date().toISOString();

    setErrorMessage(null);
    setUpdatingIds((prev) => {
      const next = new Set(prev);
      next.add(itemId);
      return next;
    });

    setItems((prev) =>
      prev.map((entry) =>
        entry.id === itemId
          ? { ...entry, stage: nextStage, updated_at: optimisticUpdatedAt }
          : entry,
      ),
    );

    try {
      const response = await fetch(`/api/content/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: nextStage }),
      });

      const payload = (await response.json().catch(() => null)) as {
        item?: ContentItemWithPlatforms;
        error?: string;
      } | null;

      if (!response.ok || !payload?.item) {
        throw new Error(
          payload?.error ??
            `Could not move "${currentItem.title}" to ${STAGE_DETAILS[nextStage].label}.`,
        );
      }

      const updatedItem = sortPlatformPostsCanonical(payload.item);
      setItems((prev) =>
        prev.map((entry) => (entry.id === itemId ? updatedItem : entry)),
      );
    } catch (error) {
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === itemId
            ? {
                ...entry,
                stage: previousStage,
                updated_at: previousUpdatedAt,
              }
            : entry,
        ),
      );
      setErrorMessage(
        error instanceof Error
          ? error.message
          : `Could not move "${currentItem.title}" to ${STAGE_DETAILS[nextStage].label}.`,
      );
    } finally {
      setUpdatingIds((prev) => {
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });
    }
  }

  function handleCardDragStart(
    event: DragEvent<HTMLElement>,
    itemId: string,
  ) {
    setDraggingItemId(itemId);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(DRAG_MIME_TYPE, itemId);
    event.dataTransfer.setData("text/plain", itemId);
  }

  function handleCardDragEnd() {
    setDraggingItemId(null);
    setDropStage(null);
  }

  function handleColumnDragOver(
    event: DragEvent<HTMLElement>,
    stage: ContentStage,
  ) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (dropStage !== stage) {
      setDropStage(stage);
    }
  }

  function handleColumnDragLeave(
    event: DragEvent<HTMLElement>,
    stage: ContentStage,
  ) {
    const related = event.relatedTarget as Node | null;
    if (related && event.currentTarget.contains(related)) {
      return;
    }
    if (dropStage === stage) {
      setDropStage(null);
    }
  }

  function handleColumnDrop(
    event: DragEvent<HTMLElement>,
    stage: ContentStage,
  ) {
    event.preventDefault();
    const droppedId =
      event.dataTransfer.getData(DRAG_MIME_TYPE) ||
      event.dataTransfer.getData("text/plain") ||
      draggingItemId;

    setDraggingItemId(null);
    setDropStage(null);

    if (droppedId) {
      void handleStageChange(droppedId, stage);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-text-primary">
            Production Board
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-secondary">
            <span>
              <span className="font-mono font-medium text-text-primary">
                {items.length}
              </span>{" "}
              {items.length === 1 ? "total video" : "total videos"}
            </span>
            <span>
              <span className="font-mono font-medium text-text-primary">
                {withVideoCount}
              </span>{" "}
              uploaded
            </span>
            <span>
              <span className="font-mono font-medium text-text-primary">
                {readyCount}
              </span>{" "}
              ready
            </span>
            <span>
              <span className="font-mono font-medium text-text-primary">
                {postedCount}
              </span>{" "}
              posted
            </span>
          </div>
        </div>

        <Button
          type="button"
          variant="primary"
          onClick={() => openNewContentModal("idea")}
          className="self-start sm:self-auto"
        >
          <Plus className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>New Content</span>
        </Button>
      </header>

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-[10px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg px-4 py-3 text-sm text-status-failed-fg"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-status-failed-icon"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <p className="leading-[1.5]">{errorMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            aria-label="Dismiss error message"
            className="inline-flex min-h-11 min-w-11 lg:min-h-8 lg:min-w-8 shrink-0 items-center justify-center rounded-[8px] text-status-failed-fg transition-colors duration-150 ease-out hover:bg-status-failed-hover"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {items.length === 0 ? (
        <div className="flex flex-col items-start justify-between gap-4 rounded-[12px] border border-border-subtle bg-surface p-5 sm:flex-row sm:items-center">
          <div className="flex flex-col gap-1">
            <h2 className="text-[16px] font-semibold leading-[1.35] text-text-primary">
              Your production pipeline is empty
            </h2>
            <p className="text-sm leading-[1.6] text-text-secondary">
              Add your first short-form concept to start tracking scripts, 9:16
              uploads, and per-platform schedules.
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            onClick={() => openNewContentModal("idea")}
          >
            <Plus className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>Create first video</span>
          </Button>
        </div>
      ) : null}

      <section aria-label="Production stage columns" className="min-w-0">
        <div className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-3">
          {CONTENT_STAGES.map((stage) => {
            const detail = STAGE_DETAILS[stage];
            return (
              <KanbanColumn
                key={stage}
                stage={stage}
                label={detail.label}
                description={detail.description}
                items={itemsByStage[stage]}
                isDropTarget={dropStage === stage}
                draggingItemId={draggingItemId}
                updatingIds={updatingIds}
                onAddContent={openNewContentModal}
                onCardDragStart={handleCardDragStart}
                onCardDragEnd={handleCardDragEnd}
                onColumnDragOver={handleColumnDragOver}
                onColumnDragLeave={handleColumnDragLeave}
                onColumnDrop={handleColumnDrop}
                onStageChange={handleStageChange}
              />
            );
          })}
        </div>
      </section>

      <NewContentModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        defaultStage={modalDefaultStage}
        onCreated={handleCreated}
      />
    </div>
  );
}
