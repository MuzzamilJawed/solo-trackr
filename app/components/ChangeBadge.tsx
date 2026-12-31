import { TRI, direction } from "../lib/change";

interface ChangeBadgeProps {
    /** Percentage, or an absolute amount when `format` / `suffix=""` is given. */
    value: number | null | undefined;
    decimals?: number;
    /** "pill" = tinted background, "text" = coloured text only. */
    variant?: "pill" | "text";
    suffix?: string;
    /** Leading ▲/▼ (default). With false, a +/− sign is shown instead. */
    showArrow?: boolean;
    /**
     * Money mode: formats the ABSOLUTE value (e.g. v => `Rs ${v.toLocaleString()}`)
     * and the sign goes in front of the whole thing: "−Rs 67,956", never "Rs.-67,956".
     */
    format?: (abs: number) => string;
    className?: string;
}

/**
 * The single way to show a move: same arrows, colours and flat (0.00) handling
 * everywhere. Colours come from the --up / --down / --flat tokens.
 */
export default function ChangeBadge({ value, decimals = 2, variant = "text", suffix = "%", showArrow = true, format, className = "" }: ChangeBadgeProps) {
    const dir = direction(value, decimals);
    const abs = value == null || !Number.isFinite(value) ? null : Math.abs(value);
    const sign = dir === "up" ? "+" : dir === "down" ? "−" : "";
    const body = abs == null ? "—" : format ? format(abs) : `${abs.toFixed(decimals)}${suffix}`;
    const label = abs == null ? body : `${showArrow ? "" : sign}${body}`;
    const spoken = abs == null ? "no data" : dir === "flat" ? `unchanged, ${body}` : `${dir === "up" ? "up" : "down"} ${body}`;
    return (
        <span className={`chg chg-${dir} ${variant === "pill" ? "chg-pill" : ""} ${className}`} aria-label={spoken}>
            {showArrow && abs != null && <span aria-hidden className="text-[0.8em]">{TRI[dir]}</span>}
            <span aria-hidden>{label}</span>
        </span>
    );
}
