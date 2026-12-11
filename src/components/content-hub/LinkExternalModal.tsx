"use client";

import { useState } from "react";
import { Link2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { PLATFORM_META } from "@/components/layout/PlatformBadge";
import type {
  LinkableContentOption,
  MergedChannelItem,
} from "@/types/content";

export interface LinkExternalModalProps {
  open: boolean;
  item: MergedChannelItem | null;
  options: LinkableContentOption[];
  onClose: () => void;
  onLinked: () => void;
}

export function LinkExternalModal({
  open,
  item,
  options,
  onClose,
  onLinked,
}: LinkExternalModalProps) {
  const [selectedContentId, setSelectedContentId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const platform = item?.platforms[0];
  const platformName = platform ? PLATFORM_META[platform].name : "channel";

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!item?.externalRecordId || !selectedContentId) {
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/channel-content/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          externalRecordId: item.externalRecordId,
          contentItemId: selectedContentId,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!response.ok) {
        setErrorMessage(
          payload?.error || "Could not link this post to the selected item."
        );
        setSubmitting(false);
        return;
      }

      setSelectedContentId("");
      setSubmitting(false);
      onLinked();
      onClose();
    } catch {
      setErrorMessage("Network error while linking post. Try again.");
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) {
          setErrorMessage(null);
          setSelectedContentId("");
          onClose();
        }
      }}
      title="Link native post to app content"
      description={`Attach this ${platformName} post to an existing Content Studio item so its views and engagement merge into the expandable row.`}
      closeOnBackdrop={!submitting}
      footer={
        <>
          <Button
            variant="secondary"
            size="md"
            disabled={submitting}
            onClick={() => {
              setErrorMessage(null);
              setSelectedContentId("");
              onClose();
            }}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="link-external-post-form"
            variant="primary"
            size="md"
            loading={submitting}
            disabled={!selectedContentId || options.length === 0}
          >
            <Link2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{submitting ? "Linking..." : "Link post"}</span>
          </Button>
        </>
      }
    >
      <form
        id="link-external-post-form"
        onSubmit={handleSubmit}
        className="flex flex-col gap-4"
      >
        {item ? (
          <div className="rounded-[8px] border border-border-subtle bg-canvas p-3">
            <p className="text-xs font-medium text-text-muted">
              {item.originRemark ?? `Posted via ${platformName} app`}
            </p>
            <p className="mt-1 text-sm font-semibold text-text-primary break-words">
              {item.title}
            </p>
          </div>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="link-target-content"
            className="text-xs font-medium text-text-secondary"
          >
            Select app content item
          </label>
          {options.length > 0 ? (
            <select
              id="link-target-content"
              value={selectedContentId}
              onChange={(event) => setSelectedContentId(event.target.value)}
              className="w-full min-h-11 lg:min-h-10 rounded-[8px] border border-border-control bg-surface px-3 text-sm text-text-primary focus:outline-none"
              required
            >
              <option value="">Choose a content item...</option>
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.title} ({option.stage})
                </option>
              ))}
            </select>
          ) : (
            <p className="text-sm text-text-secondary">
              No content items exist in your workspace yet. Create one from the
              Board first.
            </p>
          )}
        </div>

        {errorMessage ? (
          <p
            role="alert"
            className="rounded-[8px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg px-3 py-2 text-xs text-status-failed-fg"
          >
            {errorMessage}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
