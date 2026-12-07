import { NextResponse, type NextRequest } from "next/server";
import { isInternalPath, requestHost, resolveSection, routingOptions } from "@/server/routing/resolve-section";
import { authSectionOf, sessionCookieName, sessionCookieRefresh } from "@/server/auth/session-cookie-policy";
import { env } from "@/server/env";

export function proxy(request: NextRequest) {
  const host = requestHost(request.headers.get("host"), request.headers.get("x-forwarded-host"), env.ROOT_DOMAIN);
  const { pathname, search } = request.nextUrl;
  if (isInternalPath(pathname)) return new NextResponse(null, { status: 404 });
  const { section, rewrite } = resolveSection(
    host,
    pathname,
    env.ROOT_DOMAIN,
    routingOptions({ nodeEnv: env.NODE_ENV, previewPathRouting: env.PREVIEW_PATH_ROUTING }),
  );
  const url = request.nextUrl.clone();
  url.pathname = rewrite;
  url.search = search;
  const response = NextResponse.rewrite(url);
  // Keep the section's browser cookie in step with the server-side sliding session (DB is the
  // source of truth).
  const authSection = authSectionOf(section);
  const refresh = authSection
    ? sessionCookieRefresh({
        method: request.method,
        section: authSection,
        token: request.cookies.get(sessionCookieName(authSection))?.value,
        now: Date.now(),
        secure: env.NODE_ENV === "production",
      })
    : null;
  if (refresh) response.cookies.set(refresh.name, refresh.value, refresh.options);
  return response;
}

export const config = {
  matcher: ["/((?!(?:api|_next)(?:/|$)|[^/]+\\.(?:ico|png|jpe?g|svg|webp|gif|css|js|map|txt|xml|woff2?|webmanifest)$).*)"],
};
