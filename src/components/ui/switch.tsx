import { cn } from "@/lib/utils";

export function Switch({
  checked,
  onCheckedChange,
  className,
  ...props
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  className?: string;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "role" | "type">) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-swipe-ignore
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 cursor-pointer touch-manipulation items-center rounded-full p-0.5 outline-none",
        "transition-colors duration-200 motion-reduce:transition-none",
        "focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-surface",
        checked ? "bg-primary" : "bg-muted/35 shadow-[inset_0_0_0_1px_var(--color-border,rgba(0,0,0,0.12))]",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        className={cn(
          "pointer-events-none block size-6 rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.3)]",
          "transition-[transform,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
          checked ? "translate-x-5 bg-primary-fg" : "translate-x-0 bg-white",
        )}
      />
    </button>
  );
}
