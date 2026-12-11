"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Link2,
  Link2Off,
  RefreshCw,
  ShieldAlert,
  Unplug,
} from "lucide-react";
import {
  PLATFORM_META,
  PlatformBadge,
} from "@/components/layout/PlatformBadge";
import { AccountSwitchModal } from "@/components/settings/AccountSwitchModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { parsePendingAccountSwitch } from "@/lib/accounts/switch";
import type { SocialAccountPublic, SocialPlatform } from "@/types/content";

export interface PlatformConnectionCardProps {
  platform: SocialPlatform;
  configured: boolean;
  missingEnvVars: string[];
  initialAccount: SocialAccountPublic | null;
  callbackPath: string;
  renderedAtMs: number;
  autoOpenSwitchModal?: boolean;
}

interface ChannelSpec {
  apiName: string;
  summary: string;
  caveat: string;
}

const CHANNEL_SPECS: Record<SocialPlatform, ChannelSpec> = {
  instagram: {
    apiName: "Meta Graph API (Instagram Reels)",
    summary:
      "Publishes 9:16 Reels via short-lived Cloudflare R2 URLs and polls container encoding status.",
    caveat:
      "Requires an Instagram Business or Creator account linked to a Facebook Page.",
  },
  youtube: {
    apiName: "YouTube Data API v3 (Shorts)",
    summary:
      "Streams vertical clips directly from R2 via resumable uploads with title, tags, and visibility controls.",
    caveat:
      "Unverified Google OAuth apps restrict uploaded Shorts to private visibility until app verification is approved.",
  },
  facebook: {
    apiName: "Meta Graph API (Facebook Reels)",
    summary:
      "Publishes Reels to your linked Facebook Page using the phased upload and readiness polling flow.",
    caveat:
      "Publishes to the Facebook Page linked during Meta authorization.",
  },
  tiktok: {
    apiName: "TikTok Content Posting API v2",
    summary:
      "Streams clips via chunked FILE_UPLOAD with PKCE OAuth token management.",
    caveat:
      "Unaudited TikTok developer apps deliver uploads to TikTok Drafts (Inbox) mode rather than public Direct Post.",
  },
};

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const subscribeNoop = () => () => {};

function formatExpiryTimestamp(iso: string, useLocalTime: boolean): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }

  if (!useLocalTime) {
    return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  let tz = "Local";
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolved) {
      tz = resolved;
    }
  } catch {
    tz = "Local";
  }

  return `${year}-${month}-${day} ${hours}:${minutes} (${tz})`;
}

function formatHandle(handle: string | null): string | null {
  if (!handle) {
    return null;
  }
  const trimmed = handle.trim();
  if (!trimmed) {
    return null;
  }
  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
}

