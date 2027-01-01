"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { TrendingUp, TrendingDown, Flame, Star, X, ArrowUpRight, Activity, type LucideIcon } from "lucide-react";
import ChangeBadge from "./ChangeBadge";

interface Stock {
    symbol: string;
    name: string;
    currentPrice: number;
    change: number;
    changePercent: number;
    volume: string;
    sector?: string;
    open?: number;
    high?: number;
    low?: number;
}

interface MoversDigestProps {
    stocks: Stock[];
    watchlists?: { symbols?: string[] }[];
    loading?: boolean;
    onSelect: (symbol: string) => void;
    /** "grid" = one card per list (default); "tabs" = one compact list with a switcher, for a card that already has a frame. */
    variant?: "grid" | "tabs";
    /** Tabs variant: element shown at the right end of the tab row (e.g. a "View all" link). */
    action?: React.ReactNode;
    /** Tabs variant: phones get a text link here in place of `action`. */
    viewAllHref?: string;
}

const parseVol = (v: string | number | undefined): number => {
    if (typeof v === "number") return v;
    if (!v) return 0;
    const n = parseInt(v.toString().replace(/,/g, ""), 10);
    return isNaN(n) ? 0 : n;
};

const fmtVol = (n: number): string => {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return n.toLocaleString();
};

