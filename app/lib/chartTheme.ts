"use client";

import { useTheme } from "next-themes";
import { useMemo } from "react";

// One palette for every chart (Recharts + lightweight-charts), in both themes.
// Matches the --up / --down / --accent tokens in globals.css.

/** Categorical series colours, in order. Distinct in hue and readable on
 *  white and on #050505. Use for allocation pies, multi-line comparisons. */
export const SERIES = ["#3b82f6", "#f59e0b", "#10b981", "#a855f7", "#ef4444", "#06b6d4", "#ec4899", "#84cc16", "#6366f1", "#f97316"];

/** Fixed colours per asset class (charts AND badges) so PSX is always blue,
 *  crypto amber, etc. Deliberately no red or green: those mean loss / gain. */
export const ASSET_COLORS: Record<string, string> = {
    PSX: "#3b82f6", NASDAQ: "#8b5cf6", CRYPTO: "#f59e0b", FOREX: "#06b6d4", COMMODITY: "#f97316", METAL: "#eab308", OIL: "#f97316",
};
export const assetColor = (type: string | undefined) => ASSET_COLORS[(type || "").toUpperCase()] ?? "#71717a";

/** Inline style for a small asset-class badge (tinted background + coloured text). */
export const assetBadgeStyle = (type: string | undefined) => {
    const c = assetColor(type);
    return { color: c, backgroundColor: `${c}1f` };
};

// Chart fills (candles, bars, volume) use one mid-tone green/red that reads on
// both white and #050505. Text uses the theme-tuned --up / --down tokens
// instead (darker on white, lighter on black) for contrast. Same hues.
export const UP = "#22c55e";
export const DOWN = "#ef4444";

export interface ChartTheme {
    dark: boolean;
    up: string;
    down: string;
    accent: string;
    series: string[];
    grid: string;
    axis: string;
    text: string;
    background: string;
    tooltip: { backgroundColor: string; color: string; border: string; borderRadius: string; fontSize: string; padding: string; boxShadow: string };
    /** Recharts <XAxis tick={...}> / <YAxis tick={...}> */
    tick: { fontSize: number; fill: string };
    /** Moving-average overlays: short, medium, long. */
    ma: [string, string, string];
}

export function chartTheme(dark: boolean): ChartTheme {
    return {
        dark,
        up: UP,
        down: DOWN,
        accent: dark ? "#3b82f6" : "#2563eb",
        series: SERIES,
        grid: dark ? "rgba(161,161,170,0.10)" : "rgba(113,113,122,0.14)",
        axis: dark ? "#a1a1aa" : "#71717a",
        text: dark ? "#d4d4d8" : "#3f3f46",
        background: "transparent",
        tooltip: {
            backgroundColor: dark ? "#18181b" : "#ffffff",
            color: dark ? "#f4f4f5" : "#18181b",
            border: `1px solid ${dark ? "#3f3f46" : "#e4e4e7"}`,
            borderRadius: "0.75rem",
            fontSize: "12px",
            padding: "8px 12px",
            boxShadow: dark ? "0 12px 24px -8px rgba(0,0,0,.6)" : "0 12px 24px -8px rgba(0,0,0,.15)",
        },
        tick: { fontSize: 11, fill: dark ? "#a1a1aa" : "#71717a" },
        ma: ["#f59e0b", "#3b82f6", "#a855f7"],
    };
}

/** Theme-aware chart colours; re-renders when the user switches theme. */
export function useChartTheme(): ChartTheme {
    const { resolvedTheme } = useTheme();
    const dark = resolvedTheme !== "light";
    return useMemo(() => chartTheme(dark), [dark]);
}
