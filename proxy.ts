import { NextResponse, type NextRequest } from "next/server";
import { isInternalPath, requestHost, resolveSection, routingOptions } from "@/server/routing/resolve-section";
import { SESSION_COOKIE, sessionCookieRefresh } from "@/server/auth/session-cookie-policy";
import { env } from "@/server/env";

export function proxy(request: NextRequest) {
  const host = requestHost(request.headers.get("host"), request.headers.get("x-forwarded-host"), env.ROOT_DOMAIN);
  const { pathname, search } = request.nextUrl;
  if (isInternalPath(pathname)) return new NextResponse(null, { status: 404 });
  const { rewrite } = resolveSection(
    host,
    pathname,
    env.ROOT_DOMAIN,
    routingOptions({ nodeEnv: env.NODE_ENV, previewPathRouting: env.PREVIEW_PATH_ROUTING }),
  );
  const url = request.nextUrl.clone();
  url.pathname = rewrite;
  url.search = search;
  const response = NextResponse.rewrite(url);
  // Keep the browser cookie in step with the server-side sliding session (DB is the source of truth).
  const refresh = sessionCookieRefresh({
    method: request.method,
    token: request.cookies.get(SESSION_COOKIE)?.value,
    now: Date.now(),
    secure: env.NODE_ENV === "production",
  });
  if (refresh) response.cookies.set(refresh.name, refresh.value, refresh.options);
  return response;
}

export const config = {
  matcher: ["/((?!(?:api|_next)(?:/|$)|.*\\.(?:ico|png|jpe?g|svg|webp|gif|css|js|map|txt|xml|woff2?|webmanifest)$).*)"],
};
