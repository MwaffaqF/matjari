import { NextResponse, type NextRequest } from "next/server";
import { isInternalPath, requestHost, resolveSection } from "@/server/routing/resolve-section";
import { env } from "@/server/env";

export function proxy(request: NextRequest) {
  const host = requestHost(request.headers.get("host"), request.headers.get("x-forwarded-host"), env.ROOT_DOMAIN);
  const { pathname, search } = request.nextUrl;
  if (isInternalPath(pathname)) return new NextResponse(null, { status: 404 });
  const { rewrite } = resolveSection(host, pathname, env.ROOT_DOMAIN, {
    devFallbacks: process.env.NODE_ENV !== "production",
  });
  const url = request.nextUrl.clone();
  url.pathname = rewrite;
  url.search = search;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/((?!(?:api|_next)(?:/|$)|.*\\.(?:ico|png|jpe?g|svg|webp|gif|css|js|map|txt|xml|woff2?|webmanifest)$).*)"],
};