function MoverRow({ stock, rank, meta, onPreview }: { stock: Stock; rank: number; meta?: string; onPreview: (stock: Stock) => void }) {
    return (
        <button
            type="button"
            onClick={() => onPreview(stock)}
            aria-label={`Preview ${stock.symbol}`}
            className="w-full min-h-11 flex items-center gap-1.5 sm:gap-2.5 px-1.5 sm:px-2.5 py-1.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/5 active:scale-[0.99] transition-all group text-left"
        >
            <span className="num w-4 shrink-0 text-xs font-semibold text-fg-subtle max-sm:hidden" aria-hidden>{rank}</span>
            <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-fg group-hover:text-accent transition-colors truncate">{stock.symbol}</p>
                <p className="text-xs text-fg-muted truncate max-sm:hidden">{meta || stock.name}</p>
            </div>
            <div className="text-right shrink-0">
                <p className="num text-xs sm:text-sm font-semibold text-fg leading-tight">
                    {stock.currentPrice?.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
                <ChangeBadge value={stock.changePercent || 0} className="text-xs leading-tight" />
            </div>
        </button>
    );
}

/** A full-width mover row: rank, symbol and name, volume, price and the day's move. */
function DetailRow({ stock, rank, showVolFirst, onPreview }: { stock: Stock; rank: number; showVolFirst?: boolean; onPreview: (stock: Stock) => void }) {
    const vol = fmtVol(parseVol(stock.volume));
    const price = stock.currentPrice?.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const chg = Math.abs(Number(stock.change) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (
        <button
            type="button"
            onClick={() => onPreview(stock)}
            aria-label={`Preview ${stock.symbol}`}
            className="w-full min-h-12 flex items-center gap-3 px-2 sm:px-2.5 py-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/5 active:scale-[0.99] transition-all group text-left"
        >
            <span className="num w-4 shrink-0 text-xs font-semibold text-fg-subtle" aria-hidden>{rank}</span>
            <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-fg group-hover:text-accent transition-colors truncate">{stock.symbol}</span>
                <span className="block text-xs text-fg-muted truncate">
                    {showVolFirst ? <>Vol <span className="num">{vol}</span> · {stock.name}</> : stock.name}
                </span>
            </span>
            {/* Volume gets its own column from tablet up */}
            {!showVolFirst && <span className="hidden sm:block shrink-0 w-20 text-right text-xs text-fg-muted">Vol <span className="num">{vol}</span></span>}
            <span className="shrink-0 text-right">
                <span className="block num text-sm font-semibold text-fg leading-tight">{price}</span>
                <ChangeBadge value={stock.changePercent || 0} className="text-xs leading-tight whitespace-nowrap" format={(abs) => `${chg} (${abs.toFixed(2)}%)`} />
            </span>
        </button>
    );
}

function DigestColumn({ title, icon: Icon, tone, children, empty, className = "" }: { title: string; icon: LucideIcon; tone: string; children: React.ReactNode; empty?: boolean; className?: string }) {
    return (
        <div className={`card overflow-hidden flex flex-col ${className}`}>
            <div className="flex items-center gap-2 px-3 sm:px-4 py-3 border-b border-zinc-100 dark:border-white/5">
                <Icon className={`w-4 h-4 shrink-0 ${tone}`} strokeWidth={2.25} aria-hidden />
                <h3 className="text-sm font-semibold text-fg truncate">{title}</h3>
            </div>
            <div className="p-1 sm:p-1.5 flex-1">
                {empty ? (
                    <div className="py-10 text-center">
                        <p className="page-subtitle">No data</p>
                    </div>
                ) : children}
            </div>
        </div>
    );
}

export default function MoversDigest({ stocks, watchlists = [], loading = false, onSelect, variant = "grid", action, viewAllHref }: MoversDigestProps) {
    const [selectedStock, setSelectedStock] = useState<Stock | null>(null);
    const [tab, setTab] = useState<"gainers" | "active" | "losers">("gainers");
    const take = variant === "tabs" ? 5 : 3;

    useEffect(() => {
        if (!selectedStock) return;
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") setSelectedStock(null);
        };
        document.addEventListener("keydown", closeOnEscape);
        return () => document.removeEventListener("keydown", closeOnEscape);
    }, [selectedStock]);

    const { gainers, losers, active, watchMovers } = useMemo(() => {
        const valid = (stocks || []).filter(s => s && s.symbol && typeof s.changePercent === "number");

        const gainers = [...valid].sort((a, b) => (b.changePercent || 0) - (a.changePercent || 0)).slice(0, take);
        const losers = [...valid].sort((a, b) => (a.changePercent || 0) - (b.changePercent || 0)).slice(0, take);
        const active = [...valid].sort((a, b) => parseVol(b.volume) - parseVol(a.volume)).slice(0, take);

        const watchSymbols = new Set<string>();
        (watchlists || []).forEach(wl => (wl?.symbols || []).forEach((s: string) => watchSymbols.add(s.toUpperCase())));
        const watchMovers = valid
            .filter(s => watchSymbols.has(s.symbol.toUpperCase()))
            .sort((a, b) => Math.abs(b.changePercent || 0) - Math.abs(a.changePercent || 0))
            .slice(0, take);

        return { gainers, losers, active, watchMovers };
    }, [stocks, watchlists, take]);

    const hasWatch = watchMovers.length > 0;

    const previewRange = selectedStock?.high && selectedStock.low && selectedStock.high > selectedStock.low
        ? Math.min(100, Math.max(0, ((selectedStock.currentPrice - selectedStock.low) / (selectedStock.high - selectedStock.low)) * 100))
        : null;

    const openDetail = () => {
        if (!selectedStock) return;
        setSelectedStock(null);
        onSelect(selectedStock.symbol);
    };

    const preview = selectedStock && (
            <div
                className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-4"
                role="dialog"
                aria-modal="true"
                aria-labelledby="mover-preview-title"
            >
                <button
                    type="button"
                    aria-label="Close stock preview"
                    onClick={() => setSelectedStock(null)}
                    className="absolute inset-0 cursor-default bg-black/60 backdrop-blur-sm"
                />
                <div
                    className="card-float relative w-full sm:max-w-md !rounded-b-none sm:!rounded-b-2xl p-5 sm:p-6 pb-[calc(1.25rem_+_env(safe-area-inset-bottom))] sm:pb-6"
                    onClick={(event) => event.stopPropagation()}
                >
                    <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <Activity className="w-4 h-4 text-accent shrink-0" strokeWidth={2.5} aria-hidden />
                                <h3 id="mover-preview-title" className="section-title text-fg truncate">{selectedStock.symbol}</h3>
                            </div>
                            <p className="page-subtitle truncate mt-0.5">{selectedStock.name}</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setSelectedStock(null)}
                            aria-label="Close stock preview"
                            className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-fg-muted hover:text-fg hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                        >
                            <X className="w-5 h-5" strokeWidth={2.5} />
                        </button>
                    </div>

                    <div className="mt-6 flex items-end justify-between gap-4">
                        <div>
                            <p className="num kpi-value text-fg"><span className="text-base font-normal text-fg-muted">Rs </span>{selectedStock.currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                            <p className="mt-1 text-sm flex items-center gap-1.5">
                                <ChangeBadge value={selectedStock.changePercent} /> <span className="text-fg-muted">today</span>
                            </p>
                        </div>
                        <div className="text-right">
                            <p className="eyebrow">Volume</p>
                            <p className="num mt-1 text-sm font-semibold text-fg">{fmtVol(parseVol(selectedStock.volume))}</p>
                        </div>
                    </div>

                    <div className="mt-6 grid grid-cols-3 gap-2">
                        {[
                            ["Open", selectedStock.open],
                            ["Low", selectedStock.low],
                            ["High", selectedStock.high],
                        ].map(([label, value]) => (
                            <div key={label as string} className="card-inset p-3">
                                <p className="eyebrow">{label as string}</p>
                                <p className="num mt-1 text-sm font-semibold text-fg">{typeof value === "number" ? value.toLocaleString(undefined, { maximumFractionDigits: 2 }) : "N/A"}</p>
                            </div>
                        ))}
                    </div>

                    {previewRange != null && (
                        <div className="mt-5">
                            <div className="flex justify-between eyebrow">
                                <span>Day low</span><span>Day high</span>
                            </div>
                            <div className="relative mt-2 h-1.5 rounded-full bg-gradient-to-r from-down/50 via-zinc-300 dark:via-zinc-700 to-up/50">
                                <span className="absolute top-1/2 w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white dark:border-zinc-900 bg-accent" style={{ left: `${previewRange}%` }} />
                            </div>
                        </div>
                    )}

                    <button
                        type="button"
                        onClick={openDetail}
                        className="btn btn-primary btn-lg mt-6 w-full"
                    >
                        View chart and details <ArrowUpRight className="w-4 h-4" strokeWidth={2.5} aria-hidden />
                    </button>
                </div>
            </div>
        );

    if (variant === "tabs") {
        // Watchlist has its own card on the dashboard, so the tabs cover the market only.
        const tabs = [
            { id: "gainers" as const, label: "Gainers", icon: TrendingUp, items: gainers },
            { id: "active" as const, label: "Active", icon: Flame, items: active },
            { id: "losers" as const, label: "Losers", icon: TrendingDown, items: losers },
        ];
        const cur = tabs.find(t => t.id === tab) ?? tabs[0];
        return (
            <div>
                <div className="flex items-center justify-between gap-3">
                    <div className="segmented max-sm:!grid max-sm:grid-cols-3 max-sm:w-full" role="tablist" aria-label="PSX movers">
                        {tabs.map(t => (
                            <button key={t.id} type="button" role="tab" aria-selected={cur.id === t.id} onClick={() => setTab(t.id)} className="min-w-0 !inline-flex !flex-row items-center justify-center !gap-1 sm:!gap-1.5 max-sm:!px-1">
                                <t.icon className={`w-3.5 h-3.5 ${t.id === "gainers" ? "text-up" : t.id === "losers" ? "text-down" : "text-accent"}`} strokeWidth={2.5} aria-hidden />
                                {t.label}
                            </button>
                        ))}
                    </div>
                    {action && <div className="hidden sm:block">{action}</div>}
                </div>
                {/* Top 5, one per row, with room for name, volume and the move in Rs and %. */}
                <ol role="tabpanel" aria-label={`Top ${cur.label.toLowerCase()}`} className="mt-2 divide-y divide-zinc-100 dark:divide-white/5">
                    {loading
                        ? Array.from({ length: 5 }).map((_, i) => <li key={i} className="h-12 my-1 rounded-xl bg-zinc-100 dark:bg-white/5 animate-pulse" />)
                        : cur.items.length === 0
                            ? <li className="page-subtitle px-2.5 py-6">No data yet</li>
                            : cur.items.slice(0, 5).map((st, i) => (
                                <li key={st.symbol}><DetailRow stock={st} rank={i + 1} showVolFirst={cur.id === "active"} onPreview={setSelectedStock} /></li>
                            ))}
                </ol>
                {viewAllHref && (
                    <Link href={viewAllHref} className="sm:hidden mt-1 flex items-center justify-center gap-1 min-h-10 text-sm font-medium text-accent">
                        All PSX stocks <ArrowUpRight className="w-4 h-4" strokeWidth={2.5} aria-hidden />
                    </Link>
                )}
                {preview}
            </div>
        );
    }

    if (loading) {
        return (
            <div className={`grid grid-cols-2 ${hasWatch ? "xl:grid-cols-4" : "xl:grid-cols-3"} gap-3 sm:gap-6`}>
                {Array.from({ length: hasWatch ? 4 : 3 }).map((_, i) => (
                    <div key={i} className="card p-4 animate-pulse">
                        <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-24 mb-4"></div>
                        {Array.from({ length: 5 }).map((_, j) => (
                            <div key={j} className="flex justify-between py-2.5">
                                <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-16"></div>
                                <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-10"></div>
                            </div>
                        ))}
                    </div>
                ))}
            </div>
        );
    }

    return (
        <div className={`grid grid-cols-2 ${hasWatch ? "xl:grid-cols-4" : "xl:grid-cols-3"} gap-3 sm:gap-6`}>
            <DigestColumn title="Top gainers" icon={TrendingUp} tone="text-up" empty={gainers.length === 0}>
                {gainers.map((s, i) => <MoverRow key={s.symbol} stock={s} rank={i + 1} onPreview={setSelectedStock} />)}
            </DigestColumn>

            <DigestColumn title="Top losers" icon={TrendingDown} tone="text-down" empty={losers.length === 0}>
                {losers.map((s, i) => <MoverRow key={s.symbol} stock={s} rank={i + 1} onPreview={setSelectedStock} />)}
            </DigestColumn>

            <DigestColumn title="Most active" icon={Flame} tone="text-accent" empty={active.length === 0} className={hasWatch ? "" : "col-span-2 xl:col-span-1"}>
                {active.map((s, i) => <MoverRow key={s.symbol} stock={s} rank={i + 1} meta={`Vol ${fmtVol(parseVol(s.volume))}`} onPreview={setSelectedStock} />)}
            </DigestColumn>

            {hasWatch && (
                <DigestColumn title="Your watchlist" icon={Star} tone="text-accent">
                    {watchMovers.map((s, i) => <MoverRow key={s.symbol} stock={s} rank={i + 1} onPreview={setSelectedStock} />)}
                </DigestColumn>
            )}

            {preview}
        </div>
    );
}

