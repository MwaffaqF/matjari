import { cn } from "@/lib/utils";

/** Placeholder Matjari logo: a rounded pomegranate square with a gold shop-front outline. Decorative. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden focusable="false" viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)}>
      <rect width="32" height="32" rx="9" className="fill-primary" />
      <g fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="stroke-accent">
        <path d="M7.5 13.5 9.5 8.5h13l2 5" />
        <path d="M7.5 13.5q2.25 2.6 4.5 0 2.25 2.6 4 0 2.25 2.6 4 0 2.25 2.6 4.5 0" />
        <path d="M9.5 16v8h13v-8" />
        <path d="M14 24v-4.5h4V24" />
      </g>
    </svg>
  );
}
