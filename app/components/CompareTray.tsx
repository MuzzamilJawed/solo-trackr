"use client";

import { dayRangePosition, circuitStatus } from "../lib/stockSignals";
import { useSidebar } from "../context/SidebarContext";
import { Scale, Award, Lock, X } from "lucide-react";
import ChangeBadge from "./ChangeBadge";

interface Stock {
    symbol: string;
    name: string;
    currentPrice: number;
    change: number;
    changePercent: number;
    open: number;
    high: number;
    low: number;
    volume: string;
    sector?: string;
}

interface CompareTrayProps {
    stocks: Stock[];       // currently selected (max ~4)
    onRemove: (symbol: string) => void;
    onClear: () => void;
    onOpen: (symbol: string) => void;
}

const MAX = 4;

// Column count matches the number of selected stocks so cards always fill the
// row evenly instead of leaving empty grid tracks.
const COLS: Record<number, string> = {
    1: "sm:grid-cols-1",
    2: "sm:grid-cols-2",
    3: "sm:grid-cols-3",
    4: "sm:grid-cols-4",
};

const Metric = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="flex items-center justify-between gap-2">
        <span className="eyebrow">{label}</span>
        <span className="num text-xs font-semibold text-fg">{children}</span>
    </div>
);

export default function CompareTray({ stocks, onRemove, onClear, onOpen }: CompareTrayProps) {
    const { collapsed } = useSidebar();
    if (stocks.length === 0) return null;

    const multi = stocks.length > 1;
    // Best / worst performer of the selection for winner / laggard accents.
    const best = stocks.reduce((a, b) => ((b.changePercent || 0) > (a.changePercent || 0) ? b : a), stocks[0]);
    const worst = stocks.reduce((a, b) => ((b.changePercent || 0) < (a.changePercent || 0) ? b : a), stocks[0]);
    const gridCols = COLS[Math.min(stocks.length, MAX)] || "sm:grid-cols-4";

    return (
        <div
            className={`fixed bottom-[var(--tabbar-h)] left-0 right-0 ${collapsed ? "lg:left-20" : "lg:left-64"} z-[80] px-3 sm:px-6 pb-3 sm:pb-6 pb-safe pointer-events-none transition-[left] duration-300 ease-in-out`}
        >
            <div className="card-float page-shell mx-auto pointer-events-auto backdrop-blur-xl shadow-black/10 dark:shadow-black/40 overflow-hidden">
                {/* Header */}
                <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-2.5 sm:py-3 border-b border-zinc-100 dark:border-white/5 ">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <span className="shrink-0 text-accent" aria-hidden><Scale className="w-4 h-4" strokeWidth={2} /></span>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold text-fg leading-none">Compare</span>
                                <span className="num text-[11px] font-semibold text-accent bg-accent/10 px-1.5 py-0.5 rounded-md">{stocks.length}/{MAX}</span>
                            </div>
                            <p className="hidden sm:block text-xs text-fg-muted mt-1 truncate">
                                {multi ? "Side-by-side snapshot" : "Select more stocks to compare"}
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={onClear}
                        type="button"
                        className="btn btn-ghost btn-sm shrink-0 min-h-[44px]"
                    >
                        Clear all <X className="w-4 h-4" aria-hidden />
                    </button>
                </div>

                {/* Cards */}
                <div className={`grid grid-cols-2 ${gridCols} divide-x divide-y sm:divide-y-0 divide-zinc-100 dark:divide-white/5`}>
                    {stocks.map((s) => {
                        const pos = dayRangePosition(s.low, s.high, s.currentPrice);
                        const cs = circuitStatus(s.changePercent);
                        const isBest = multi && s.symbol === best.symbol;
                        const isWorst = multi && !isBest && s.symbol === worst.symbol;

                        return (
                            <div
                                key={s.symbol}
                                className={`relative p-3 sm:p-4 space-y-2.5 transition-colors ${
                                    isBest ? "bg-up/[0.06]" : isWorst ? "bg-down/[0.04]" : ""
                                }`}
                            >
                                {/* Winner / laggard accent strip */}
                                {(isBest || isWorst) && (
                                    <span className={`absolute top-0 left-0 right-0 h-0.5 ${isBest ? "bg-up" : "bg-down/60"}`} />
                                )}

                                <div className="flex items-start justify-between gap-1">
                                    <button type="button" onClick={() => onOpen(s.symbol)} className="min-w-0 min-h-[44px] text-left group" aria-label={`Open ${s.symbol}`}>
                                        <div className="flex items-center gap-1">
                                            <span className="text-sm font-bold text-fg truncate group-hover:text-accent transition-colors">{s.symbol}</span>
                                            {isBest && <span title="Top performer" className="text-amber-500"><Award className="w-3.5 h-3.5" strokeWidth={2.5} /></span>}
                                        </div>
                                        <p className="eyebrow truncate">{s.sector || "—"}</p>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => onRemove(s.symbol)}
                                        className="shrink-0 w-11 h-11 -mt-2 -mr-2 rounded-lg flex items-center justify-center text-fg-subtle hover:text-fg hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                                        title="Remove"
                                        aria-label={`Remove ${s.symbol} from compare`}
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>

                                <div>
                                    <p className="num text-base sm:text-lg font-semibold text-fg leading-none">
                                        <span className="text-xs font-normal text-fg-muted mr-1">Rs</span>
                                        {s.currentPrice?.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </p>
                                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                        <ChangeBadge value={s.changePercent || 0} variant="pill" />
                                        <span className="num text-[11px] text-flat">{(s.change || 0) > 0 ? "+" : (s.change || 0) < 0 ? "−" : ""}{Math.abs(s.change || 0).toFixed(2)}</span>
                                        {cs?.includes("lock") && <span title="Circuit locked" aria-label="Circuit locked" className="inline-flex text-flat"><Lock className="w-3 h-3" strokeWidth={2.5} /></span>}
                                    </div>
                                </div>

                                <div className="space-y-1 pt-2 border-t border-zinc-100 dark:border-white/5">
                                    <Metric label="Open">{s.open?.toFixed(2)}</Metric>
                                    <Metric label="High">{s.high?.toFixed(2)}</Metric>
                                    <Metric label="Low">{s.low?.toFixed(2)}</Metric>
                                    <Metric label="Volume">{s.volume}</Metric>
                                </div>

                                {/* Day-range position bar */}
                                {pos != null && (
                                    <div className="pt-0.5">
                                        <div className="flex items-center justify-between eyebrow mb-1">
                                            <span>Low</span>
                                            <span className="num normal-case tracking-normal">{pos.toFixed(0)}% of range</span>
                                            <span>High</span>
                                        </div>
                                        <div className="relative h-1.5 rounded-full bg-gradient-to-r from-down/30 via-zinc-200 dark:via-zinc-700 to-up/30">
                                            <div
                                                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-accent border-2 border-white dark:border-zinc-900 shadow"
                                                style={{ left: `${pos}%` }}
                                                title={`${pos.toFixed(0)}% of today's range`}
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
