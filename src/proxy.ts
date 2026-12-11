import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "@/lib/env";

function isPublicScheduleRoute(pathname: string): boolean {
  return (
    pathname === "/api/schedules" || pathname.startsWith("/api/schedules/")
  );
}

function isLogoutRoute(pathname: string): boolean {
  return pathname === "/api/auth/logout";
}

function isAuthCallbackRoute(pathname: string): boolean {
  return pathname === "/auth/callback" || pathname.startsWith("/auth/callback/");
}

function isPublicLegalRoute(pathname: string): boolean {
  return (
    pathname === "/privacy" ||
    pathname.startsWith("/privacy/") ||
    pathname === "/terms" ||
    pathname.startsWith("/terms/")
  );
}

function isLoginRoute(pathname: string): boolean {
  return pathname === "/login";
}

function isApiRoute(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}

function copyCookies(source: NextResponse, target: NextResponse): NextResponse {
  source.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie);
  });
  return target;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    isPublicScheduleRoute(pathname) ||
    isLogoutRoute(pathname) ||
    isAuthCallbackRoute(pathname) ||
    isPublicLegalRoute(pathname)
  ) {
    return NextResponse.next();
  }

  if (
    pathname === "/" &&
    (request.nextUrl.searchParams.has("code") ||
      request.nextUrl.searchParams.has("error"))
  ) {
    const callbackUrl = new URL("/auth/callback", request.url);
    callbackUrl.search = request.nextUrl.search;
    return NextResponse.redirect(callbackUrl);
  }

  let supabaseEnv: { url: string; anonKey: string };
  try {
    supabaseEnv = getSupabaseEnv();
  } catch {
    if (isLoginRoute(pathname)) {
      return NextResponse.next();
    }

    if (isApiRoute(pathname)) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    return NextResponse.redirect(new URL("/login", request.url));
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(supabaseEnv.url, supabaseEnv.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (isLoginRoute(pathname)) {
    if (user) {
      return copyCookies(
        supabaseResponse,
        NextResponse.redirect(new URL("/board", request.url))
      );
    }

    return supabaseResponse;
  }

  if (isApiRoute(pathname)) {
    if (!user) {
      return copyCookies(
        supabaseResponse,
        NextResponse.json(
          { error: "Authentication required." },
          { status: 401 }
        )
      );
    }

    return supabaseResponse;
  }

  if (!user) {
    return copyCookies(
      supabaseResponse,
      NextResponse.redirect(new URL("/login", request.url))
    );
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
