import { Input } from "@/components/ui/input";

/** Compact labelled input for the admin reference forms. */
export function TextField({ id, name, label, defaultValue, dir, required, type, className }: { id: string; name: string; label: string; defaultValue?: string | number | null; dir?: "ltr"; required?: boolean; type?: string; className?: string }) {
  return (
    <div className={`flex flex-col gap-1 ${className ?? ""}`}>
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <Input id={id} name={name} defaultValue={defaultValue ?? ""} dir={dir} required={required} type={type} />
    </div>
  );
}

export function CheckField({ name, label, defaultChecked, value }: { name: string; label: string; defaultChecked?: boolean; value?: string }) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <input type="checkbox" name={name} value={value} defaultChecked={defaultChecked} className="size-4 accent-[var(--primary)]" />
      {label}
    </label>
  );
}
