import { describe, expect, it } from "vitest";
import { vercelBuildSteps } from "@/scripts/vercel-build.mjs";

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
