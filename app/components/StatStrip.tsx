import type { LucideIcon } from "lucide-react";

export interface StatStripItem {
    label: string;
    value: React.ReactNode;
    icon?: LucideIcon;
}

/**
 * A row of small counts in one card, split by hairlines — for summary numbers
 * that don't each earn a full StatCard (profile activity, admin totals).
 *
 * `cols` is the static Tailwind grid class for sm and up (e.g. "sm:grid-cols-5").
 * Below sm the strip becomes a label/value list, which reads better on a phone
 * than a 2-column grid with an orphan tile.
 */
export default function StatStrip({
    items,
    cols,
    footer,
    className = "",
}: {
    items: StatStripItem[];
    cols: string;
    footer?: React.ReactNode;
    className?: string;
}) {
    return (
        <div className={`card overflow-hidden ${className}`}>
            <dl className={`grid grid-cols-1 ${cols} divide-y sm:divide-y-0 sm:divide-x divide-zinc-100 dark:divide-white/5`}>
                {items.map(({ label, value, icon: Icon }) => (
                    <div
                        key={label}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 min-h-12 sm:flex-col sm:items-start sm:justify-between sm:gap-3 sm:px-5 sm:py-4"
                    >
                        {/* Phones: icon beside the label; wider: icon above it, so
                            long labels get the full cell width. */}
                        <dt className="eyebrow flex items-center gap-2 min-w-0 sm:flex-col sm:items-start sm:gap-2.5">
                            {Icon && (
                                <span className="w-7 h-7 rounded-lg bg-accent/10 text-accent flex items-center justify-center shrink-0" aria-hidden>
                                    <Icon className="w-3.5 h-3.5" strokeWidth={2.25} />
                                </span>
                            )}
                            <span className="leading-snug">{label}</span>
                        </dt>
                        <dd className="num font-bold text-fg text-lg sm:text-2xl leading-none shrink-0">{value}</dd>
                    </div>
                ))}
            </dl>
            {footer && (
                <div className="px-4 sm:px-5 py-2.5 border-t border-zinc-100 dark:border-white/5 page-subtitle">
                    {footer}
                </div>
            )}
        </div>
    );
}
