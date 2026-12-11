import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertCircle, CheckCircle2, Lock, X } from "lucide-react";
import { listPublicAccounts } from "@/lib/accounts/store";
import { OwnerAuthError, requireOwner } from "@/lib/auth/owner";
import { getAppUrl } from "@/lib/env";
import { getAllPlatformReadiness } from "@/lib/publishers";
import { createClient } from "@/lib/supabase/server";
import { PLATFORM_META } from "@/components/layout/PlatformBadge";
import { PlatformConnectionCard } from "@/components/settings/PlatformConnectionCard";
import {
  SOCIAL_PLATFORMS,
  type SocialAccountPublic,
  type SocialPlatform,
} from "@/types/content";

export const metadata: Metadata = {
  title: "Channel Connections",
};

type SearchParamsRecord = Record<string, string | string[] | undefined>;

function firstSearchParam(
  value: string | string[] | undefined,
): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (Array.isArray(value) && typeof value[0] === "string") {
    const trimmed = value[0].trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

function isSocialPlatform(value: string | null): value is SocialPlatform {
  return (
    value !== null && (SOCIAL_PLATFORMS as readonly string[]).includes(value)
  );
}

function sanitizeBannerMessage(message: string | null): string | null {
  if (!message) {
    return null;
  }
  const cleaned = message.replace(/\u2014/g, ",").trim();
  if (!cleaned) {
    return null;
  }
  return cleaned.length > 240 ? `${cleaned.slice(0, 237)}...` : cleaned;
}

function resolveOptionalAppUrl(): string | null {
  try {
    return getAppUrl();
  } catch {
    return null;
  }
}

async function loadOwnerAccounts(userId: string): Promise<{
  accounts: SocialAccountPublic[];
  loadedAtMs: number;
}> {
  const supabase = await createClient();
  const accounts = await listPublicAccounts(supabase, userId);
  return { accounts, loadedAtMs: Date.now() };
}

function SettingsSkeleton() {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p className="text-sm text-text-secondary">
          Loading channel connections...
        </p>
        <div className="h-7 w-52 rounded-[8px] border border-border-subtle bg-surface" />
        <div className="h-4 w-80 max-w-full rounded-[6px] bg-elevated" />
      </div>

      <div className="h-14 rounded-[12px] border border-border-subtle bg-surface" />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {SOCIAL_PLATFORMS.map((platform) => (
          <div
            key={platform}
            className="flex min-h-[280px] flex-col justify-between rounded-[10px] border border-border-subtle bg-surface p-5"
          >
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <div className="h-7 w-36 rounded-[6px] bg-elevated" />
                <div className="h-6 w-24 rounded-[6px] bg-elevated" />
              </div>
              <div className="flex flex-col gap-2">
                <div className="h-4 w-56 rounded-[6px] bg-elevated" />
                <div className="h-4 w-full rounded-[6px] bg-elevated" />
              </div>
              <div className="h-24 rounded-[8px] border border-border-subtle bg-canvas" />
            </div>
            <div className="h-10 w-40 rounded-[8px] bg-elevated" />
          </div>
        ))}
      </div>
    </div>
  );
}

function SettingsLoadError({ message }: { message: string }) {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-text-primary">
          Channel Connections
        </h1>
      </header>

      <div
        role="alert"
        className="flex flex-col items-start justify-between gap-4 rounded-[12px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg p-5 sm:flex-row sm:items-center"
      >
        <div className="flex items-start gap-3">
          <AlertCircle
            className="mt-0.5 h-5 w-5 shrink-0 text-status-failed-icon"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div className="flex flex-col gap-1">
            <h2 className="text-[16px] font-semibold leading-[1.35] text-status-failed-fg">
              Could not load channel connections
            </h2>
            <p className="text-sm leading-[1.6] text-status-failed-fg">
              {message}
            </p>
          </div>
        </div>

        <Link
          href="/settings"
          className="inline-flex min-h-11 lg:min-h-10 shrink-0 items-center justify-center rounded-[8px] border border-status-failed-icon bg-canvas px-4 text-sm font-medium text-text-primary transition-colors duration-150 ease-out hover:bg-elevated"
        >
          Retry
        </Link>
      </div>
    </div>
  );
}

