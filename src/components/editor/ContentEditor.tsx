"use client";

import {
  useCallback,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { MediaUploader } from "@/components/editor/MediaUploader";
import { MetricsPanel } from "@/components/editor/MetricsPanel";
import { PlatformTab } from "@/components/editor/PlatformTab";
import { PublishLogList } from "@/components/editor/PublishLogList";
import { PLATFORM_META, PlatformMark } from "@/components/layout/PlatformBadge";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import {
  CONTENT_STAGES,
  SOCIAL_PLATFORMS,
  type ContentItemWithPlatforms,
  type ContentStage,
  type PlatformPost,
  type PublishLog,
  type SocialPlatform,
} from "@/types/content";

export interface ContentEditorProps {
  initialItem: ContentItemWithPlatforms;
  initialLogs: PublishLog[];
  initialPlatform?: SocialPlatform;
}

const STAGE_LABELS: Record<ContentStage, string> = {
  idea: "Idea",
  scripting: "Scripting",
  filming: "Filming",
  editing: "Editing",
  ready: "Ready",
  posted: "Posted",
};

function sortPlatformPosts(posts: PlatformPost[]): PlatformPost[] {
  const byPlatform = new Map(posts.map((post) => [post.platform, post]));
  return SOCIAL_PLATFORMS.map((platform) => byPlatform.get(platform)).filter(
    (post): post is PlatformPost => Boolean(post),
  );
}

function createFallbackPlatformPost(
  item: ContentItemWithPlatforms,
  platform: SocialPlatform,
): PlatformPost {
  return {
    id: `${item.id}-${platform}`,
    content_item_id: item.id,
    user_id: item.user_id,
    platform,
    enabled: false,
    title: null,
    caption: null,
    hashtags: [],
    platform_options: {},
    scheduled_at: null,
    status: "draft",
    container_id: null,
    platform_post_id: null,
    published_url: null,
    error_message: null,
    attempts: 0,
    published_at: null,
    views: null,
    likes: null,
    comments: null,
    shares: null,
    learnings: null,
    created_at: item.created_at,
    updated_at: item.updated_at,
  };
}

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((value, index) => value === b[index]);
}

