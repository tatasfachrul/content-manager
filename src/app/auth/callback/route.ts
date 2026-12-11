import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "@/lib/env";

function resolveRedirectOrigin(request: NextRequest): string {
  const origin = request.nextUrl.origin;
  const forwardedHost = request.headers.get("x-forwarded-host");

  if (process.env.NODE_ENV !== "development" && forwardedHost) {
    const host = forwardedHost.split(",")[0]?.trim();
    if (host) {
      return `https://${host}`;
    }
  }

  return origin;
}

function resolveSafeNextPath(rawNext: string | null): string {
  if (!rawNext) {
    return "/board";
  }

  if (/^\/(?!\/)/.test(rawNext) && !rawNext.includes("\\")) {
    return rawNext;
  }

  return "/board";
}

function mapProviderErrorCode(
  errorCode: string | null,
  errorDescription: string | null
): "oauth_cancelled" | "signup_disabled" | "oauth_failed" {
  if (errorCode === "access_denied") {
    return "oauth_cancelled";
  }

  const desc = errorDescription?.toLowerCase() ?? "";
  if (desc.includes("signups not allowed") || desc.includes("signup")) {
    return "signup_disabled";
  }

  return "oauth_failed";
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = resolveRedirectOrigin(request);
  const nextPath = resolveSafeNextPath(searchParams.get("next"));

  const providerError = searchParams.get("error");
  const providerErrorDescription = searchParams.get("error_description");
  if (providerError) {
    const mapped = mapProviderErrorCode(providerError, providerErrorDescription);
    return NextResponse.redirect(`${origin}/login?error=${mapped}`);
  }

  const code = searchParams.get("code");
  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=oauth_failed`);
  }

  try {
    const { url, anonKey } = getSupabaseEnv();
    const cookiesToApply: Array<{
      name: string;
      value: string;
      options?: Parameters<NextResponse["cookies"]["set"]>[2];
    }> = [];

    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach((cookie) => {
            cookiesToApply.push(cookie);
          });
        },
      },
    });

    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      console.error("[auth/callback] exchangeCodeForSession failed:", error.message);
      const message = error.message.toLowerCase();
      const mapped =
        message.includes("signups not allowed") || message.includes("signup")
          ? "signup_disabled"
          : "oauth_failed";
      return NextResponse.redirect(`${origin}/login?error=${mapped}`);
    }

    const response = NextResponse.redirect(`${origin}${nextPath}`);
    cookiesToApply.forEach(({ name, value, options }) => {
      response.cookies.set(name, value, options);
    });
    return response;
  } catch (err) {
    console.error(
      "[auth/callback] unexpected error:",
      err instanceof Error ? err.message : "unknown"
    );
    return NextResponse.redirect(`${origin}/login?error=oauth_failed`);
  }
}
