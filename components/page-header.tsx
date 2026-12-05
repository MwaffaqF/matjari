import type { ReactNode } from "react";
import { LocaleSwitch } from "@/components/locale-switch";
import { ThemeToggle } from "@/components/theme-toggle";

/** Top bar with a title area plus the language and theme switches. */
export function PageHeader({ children }: { children: ReactNode }) {
  return (
    <header className="flex items-center justify-between gap-2 border-b bg-card px-4 py-2">
      <div className="min-w-0 truncate font-heading text-lg font-bold">{children}</div>
      <div className="flex shrink-0 items-center gap-2">
        <LocaleSwitch />
        <ThemeToggle />
      </div>
    </header>
  );
}
