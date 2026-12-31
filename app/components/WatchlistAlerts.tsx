"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Star, Target, Settings2 } from "lucide-react";
import { computeSignals, toneClasses, type Signal } from "../lib/stockSignals";
import { getTargets } from "../lib/stockPrefs";
import { currencySymbol } from "../lib/currency";
import ChangeBadge from "./ChangeBadge";

interface Stock {
    symbol: string;
    name: string;
    currentPrice: number;
    change?: number;
    changePercent: number;
    volume: string;
    open?: number;
    high?: number;
    low?: number;
}

interface WatchlistAlertsProps {
    stocks: Stock[];
    watchlists?: any[];
    onSelect: (symbol: string) => void;
}

interface Row {
    stock: Stock;
    signals: Signal[];
    alerting: boolean;
}

export default function WatchlistAlerts({ stocks, watchlists = [], onSelect }: WatchlistAlertsProps) {
    const [targets, setTargetsState] = useState<Record<string, number>>({});

    useEffect(() => {
        const load = () => setTargetsState(getTargets());
        load();
        window.addEventListener("stockprefs", load);
        return () => window.removeEventListener("stockprefs", load);
    }, []);

    const { rows, alertCount, total } = useMemo(() => {
        const symbols = new Set<string>();
        (watchlists || []).forEach(wl => (wl?.symbols || []).forEach((s: string) => symbols.add(s.toUpperCase())));
        // Also surface any scrip the user set a price target on, even if it isn't
        // in a watchlist — otherwise setting a target wouldn't reflect here.
        Object.keys(targets || {}).forEach(sym => symbols.add(sym.toUpperCase()));

        const bySymbol = new Map<string, Stock>();
        (stocks || []).forEach(s => { if (s?.symbol) bySymbol.set(s.symbol.toUpperCase(), s); });

        const rows: Row[] = [];
        symbols.forEach(sym => {
            const stock = bySymbol.get(sym);
            if (!stock) return;
            const signals = computeSignals(
                { changePercent: stock.changePercent, currentPrice: stock.currentPrice, open: stock.open, high: stock.high, low: stock.low },
                targets[sym] ?? null,
            );
            const alerting = signals.some(s => ["upper-lock", "lower-lock", "target-hit", "target-near", "near-upper", "near-lower"].includes(s.key));
            rows.push({ stock, signals, alerting });
        });

        rows.sort((a, b) => {
            if (a.alerting !== b.alerting) return a.alerting ? -1 : 1;
            return Math.abs(b.stock.changePercent || 0) - Math.abs(a.stock.changePercent || 0);
        });

        return { rows, alertCount: rows.filter(r => r.alerting).length, total: rows.length };
    }, [stocks, watchlists, targets]);

    const chip = "inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded-md border shrink-0";

    return (
        <div className="card overflow-hidden flex flex-col">
            <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-2 border-b border-zinc-100 dark:border-white/5">
                <div className="flex items-center gap-2 min-w-0">
                    <Star className="w-4 h-4 text-accent shrink-0" strokeWidth={2.25} aria-hidden />
                    <h3 className="text-sm font-semibold text-fg truncate">Watchlist and alerts</h3>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                    {total > 0 && (
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${alertCount > 0 ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400' : 'text-fg-muted'}`}>
                            {alertCount > 0 ? `${alertCount} alert${alertCount > 1 ? 's' : ''}` : `${total} tracked`}
                        </span>
                    )}
                    <Link href="/watchlist" className="btn-icon -my-1.5 -mr-2" aria-label="Manage watchlists" title="Manage watchlists"><Settings2 aria-hidden /></Link>
                </div>
            </div>

            <div className="p-1.5">
                {total === 0 ? (
                    <div className="m-2 card-empty py-12 px-4 text-center">
                        <Target className="w-8 h-8 mx-auto mb-3 text-fg-subtle" strokeWidth={1.75} aria-hidden />
                        <p className="text-sm font-semibold text-fg-2 mb-1">No watchlist symbols</p>
                        <p className="page-subtitle mb-4">Add stocks to a watchlist and set price targets to get circuit and target alerts here.</p>
                        <Link href="/stocks" className="btn btn-primary btn-sm">Build a watchlist</Link>
                    </div>
                ) : (
                    rows.slice(0, 4).map(({ stock, signals, alerting }) => {
                        const target = targets[stock.symbol.toUpperCase()];
                        const hasTarget = typeof target === "number" && target > 0;
                        const awayPct = hasTarget && stock.currentPrice
                            ? ((target - stock.currentPrice) / stock.currentPrice) * 100
                            : null;
                        return (
                            <button
                                type="button"
                                key={stock.symbol}
                                onClick={() => onSelect(stock.symbol)}
                                className={`w-full min-h-12 flex items-center gap-3 px-3 py-2 rounded-xl transition-all text-left ${alerting ? 'bg-amber-500/5 hover:bg-amber-500/10' : 'hover:bg-zinc-100 dark:hover:bg-white/5'}`}
                            >
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                        <p className="text-sm font-semibold text-fg truncate">{stock.symbol}</p>
                                        {hasTarget && (
                                            <span
                                                title={awayPct != null ? `Your target: ${target.toLocaleString()} (${awayPct >= 0 ? awayPct.toFixed(1) + '% to go' : Math.abs(awayPct).toFixed(1) + '% above target'})` : `Your target: ${target.toLocaleString()}`}
                                                className={`${chip} num bg-accent/10 text-accent border-accent/20`}
                                            >
                                                <Target className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden /> {target.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                                            </span>
                                        )}
                                        {signals.filter(s => s.key !== 'target-hit' && s.key !== 'target-near').slice(0, 2).map(sig => (
                                            <span key={sig.key} title={sig.title} className={`hidden sm:inline-flex ${chip.replace("inline-flex ", "")} ${toneClasses(sig.tone)}`}>
                                                <sig.icon className="w-3 h-3" strokeWidth={2.5} aria-hidden /> {sig.label}
                                            </span>
                                        ))}
                                    </div>
                                    <p className="text-xs text-fg-muted truncate">{stock.name}</p>
                                </div>
                                <div className="text-right shrink-0">
                                    <p className="num text-sm font-semibold text-fg leading-tight">
                                        {stock.currentPrice != null ? `${currencySymbol("PKR")}${stock.currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—"}
                                    </p>
                                    <ChangeBadge value={stock.changePercent || 0} className="text-xs leading-tight" />
                                    {hasTarget && awayPct != null && (
                                        <p className="num flex items-center justify-end gap-1 text-[11px] font-semibold text-accent leading-tight mt-0.5">
                                            <Target className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden /> {awayPct >= 0 ? `${awayPct.toFixed(1)}% to go` : 'hit'}
                                        </p>
                                    )}
                                </div>
                            </button>
                        );
                    })
                )}
                {total > 4 && (
                    <Link href="/watchlist" className="link-action w-full justify-center">
                        {total - 4} more · View all
                    </Link>
                )}
            </div>
        </div>
    );
}
