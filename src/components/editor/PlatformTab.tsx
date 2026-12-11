"use client";

import { useId, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Save,
  Settings,
} from "lucide-react";
import { PLATFORM_META, PlatformMark } from "@/components/layout/PlatformBadge";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Input, Select, Textarea } from "@/components/ui/Input";
import type {
  FacebookOptions,
  InstagramOptions,
  PlatformOptions,
  PlatformPost,
  SocialPlatform,
  TikTokOptions,
  YouTubeOptions,
} from "@/types/content";

export interface PlatformTabProps {
  contentId: string;
  platform: SocialPlatform;
  post: PlatformPost;
  baseTitle: string;
  baseHook: string;
  baseScript: string;
  onPostUpdated: (updated: PlatformPost) => void;
}

const CAPTION_GUIDANCE_LIMIT: Record<SocialPlatform, number> = {
  instagram: 2200,
  youtube: 5000,
  facebook: 2200,
  tiktok: 2200,
};

function parseHashtags(raw: string): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const token of raw.split(/[\s,]+/)) {
    const cleaned = token.trim().replace(/^#+/, "");
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(`#${cleaned.slice(0, 99)}`);
    if (normalized.length >= 50) break;
  }

  return normalized;
}

function formatHashtagsForInput(tags: string[]): string {
  return tags.join(" ");
}

function isoToLocalDatetimeInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function localDatetimeInputToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

const subscribeNoop = () => () => {};

function getBrowserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Local time";
  } catch {
    return "Local time";
  }
}

function getServerTimeZone(): string {
  return "Local time";
}

