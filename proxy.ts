import { NextResponse, type NextRequest } from "next/server";
import { resolveSection } from "@/server/routing/resolve-section";
import { env } from "@/server/env";

export function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  const { pathname, search } = request.nextUrl;
  const { rewrite } = resolveSection(host, pathname, env.ROOT_DOMAIN);
  const url = request.nextUrl.clone();
  url.pathname = rewrite;
  url.search = search;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
