import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Layouts do not protect a page's RSC payload, so every protected page guards itself.
function pagesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return pagesUnder(full);
    return entry.name === "page.tsx" ? [full] : [];
  });
}

const root = path.resolve(__dirname, "../..");

describe("protected pages guard themselves", () => {
  const cases: [string, RegExp][] = [
    ["app/(admin)/a/(app)", /await requirePlatformRole\("(support|admin)"\)/],
    ["app/(dashboard)/d/(app)", /await requireStoreAccess\(/],
  ];
  for (const [dir, guard] of cases) {
    const pages = pagesUnder(path.join(root, dir));
    it(`finds pages under ${dir}`, () => expect(pages.length).toBeGreaterThan(0));
    for (const page of pages) {
      it(`${path.relative(root, page)} calls its guard`, () => {
        expect(readFileSync(page, "utf8")).toMatch(guard);
      });
    }
  }
});
