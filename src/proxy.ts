import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { defaultLocale, locales } from "@/lib/i18n/config";

function preferredLocale(request: NextRequest) {
  const cookie = request.cookies.get("NEXT_LOCALE")?.value;
  if (cookie && (locales as readonly string[]).includes(cookie)) return cookie;
  const header = request.headers.get("accept-language") ?? "";
  for (const part of header.split(",")) {
    const code = part.split(";")[0].trim().slice(0, 2).toLowerCase();
    if ((locales as readonly string[]).includes(code)) return code;
  }
  return defaultLocale;
}

async function handleAdmin(request: NextRequest, area: "admin" | "app" | "seo" = "admin") {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const path = request.nextUrl.pathname;
  // Invitation pages explain how to sign in, so they are reachable signed out.
  const isLogin = area === "admin" ? path.startsWith("/admin/login") : path.startsWith("/app/invite/");
  if (!url || !key) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Refreshes the session cookie if needed. Authorization (admin role) is
  // enforced again in the admin layout and by Row Level Security.
  const { data } = await supabase.auth.getUser();
  if (!data.user && !isLogin) {
    const redirect = request.nextUrl.clone();
    if (area === "app" || area === "seo") {
      redirect.pathname = `/${preferredLocale(request)}/sign-in`;
      redirect.search = `?next=${encodeURIComponent(path)}`;
    } else {
      redirect.pathname = "/admin/login";
      redirect.search = "";
    }
    return NextResponse.redirect(redirect);
  }
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return handleAdmin(request);
  }
  if (pathname === "/app" || pathname.startsWith("/app/")) {
    return handleAdmin(request, "app");
  }
  if (pathname === "/seo" || pathname.startsWith("/seo/")) {
    return handleAdmin(request, "seo");
  }

  const hasLocale = locales.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`));
  if (hasLocale) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = `/${preferredLocale(request)}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    // Skip API routes, Next internals and files with an extension (images, robots.txt, sitemap.xml...)
    "/((?!api|_next/static|_next/image|.*\\..*).*)",
  ],
};
