import { cn } from "@/lib/utils";
import type { HTMLAttributes } from "react";

export function Badge({
  className,
  tone = "neutral",
  ...props
}: HTMLAttributes<HTMLSpanElement> & {
  tone?: "neutral" | "free" | "busy" | "primary";
}) {
  return (
    <span
      className={cn(
        "inline-flex min-h-6 items-center rounded-full px-2.5 text-[11px] font-semibold tracking-wide uppercase",
        tone === "neutral" && "bg-surface-2 text-muted",
        tone === "primary" && "bg-primary text-primary-fg",
        tone === "free" && "bg-free-bg text-free",
        tone === "busy" && "bg-busy-bg text-busy",
        className,
      )}
      {...props}
    />
  );
}
