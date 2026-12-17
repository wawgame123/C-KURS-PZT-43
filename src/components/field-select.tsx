import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useId, type SelectHTMLAttributes } from "react";

export function FieldSelect({
  label,
  hint,
  className,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: string }) {
  const labelId = useId();
  const hintId = `${labelId}-hint`;
  return (
    <label className="group/field-select block min-w-0" data-swipe-ignore>
      <span id={labelId} className="mb-1.5 block text-xs font-medium tracking-wide text-muted">
        {label}
      </span>
      <span className="relative block">
        <select
          aria-labelledby={labelId}
          aria-describedby={hint ? hintId : undefined}
          className={cn(
            "h-11 w-full min-w-0 appearance-none rounded-xl bg-surface-2 px-3 pr-9 text-sm text-fg shadow-[var(--shadow-border)] outline-none transition-[box-shadow] duration-150",
            "focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50",
            className,
          )}
          {...props}
        />
        <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" />
        {hint && (
          <span
            id={hintId}
            role="tooltip"
            className="pointer-events-none invisible absolute inset-x-0 top-full z-30 mt-1 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-fg shadow-[var(--shadow-border)] group-hover/field-select:visible group-focus-within/field-select:visible"
          >
            {hint}
          </span>
        )}
      </span>
    </label>
  );
}
