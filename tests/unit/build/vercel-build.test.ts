import { describe, expect, it } from "vitest";
import { buildEnv, vercelBuildSteps } from "@/scripts/vercel-build.mjs";

describe("vercelBuildSteps", () => {
  it("migrates and seeds only for production deployments", () => {
    expect(vercelBuildSteps({ VERCEL_ENV: "production" })).toEqual([
      "prisma generate",
      "prisma migrate deploy",
      "prisma db seed",
      "next build",
    ]);
  });

  it("never touches the database for preview, development or unknown builds", () => {
    for (const VERCEL_ENV of ["preview", "development", "", undefined]) {
      expect(vercelBuildSteps({ VERCEL_ENV })).toEqual(["prisma generate", "next build"]);
    }
  });
});

describe("buildEnv", () => {
  it("leaves production and unknown builds untouched", () => {
    expect(buildEnv({ VERCEL_ENV: "production" })).toEqual({ VERCEL_ENV: "production" });
    expect(buildEnv({})).toEqual({});
  });
  it("gives preview builds placeholders that can never reach the real database", () => {
    const env = buildEnv({ VERCEL_ENV: "preview", VERCEL_URL: "matjari-git-x.vercel.app" });
    expect(env.DATABASE_URL).toContain(".invalid");
    expect(env.ROOT_DOMAIN).toBe("matjari-git-x.vercel.app");
    expect(env.TRUSTED_PROXY_HOPS).toBe("1");
  });
});
