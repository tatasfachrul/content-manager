import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "destructive";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-accent-ink font-semibold enabled:hover:bg-accent-hover enabled:active:scale-[0.99]",
  secondary:
    "bg-elevated text-text-primary font-medium border border-border-control enabled:hover:bg-elevated-hover enabled:hover:border-border-control-hover enabled:active:scale-[0.99]",
  ghost:
    "bg-transparent text-text-secondary font-medium enabled:hover:bg-elevated enabled:hover:text-text-primary enabled:active:scale-[0.99]",
  destructive:
    "bg-status-failed-bg text-status-failed-fg font-medium border border-status-failed-icon enabled:hover:bg-status-failed-hover enabled:active:scale-[0.99]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-11 lg:min-h-9 px-3 text-xs gap-1.5",
  md: "min-h-11 lg:min-h-10 px-4 text-sm gap-2",
  lg: "min-h-11 px-5 text-sm gap-2",
  icon: "min-h-11 min-w-11 lg:min-h-10 lg:min-w-10 p-2",
};

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  disabled,
  type = "button",
  className = "",
  children,
  ...props
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={[
        "inline-flex items-center justify-center rounded-[8px] transition-colors duration-150 ease-out select-none whitespace-nowrap",
        "disabled:opacity-50",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </button>
  );
}
