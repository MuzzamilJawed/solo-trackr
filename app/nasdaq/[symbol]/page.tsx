"use client";

import { ArrowLeft, DollarSign, TrendingUp, ArrowUpDown, BarChart3, Info } from "lucide-react";
import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import PageHeader from "../../components/PageHeader";
import SectionHeader from "../../components/SectionHeader";
import StatCard from "../../components/StatCard";
import dynamic from 'next/dynamic';
const TradingChart = dynamic(() => import('../../components/TradingChart'), { ssr: false });
import { LOADING_CAPTION } from "../../lib/caption";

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
    history?: { time: string | number; open: number; high: number; low: number; close: number; volume?: number }[];
}

const signedUsd = (v: number | null | undefined) =>
    v == null || !Number.isFinite(v) ? "—"
        : `${v > 0 ? "+" : v < 0 ? "−" : ""}$${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtDay = (t: string | number) => (typeof t === "number" ? new Date(t * 1000) : new Date(String(t) + "T00:00:00"))
    .toLocaleDateString(undefined, { day: "numeric", month: "short" });

const usd = (v: number | null | undefined) =>
    v != null && Number.isFinite(v) && v > 0 ? `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—";

function compactVolume(v: string | number | undefined): string {
    const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/,/g, ""));
    if (!Number.isFinite(n) || n <= 0) return "—";
    return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export default function NasdaqSymbolPage() {
    const params = useParams();
    const symbol = (params.symbol as string)?.toUpperCase();
    const router = useRouter();
    const [stock, setStock] = useState<Stock | null>(null);
    const [loading, setLoading] = useState(true);
    const [chartTF, setChartTF] = useState("1D");
    const [isLive, setIsLive] = useState(true);

    const [loadError, setLoadError] = useState(false);
    const [history, setHistory] = useState<NonNullable<Stock["history"]>>([]);
    const [historyState, setHistoryState] = useState<"loading" | "ok" | "unavailable">("loading");
    const [daily, setDaily] = useState<NonNullable<Stock["history"]>>([]);
    const [dailyState, setDailyState] = useState<"loading" | "done">("loading");

    const load = useCallback(async () => {
        setLoading(true);
        setLoadError(false);
        try {
            const res = await fetch('/api/nasdaq-stocks');
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            const data: Stock[] = json?.data || [];
            setIsLive(json?.isLive !== false);
            setStock(data.find(s => s.symbol?.toUpperCase() === symbol) ?? null);
        } catch (err) {
            console.error('Failed to load NASDAQ stock detail', err);
            setLoadError(true);
        } finally {
            setLoading(false);
        }
    }, [symbol]);

    useEffect(() => { if (symbol) load(); }, [symbol, load]);

    // Real Yahoo candles (USD) instead of generated ones.
    useEffect(() => {
        if (!symbol) return;
        let cancelled = false;
        setHistoryState("loading");
        fetch(`/api/market-history?symbol=${encodeURIComponent(symbol)}&timeframe=${chartTF}`)
            .then(r => r.json())
            .then(json => {
                if (cancelled) return;
                if (json?.success && Array.isArray(json.data) && json.data.length) {
                    setHistory(json.data);
                    setHistoryState("ok");
                } else {
                    setHistory([]);
                    setHistoryState("unavailable");
                }
            })
            .catch(() => {
                if (cancelled) return;
                setHistory([]);
                setHistoryState("unavailable");
            });
        return () => { cancelled = true; };
    }, [symbol, chartTF]);

    // Daily series for the range / key-figure cards (independent of the chart tab).
    useEffect(() => {
        if (!symbol) return;
        let cancelled = false;
        fetch(`/api/market-history?symbol=${encodeURIComponent(symbol)}&timeframe=1D`)
            .then(r => r.json())
            .then(json => {
                if (cancelled) return;
                const rows = json?.success && Array.isArray(json.data) ? json.data.filter((c: any) => c && c.close > 0) : [];
                setDaily(rows);
            })
            .catch(() => { if (!cancelled) setDaily([]); })
            .finally(() => { if (!cancelled) setDailyState("done"); });
        return () => { cancelled = true; };
    }, [symbol]);

    const backButton = (
        <button type="button" onClick={() => router.push("/nasdaq")} aria-label="Back to NASDAQ stocks" title="Back to NASDAQ stocks" className="btn-icon">
            <ArrowLeft className="w-5 h-5" aria-hidden />
        </button>
    );

    if (loading) {
        return (
            <div className="min-h-screen">
                <PageHeader title={symbol || "NASDAQ"} actions={backButton} />
                <main className="page-shell mx-auto p-4 sm:p-8 flex items-center justify-center min-h-[50vh]" aria-busy="true">
                    <div className="flex flex-col items-center gap-3">
                        <div className="w-10 h-10 border-4 border-accent border-t-transparent rounded-full animate-spin" aria-hidden></div>
                        <p className="text-sm text-fg-muted">{LOADING_CAPTION}</p>
                    </div>
                </main>
            </div>
        );
    }
    if (!stock) {
        return (
            <div className="min-h-screen">
                <PageHeader title={symbol || "NASDAQ"} actions={backButton} />
                <main className="page-shell mx-auto p-4 sm:p-8">
                    <div className="card-empty p-8 sm:p-12 text-center max-w-lg mx-auto">
                        <h2 className="section-title text-fg mb-2">{loadError ? "Couldn't load market data" : "Symbol not found"}</h2>
                        <p className="text-sm text-fg-muted mb-6">
                            {loadError ? "Check your connection and try again." : `No market data available for ${symbol}.`}
                        </p>
                        <div className="flex flex-col sm:flex-row gap-2 justify-center">
                            {loadError && <button type="button" onClick={load} className="btn btn-primary btn-lg">Retry</button>}
                            <button type="button" onClick={() => router.push('/nasdaq')} className={`btn btn-lg ${loadError ? "btn-secondary" : "btn-primary"}`}>Back to NASDAQ stocks</button>
                        </div>
                    </div>
                </main>
            </div>
        );
    }

    // Daily candles give real session figures the quote feed may lack (the
    // sample feed has no open/high/low). Always the 1D series, whatever the
    // chart timeframe, so these rows don't change when you switch tabs.
    const last = daily[daily.length - 1];
    const prevBar = daily[daily.length - 2];
    const periodHigh = daily.length ? Math.max(...daily.map(c => c.high)) : null;
    const periodLow = daily.length ? Math.min(...daily.map(c => c.low)) : null;
    const since = daily[0] ? new Date(String(daily[0].time) + "T00:00:00").toLocaleDateString(undefined, { month: "short", year: "numeric" }) : null;
    const rangePos = last && periodHigh != null && periodLow != null && periodHigh > periodLow
        ? Math.min(100, Math.max(0, ((last.close - periodLow) / (periodHigh - periodLow)) * 100)) : null;
    const dayHigh = stock.high > 0 ? stock.high : null;
    const dayLow = stock.low > 0 ? stock.low : null;
    const keyRows: { label: string; value: string }[] = [
        { label: "Open", value: usd(stock.open) },
        { label: "Day high", value: usd(dayHigh) },
        { label: "Day low", value: usd(dayLow) },
        { label: "Volume", value: compactVolume(stock.volume) },
    ].filter(r => r.value !== "—");
    const historyRows: { label: string; value: string }[] = last ? [
        { label: "Last close", value: usd(last.close) },
        { label: "Previous close", value: usd(prevBar?.close) },
        { label: "Session range", value: `${usd(last.low)} – ${usd(last.high)}` },
        { label: "Session volume", value: compactVolume(last.volume) },
    ].filter(r => !r.value.startsWith("—")) : [];

    return (
        <div className="min-h-screen text-fg">
            <PageHeader title={stock.symbol} subtitle={`${stock.name} · NASDAQ · USD`} actions={backButton} />

            <main className="page-shell mx-auto p-4 sm:p-8 space-y-6 sm:space-y-8">
                {!isLive && (
                    <div role="status" className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-amber-700 dark:text-amber-300">
                        <Info className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
                        <p className="text-sm font-medium">The live NASDAQ feed is unavailable, so the quote is a sample price — not a current quote. The chart and history figures use real data.</p>
                    </div>
                )}

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    <StatCard label={isLive ? "Price" : "Price (sample)"} value={usd(stock.currentPrice)} icon={<DollarSign />} change={stock.changePercent} />
                    <StatCard label="Day change" value={signedUsd(stock.change)} icon={<ArrowUpDown />} />
                    <StatCard label="Last close" value={usd(last?.close)} icon={<TrendingUp />} changeLabel={last ? `Daily history · ${fmtDay(last.time)}` : undefined} />
                    <StatCard label="Volume" value={compactVolume(stock.volume)} icon={<BarChart3 />} />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8 items-start">
                    <section className="lg:col-span-2 h-[420px] sm:h-[560px]" aria-label="Price chart">
                        {historyState === "ok" ? (
                            <TradingChart
                                title={`${stock.symbol} · USD`}
                                data={history}
                                currentTimeframe={chartTF}
                                onTimeframeChange={setChartTF}
                                currencySymbol="$"
                            />
                        ) : (
                            <div className="card h-full p-4 sm:p-6 flex flex-col">
                                <SectionHeader title={`${stock.symbol} / USD`} subtitle="Price chart" />
                                <div className="card-empty flex-1 flex flex-col items-center justify-center gap-3 text-center px-6" aria-busy={historyState === "loading"}>
                                    {historyState === "loading" ? (
                                        <div className="w-8 h-8 border-4 border-accent border-t-transparent rounded-full animate-spin" aria-label={LOADING_CAPTION}></div>
                                    ) : (
                                        <>
                                            <p className="text-sm text-fg-muted">Price history is unavailable for {stock.symbol} at this timeframe.</p>
                                            <div className="segmented" role="group" aria-label="Timeframe">
                                                {["1H", "1D", "1W"].map(tf => (
                                                    <button key={tf} type="button" aria-pressed={chartTF === tf} onClick={() => setChartTF(tf)}>{tf}</button>
                                                ))}
                                            </div>
                                        </>
                                    )}
                                </div>
                            </div>
                        )}
                    </section>

                    <aside className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 items-start gap-6 sm:gap-8 lg:gap-6">
                        {/* Range from real daily history */}
                        <section className="card p-4 sm:p-6" aria-labelledby="range-title">
                            <SectionHeader title={<span id="range-title">Price range</span>} subtitle={since ? `Daily highs and lows since ${since}` : "From daily price history"} />
                            {last && periodHigh != null && periodLow != null ? (
                                <>
                                    <div className="flex items-end justify-between gap-3 mb-2">
                                        <div>
                                            <p className="eyebrow mb-1">Low</p>
                                            <p className="num text-sm sm:text-base font-semibold text-fg">{usd(periodLow)}</p>
                                        </div>
                                        <div className="text-right">
                                            <p className="eyebrow mb-1">High</p>
                                            <p className="num text-sm sm:text-base font-semibold text-fg">{usd(periodHigh)}</p>
                                        </div>
                                    </div>
                                    <div className="relative h-1.5 rounded-full bg-zinc-100 dark:bg-white/10" role="img" aria-label={rangePos != null ? `Last close at ${rangePos.toFixed(0)}% of the range` : undefined}>
                                        {rangePos != null && (
                                            <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-accent border-2 border-white dark:border-zinc-900 shadow" style={{ left: `${rangePos}%` }} />
                                        )}
                                    </div>
                                    {rangePos != null && (
                                        <p className="mt-2 text-xs text-fg-muted">Last close is <span className="num text-fg-2">{rangePos.toFixed(0)}%</span> of the way from low to high.</p>
                                    )}
                                </>
                            ) : (
                                <p className="card-empty p-6 text-sm text-fg-muted text-center">{dailyState === "loading" ? LOADING_CAPTION : "No daily history available."}</p>
                            )}
                        </section>

                        <section className="card p-4 sm:p-6" aria-labelledby="stats-title">
                            <SectionHeader title={<span id="stats-title">Key figures</span>} subtitle={isLive ? "Today's session" : "Latest daily candle"} />
                            {(isLive ? [...keyRows, ...historyRows] : historyRows).length > 0 ? (
                                <dl className="divide-y divide-zinc-100 dark:divide-white/5">
                                    {(isLive ? [...keyRows, ...historyRows] : historyRows).map(r => (
                                        <div key={r.label} className="flex items-center justify-between gap-3 py-2.5">
                                            <dt className="text-sm text-fg-muted">{r.label}</dt>
                                            <dd className="num text-sm font-semibold text-fg text-right">{r.value}</dd>
                                        </div>
                                    ))}
                                </dl>
                            ) : (
                                <p className="card-empty p-6 text-sm text-fg-muted text-center">{dailyState === "loading" ? LOADING_CAPTION : "No session figures available."}</p>
                            )}
                        </section>
                    </aside>
                </div>
            </main>
        </div>
    );
}