export function ContentEditor({
  initialItem,
  initialLogs,
  initialPlatform,
}: ContentEditorProps) {
  const router = useRouter();
  const tagInputId = useId();
  const tabRefs = useRef<Partial<Record<SocialPlatform, HTMLButtonElement | null>>>(
    {},
  );

  const [item, setItem] = useState<ContentItemWithPlatforms>(() => ({
    ...initialItem,
    platform_posts: sortPlatformPosts(initialItem.platform_posts),
  }));
  const [logs] = useState<PublishLog[]>(initialLogs);
  const [activePlatform, setActivePlatform] = useState<SocialPlatform>(
    initialPlatform ?? "instagram",
  );

  // Core metadata form state
  const [title, setTitle] = useState(initialItem.title);
  const [stage, setStage] = useState<ContentStage>(initialItem.stage);
  const [tags, setTags] = useState<string[]>(initialItem.tags ?? []);
  const [tagDraft, setTagDraft] = useState("");
  const [hook, setHook] = useState(initialItem.hook ?? "");
  const [script, setScript] = useState(initialItem.script ?? "");
  const [notes, setNotes] = useState(initialItem.notes ?? "");

  const [isSavingCore, setIsSavingCore] = useState(false);
  const [coreError, setCoreError] = useState<string | null>(null);
  const [coreSavedNotice, setCoreSavedNotice] = useState(false);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isCoreDirty =
    title !== item.title ||
    stage !== item.stage ||
    !arraysEqual(tags, item.tags ?? []) ||
    hook !== (item.hook ?? "") ||
    script !== (item.script ?? "") ||
    notes !== (item.notes ?? "");

  const handleMediaItemUpdated = useCallback(
    (updated: ContentItemWithPlatforms) => {
      setItem((prev) => ({
        ...prev,
        video_key: updated.video_key,
        thumbnail_key: updated.thumbnail_key,
        video_duration_sec: updated.video_duration_sec,
        video_size_bytes: updated.video_size_bytes,
        updated_at: updated.updated_at,
        platform_posts:
          updated.platform_posts && updated.platform_posts.length > 0
            ? sortPlatformPosts(updated.platform_posts)
            : prev.platform_posts,
      }));
    },
    [],
  );

  const handlePlatformPostUpdated = useCallback((updated: PlatformPost) => {
    setItem((prev) => {
      const exists = prev.platform_posts.some(
        (post) => post.platform === updated.platform,
      );
      const nextPosts = exists
        ? prev.platform_posts.map((post) =>
            post.platform === updated.platform ? updated : post,
          )
        : [...prev.platform_posts, updated];

      return {
        ...prev,
        platform_posts: sortPlatformPosts(nextPosts),
      };
    });
  }, []);

  function addTagFromDraft() {
    const cleaned = tagDraft.trim().replace(/^#+/, "").slice(0, 50);
    if (!cleaned) return;
    if (tags.length >= 30) {
      setCoreError("You can add up to 30 tags per content piece.");
      return;
    }

    const exists = tags.some(
      (existing) => existing.toLowerCase() === cleaned.toLowerCase(),
    );
    if (!exists) {
      setTags((prev) => [...prev, cleaned]);
      setCoreSavedNotice(false);
    }
    setTagDraft("");
    setCoreError(null);
  }

  function handleTagKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addTagFromDraft();
    }
  }

  function removeTag(tagToRemove: string) {
    setTags((prev) => prev.filter((tag) => tag !== tagToRemove));
    setCoreSavedNotice(false);
  }

  async function saveCoreDetails() {
    setCoreError(null);
    setCoreSavedNotice(false);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setCoreError("Title is required before saving.");
      return;
    }

    setIsSavingCore(true);
    try {
      const response = await fetch(`/api/content/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          stage,
          tags,
          hook: hook.trim() === "" ? null : hook,
          script: script.trim() === "" ? null : script,
          notes: notes.trim() === "" ? null : notes,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        item?: ContentItemWithPlatforms;
        error?: string;
      } | null;

      if (!response.ok || !payload?.item) {
        setCoreError(
          payload?.error ?? "Failed to save content details. Please try again.",
        );
        return;
      }

      const updated: ContentItemWithPlatforms = {
        ...payload.item,
        platform_posts:
          payload.item.platform_posts && payload.item.platform_posts.length > 0
            ? sortPlatformPosts(payload.item.platform_posts)
            : item.platform_posts,
      };
      setItem(updated);
      setTitle(updated.title);
      setStage(updated.stage);
      setTags(updated.tags ?? []);
      setHook(updated.hook ?? "");
      setScript(updated.script ?? "");
      setNotes(updated.notes ?? "");
      setCoreSavedNotice(true);
    } catch {
      setCoreError("Network error while saving content details.");
    } finally {
      setIsSavingCore(false);
    }
  }

  function handleCoreFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void saveCoreDetails();
  }

  async function handleConfirmDelete() {
    setDeleteError(null);
    setIsDeleting(true);

    try {
      const response = await fetch(`/api/content/${item.id}`, {
        method: "DELETE",
      });

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!response.ok) {
        setDeleteError(
          payload?.error ?? "Failed to delete content item. Please try again.",
        );
        return;
      }

      setDeleteModalOpen(false);
      router.push("/board");
      router.refresh();
    } catch {
      setDeleteError("Network error while deleting content item.");
    } finally {
      setIsDeleting(false);
    }
  }

  function handleTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % SOCIAL_PLATFORMS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex =
        (currentIndex - 1 + SOCIAL_PLATFORMS.length) % SOCIAL_PLATFORMS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = SOCIAL_PLATFORMS.length - 1;
    }

    if (nextIndex === null) return;
    event.preventDefault();
    const nextPlatform = SOCIAL_PLATFORMS[nextIndex];
    setActivePlatform(nextPlatform);
    tabRefs.current[nextPlatform]?.focus();
  }

  const activePost =
    item.platform_posts.find((post) => post.platform === activePlatform) ??
    createFallbackPlatformPost(item, activePlatform);

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 pb-8">
      <header className="sticky top-14 lg:top-0 z-20 -mx-4 border-b border-border-subtle bg-canvas/95 px-4 py-3.5 sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:rounded-[12px] lg:border lg:bg-surface lg:px-5 lg:py-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/board"
                className="inline-flex min-h-11 lg:min-h-8 items-center gap-1.5 rounded-[8px] px-2 -ml-2 text-xs font-medium text-text-secondary transition-colors duration-150 ease-out hover:bg-elevated hover:text-text-primary"
              >
                <ArrowLeft
                  className="h-3.5 w-3.5 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Back to Board</span>
              </Link>
              <Badge variant="neutral">{STAGE_LABELS[stage]}</Badge>
              {isCoreDirty ? (
                <Badge variant="processing">Unsaved changes</Badge>
              ) : coreSavedNotice ? (
                <Badge
                  variant="published"
                  icon={
                    <Check
                      className="h-3 w-3 text-status-published-icon"
                      strokeWidth={1.75}
                    />
                  }
                >
                  Saved
                </Badge>
              ) : null}
            </div>

            <h1 className="truncate text-[22px] sm:text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-text-primary">
              {title.trim() || item.title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="destructive"
              onClick={() => {
                setDeleteError(null);
                setDeleteModalOpen(true);
              }}
            >
              <Trash2
                className="h-4 w-4"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Delete</span>
            </Button>

            <Button
              variant="primary"
              loading={isSavingCore}
              disabled={isSavingCore}
              onClick={() => void saveCoreDetails()}
            >
              <Save className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{isSavingCore ? "Saving..." : "Save Changes"}</span>
            </Button>
          </div>
        </div>
      </header>

      {coreError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[8px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg px-4 py-3 text-sm text-status-failed-fg"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-status-failed-icon"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{coreError}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="space-y-6 lg:col-span-5 min-w-0">
          <Card surface="panel" padding="lg">
            <form onSubmit={handleCoreFormSubmit} className="space-y-4" noValidate>
              <CardHeader>
                <CardTitle>Core Details</CardTitle>
                <CardDescription>
                  Title, workflow stage, tags, hook, script, and production notes.
                </CardDescription>
              </CardHeader>

              <Input
                label="Title"
                required
                maxLength={200}
                placeholder="Enter a clear title for this short-form piece"
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                  setCoreSavedNotice(false);
                }}
              />

              <Select
                label="Workflow Stage"
                value={stage}
                onChange={(event) => {
                  setStage(event.target.value as ContentStage);
                  setCoreSavedNotice(false);
                }}
              >
                {CONTENT_STAGES.map((stageValue) => (
                  <option key={stageValue} value={stageValue}>
                    {STAGE_LABELS[stageValue]}
                  </option>
                ))}
              </Select>

              <div className="space-y-2">
                <label
                  htmlFor={tagInputId}
                  className="block text-xs font-medium leading-[1.3] text-text-secondary"
                >
                  Tags
                </label>
                <div className="flex gap-2">
                  <input
                    id={tagInputId}
                    type="text"
                    maxLength={50}
                    placeholder="Add a topic tag and press Enter"
                    value={tagDraft}
                    onChange={(event) => setTagDraft(event.target.value)}
                    onKeyDown={handleTagKeyDown}
                    className="min-w-0 flex-1 min-h-11 lg:min-h-10 rounded-[8px] bg-surface border border-border-control px-3 py-2 text-sm text-text-primary placeholder:text-text-muted transition-colors duration-150 ease-out hover:border-border-control-hover"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={addTagFromDraft}
                    disabled={!tagDraft.trim()}
                  >
                    <Plus
                      className="h-4 w-4"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>Add</span>
                  </Button>
                </div>

                {tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-border-subtle bg-elevated pl-2.5 pr-1 py-1 text-xs font-medium text-text-primary"
                      >
                        <span>{tag}</span>
                        <button
                          type="button"
                          onClick={() => removeTag(tag)}
                          aria-label={`Remove tag ${tag}`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-[4px] text-text-secondary transition-colors duration-150 ease-out hover:bg-surface hover:text-text-primary"
                        >
                          <X
                            className="h-3.5 w-3.5"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-text-muted">
                    No tags yet. Tags help filter clips in your Library.
                  </p>
                )}
              </div>

              <Textarea
                label="Hook"
                rows={3}
                maxLength={2000}
                placeholder="Opening line or visual beat in the first 3 seconds..."
                value={hook}
                onChange={(event) => {
                  setHook(event.target.value);
                  setCoreSavedNotice(false);
                }}
              />

              <Textarea
                label="Script"
                rows={7}
                maxLength={20000}
                placeholder="Write the spoken script, shot list, or talking points..."
                value={script}
                onChange={(event) => {
                  setScript(event.target.value);
                  setCoreSavedNotice(false);
                }}
              />

              <Textarea
                label="Production Notes"
                rows={3}
                maxLength={10000}
                placeholder="Lighting, B-roll cues, music track references, or edit reminders..."
                value={notes}
                onChange={(event) => {
                  setNotes(event.target.value);
                  setCoreSavedNotice(false);
                }}
              />

              <div className="flex items-center justify-end border-t border-border-subtle pt-4">
                <Button
                  type="submit"
                  variant="primary"
                  loading={isSavingCore}
                  disabled={isSavingCore}
                >
                  <Save
                    className="h-4 w-4"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{isSavingCore ? "Saving..." : "Save Changes"}</span>
                </Button>
              </div>
            </form>
          </Card>

          <MediaUploader
            contentId={item.id}
            videoKey={item.video_key}
            thumbnailKey={item.thumbnail_key}
            videoDurationSec={item.video_duration_sec}
            videoSizeBytes={item.video_size_bytes}
            onItemUpdated={handleMediaItemUpdated}
          />
        </div>

        <div className="space-y-6 lg:col-span-7 min-w-0">
          <div className="space-y-4">
            <div
              role="tablist"
              aria-label="Target publishing platforms"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {SOCIAL_PLATFORMS.map((platform, index) => {
                const meta = PLATFORM_META[platform];
                const platformPost = item.platform_posts.find(
                  (post) => post.platform === platform,
                );
                const isSelected = activePlatform === platform;
                const isEnabled = platformPost?.enabled ?? false;
                const tabId = `platform-tab-${platform}`;
                const panelId = `platform-panel-${platform}`;

                return (
                  <button
                    key={platform}
                    ref={(node) => {
                      tabRefs.current[platform] = node;
                    }}
                    id={tabId}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-controls={panelId}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => setActivePlatform(platform)}
                    onKeyDown={(event) => handleTabKeyDown(event, index)}
                    className={[
                      "flex min-h-11 flex-col items-start justify-between gap-2 rounded-[10px] border p-3 text-left transition-colors duration-150 ease-out",
                      isSelected
                        ? "border-accent bg-elevated text-text-primary"
                        : "border-border-subtle bg-surface text-text-secondary hover:bg-elevated hover:border-border-hover hover:text-text-primary",
                    ].join(" ")}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <PlatformMark platform={platform} size={16} />
                        <span className="truncate text-sm font-semibold text-text-primary">
                          {meta.shortLabel}
                        </span>
                      </span>
                      <span className="hidden xl:inline truncate text-xs text-text-muted">
                        {meta.name.replace(" Reels", "").replace(" Shorts", "")}
                      </span>
                    </div>

                    <div>
                      {platformPost && isEnabled ? (
                        <StatusBadge status={platformPost.status} />
                      ) : (
                        <Badge variant="neutral">Disabled</Badge>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div
              id={`platform-panel-${activePlatform}`}
              role="tabpanel"
              aria-labelledby={`platform-tab-${activePlatform}`}
              className="space-y-6"
            >
              <PlatformTab
                key={`${activePost.id}-${activePost.updated_at}`}
                contentId={item.id}
                platform={activePlatform}
                post={activePost}
                baseTitle={title}
                baseHook={hook}
                baseScript={script}
                onPostUpdated={handlePlatformPostUpdated}
              />

              <MetricsPanel
                key={`metrics-${activePost.id}-${activePost.updated_at}`}
                contentId={item.id}
                platform={activePlatform}
                post={activePost}
                onPostUpdated={handlePlatformPostUpdated}
              />

              <PublishLogList
                platformPostId={activePost.id}
                platformName={PLATFORM_META[activePlatform].name}
                logs={logs}
              />
            </div>
          </div>
        </div>
      </div>

      <Modal
        open={deleteModalOpen}
        onClose={() => {
          if (!isDeleting) setDeleteModalOpen(false);
        }}
        title="Delete Content Piece"
        description="This permanently removes the content item, all four platform variants, manual metrics, publish logs, and uploaded R2 media references."
        footer={
          <>
            <Button
              variant="secondary"
              disabled={isDeleting}
              onClick={() => setDeleteModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              loading={isDeleting}
              disabled={isDeleting}
              onClick={() => void handleConfirmDelete()}
            >
              <Trash2
                className="h-4 w-4"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{isDeleting ? "Deleting..." : "Delete Permanently"}</span>
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm leading-[1.6] text-text-secondary">
            You are about to delete{" "}
            <span className="font-semibold text-text-primary">
              {item.title}
            </span>
            . This action cannot be undone.
          </p>
          {deleteError ? (
            <div
              role="alert"
              className="rounded-[8px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg px-3.5 py-2.5 text-sm text-status-failed-fg"
            >
              {deleteError}
            </div>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
