// A 0.00% move is "no change", not a gain: it must not get a green up-arrow.

export type Direction = "up" | "down" | "flat";

/**
 * Direction of a change. It is "flat" when the value would DISPLAY as zero at the
 * given number of decimals (default 2: |v| < 0.005; 1 decimal: |v| < 0.05).
 */
export const direction = (v: number | null | undefined, decimals = 2): Direction =>
  v == null || !Number.isFinite(v) || Math.abs(v) < 0.5 * 10 ** -decimals ? "flat" : v > 0 ? "up" : "down";

export const ARROW: Record<Direction, string> = { up: "↑", down: "↓", flat: "–" };
export const TRI: Record<Direction, string> = { up: "▲", down: "▼", flat: "–" };

/** Text colour classes — the --up / --down / --flat tokens (light + dark). */
export const TEXT: Record<Direction, string> = {
  up: "text-up",
  down: "text-down",
  flat: "text-flat",
};

/** Pill (background + text) classes. */
export const PILL: Record<Direction, string> = {
  up: "bg-up/10 text-up",
  down: "bg-down/10 text-down",
  flat: "bg-flat/10 text-flat",
};