async function SettingsContent({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  let userId = "";

  try {
    const user = await requireOwner();
    userId = user.id;
  } catch (error) {
    if (error instanceof OwnerAuthError) {
      redirect("/login");
    }
    throw error;
  }

  const resolvedSearchParams = await searchParams;
  const oauthStatus = firstSearchParam(resolvedSearchParams.oauth_status);
  const rawPlatform = firstSearchParam(resolvedSearchParams.platform);
  const oauthPlatform = isSocialPlatform(rawPlatform) ? rawPlatform : null;
  const oauthMessage = sanitizeBannerMessage(
    firstSearchParam(resolvedSearchParams.message),
  );

  let accounts: SocialAccountPublic[];
  let renderedAtMs: number;
  try {
    const loaded = await loadOwnerAccounts(userId);
    accounts = loaded.accounts;
    renderedAtMs = loaded.loadedAtMs;
  } catch {
    return (
      <SettingsLoadError message="Database query failed while loading connected accounts. Refresh the page or verify your Supabase connection." />
    );
  }

  const readinessList = getAllPlatformReadiness();
  const readinessByPlatform = new Map(
    readinessList.map((entry) => [entry.platform, entry]),
  );
  const accountByPlatform = new Map(
    accounts.map((account) => [account.platform, account]),
  );

  const configuredCount = readinessList.filter((item) => item.configured).length;
  const connectedCount = accounts.filter(
    (account) => account.status === "connected",
  ).length;
  const appUrl = resolveOptionalAppUrl();

  const platformLabel = oauthPlatform
    ? PLATFORM_META[oauthPlatform].name
    : "Channel";

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-text-primary">
          Channel Connections
        </h1>
        <p className="max-w-2xl text-sm leading-[1.6] text-text-secondary">
          Connect Instagram Reels, YouTube Shorts, Facebook Reels, and TikTok
          independently as developer credentials become ready. Unconfigured
          channels stay isolated without blocking your planning workspace.
        </p>
      </header>

      {oauthStatus === "connected" || oauthStatus === "account_changed" ? (
        <div
          role="status"
          className="flex flex-col items-start justify-between gap-3 rounded-[12px] border border-status-published-border border-l-[3px] border-l-status-published-icon bg-status-published-bg px-4 py-3.5 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2
              className="mt-0.5 h-5 w-5 shrink-0 text-status-published-icon"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="flex flex-col gap-0.5">
              <p className="text-sm font-semibold text-status-published-fg">
                {oauthStatus === "account_changed"
                  ? `Different ${platformLabel} account connected`
                  : `${platformLabel} connected`}
              </p>
              <p className="text-xs leading-[1.5] text-status-published-fg">
                {oauthStatus === "account_changed"
                  ? "Confirm whether to remove cached posts from the previous account in this app's database."
                  : "Encrypted OAuth tokens were saved and this channel is ready for immediate and scheduled publishing."}
              </p>
            </div>
          </div>

          <Link
            href="/settings"
            aria-label="Dismiss connection status message"
            className="inline-flex min-h-11 lg:min-h-9 shrink-0 items-center gap-1.5 rounded-[8px] border border-status-published-border bg-surface/75 px-3 text-xs font-medium text-status-published-fg transition-colors duration-150 ease-out hover:bg-surface"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Dismiss</span>
          </Link>
        </div>
      ) : null}

      {oauthStatus === "error" ? (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-[12px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg px-4 py-3.5 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-status-failed-icon"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="flex flex-col gap-0.5">
              <p className="text-sm font-semibold text-status-failed-fg">
                Could not connect {platformLabel}
              </p>
              <p className="text-xs leading-[1.5] text-status-failed-fg">
                {oauthMessage ||
                  "OAuth authorization did not complete. Verify your app credentials and try again."}
              </p>
            </div>
          </div>

          <Link
            href="/settings"
            aria-label="Dismiss error message"
            className="inline-flex min-h-11 lg:min-h-9 shrink-0 items-center gap-1.5 rounded-[8px] border border-status-failed-border bg-canvas/40 px-3 text-xs font-medium text-status-failed-fg transition-colors duration-150 ease-out hover:bg-canvas/70"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Dismiss</span>
          </Link>
        </div>
      ) : null}

      <div className="flex flex-col justify-between gap-3 rounded-[12px] border border-border-subtle bg-surface px-4 py-3.5 sm:flex-row sm:items-center">
        <div className="flex items-start gap-2.5 text-xs leading-[1.55] text-text-secondary">
          <Lock
            className="mt-0.5 h-4 w-4 shrink-0 text-text-muted"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>
            OAuth access and refresh tokens are encrypted server-side with
            AES-256-GCM before saving to Postgres and are never sent to the
            browser.
          </span>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
          <span className="rounded-[6px] border border-border-subtle bg-elevated px-2.5 py-1 text-text-primary">
            {configuredCount}/{SOCIAL_PLATFORMS.length} configured
          </span>
          <span className="rounded-[6px] border border-border-subtle bg-elevated px-2.5 py-1 text-text-primary">
            {connectedCount}/{SOCIAL_PLATFORMS.length} connected
          </span>
        </div>
      </div>

      <section
        aria-label="Target publishing platforms"
        className="grid grid-cols-1 gap-4 md:grid-cols-2"
      >
        {SOCIAL_PLATFORMS.map((platform) => {
          const readiness = readinessByPlatform.get(platform) ?? {
            platform,
            configured: false,
            missingEnvVars: [],
          };
          const account = accountByPlatform.get(platform) ?? null;
          const callbackPath = appUrl
            ? `${appUrl}/api/oauth/${platform}/callback`
            : `/api/oauth/${platform}/callback`;

          return (
            <PlatformConnectionCard
              key={platform}
              platform={platform}
              configured={readiness.configured}
              missingEnvVars={readiness.missingEnvVars}
              initialAccount={account}
              callbackPath={callbackPath}
              renderedAtMs={renderedAtMs}
              autoOpenSwitchModal={
                oauthStatus === "account_changed" && oauthPlatform === platform
              }
            />
          );
        })}
      </section>
    </div>
  );
}

export default function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <SettingsContent searchParams={searchParams} />
    </Suspense>
  );
}
