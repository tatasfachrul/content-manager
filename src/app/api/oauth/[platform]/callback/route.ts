import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import {
  getPublicAccount,
  upsertAccountTokens,
} from "@/lib/accounts/store";
import { requireOwnerOrResponse } from "@/lib/auth/owner";
import { getAppUrl } from "@/lib/env";
import { getPublisher } from "@/lib/publishers";
import { createClient } from "@/lib/supabase/server";
import {
  SOCIAL_PLATFORMS,
  type PendingAccountSwitch,
  type SocialPlatform,
} from "@/types/content";

interface StoredOAuthState {
  state: string;
  platform: string;
  userId: string;
  codeVerifier?: string;
}

function isSocialPlatform(value: string): value is SocialPlatform {
  return (SOCIAL_PLATFORMS as readonly string[]).includes(value);
}

function resolveAppBaseUrl(request: NextRequest): string {
  try {
    return getAppUrl();
  } catch {
    return request.nextUrl.origin.replace(/\/+$/, "");
  }
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

function sanitizeOAuthMessage(raw: unknown): string {
  const text =
    raw instanceof Error
      ? raw.message
      : typeof raw === "string"
        ? raw
        : "OAuth token exchange failed.";

  const cleaned = text
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(
      /(access_token|refresh_token|client_secret|code_verifier|code)=([^&\s]+)/gi,
      "$1=[redacted]",
    )
    .replace(/https?:\/\/[^\s)]+/gi, "[url]")
    .replace(/\u2014/g, ",")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    return "OAuth connection failed. Try connecting again.";
  }

  return cleaned.length > 240 ? `${cleaned.slice(0, 237)}...` : cleaned;
}

function parseStoredOAuthState(raw: string | undefined): StoredOAuthState | null {
  if (!raw) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return null;
    }

    const record = parsed as Record<string, unknown>;
    if (
      typeof record.state !== "string" ||
      record.state.length === 0 ||
      typeof record.platform !== "string" ||
      record.platform.length === 0 ||
      typeof record.userId !== "string" ||
      record.userId.length === 0
    ) {
      return null;
    }

    if (
      record.codeVerifier !== undefined &&
      typeof record.codeVerifier !== "string"
    ) {
      return null;
    }

    return {
      state: record.state,
      platform: record.platform,
      userId: record.userId,
      ...(typeof record.codeVerifier === "string"
        ? { codeVerifier: record.codeVerifier }
        : {}),
    };
  } catch {
    return null;
  }
}

function clearOAuthStateCookie(
  response: NextResponse,
  platform: SocialPlatform,
): void {
  response.cookies.set(`oauth_state_${platform}`, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/oauth",
    maxAge: 0,
  });
}

