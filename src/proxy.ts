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

async function handleAdmin(request: NextRequest, area: "admin" | "app" = "admin") {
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
    if (area === "app") {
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

/**
 * Old production addresses that should send visitors and search engines to
 * the main site address (NEXT_PUBLIC_SITE_URL) with a permanent redirect, so
 * Google indexes one copy of the site. Preview deployments are not affected.
 */
const LEGACY_HOSTS = new Set(["smart-nexera.vercel.app"]);

function canonicalHostRedirect(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").toLowerCase();
  if (!LEGACY_HOSTS.has(host)) return null;
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  if (!site) return null;
  let target: URL;
  try {
    target = new URL(site);
  } catch {
    return null;
  }
  if (target.host === host) return null;
  const url = new URL(request.nextUrl.pathname + request.nextUrl.search, target.origin);
  return NextResponse.redirect(url, 308);
}

export async function proxy(request: NextRequest) {
  const legacy = canonicalHostRedirect(request);
  if (legacy) return legacy;

  const { pathname } = request.nextUrl;
  if (pathname === "/robots.txt" || pathname === "/sitemap.xml") return NextResponse.next();

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return handleAdmin(request);
  }
  if (pathname === "/app" || pathname.startsWith("/app/")) {
    return handleAdmin(request, "app");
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
    // robots.txt and sitemap.xml too, so the old address redirects them as well
    "/robots.txt",
    "/sitemap.xml",
  ],
};