export function PlatformConnectionCard({
  platform,
  configured,
  missingEnvVars,
  initialAccount,
  callbackPath,
  renderedAtMs,
  autoOpenSwitchModal = false,
}: PlatformConnectionCardProps) {
  const router = useRouter();
  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  const [localOverride, setLocalOverride] = useState<{
    baseUpdatedAt: string | null;
    account: SocialAccountPublic | null;
  } | null>(null);
  const [disconnectModalOpen, setDisconnectModalOpen] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);
  const [switchModalOpen, setSwitchModalOpen] = useState(autoOpenSwitchModal);

  const baseUpdatedAt = initialAccount?.updated_at ?? null;
  const account =
    localOverride && localOverride.baseUpdatedAt === baseUpdatedAt
      ? localOverride.account
      : initialAccount;

  const meta = PLATFORM_META[platform];
  const spec = CHANNEL_SPECS[platform];
  const oauthStartHref = `/api/oauth/${platform}/start`;

  const hasActiveRecord =
    account !== null &&
    (account.status === "connected" || account.status === "expired");

  const expiryMs = account?.token_expires_at
    ? Date.parse(account.token_expires_at)
    : Number.NaN;
  const hasValidExpiry = !Number.isNaN(expiryMs);
  const msUntilExpiry = hasValidExpiry ? expiryMs - renderedAtMs : null;

  const isTokenExpired =
    hasActiveRecord &&
    (account.status === "expired" ||
      (msUntilExpiry !== null && msUntilExpiry <= 0));

  const isExpiringSoon =
    hasActiveRecord &&
    !isTokenExpired &&
    msUntilExpiry !== null &&
    msUntilExpiry <= SEVEN_DAYS_MS;

  const daysUntilExpiry =
    msUntilExpiry !== null && msUntilExpiry > 0
      ? Math.max(1, Math.ceil(msUntilExpiry / (24 * 60 * 60 * 1000)))
      : 0;

  const displayHandle = formatHandle(account?.account_handle ?? null);
  const scopesCount = Array.isArray(account?.scopes)
    ? account.scopes.length
    : 0;
  const pendingSwitch = parsePendingAccountSwitch(account?.metadata);
  const scopeHint =
    hasActiveRecord && account
      ? platform === "instagram" &&
        !account.scopes.includes("instagram_manage_insights")
        ? "Optional: set META_ENABLE_IG_INSIGHTS=true and reconnect to sync Instagram Reel views and shares in Content."
        : platform === "tiktok" && !account.scopes.includes("video.list")
          ? "Optional: set TIKTOK_ENABLE_VIDEO_LIST=true and reconnect to sync TikTok videos and metrics in Content."
          : null
      : null;

  async function handleConfirmDisconnect() {
    setIsDisconnecting(true);
    setDisconnectError(null);

    try {
      const response = await fetch(`/api/accounts/${platform}`, {
        method: "DELETE",
      });

      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          payload &&
          typeof payload === "object" &&
          "error" in payload &&
          typeof (payload as { error?: unknown }).error === "string"
            ? (payload as { error: string }).error
            : `Could not disconnect ${meta.name}. Try again.`;
        setDisconnectError(message);
        return;
      }

      const nextAccount =
        payload &&
        typeof payload === "object" &&
        "account" in payload &&
        (payload as { account?: unknown }).account !== undefined
          ? ((payload as { account: SocialAccountPublic | null }).account ??
            null)
          : null;

      setLocalOverride({
        baseUpdatedAt,
        account: nextAccount,
      });
      setDisconnectModalOpen(false);
      router.refresh();
    } catch {
      setDisconnectError(
        `Network error while disconnecting ${meta.name}. Check your connection and try again.`,
      );
    } finally {
      setIsDisconnecting(false);
    }
  }

  let statusBadge: React.ReactNode;
  if (!configured) {
    statusBadge = (
      <Badge
        variant="processing"
        icon={
          <AlertTriangle
            className="h-3 w-3 text-status-processing-icon"
            strokeWidth={1.75}
          />
        }
      >
        Setup Required
      </Badge>
    );
  } else if (isTokenExpired) {
    statusBadge = (
      <Badge
        variant="failed"
        icon={
          <AlertCircle
            className="h-3 w-3 text-status-failed-icon"
            strokeWidth={1.75}
          />
        }
      >
        Token Expired
      </Badge>
    );
  } else if (hasActiveRecord) {
    statusBadge = (
      <Badge
        variant="published"
        icon={
          <CheckCircle2
            className="h-3 w-3 text-status-published-icon"
            strokeWidth={1.75}
          />
        }
      >
        Connected
      </Badge>
    );
  } else {
    statusBadge = (
      <Badge
        variant="neutral"
        icon={
          <Link2Off
            className="h-3 w-3 text-text-secondary"
            strokeWidth={1.75}
          />
        }
      >
        Not Connected
      </Badge>
    );
  }

  return (
    <>
      <Card
        padding="lg"
        className="flex h-full flex-col justify-between gap-4"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PlatformBadge platform={platform} labelMode="full" />
            {statusBadge}
          </div>

          <div className="flex flex-col gap-1.5">
            <h2 className="text-[15px] font-semibold leading-[1.4] text-text-primary">
              {spec.apiName}
            </h2>
            <p className="text-sm leading-[1.6] text-text-secondary">
              {spec.summary}
            </p>
            <p className="text-xs leading-[1.5] text-text-muted">
              Note: {spec.caveat}
            </p>
          </div>

          {!configured ? (
            <div className="flex flex-col gap-3 rounded-[8px] border border-border-subtle bg-canvas p-3.5">
              <div className="flex items-center gap-2 text-xs font-medium text-text-primary">
                <KeyRound
                  className="h-3.5 w-3.5 shrink-0 text-status-processing-icon"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Missing environment variables</span>
              </div>

              <ul
                aria-label={`${meta.name} missing environment variables`}
                className="flex flex-wrap gap-1.5"
              >
                {missingEnvVars.map((envVar) => (
                  <li key={envVar}>
                    <code className="inline-block rounded-[6px] border border-status-processing-border bg-status-processing-bg px-2 py-1 font-mono text-xs font-medium text-status-processing-fg tabular-nums">
                      {envVar}
                    </code>
                  </li>
                ))}
              </ul>

              <div className="flex flex-col gap-1 border-t border-border-subtle pt-2.5">
                <span className="text-xs font-medium text-text-secondary">
                  OAuth callback path
                </span>
                <code className="block rounded-[6px] border border-border-subtle bg-surface px-2.5 py-1.5 font-mono text-xs text-text-primary break-all tabular-nums">
                  {callbackPath}
                </code>
              </div>
            </div>
          ) : hasActiveRecord && account ? (
            <div className="flex flex-col gap-3">
              {isTokenExpired ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-[8px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg px-3.5 py-2.5 text-xs leading-[1.5] text-status-failed-fg"
                >
                  <ShieldAlert
                    className="mt-0.5 h-4 w-4 shrink-0 text-status-failed-icon"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>
                    OAuth token has expired. Reconnect {meta.name} before
                    running scheduled or immediate publishes.
                  </span>
                </div>
              ) : isExpiringSoon ? (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-[8px] border border-status-processing-border border-l-[3px] border-l-status-processing-icon bg-status-processing-bg px-3.5 py-2.5 text-xs leading-[1.5] text-status-processing-fg"
                >
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-status-processing-icon"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>
                    Token expires in {daysUntilExpiry}{" "}
                    {daysUntilExpiry === 1 ? "day" : "days"}. Reconnect soon to
                    avoid interrupted scheduled posts.
                  </span>
                </div>
              ) : null}

              <dl className="grid grid-cols-1 gap-2.5 rounded-[8px] border border-border-subtle bg-canvas p-3.5 text-xs sm:grid-cols-2">
                <div className="flex flex-col gap-0.5 min-w-0">
                  <dt className="text-text-muted">Connected account</dt>
                  <dd className="truncate font-medium text-text-primary">
                    {account.account_name || displayHandle || "Authorized account"}
                  </dd>
                  {displayHandle && account.account_name ? (
                    <dd className="truncate font-mono text-text-secondary tabular-nums">
                      {displayHandle}
                    </dd>
                  ) : null}
                </div>

                <div className="flex flex-col gap-0.5 min-w-0">
                  <dt className="text-text-muted">External account ID</dt>
                  <dd className="font-mono text-text-primary break-all tabular-nums">
                    {account.external_account_id || "Unavailable"}
                  </dd>
                </div>

                <div className="flex flex-col gap-0.5 min-w-0">
                  <dt className="text-text-muted">Granted scopes</dt>
                  <dd className="font-mono text-text-primary tabular-nums">
                    {scopesCount > 0
                      ? `${scopesCount} ${scopesCount === 1 ? "scope" : "scopes"}`
                      : "Default app scopes"}
                  </dd>
                </div>

                <div className="flex flex-col gap-0.5 min-w-0">
                  <dt className="text-text-muted">Token expiry</dt>
                  <dd className="font-mono text-text-primary tabular-nums">
                    {account.token_expires_at ? (
                      <time dateTime={account.token_expires_at}>
                        {formatExpiryTimestamp(
                          account.token_expires_at,
                          mounted,
                        )}
                      </time>
                    ) : (
                      "No fixed expiry"
                    )}
                  </dd>
                </div>
              </dl>

              {scopeHint ? (
                <p className="rounded-[8px] border border-border-subtle bg-canvas px-3 py-2 text-xs leading-[1.5] text-text-secondary">
                  {scopeHint}
                </p>
              ) : null}

              {pendingSwitch ? (
                <div
                  role="status"
                  className="flex flex-col gap-2 rounded-[8px] border border-status-processing-border border-l-[3px] border-l-status-processing-icon bg-status-processing-bg px-3.5 py-2.5 text-xs leading-[1.5] text-status-processing-fg"
                >
                  <span>
                    Different {meta.name} account connected (
                    {pendingSwitch.cachedPostCount} cached native{" "}
                    {pendingSwitch.cachedPostCount === 1 ? "post" : "posts"}{" "}
                    from previous account).
                  </span>
                  <div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setSwitchModalOpen(true)}
                    >
                      Review account switch
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col gap-2.5 rounded-[8px] border border-border-subtle bg-canvas p-3.5">
              <p className="text-xs leading-[1.55] text-text-secondary">
                Environment credentials are configured. Authorize your{" "}
                {meta.name} account to store encrypted OAuth tokens for
                publishing.
              </p>
              <div className="flex flex-col gap-1 border-t border-border-subtle pt-2.5">
                <span className="text-xs font-medium text-text-muted">
                  OAuth callback path
                </span>
                <code className="block rounded-[6px] border border-border-subtle bg-surface px-2.5 py-1.5 font-mono text-xs text-text-secondary break-all tabular-nums">
                  {callbackPath}
                </code>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border-subtle pt-4">
          {!configured ? (
            <p className="text-xs leading-[1.5] text-text-muted">
              Add the missing variables to your environment and redeploy to
              activate OAuth for {meta.name}.
            </p>
          ) : hasActiveRecord ? (
            <>
              <a
                href={oauthStartHref}
                className={[
                  "inline-flex min-h-11 lg:min-h-10 items-center justify-center gap-2 rounded-[8px] px-4 text-sm transition-colors duration-150 ease-out whitespace-nowrap",
                  isTokenExpired
                    ? "bg-accent font-semibold text-accent-ink hover:bg-accent-hover active:scale-[0.99]"
                    : "border border-border-control bg-elevated font-medium text-text-primary hover:border-border-control-hover hover:bg-elevated-hover active:scale-[0.99]",
                ].join(" ")}
              >
                <RefreshCw
                  className="h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Reconnect {meta.shortLabel}</span>
              </a>

              <Button
                variant="destructive"
                size="md"
                onClick={() => {
                  setDisconnectError(null);
                  setDisconnectModalOpen(true);
                }}
              >
                <Unplug
                  className="h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Disconnect</span>
              </Button>
            </>
          ) : (
            <a
              href={oauthStartHref}
              className="inline-flex min-h-11 lg:min-h-10 items-center justify-center gap-2 rounded-[8px] bg-accent px-4 text-sm font-semibold text-accent-ink transition-colors duration-150 ease-out hover:bg-accent-hover active:scale-[0.99] whitespace-nowrap"
            >
              <Link2
                className="h-4 w-4 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Connect {meta.name}</span>
            </a>
          )}
        </div>
      </Card>

      <Modal
        open={disconnectModalOpen}
        onClose={() => {
          if (!isDisconnecting) {
            setDisconnectModalOpen(false);
          }
        }}
        title={`Disconnect ${meta.name}?`}
        description={`Encrypted OAuth tokens for ${meta.name} will be removed from Postgres immediately.`}
        closeOnBackdrop={!isDisconnecting}
        footer={
          <>
            <Button
              variant="secondary"
              size="md"
              disabled={isDisconnecting}
              onClick={() => setDisconnectModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="md"
              loading={isDisconnecting}
              onClick={handleConfirmDisconnect}
            >
              {isDisconnecting ? "Disconnecting..." : `Disconnect ${meta.shortLabel}`}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-sm leading-[1.6] text-text-secondary">
            Any scheduled posts targeting {meta.name} will fail until you
            authorize this channel again. Existing drafts, scripts, and uploaded
            videos stay untouched.
          </p>

          {disconnectError ? (
            <div
              role="alert"
              className="rounded-[8px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg px-3.5 py-2.5 text-xs leading-[1.5] text-status-failed-fg"
            >
              {disconnectError}
            </div>
          ) : null}
        </div>
      </Modal>
      {pendingSwitch ? (
        <AccountSwitchModal
          open={switchModalOpen}
          platform={platform}
          pendingSwitch={pendingSwitch}
          onClose={() => setSwitchModalOpen(false)}
          onResolved={() => {
            setLocalOverride(null);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}
