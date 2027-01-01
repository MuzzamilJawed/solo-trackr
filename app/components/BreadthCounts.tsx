import { TRI } from "../lib/change";

/**
 * Advancers / unchanged / decliners as icon + number ("▲ 278   – 89   ▼ 202").
 * The arrow already says the direction, so no "up"/"down" words on screen;
 * the words stay in the accessible label and the hover title.
 */
export default function BreadthCounts({ up, flat, down, className = "" }: { up: number | string; flat: number | string; down: number | string; className?: string }) {
    const item = (glyph: string, n: number | string, word: string, tone: string) => (
        <span className={`inline-flex items-center gap-1 ${tone}`} title={`${n} ${word}`}>
            <span aria-hidden className="text-[0.8em]">{glyph}</span>
            <span className="num font-semibold">{n}</span>
        </span>
    );
    return (
        <div className={`flex items-center justify-between gap-3 text-xs ${className}`} aria-label={`${up} up, ${flat} unchanged, ${down} down`} role="group">
            {item(TRI.up, up, "up", "text-up")}
            {item(TRI.flat, flat, "unchanged", "text-fg-muted")}
            {item(TRI.down, down, "down", "text-down")}
        </div>
    );
}