export function PlatformTab({
  contentId,
  platform,
  post,
  baseTitle,
  baseHook,
  baseScript,
  onPostUpdated,
}: PlatformTabProps) {
  const meta = PLATFORM_META[platform];
  const captionLimit = CAPTION_GUIDANCE_LIMIT[platform];
  const scheduleInputId = useId();
  const enabledCheckboxId = useId();

  const rawOptions = (post.platform_options ?? {}) as Record<string, unknown>;
  const igInit = rawOptions as InstagramOptions;
  const fbInit = rawOptions as FacebookOptions;
  const ytInit = rawOptions as YouTubeOptions;
  const ttInit = rawOptions as TikTokOptions;

  const [enabled, setEnabled] = useState(post.enabled);
  const [title, setTitle] = useState(post.title ?? "");
  const [caption, setCaption] = useState(post.caption ?? "");
  const [hashtagsRaw, setHashtagsRaw] = useState(() =>
    formatHashtagsForInput(post.hashtags ?? []),
  );
  const [publishedUrl, setPublishedUrl] = useState(post.published_url ?? "");

  const localTimeZone = useSyncExternalStore(
    subscribeNoop,
    getBrowserTimeZone,
    getServerTimeZone,
  );
  const defaultLocalScheduledAt = useSyncExternalStore(
    subscribeNoop,
    () => isoToLocalDatetimeInput(post.scheduled_at),
    () => "",
  );
  const [scheduledAtDraft, setScheduledAtDraft] = useState<string | null>(null);
  const scheduledAtInput = scheduledAtDraft ?? defaultLocalScheduledAt;

  // Instagram options
  const [igShareToFeed, setIgShareToFeed] = useState(
    igInit.shareToFeed ?? true,
  );
  const [igThumbOffsetMs, setIgThumbOffsetMs] = useState(
    igInit.thumbOffsetMs !== undefined ? String(igInit.thumbOffsetMs) : "",
  );

  // Facebook options
  const [fbTitle, setFbTitle] = useState(fbInit.title ?? "");
  const [fbAllowRemix, setFbAllowRemix] = useState(fbInit.allowRemix ?? false);

  // YouTube options
  const [ytPrivacyStatus, setYtPrivacyStatus] = useState<
    "private" | "unlisted" | "public"
  >(ytInit.privacyStatus ?? "public");
  const [ytMadeForKids, setYtMadeForKids] = useState(
    ytInit.madeForKids ?? false,
  );
  const [ytAppendShortsTag, setYtAppendShortsTag] = useState(
    ytInit.appendShortsTag ?? true,
  );

  // TikTok options
  const [ttPostMode, setTtPostMode] = useState<"inbox_draft" | "direct_post">(
    ttInit.postMode ?? "inbox_draft",
  );
  const [ttPrivacyLevel, setTtPrivacyLevel] = useState<
    | "PUBLIC_TO_EVERYONE"
    | "MUTUAL_FOLLOW_FRIENDS"
    | "FOLLOWER_OF_CREATOR"
    | "SELF_ONLY"
  >(ttInit.privacyLevel ?? "SELF_ONLY");
  const [ttDisableDuet, setTtDisableDuet] = useState(
    ttInit.disableDuet ?? false,
  );
  const [ttDisableStitch, setTtDisableStitch] = useState(
    ttInit.disableStitch ?? false,
  );
  const [ttDisableComment, setTtDisableComment] = useState(
    ttInit.disableComment ?? false,
  );

  const [pendingAction, setPendingAction] = useState<
    "save" | "schedule" | "draft" | "published" | null
  >(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const parsedHashtags = parseHashtags(hashtagsRaw);
  const hasBaseCopy = Boolean(baseHook.trim() || baseScript.trim());
  const validLiveUrl = isSafeHttpUrl(publishedUrl) ? publishedUrl.trim() : null;

  function buildPlatformOptions(): {
    options: PlatformOptions;
    error?: string;
  } {
    switch (platform) {
      case "instagram": {
        const trimmedOffset = igThumbOffsetMs.trim();
        let thumbOffsetMs: number | undefined;
        if (trimmedOffset !== "") {
          const parsed = Number(trimmedOffset);
          if (!Number.isInteger(parsed) || parsed < 0) {
            return {
              options: {},
              error:
                "Cover frame offset (ms) must be a whole number of 0 or greater.",
            };
          }
          thumbOffsetMs = parsed;
        }
        return {
          options: {
            shareToFeed: igShareToFeed,
            ...(thumbOffsetMs !== undefined ? { thumbOffsetMs } : {}),
          },
        };
      }
      case "facebook":
        return {
          options: {
            ...(fbTitle.trim() ? { title: fbTitle.trim() } : {}),
            allowRemix: fbAllowRemix,
          },
        };
      case "youtube":
        return {
          options: {
            privacyStatus: ytPrivacyStatus,
            madeForKids: ytMadeForKids,
            appendShortsTag: ytAppendShortsTag,
          },
        };
      case "tiktok":
        return {
          options: {
            postMode: ttPostMode,
            privacyLevel: ttPrivacyLevel,
            disableDuet: ttDisableDuet,
            disableStitch: ttDisableStitch,
            disableComment: ttDisableComment,
          },
        };
    }
  }

  function handleCopyFromBase() {
    const parts = [baseHook.trim(), baseScript.trim()].filter(Boolean);
    if (parts.length === 0) return;

    setCaption(parts.join("\n\n"));
    if (platform === "youtube" && !title.trim() && baseTitle.trim()) {
      setTitle(baseTitle.trim().slice(0, 100));
    }
    setStatusMessage("Copied base hook and script into caption.");
  }

  async function saveVariant(
    action: "save" | "schedule" | "draft" | "published",
  ) {
    setErrorMessage(null);
    setScheduleError(null);
    setStatusMessage(null);

    const { options, error: optionsError } = buildPlatformOptions();
    if (optionsError) {
      setErrorMessage(optionsError);
      return;
    }

    const scheduledIso = localDatetimeInputToIso(scheduledAtInput);
    if (scheduledAtInput.trim() !== "" && !scheduledIso) {
      setScheduleError("Enter a valid date and time.");
      return;
    }

    if (action === "schedule" && !scheduledIso) {
      setScheduleError("Choose a scheduled date and time before scheduling.");
      return;
    }

    if (publishedUrl.trim() !== "" && !isSafeHttpUrl(publishedUrl)) {
      setErrorMessage(
        "Published URL must be a valid http:// or https:// web address.",
      );
      return;
    }

    const body: Record<string, unknown> = {
      enabled: action === "schedule" ? true : enabled,
      title: platform === "youtube" ? title.trim() || null : post.title,
      caption: caption.trim() === "" ? null : caption,
      hashtags: parsedHashtags,
      platform_options: options,
      scheduled_at: scheduledIso,
      published_url: publishedUrl.trim() === "" ? null : publishedUrl.trim(),
    };

    if (action === "schedule") {
      body.status = "scheduled";
    } else if (action === "draft") {
      body.status = "draft";
    } else if (action === "published") {
      body.status = "published";
      body.published_at = post.published_at ?? new Date().toISOString();
    }

    setPendingAction(action);
    try {
      const response = await fetch(
        `/api/content/${contentId}/platforms/${platform}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );

      const payload = (await response.json().catch(() => null)) as {
        platform_post?: PlatformPost;
        error?: string;
      } | null;

      if (!response.ok || !payload?.platform_post) {
        setErrorMessage(
          payload?.error ?? `Failed to update ${meta.name} variant.`,
        );
        return;
      }

      const updated = payload.platform_post;
      onPostUpdated(updated);
      setEnabled(updated.enabled);
      setTitle(updated.title ?? "");
      setCaption(updated.caption ?? "");
      setHashtagsRaw(formatHashtagsForInput(updated.hashtags ?? []));
      setPublishedUrl(updated.published_url ?? "");
      setScheduledAtDraft(null);

      const labels: Record<typeof action, string> = {
        save: `${meta.name} variant saved.`,
        schedule: `${meta.name} post scheduled.`,
        draft: `${meta.name} post moved back to draft.`,
        published: `${meta.name} post marked as published.`,
      };
      setStatusMessage(labels[action]);
    } catch {
      setErrorMessage(`Network error while saving ${meta.name} variant.`);
    } finally {
      setPendingAction(null);
    }
  }

  return (
    <Card surface="panel" padding="lg">
      <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <PlatformMark platform={platform} size={20} />
          <div className="min-w-0">
            <CardTitle className="truncate">{meta.name}</CardTitle>
            <CardDescription>
              Tailor copy, options, and schedule for this channel.
            </CardDescription>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {enabled ? (
            <StatusBadge status={post.status} />
          ) : (
            <Badge variant="neutral">Disabled</Badge>
          )}
        </div>
      </CardHeader>

      {post.error_message ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-[8px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg px-4 py-3 text-sm text-status-failed-fg"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-status-failed-icon"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-0.5">
            <p className="font-medium">Last publish attempt failed</p>
            <p className="text-xs leading-[1.5] break-words">
              {post.error_message}
            </p>
          </div>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-[8px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg px-3.5 py-2.5 text-sm text-status-failed-fg"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-status-failed-icon"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <div className="mt-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-border-subtle bg-canvas px-3.5 py-2">
          <label
            htmlFor={enabledCheckboxId}
            className="flex min-h-11 lg:min-h-9 items-center gap-2.5 text-sm font-medium text-text-primary"
          >
            <input
              id={enabledCheckboxId}
              type="checkbox"
              checked={enabled}
              onChange={(event) => {
                setEnabled(event.target.checked);
                setStatusMessage(null);
              }}
              className="h-4 w-4 rounded border-border-control bg-elevated accent-accent"
            />
            <span>Include {meta.name} in this release</span>
          </label>

          <Button
            size="sm"
            variant="ghost"
            disabled={!hasBaseCopy}
            onClick={handleCopyFromBase}
          >
            <Copy className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Copy from base hook &amp; script</span>
          </Button>
        </div>

        {platform === "youtube" ? (
          <div className="space-y-1">
            <Input
              label="YouTube Shorts Title"
              maxLength={200}
              placeholder="Concise hook title (up to 100 characters recommended)"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                setStatusMessage(null);
              }}
            />
            <div className="flex justify-end font-mono text-xs tabular-nums">
              <span
                className={
                  title.length > 100
                    ? "text-status-processing-fg"
                    : "text-text-muted"
                }
              >
                {title.length} / 100 recommended
              </span>
            </div>
          </div>
        ) : null}

        <div className="space-y-1">
          <Textarea
            label={platform === "youtube" ? "Description / Caption" : "Caption"}
            rows={5}
            maxLength={5000}
            placeholder={`Write the ${meta.name} caption or copy from your base hook and script.`}
            value={caption}
            onChange={(event) => {
              setCaption(event.target.value);
              setStatusMessage(null);
            }}
          />
          <div className="flex items-center justify-between text-xs">
            <span className="text-text-muted">
              Plain text caption saved specifically for {meta.name}
            </span>
            <span
              className={[
                "font-mono tabular-nums",
                caption.length > captionLimit
                  ? "text-status-processing-fg"
                  : "text-text-muted",
              ].join(" ")}
            >
              {caption.length.toLocaleString()} / {captionLimit.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <Input
            label="Hashtags"
            placeholder="#shorts #filmmaking #editing"
            hint="Separate with spaces or commas. Leading # is normalized automatically."
            value={hashtagsRaw}
            onChange={(event) => {
              setHashtagsRaw(event.target.value);
              setStatusMessage(null);
            }}
          />
          {parsedHashtags.length > 0 ? (
            <div
              className="flex flex-wrap gap-1.5"
              aria-label="Normalized hashtags preview"
            >
              {parsedHashtags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-[6px] border border-border-subtle bg-elevated px-2 py-0.5 font-mono text-xs text-text-secondary"
                >
                  {tag}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        <div className="rounded-[8px] border border-border-subtle bg-canvas p-4 space-y-3.5">
          <p className="text-xs font-medium text-text-secondary">
            {meta.name} Publishing Options
          </p>

          {platform === "instagram" ? (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:items-end">
              <label className="flex min-h-11 lg:min-h-10 items-center gap-2.5 text-sm text-text-primary">
                <input
                  type="checkbox"
                  checked={igShareToFeed}
                  onChange={(event) => {
                    setIgShareToFeed(event.target.checked);
                    setStatusMessage(null);
                  }}
                  className="h-4 w-4 rounded border-border-control bg-elevated accent-accent"
                />
                <span>Share Reel to main feed</span>
              </label>

              <Input
                label="Cover Frame Offset (ms)"
                type="number"
                inputMode="numeric"
                min={0}
                step={100}
                placeholder="0"
                value={igThumbOffsetMs}
                onChange={(event) => {
                  setIgThumbOffsetMs(event.target.value);
                  setStatusMessage(null);
                }}
                className="font-mono tabular-nums"
              />
            </div>
          ) : null}

          {platform === "facebook" ? (
            <div className="space-y-3">
              <Input
                label="Facebook Reel Title"
                maxLength={255}
                placeholder="Optional title shown on Facebook Reels"
                value={fbTitle}
                onChange={(event) => {
                  setFbTitle(event.target.value);
                  setStatusMessage(null);
                }}
              />
              <label className="flex min-h-11 lg:min-h-9 items-center gap-2.5 text-sm text-text-primary">
                <input
                  type="checkbox"
                  checked={fbAllowRemix}
                  onChange={(event) => {
                    setFbAllowRemix(event.target.checked);
                    setStatusMessage(null);
                  }}
                  className="h-4 w-4 rounded border-border-control bg-elevated accent-accent"
                />
                <span>Allow remixing on Facebook</span>
              </label>
            </div>
          ) : null}

          {platform === "youtube" ? (
            <div className="space-y-3">
              <Select
                label="Visibility"
                value={ytPrivacyStatus}
                onChange={(event) => {
                  setYtPrivacyStatus(
                    event.target.value as "private" | "unlisted" | "public",
                  );
                  setStatusMessage(null);
                }}
              >
                <option value="public">Public</option>
                <option value="unlisted">Unlisted</option>
                <option value="private">Private</option>
              </Select>

              <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:gap-5">
                <label className="flex min-h-11 lg:min-h-9 items-center gap-2.5 text-sm text-text-primary">
                  <input
                    type="checkbox"
                    checked={ytMadeForKids}
                    onChange={(event) => {
                      setYtMadeForKids(event.target.checked);
                      setStatusMessage(null);
                    }}
                    className="h-4 w-4 rounded border-border-control bg-elevated accent-accent"
                  />
                  <span>Made for kids</span>
                </label>

                <label className="flex min-h-11 lg:min-h-9 items-center gap-2.5 text-sm text-text-primary">
                  <input
                    type="checkbox"
                    checked={ytAppendShortsTag}
                    onChange={(event) => {
                      setYtAppendShortsTag(event.target.checked);
                      setStatusMessage(null);
                    }}
                    className="h-4 w-4 rounded border-border-control bg-elevated accent-accent"
                  />
                  <span>Append #Shorts tag automatically</span>
                </label>
              </div>
            </div>
          ) : null}

          {platform === "tiktok" ? (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <Select
                  label="Delivery Mode"
                  value={ttPostMode}
                  onChange={(event) => {
                    setTtPostMode(
                      event.target.value as "inbox_draft" | "direct_post",
                    );
                    setStatusMessage(null);
                  }}
                >
                  <option value="inbox_draft">
                    Send to TikTok Drafts (unaudited-safe)
                  </option>
                  <option value="direct_post">Direct Post</option>
                </Select>

                <Select
                  label="Privacy Level"
                  value={ttPrivacyLevel}
                  onChange={(event) => {
                    setTtPrivacyLevel(
                      event.target.value as
                        | "PUBLIC_TO_EVERYONE"
                        | "MUTUAL_FOLLOW_FRIENDS"
                        | "FOLLOWER_OF_CREATOR"
                        | "SELF_ONLY",
                    );
                    setStatusMessage(null);
                  }}
                >
                  <option value="SELF_ONLY">Private (Self only)</option>
                  <option value="PUBLIC_TO_EVERYONE">Public to everyone</option>
                  <option value="MUTUAL_FOLLOW_FRIENDS">
                    Mutual follow friends
                  </option>
                  <option value="FOLLOWER_OF_CREATOR">
                    Followers of creator
                  </option>
                </Select>
              </div>

              <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:gap-5">
                <label className="flex min-h-11 lg:min-h-9 items-center gap-2.5 text-sm text-text-primary">
                  <input
                    type="checkbox"
                    checked={ttDisableDuet}
                    onChange={(event) => {
                      setTtDisableDuet(event.target.checked);
                      setStatusMessage(null);
                    }}
                    className="h-4 w-4 rounded border-border-control bg-elevated accent-accent"
                  />
                  <span>Disable Duet</span>
                </label>

                <label className="flex min-h-11 lg:min-h-9 items-center gap-2.5 text-sm text-text-primary">
                  <input
                    type="checkbox"
                    checked={ttDisableStitch}
                    onChange={(event) => {
                      setTtDisableStitch(event.target.checked);
                      setStatusMessage(null);
                    }}
                    className="h-4 w-4 rounded border-border-control bg-elevated accent-accent"
                  />
                  <span>Disable Stitch</span>
                </label>

                <label className="flex min-h-11 lg:min-h-9 items-center gap-2.5 text-sm text-text-primary">
                  <input
                    type="checkbox"
                    checked={ttDisableComment}
                    onChange={(event) => {
                      setTtDisableComment(event.target.checked);
                      setStatusMessage(null);
                    }}
                    className="h-4 w-4 rounded border-border-control bg-elevated accent-accent"
                  />
                  <span>Disable Comments</span>
                </label>
              </div>
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={scheduleInputId}
              className="text-xs font-medium leading-[1.3] text-text-secondary"
            >
              Scheduled Publish Time
            </label>
            <input
              id={scheduleInputId}
              type="datetime-local"
              value={scheduledAtInput}
              aria-invalid={scheduleError ? true : undefined}
              onChange={(event) => {
                setScheduledAtDraft(event.target.value);
                setScheduleError(null);
                setStatusMessage(null);
              }}
              className={[
                "w-full min-h-11 lg:min-h-10 rounded-[8px] bg-surface border px-3 py-2.5 font-mono text-sm text-text-primary tabular-nums transition-colors duration-150 ease-out hover:border-border-control-hover",
                scheduleError
                  ? "border-status-failed-icon"
                  : "border-border-control",
              ].join(" ")}
            />
            {scheduleError ? (
              <p role="alert" className="text-xs text-status-failed-fg">
                {scheduleError}
              </p>
            ) : (
              <p className="text-xs text-text-muted">
                Timezone:{" "}
                <span className="font-mono text-text-secondary">
                  {localTimeZone}
                </span>{" "}
                (saved in UTC)
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Input
              label="Live Published URL"
              type="url"
              placeholder="https://..."
              value={publishedUrl}
              onChange={(event) => {
                setPublishedUrl(event.target.value);
                setStatusMessage(null);
              }}
            />
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {validLiveUrl ? (
                <a
                  href={validLiveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 lg:min-h-9 items-center gap-1.5 rounded-[8px] border border-border-control bg-elevated px-3 text-xs font-medium text-text-primary transition-colors duration-150 ease-out hover:bg-elevated-hover hover:border-border-control-hover"
                >
                  <ExternalLink
                    className="h-3.5 w-3.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>Open Live Post</span>
                </a>
              ) : null}
              <Button
                size="sm"
                variant="secondary"
                loading={pendingAction === "published"}
                disabled={pendingAction !== null}
                onClick={() => void saveVariant("published")}
              >
                <CheckCircle2
                  className="h-3.5 w-3.5 text-status-published-icon"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Mark Published</span>
              </Button>
            </div>
          </div>
        </div>

        <div className="rounded-[8px] border border-border-subtle bg-canvas px-4 py-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-medium text-text-primary">
              Automated Publishing &amp; Retry
            </p>
            <p className="text-xs leading-[1.5] text-text-muted">
              Immediate publish and automated retry controls activate once channel
              OAuth accounts and the publisher runner are connected.
            </p>
          </div>
          <Link
            href="/settings"
            className="inline-flex min-h-11 lg:min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-[8px] border border-border-control bg-elevated px-3 text-xs font-medium text-text-primary transition-colors duration-150 ease-out hover:bg-elevated-hover hover:border-border-control-hover"
          >
            <Settings className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Manage channel connections</span>
          </Link>
        </div>
      </div>

      <CardFooter className="mt-5 flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div aria-live="polite" className="text-xs text-text-muted">
          {statusMessage ? (
            <span className="inline-flex items-center gap-1.5 text-status-published-fg">
              <Check
                className="h-3.5 w-3.5 text-status-published-icon"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {statusMessage}
            </span>
          ) : (
            <span>Save variant changes or schedule this platform post.</span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {post.status === "scheduled" || post.status === "failed" ? (
            <Button
              variant="ghost"
              loading={pendingAction === "draft"}
              disabled={pendingAction !== null}
              onClick={() => void saveVariant("draft")}
            >
              <FileText
                className="h-4 w-4"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Move to Draft</span>
            </Button>
          ) : null}

          <Button
            variant="secondary"
            loading={pendingAction === "schedule"}
            disabled={pendingAction !== null}
            onClick={() => void saveVariant("schedule")}
          >
            <CalendarClock
              className="h-4 w-4"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>Schedule</span>
          </Button>

          <Button
            variant="primary"
            loading={pendingAction === "save"}
            disabled={pendingAction !== null}
            onClick={() => void saveVariant("save")}
          >
            <Save className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>
              {pendingAction === "save" ? "Saving..." : "Save Variant"}
            </span>
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}
