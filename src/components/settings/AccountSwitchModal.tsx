"use client";

import { useState } from "react";
import { AlertTriangle, RefreshCw, Trash2 } from "lucide-react";
import { PLATFORM_META } from "@/components/layout/PlatformBadge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import type { PendingAccountSwitch, SocialPlatform } from "@/types/content";

function formatAccountIdentity(
  name: string | null,
  handle: string | null,
  fallbackId: string
): string {
  if (name && handle) return `${name} (${handle})`;
  if (name) return name;
  if (handle) return handle;
  return fallbackId;
}

export interface AccountSwitchModalProps {
  open: boolean;
  platform: SocialPlatform;
  pendingSwitch: PendingAccountSwitch;
  onClose: () => void;
  onResolved: () => void;
}

export function AccountSwitchModal({
  open,
  platform,
  pendingSwitch,
  onClose,
  onResolved,
}: AccountSwitchModalProps) {
  const [submittingAction, setSubmittingAction] = useState<
    "clear_and_sync" | "keep" | null
  >(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const meta = PLATFORM_META[platform];
  const isBusy = submittingAction !== null;

  const previousLabel = formatAccountIdentity(
    pendingSwitch.previousAccountName,
    pendingSwitch.previousAccountHandle,
    pendingSwitch.previousAccountId
  );
  const newLabel = formatAccountIdentity(
    pendingSwitch.newAccountName,
    pendingSwitch.newAccountHandle,
    pendingSwitch.newAccountId
  );

  async function handleResolve(action: "clear_and_sync" | "keep") {
    setSubmittingAction(action);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/channel-content/resolve-switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform, action }),
      });

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!response.ok) {
        setErrorMessage(
          payload?.error || "Could not update channel data. Try again."
        );
        setSubmittingAction(null);
        return;
      }

      setSubmittingAction(null);
      onResolved();
      onClose();
    } catch {
      setErrorMessage("Network error while updating channel data. Try again.");
      setSubmittingAction(null);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!isBusy) {
          setErrorMessage(null);
          onClose();
        }
      }}
      title={`Different ${meta.name} account connected`}
      description="Confirm how to handle cached posts from the previous account in this app's database."
      closeOnBackdrop={!isBusy}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <a
            href={`/api/oauth/${platform}/start`}
            className="inline-flex min-h-11 lg:min-h-10 items-center justify-center gap-1.5 rounded-[8px] border border-border-control bg-surface px-3 text-xs font-medium text-text-primary transition-colors duration-150 ease-out hover:border-border-control-hover hover:bg-elevated"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Reconnect different account</span>
          </a>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="md"
              disabled={isBusy}
              loading={submittingAction === "keep"}
              onClick={() => void handleResolve("keep")}
            >
              Keep existing data
            </Button>
            <Button
              variant="destructive"
              size="md"
              disabled={isBusy}
              loading={submittingAction === "clear_and_sync"}
              onClick={() => void handleResolve("clear_and_sync")}
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>
                {submittingAction === "clear_and_sync"
                  ? "Removing & syncing..."
                  : "Remove old DB cache & sync"}
              </span>
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-3.5 text-sm leading-[1.6] text-text-secondary">
        <div className="rounded-[8px] border border-border-subtle bg-canvas p-3 text-xs">
          <div className="flex flex-col gap-1.5">
            <div>
              <span className="text-text-muted">Previous account: </span>
              <span className="font-medium text-text-primary">
                {previousLabel}
              </span>
            </div>
            <div>
              <span className="text-text-muted">New account: </span>
              <span className="font-medium text-text-primary">{newLabel}</span>
            </div>
            <div>
              <span className="text-text-muted">Cached native posts: </span>
              <span className="font-mono tabular-nums font-medium text-text-primary">
                {pendingSwitch.cachedPostCount}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-[8px] border border-status-processing-border border-l-[3px] border-l-status-processing-icon bg-status-processing-bg px-3.5 py-2.5 text-xs leading-[1.5] text-status-processing-fg">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-status-processing-icon"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>
            Removing old channel data only deletes cached posts from this
            app&apos;s database. Nothing on {meta.name} will be modified or
            deleted. Your app-created content items and scripts stay untouched.
          </span>
        </div>

        {errorMessage ? (
          <p
            role="alert"
            className="rounded-[8px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg px-3 py-2 text-xs text-status-failed-fg"
          >
            {errorMessage}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
