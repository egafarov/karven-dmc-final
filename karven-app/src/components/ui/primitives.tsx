// SLICE-01A — Minimal shared visual primitives (LEG-007 restrained polish).
// Deliberately small: just Button + Badge, consuming the canonical kv-* tokens from
// globals.css. No design-system rewrite; existing screens keep their own styling and
// adopt these incrementally. Plain presentational components (no "use client"), so they
// are usable from server and client trees alike.
import type { ButtonHTMLAttributes, ReactNode } from "react";

const cx = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(" ");

type ButtonVariant = "primary" | "secondary" | "ghost";
type ButtonSize = "sm" | "md";

const BTN_BASE =
  "inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const BTN_VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-kv-brand text-white hover:bg-kv-brand-strong",
  secondary: "border border-slate-300 bg-white text-slate-700 hover:border-kv-brand",
  ghost: "text-kv-brand-strong hover:bg-slate-100",
};
const BTN_SIZE: Record<ButtonSize, string> = {
  sm: "px-2.5 py-1 text-xs",
  md: "px-3 py-1.5 text-sm",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

/** Canonical button. Defaults to a real <button type="button"> unless overridden. */
export function Button({ variant = "primary", size = "md", type, className, ...rest }: ButtonProps) {
  return (
    <button
      type={type ?? "button"}
      className={cx(BTN_BASE, BTN_VARIANT[variant], BTN_SIZE[size], className)}
      {...rest}
    />
  );
}

type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info";

const BADGE_BASE = "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold";
const BADGE_TONE: Record<BadgeTone, string> = {
  neutral: "bg-kv-neutral-soft text-kv-neutral",
  success: "bg-kv-ok-soft text-kv-ok",
  warning: "bg-kv-warn-soft text-kv-warn",
  danger: "bg-kv-danger-soft text-kv-danger",
  info: "bg-kv-info-soft text-kv-info",
};

export interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}

/** Canonical status pill. Tone conveys meaning; text carries it too (never color-only). */
export function Badge({ tone = "neutral", children, className }: BadgeProps) {
  return <span className={cx(BADGE_BASE, BADGE_TONE[tone], className)}>{children}</span>;
}
