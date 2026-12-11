import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireOwnerOrResponse } from "@/lib/auth/owner";
import { getAppUrl } from "@/lib/env";
import { getPublisher } from "@/lib/publishers";
import { SOCIAL_PLATFORMS, type SocialPlatform } from "@/types/content";

const OAUTH_STATE_TTL_SECONDS = 600;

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

function redirectToSettingsError(
  baseUrl: string,
  message: string,
  platform?: SocialPlatform,
): NextResponse {
  const url = new URL("/settings", baseUrl);
  url.searchParams.set("oauth_status", "error");
  if (platform) {
    url.searchParams.set("platform", platform);
  }
  url.searchParams.set("message", message.slice(0, 240));
  return NextResponse.redirect(url);
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ platform: string }> },
) {
  const baseUrl = resolveAppBaseUrl(request);

  const auth = await requireOwnerOrResponse();
  if (auth.response) {
    const loginPath =
      auth.response.status === 403 ? "/login?error=unauthorized" : "/login";
    return NextResponse.redirect(new URL(loginPath, baseUrl));
  }

  const { platform: rawPlatform } = await context.params;
  if (!isSocialPlatform(rawPlatform)) {
    return redirectToSettingsError(
      baseUrl,
      "Unsupported publishing platform.",
    );
  }

  const platform: SocialPlatform = rawPlatform;
  const publisher = getPublisher(platform);

  if (!publisher.isConfigured()) {
    const missing = publisher.missingEnvVars();
    return redirectToSettingsError(
      baseUrl,
      `Missing required environment variables: ${missing.join(", ")}`,
      platform,
    );
  }

  const redirectUri = `${baseUrl}/api/oauth/${platform}/callback`;
  const state = randomBytes(32).toString("hex");

  let codeVerifier: string | undefined;
  let codeChallenge: string | undefined;

  if (publisher.usesPkce) {
    codeVerifier = randomBytes(32).toString("base64url");
    codeChallenge = createHash("sha256")
      .update(codeVerifier)
      .digest("base64url");
  }

  let authUrl: string;
  try {
    authUrl = publisher.getAuthUrl({
      state,
      ...(codeChallenge ? { codeChallenge } : {}),
      redirectUri,
    });
  } catch {
    return redirectToSettingsError(
      baseUrl,
      "Could not build provider authorization URL. Check platform credentials.",
      platform,
    );
  }

  const cookiePayload = JSON.stringify({
    state,
    platform,
    userId: auth.user.id,
    ...(codeVerifier ? { codeVerifier } : {}),
  });

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(`oauth_state_${platform}`, cookiePayload, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/oauth",
    maxAge: OAUTH_STATE_TTL_SECONDS,
  });

  return response;
}
