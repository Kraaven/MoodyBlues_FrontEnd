import { useId } from "react";
import type { ReactNode } from "react";
import { cn } from "./cn";

/**
 * Two independent columns on lg+ (tiles keep their own height), one column below.
 * Desktop: left tiles, then the danger tile under them; right tiles on the right.
 * Mobile: left, right, danger last. Rendered once, placed with grid areas.
 */
export function SettingsGrid({
  left,
  right,
  danger,
}: {
  left: ReactNode;
  right: ReactNode;
  danger?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 items-start gap-6",
        'lg:grid-cols-2 lg:gap-x-6 lg:gap-y-0 lg:[grid-template-areas:"left_right""danger_right"] lg:grid-rows-[auto_1fr]',
      )}
    >
      <div className="space-y-6 lg:[grid-area:left]">{left}</div>
      <div className="space-y-6 lg:[grid-area:right]">{right}</div>
      {danger && <div className="lg:mt-6 lg:[grid-area:danger]">{danger}</div>}
    </div>
  );
}

/** One titled tile of a settings page. */
export function SettingsTile({
  title,
  lead,
  tone,
  children,
}: {
  title: string;
  lead?: ReactNode;
  tone?: "danger";
  children: ReactNode;
}) {
  const id = useId();
  const danger = tone === "danger";
  return (
    <section
      aria-labelledby={id}
      className={cn(
        "glass rounded-[var(--radius-card)] border p-5 sm:p-6",
        danger ? "border-danger/40" : "border-rule-strong/60",
      )}
    >
      <h2
        id={id}
        className={cn(
          "display text-[20px]",
          danger ? "text-danger-soft" : "text-fg",
        )}
      >
        {title}
      </h2>
      {lead && <p className="mt-1 text-[13px] text-fg-2">{lead}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}
