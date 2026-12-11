"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Check, Save } from "lucide-react";
import { PLATFORM_META } from "@/components/layout/PlatformBadge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Input, Textarea } from "@/components/ui/Input";
import type { PlatformPost, SocialPlatform } from "@/types/content";

export interface MetricsPanelProps {
  contentId: string;
  platform: SocialPlatform;
  post: PlatformPost;
  onPostUpdated: (updated: PlatformPost) => void;
}

function metricToString(value: number | null): string {
  return value === null ? "" : String(value);
}

function parseMetricInput(
  raw: string,
  label: string,
): { value: number | null; error?: string } {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { value: null };
  }

  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < 0) {
    return {
      value: null,
      error: `${label} must be a whole number of 0 or greater.`,
    };
  }

  return { value: parsed };
}

export function MetricsPanel({
  contentId,
  platform,
  post,
  onPostUpdated,
}: MetricsPanelProps) {
  const meta = PLATFORM_META[platform];

  const [views, setViews] = useState(() => metricToString(post.views));
  const [likes, setLikes] = useState(() => metricToString(post.likes));
  const [comments, setComments] = useState(() => metricToString(post.comments));
  const [shares, setShares] = useState(() => metricToString(post.shares));
  const [learnings, setLearnings] = useState(() => post.learnings ?? "");

  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const isDirty =
    views !== metricToString(post.views) ||
    likes !== metricToString(post.likes) ||
    comments !== metricToString(post.comments) ||
    shares !== metricToString(post.shares) ||
    learnings !== (post.learnings ?? "");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSavedNotice(false);

    const parsedViews = parseMetricInput(views, "Views");
    if (parsedViews.error) {
      setErrorMessage(parsedViews.error);
      return;
    }
    const parsedLikes = parseMetricInput(likes, "Likes");
    if (parsedLikes.error) {
      setErrorMessage(parsedLikes.error);
      return;
    }
    const parsedComments = parseMetricInput(comments, "Comments");
    if (parsedComments.error) {
      setErrorMessage(parsedComments.error);
      return;
    }
    const parsedShares = parseMetricInput(shares, "Shares");
    if (parsedShares.error) {
      setErrorMessage(parsedShares.error);
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch(
        `/api/content/${contentId}/platforms/${platform}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            views: parsedViews.value,
            likes: parsedLikes.value,
            comments: parsedComments.value,
            shares: parsedShares.value,
            learnings: learnings.trim() === "" ? null : learnings,
          }),
        },
      );

      const payload = (await response.json().catch(() => null)) as {
        platform_post?: PlatformPost;
        error?: string;
      } | null;

      if (!response.ok || !payload?.platform_post) {
        setErrorMessage(
          payload?.error ?? "Failed to save manual metrics. Please try again.",
        );
        return;
      }

      onPostUpdated(payload.platform_post);
      setViews(metricToString(payload.platform_post.views));
      setLikes(metricToString(payload.platform_post.likes));
      setComments(metricToString(payload.platform_post.comments));
      setShares(metricToString(payload.platform_post.shares));
      setLearnings(payload.platform_post.learnings ?? "");
      setSavedNotice(true);
    } catch {
      setErrorMessage("Network error while saving manual metrics.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Card surface="card" padding="lg">
      <form onSubmit={handleSubmit} noValidate>
        <CardHeader>
          <CardTitle>Manual Performance Metrics</CardTitle>
          <CardDescription>
            Log views, engagement counts, and retention notes for {meta.name}.
          </CardDescription>
        </CardHeader>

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

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Input
            label="Views"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            placeholder="0"
            value={views}
            onChange={(event) => {
              setViews(event.target.value);
              setSavedNotice(false);
            }}
            className="font-mono tabular-nums"
          />
          <Input
            label="Likes"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            placeholder="0"
            value={likes}
            onChange={(event) => {
              setLikes(event.target.value);
              setSavedNotice(false);
            }}
            className="font-mono tabular-nums"
          />
          <Input
            label="Comments"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            placeholder="0"
            value={comments}
            onChange={(event) => {
              setComments(event.target.value);
              setSavedNotice(false);
            }}
            className="font-mono tabular-nums"
          />
          <Input
            label="Shares"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            placeholder="0"
            value={shares}
            onChange={(event) => {
              setShares(event.target.value);
              setSavedNotice(false);
            }}
            className="font-mono tabular-nums"
          />
        </div>

        <div className="mt-4">
          <Textarea
            label="Learnings"
            rows={3}
            placeholder="Note hook retention, pacing takeaways, or audience comments to apply next time."
            value={learnings}
            onChange={(event) => {
              setLearnings(event.target.value);
              setSavedNotice(false);
            }}
          />
        </div>

        <CardFooter className="mt-4 flex-wrap">
          <div aria-live="polite" className="text-xs text-text-muted">
            {savedNotice ? (
              <span className="inline-flex items-center gap-1.5 text-status-published-fg">
                <Check
                  className="h-3.5 w-3.5 text-status-published-icon"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                Metrics saved
              </span>
            ) : isDirty ? (
              <span className="text-status-processing-fg">
                Unsaved metric edits
              </span>
            ) : (
              <span>Values save per platform</span>
            )}
          </div>

          <Button
            type="submit"
            variant="secondary"
            loading={isSaving}
            disabled={isSaving}
          >
            <Save className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{isSaving ? "Saving..." : "Save Metrics"}</span>
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
