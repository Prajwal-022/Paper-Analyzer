import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium border transition-colors",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--bg-chip)] text-[var(--text-primary)] border-[var(--border-color)]",
        subtle:
          "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-color)]",
        warning:
          "bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)]",
        danger:
          "bg-[var(--danger-bg)] text-[var(--danger-text)] border-current/25",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant, className }))} {...props} />;
}