function redirectToSettings(
  baseUrl: string,
  params: {
    status: "connected" | "account_changed" | "error";
    platform?: SocialPlatform;
    message?: string;
  },
): NextResponse {
  const url = new URL("/settings", baseUrl);
  url.searchParams.set("oauth_status", params.status);
  if (params.platform) {
    url.searchParams.set("platform", params.platform);
  }
  if (params.message) {
    url.searchParams.set("message", sanitizeOAuthMessage(params.message));
  }

  const response = NextResponse.redirect(url);
  if (params.platform) {
    clearOAuthStateCookie(response, params.platform);
  }
  return response;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ platform: string }> },
) {
  const baseUrl = resolveAppBaseUrl(request);
  const { platform: rawPlatform } = await context.params;
  const validPlatform = isSocialPlatform(rawPlatform) ? rawPlatform : null;

  const auth = await requireOwnerOrResponse();
  if (auth.response) {
    const response = NextResponse.redirect(new URL("/login", baseUrl));
    if (validPlatform) {
      clearOAuthStateCookie(response, validPlatform);
    }
    return response;
  }

  if (!validPlatform) {
    return redirectToSettings(baseUrl, {
      status: "error",
      message: "Unsupported publishing platform.",
    });
  }

  const platform: SocialPlatform = validPlatform;
  const searchParams = request.nextUrl.searchParams;

  const providerError = searchParams.get("error")?.trim();
  if (providerError) {
    const errorDescription = searchParams.get("error_description")?.trim();
    const message =
      providerError === "access_denied"
        ? "Authorization was cancelled at the provider."
        : errorDescription || `Provider returned error: ${providerError}`;
    return redirectToSettings(baseUrl, {
      status: "error",
      platform,
      message,
    });
  }

  const storedState = parseStoredOAuthState(
    request.cookies.get(`oauth_state_${platform}`)?.value,
  );
  if (!storedState) {
    return redirectToSettings(baseUrl, {
      status: "error",
      platform,
      message:
        "OAuth session expired or state cookie is missing. Start the connection again.",
    });
  }

  const code = searchParams.get("code")?.trim() ?? "";
  const returnedState = searchParams.get("state")?.trim() ?? "";

  if (!code || !returnedState) {
    return redirectToSettings(baseUrl, {
      status: "error",
      platform,
      message:
        "Missing authorization code or state parameter from the provider.",
    });
  }

  const stateMatches = timingSafeStringEqual(returnedState, storedState.state);
  const platformMatches = timingSafeStringEqual(platform, storedState.platform);
  const userMatches = timingSafeStringEqual(auth.user.id, storedState.userId);

  if (!stateMatches || !platformMatches || !userMatches) {
    return redirectToSettings(baseUrl, {
      status: "error",
      platform,
      message:
        "OAuth state verification failed (possible CSRF mismatch or expired session). Try connecting again.",
    });
  }

  const publisher = getPublisher(platform);
  if (!publisher.isConfigured()) {
    const missing = publisher.missingEnvVars();
    return redirectToSettings(baseUrl, {
      status: "error",
      platform,
      message: `Missing required environment variables: ${missing.join(", ")}`,
    });
  }

  if (publisher.usesPkce && !storedState.codeVerifier) {
    return redirectToSettings(baseUrl, {
      status: "error",
      platform,
      message: "Missing PKCE verification state. Start the connection again.",
    });
  }

  const redirectUri = `${baseUrl}/api/oauth/${platform}/callback`;

  try {
    const bundle = await publisher.exchangeCode({
      code,
      ...(storedState.codeVerifier
        ? { codeVerifier: storedState.codeVerifier }
        : {}),
      redirectUri,
    });

    const supabase = await createClient();
    const previousAccount = await getPublicAccount(
      supabase,
      auth.user.id,
      platform,
    );

    const nextMetadata: Record<string, unknown> = {
      ...(bundle.metadata ?? {}),
    };
    delete nextMetadata.pendingAccountSwitch;

    let accountChangedWithCache = false;
    const prevExtId = previousAccount?.external_account_id?.trim() || null;
    const newExtId = bundle.externalAccountId?.trim() || null;

    if (prevExtId && newExtId && prevExtId !== newExtId) {
      const { count, error: countError } = await supabase
        .from("external_channel_posts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", auth.user.id)
        .eq("platform", platform)
        .or(
          `external_account_id.is.null,external_account_id.neq.${newExtId}`,
        );

      if (!countError && typeof count === "number" && count > 0) {
        accountChangedWithCache = true;
        const pendingSwitch: PendingAccountSwitch = {
          previousAccountId: prevExtId,
          previousAccountName: previousAccount?.account_name ?? null,
          previousAccountHandle: previousAccount?.account_handle ?? null,
          newAccountId: newExtId,
          newAccountName: bundle.accountName ?? null,
          newAccountHandle: bundle.accountHandle ?? null,
          cachedPostCount: count,
          detectedAt: new Date().toISOString(),
        };
        nextMetadata.pendingAccountSwitch = pendingSwitch;
      }
    }

    await upsertAccountTokens(supabase, {
      userId: auth.user.id,
      platform,
      externalAccountId: bundle.externalAccountId,
      accountName: bundle.accountName,
      accountHandle: bundle.accountHandle,
      accessToken: bundle.accessToken,
      refreshToken: bundle.refreshToken,
      tokenExpiresAt: bundle.expiresAt ?? null,
      scopes: bundle.scopes ?? [],
      status: "connected",
      metadata: nextMetadata,
    });

    return redirectToSettings(baseUrl, {
      status: accountChangedWithCache ? "account_changed" : "connected",
      platform,
    });
  } catch (error) {
    const safeMessage = sanitizeOAuthMessage(error);
    console.error("[oauth/callback]", platform, safeMessage);
    return redirectToSettings(baseUrl, {
      status: "error",
      platform,
      message: safeMessage,
    });
  }
}
