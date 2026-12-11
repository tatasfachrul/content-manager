"use client";

import { useState, type FormEvent } from "react";
import {
  CONTENT_STAGES,
  type ContentItemWithPlatforms,
  type ContentStage,
} from "@/types/content";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";

const STAGE_LABELS: Record<ContentStage, string> = {
  idea: "Idea",
  scripting: "Scripting",
  filming: "Filming",
  editing: "Editing",
  ready: "Ready",
  posted: "Posted",
};

function parseTagsInput(raw: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];

  for (const part of raw.split(",")) {
    const trimmed = part.trim().slice(0, 50);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(trimmed);
    if (tags.length >= 30) break;
  }

  return tags;
}

export interface NewContentModalProps {
  open: boolean;
  onClose: () => void;
  defaultStage?: ContentStage;
  onCreated: (item: ContentItemWithPlatforms) => void;
}

interface NewContentFormProps {
  defaultStage: ContentStage;
  onClose: () => void;
  onCreated: (item: ContentItemWithPlatforms) => void;
  onSubmittingChange: (submitting: boolean) => void;
  submitting: boolean;
}

function NewContentForm({
  defaultStage,
  onClose,
  onCreated,
  onSubmittingChange,
  submitting,
}: NewContentFormProps) {
  const [title, setTitle] = useState("");
  const [stage, setStage] = useState<ContentStage>(defaultStage);
  const [hook, setHook] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [titleError, setTitleError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setTitleError("Enter a title for this piece.");
      return;
    }

    setTitleError(null);
    setSubmitError(null);
    onSubmittingChange(true);

    const trimmedHook = hook.trim();
    const tags = parseTagsInput(tagsInput);

    try {
      const response = await fetch("/api/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          stage,
          hook: trimmedHook ? trimmedHook : null,
          tags,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        item?: ContentItemWithPlatforms;
        error?: string;
      } | null;

      if (!response.ok || !payload?.item) {
        setSubmitError(
          payload?.error ?? "Could not create content item. Try again.",
        );
        onSubmittingChange(false);
        return;
      }

      onSubmittingChange(false);
      onCreated(payload.item);
    } catch {
      setSubmitError("Network error while creating content. Try again.");
      onSubmittingChange(false);
    }
  }

  return (
    <form
      id="new-content-form"
      onSubmit={handleSubmit}
      noValidate
      className="flex flex-col gap-4"
    >
      {submitError ? (
        <div
          role="alert"
          className="rounded-[8px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg px-3.5 py-2.5 text-sm leading-[1.5] text-status-failed-fg"
        >
          {submitError}
        </div>
      ) : null}

      <Input
        label="Title"
        name="title"
        required
        maxLength={200}
        placeholder="3 framing mistakes killing retention"
        value={title}
        onChange={(event) => {
          setTitle(event.target.value);
          if (titleError) setTitleError(null);
        }}
        error={titleError ?? undefined}
        disabled={submitting}
      />

      <Select
        label="Stage"
        name="stage"
        value={stage}
        onChange={(event) => setStage(event.target.value as ContentStage)}
        disabled={submitting}
      >
        {CONTENT_STAGES.map((stageOption) => (
          <option key={stageOption} value={stageOption}>
            {STAGE_LABELS[stageOption]}
          </option>
        ))}
      </Select>

      <Textarea
        label="Opening hook"
        name="hook"
        rows={3}
        maxLength={2000}
        placeholder="Stop lighting your talking head from directly overhead."
        hint="Optional first 2-3 seconds spoken or on-screen hook."
        value={hook}
        onChange={(event) => setHook(event.target.value)}
        disabled={submitting}
      />

      <Input
        label="Tags"
        name="tags"
        placeholder="lighting, tutorial, camera"
        hint="Separate tags with commas. Duplicates are removed automatically."
        value={tagsInput}
        onChange={(event) => setTagsInput(event.target.value)}
        disabled={submitting}
      />

      <div className="mt-2 flex items-center justify-end gap-3 border-t border-border-subtle pt-4">
        <Button
          type="button"
          variant="secondary"
          onClick={onClose}
          disabled={submitting}
        >
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={submitting}>
          {submitting ? "Creating..." : "Create content"}
        </Button>
      </div>
    </form>
  );
}

export function NewContentModal({
  open,
  onClose,
  defaultStage = "idea",
  onCreated,
}: NewContentModalProps) {
  const [submitting, setSubmitting] = useState(false);

  function handleClose() {
    if (!submitting) {
      onClose();
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="New content piece"
      description="Create a short-form video entry with platform drafts for Instagram, YouTube Shorts, Facebook, and TikTok."
      closeOnBackdrop={!submitting}
    >
      {open ? (
        <NewContentForm
          key={defaultStage}
          defaultStage={defaultStage}
          onClose={handleClose}
          onCreated={onCreated}
          onSubmittingChange={setSubmitting}
          submitting={submitting}
        />
      ) : null}
    </Modal>
  );
}
