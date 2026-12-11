import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getAllowedUserEmail, getSupabaseEnv } from "@/lib/env";

function isPublicScheduleRoute(pathname: string): boolean {
  return (
    pathname === "/api/schedules" || pathname.startsWith("/api/schedules/")
  );
}

function isLogoutRoute(pathname: string): boolean {
  return pathname === "/api/auth/logout";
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

function matchesAllowedEmail(email: string | null | undefined): boolean {
  if (!email) {
    return false;
  }

  try {
    return (
      email.trim().toLowerCase() === getAllowedUserEmail().trim().toLowerCase()
    );
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isPublicScheduleRoute(pathname) || isLogoutRoute(pathname)) {
    return NextResponse.next();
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

  const isOwner = Boolean(user && matchesAllowedEmail(user.email));

  if (isLoginRoute(pathname)) {
    if (user && isOwner) {
      return copyCookies(
        supabaseResponse,
        NextResponse.redirect(new URL("/board", request.url))
      );
    }

    if (user && !isOwner) {
      await supabase.auth.signOut();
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

    if (!isOwner) {
      await supabase.auth.signOut();
      return copyCookies(
        supabaseResponse,
        NextResponse.json(
          { error: "This account is not authorized to access this workspace." },
          { status: 403 }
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

  if (!isOwner) {
    await supabase.auth.signOut();
    const unauthorizedUrl = new URL("/login", request.url);
    unauthorizedUrl.searchParams.set("error", "unauthorized");
    return copyCookies(
      supabaseResponse,
      NextResponse.redirect(unauthorizedUrl)
    );
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
