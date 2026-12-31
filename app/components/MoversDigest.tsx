"use client";

import { useEffect, useMemo, useState } from "react";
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
            className="w-full min-h-11 flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/5 active:scale-[0.99] transition-all group text-left"
        >
            <span className="num w-4 shrink-0 text-xs font-semibold text-fg-subtle" aria-hidden>{rank}</span>
            <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-fg group-hover:text-accent transition-colors truncate">{stock.symbol}</p>
                <p className="text-xs text-fg-muted truncate">{meta || stock.name}</p>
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

export default function MoversDigest({ stocks, watchlists = [], loading = false, onSelect, variant = "grid", action }: MoversDigestProps) {
    const [selectedStock, setSelectedStock] = useState<Stock | null>(null);
    const [tab, setTab] = useState<"movers" | "active" | "watch">("movers");
    const take = variant === "tabs" ? 12 : 3;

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
        const tabs = [
            { id: "movers" as const, label: "Gainers & losers" },
            { id: "active" as const, label: "Most active" },
            ...(hasWatch ? [{ id: "watch" as const, label: "Watchlist" }] : []),
        ];
        const cur = tabs.find(t => t.id === tab) ?? tabs[0];
        const skeleton = (n: number) => Array.from({ length: n }).map((_, i) => <div key={i} className="h-11 my-0.5 rounded-xl bg-zinc-100 dark:bg-white/5 animate-pulse" />);
        const column = (title: string, Icon: LucideIcon, tone: string, items: Stock[], start = 0, meta = false) => (
            <div className="min-w-0">
                <p className={`flex items-center gap-1.5 px-2.5 pb-1 text-xs font-semibold ${tone}`}>
                    <Icon className="w-3.5 h-3.5" strokeWidth={2.5} aria-hidden /> {title}
                </p>
                {loading ? skeleton(6) : items.length === 0
                    ? <p className="page-subtitle px-2.5 py-6">{start ? "—" : "No data yet"}</p>
                    : items.slice(0, 6).map((s, i) => <MoverRow key={s.symbol} stock={s} rank={start + i + 1} meta={meta ? `Vol ${fmtVol(parseVol(s.volume))}` : undefined} onPreview={setSelectedStock} />)}
            </div>
        );
        const list = cur.id === "active" ? active : watchMovers;
        return (
            <div>
                <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="segmented max-w-full overflow-x-auto no-scrollbar" role="tablist" aria-label="PSX movers">
                        {tabs.map(t => (
                            <button key={t.id} type="button" role="tab" aria-selected={cur.id === t.id} onClick={() => setTab(t.id)}>
                                {t.label}
                            </button>
                        ))}
                    </div>
                    {action}
                </div>
                <div role="tabpanel" aria-label={cur.label} className="mt-3 grid sm:grid-cols-2 gap-x-6 gap-y-3 sm:divide-x divide-zinc-100 dark:divide-white/5 [&>*:nth-child(2)]:sm:pl-6">
                    {cur.id === "movers" ? (
                        <>
                            {column("Top gainers", TrendingUp, "text-up", gainers)}
                            {column("Top losers", TrendingDown, "text-down", losers)}
                        </>
                    ) : (
                        <>
                            {column(cur.id === "active" ? "By volume" : "Biggest moves", cur.id === "active" ? Flame : Star, "text-accent", list.slice(0, 6), 0, cur.id === "active")}
                            {column(cur.id === "active" ? "7–12" : "More", cur.id === "active" ? Flame : Star, "text-accent", list.slice(6, 12), 6, cur.id === "active")}
                        </>
                    )}
                </div>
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

