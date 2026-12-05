/**
 * Vercel build (`npm run vercel-build`). Only production deployments migrate and seed the database:
 * preview and development builds must never touch it (their env may point at production), so they
 * only generate the Prisma client and build.
 */
import { execSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** @param {Record<string, string | undefined>} env */
export function vercelBuildSteps(env) {
  const database = env.VERCEL_ENV === "production" ? ["prisma migrate deploy", "prisma db seed"] : [];
  return ["prisma generate", ...database, "next build"];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const steps = vercelBuildSteps(process.env);
  console.log(`vercel-build (VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"}): ${steps.join(" && ")}`);
  for (const step of steps) execSync(`npx ${step}`, { stdio: "inherit" });
}
