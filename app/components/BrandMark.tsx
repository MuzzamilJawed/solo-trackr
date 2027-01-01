// The SoloTrackr logo: a rising price line ending in a live "tracking" dot.
// One source for every in-app logo. The same geometry is used by public/icon.svg,
// app/icon.tsx (favicon), scripts/gen-icons.cjs (PWA + Android launcher PNGs)
// and scripts/gen-android-splash.py, so keep them in step if it changes.

/** The mark's geometry in a 24×24 box. */
export const MARK_PATH = "M5 16.5 L9.5 12 L13 15 L18.5 9.5";
export const MARK_DOT = { cx: 18.5, cy: 9.5, r: 2.3 };
export const MARK_STROKE = 2.4;

/** Just the white line-and-dot glyph, sized by className (e.g. "w-5 h-5"). */
export function BrandGlyph({ className = "w-5 h-5" }: { className?: string }) {
    return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden focusable="false">
            <path d={MARK_PATH} fill="none" stroke="currentColor" strokeWidth={MARK_STROKE} strokeLinecap="round" strokeLinejoin="round" />
            <circle cx={MARK_DOT.cx} cy={MARK_DOT.cy} r={MARK_DOT.r} fill="currentColor" />
        </svg>
    );
}

const SIZES = {
    sm: { box: "w-9 h-9 rounded-xl", glyph: "w-[22px] h-[22px]" },
    md: { box: "w-10 h-10 rounded-xl", glyph: "w-6 h-6" },
    lg: { box: "w-14 h-14 rounded-2xl", glyph: "w-8 h-8" },
} as const;

/**
 * The logo tile.
 * - "brand": the indigo gradient tile, for light or plain backgrounds.
 * - "glass": a translucent white tile, for use on the gradient sidebar/login panel.
 */
export default function BrandMark({
    size = "md",
    variant = "brand",
    className = "",
}: {
    size?: keyof typeof SIZES;
    variant?: "brand" | "glass";
    className?: string;
}) {
    const s = SIZES[size];
    const look = variant === "glass"
        ? "bg-white/15 ring-1 ring-white/20 shadow-lg shadow-black/20"
        : "bg-brand shadow-lg shadow-accent/25";
    return (
        <span className={`${s.box} ${look} shrink-0 inline-flex items-center justify-center text-white ${className}`}>
            <BrandGlyph className={s.glyph} />
        </span>
    );
}
