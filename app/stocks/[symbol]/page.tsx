"use client";

import { useState, useEffect, useCallback } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import dynamic from 'next/dynamic';
const TradingChart = dynamic(() => import('../../components/TradingChart'), { ssr: false });
import { useSettings } from "../../context/SettingsContext";
import StockCard from "../../components/StockCard";
import FitText from "../../components/FitText";
import { computePivotLevels, nextLevels } from "../../lib/levels";
import { circuitLimits, CIRCUIT_CAP } from "../../lib/stockSignals";
import { AlertTriangle, ArrowLeft, BarChart3, Star, Lock } from "lucide-react";
import { LOADING_CAPTION } from "../../lib/caption";
import PageHeader from "../../components/PageHeader";
import SectionHeader from "../../components/SectionHeader";
import ChangeBadge from "../../components/ChangeBadge";
import { useChartTheme } from "../../lib/chartTheme";

/** One price format everywhere: 2 decimals, grouped. */
const fmt2 = (v: number | null | undefined) =>
    v == null || !Number.isFinite(v) ? '—' : v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Long grouped figures ("1,176,260,908.50") → "1.18B" so they fit a phone tile.
 *  Non-numeric strings pass through untouched. Units are unchanged (see TODO(units)). */
const compactFig = (v: string | number | null | undefined): string => {
    if (v == null || v === '') return '—';
    const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[,\s]/g, ''));
    if (!Number.isFinite(n) || Math.abs(n) < 1e6) return String(v);
    return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(n);
};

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
    /** Last Day Closing Price — basis for the day's circuit limits. */
    ldcp?: number | null;
}

export default function StockDetailPage() {
    const params = useParams();
    const symbol = (params.symbol as string)?.toUpperCase();
    const router = useRouter();
    useSettings();
    // PSX is a PKR market — never converted to the display currency.
    const ct = useChartTheme();

    const [stock, setStock] = useState<Stock | null>(null);
    const [relatedStocks, setRelatedStocks] = useState<Stock[]>([]);
    const [loading, setLoading] = useState(true);
    const [watchlists, setWatchlists] = useState<any[]>([]);
    const [candles, setCandles] = useState<any[]>([]);
    const [timeframe, setTimeframe] = useState("1D");
    const [chartLoading, setChartLoading] = useState(false);
    const [deepDetails, setDeepDetails] = useState<any>(null);
    const [detailLoading, setDetailLoading] = useState(false);

    const fetchWatchlists = useCallback(async () => {
        try {
            const res = await fetch('/api/watchlists');
            const json = await res.json();
            if (json.success) setWatchlists(json.data);
        } catch (err) {
            console.error('Failed to fetch watchlists', err);
        }
    }, []);

    const fetchDeepDetails = useCallback(async () => {
        if (!symbol) return;
        setDetailLoading(true);
        try {
            const res = await fetch(`/api/psx-detail?symbol=${symbol}`);
            const json = await res.json();
            if (json.success) {
                setDeepDetails(json.data);
            }
        } catch (err) {
            console.error('Failed to fetch deep details', err);
        } finally {
            setDetailLoading(false);
        }
    }, [symbol]);

    const fetchStockData = useCallback(async () => {
        if (!symbol) return;
        setLoading(true);
        try {
            const res = await fetch('/api/psx-stocks');
            const json = await res.json();
            const data: Stock[] = json?.data || [];
            const s = data.find(st => st.symbol?.toUpperCase() === symbol);

            if (s) {
                setStock(s);
                // Get related stocks from same sector
                if (s.sector) {
                    const related = data
                        .filter(st => st.sector === s.sector && st.symbol?.toUpperCase() !== symbol)
                        .slice(0, 6);
                    setRelatedStocks(related);
                }
            }
        } catch (err) {
            // Silently handle
        } finally {
            setLoading(false);
        }
    }, [symbol]);

    const fetchHistory = useCallback(async (s: string, tf: string, currentAsset: any) => {
        setChartLoading(true);
        try {
            const res = await fetch(`/api/psx-history?symbol=${s}&timeframe=${tf}`);
            const json = await res.json();

            if (json.success && json.data) {
                let history = [...json.data];

                // Inject Live Candle from Real-time data
                if (currentAsset && currentAsset.currentPrice) {
                    const now = new Date();
                    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                    let currentPrice = parseFloat(currentAsset.currentPrice);
                    let change = parseFloat(currentAsset.change || 0);

                    if (!isNaN(currentPrice)) {
                        const lastIndex = history.length - 1;
                        let lastTime = lastIndex >= 0 ? history[lastIndex].time : null;

                        // Price Discrepancy Correction
                        if (lastIndex >= 0) {
                            const lastClose = history[lastIndex].close;
                            const diffRatio = currentPrice / lastClose;
                            if (diffRatio > 8 || diffRatio < 0.12) {
                                const factor = Math.round(1 / diffRatio);
                                if (factor === 10 || factor === 100 || factor === 1000) {
                                    currentPrice *= factor;
                                    change *= factor;
                                } else {
                                    const revFactor = Math.round(diffRatio);
                                    if (revFactor === 10 || revFactor === 100 || revFactor === 1000) {
                                        currentPrice /= revFactor;
                                        change /= revFactor;
                                    }
                                }
                            }
                        }

                        // Detect if history uses timestamps (number) or date strings
                        const useTimestamp = typeof lastTime === 'number';
                        const liveTime = useTimestamp ? Math.floor(now.getTime() / 1000) : todayStr;

                        let liveCandle: any = {
                            time: liveTime,
                            open: currentAsset.open ? (parseFloat(currentAsset.open) * (currentPrice / parseFloat(currentAsset.currentPrice))) : (currentPrice - change),
                            high: currentAsset.high ? (parseFloat(currentAsset.high) * (currentPrice / parseFloat(currentAsset.currentPrice))) : Math.max(currentPrice, (currentPrice - change)),
                            low: currentAsset.low ? (parseFloat(currentAsset.low) * (currentPrice / parseFloat(currentAsset.currentPrice))) : Math.min(currentPrice, (currentPrice - change)),
                            close: currentPrice,
                            volume: parseInt((currentAsset.volume || '0').replace(/[^0-9]/g, '')) || 0
                        };

                        if (tf === '1H') {
                            if (lastIndex >= 0 && (lastTime === liveTime || lastTime === todayStr)) {
                                history.splice(lastIndex, 1);
                            }
                            const todayHours = [];
                            const startHour = 9;
                            const currentHour = now.getHours();
                            const marketCloseHour = 16;
                            for (let h = startHour; h <= Math.min(currentHour, marketCloseHour); h++) {
                                const hTime = new Date(now);
                                hTime.setHours(h, 0, 0, 0);
                                const hTimeSec = Math.floor(hTime.getTime() / 1000);
                                const progress = (h - startHour + 1) / (Math.min(currentHour, marketCloseHour) - startHour + 1);
                                const hPrice = liveCandle.open + (currentPrice - liveCandle.open) * progress;
                                todayHours.push({
                                    ...liveCandle,
                                    time: hTimeSec,
                                    open: hPrice * 0.999,
                                    high: Math.max(hPrice, hPrice * 1.001),
                                    low: Math.min(hPrice, hPrice * 0.998),
                                    close: hPrice,
                                    volume: Math.floor(liveCandle.volume / 8)
                                });
                            }
                            if (todayHours.length > 0) history.push(...todayHours);
                        } else {
                            if (lastIndex >= 0) {
                                if (lastTime === liveTime || lastTime === todayStr) {
                                    history[lastIndex] = { ...history[lastIndex], ...liveCandle };
                                } else if ((!useTimestamp && todayStr > (lastTime as string)) ||
                                    (useTimestamp && (liveTime as number) > (lastTime as number))) {
                                    history.push(liveCandle);
                                }
                            } else {
                                history = [liveCandle];
                            }
                        }
                    }
                }
                setCandles(history);
            } else {
                const currentPrice = parseFloat(currentAsset?.currentPrice);
                if (currentAsset && !isNaN(currentPrice)) {
                    const now = new Date();
                    const change = parseFloat(currentAsset.change || 0);
                    const liveTime = tf === '1H'
                        ? Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours()).getTime() / 1000)
                        : Math.floor(now.getTime() / 1000);
                    setCandles([{
                        time: liveTime,
                        open: currentAsset.open ? parseFloat(currentAsset.open) : (currentPrice - change),
                        high: currentAsset.high ? parseFloat(currentAsset.high) : Math.max(currentPrice, (currentPrice - change)),
                        low: currentAsset.low ? parseFloat(currentAsset.low) : Math.min(currentPrice, (currentPrice - change)),
                        close: currentPrice,
                        volume: 0
                    }]);
                }
            }
        } catch (err) {
            console.error('Failed to fetch history', err);
        } finally {
            setChartLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchStockData();
        fetchWatchlists();
        fetchDeepDetails();
    }, [fetchStockData, fetchWatchlists, fetchDeepDetails]);

    useEffect(() => {
        if (symbol && stock) {
            fetchHistory(symbol, timeframe, stock);
        }
    }, [symbol, timeframe, fetchHistory, stock]);

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center p-6">
                <div className="flex flex-col items-center gap-4" role="status" aria-live="polite">
                    <div className="w-10 h-10 border-4 border-accent/20 border-t-accent rounded-full animate-spin" aria-hidden />
                    <p className="page-subtitle">{LOADING_CAPTION}</p>
                </div>
            </div>
        );
    }

    if (!stock) {
        return (
            <div className="min-h-screen flex items-center justify-center p-4">
                <div className="card-empty p-8 sm:p-12 text-center max-w-md w-full flex flex-col items-center gap-3">
                    <AlertTriangle className="w-8 h-8 text-amber-500" strokeWidth={2} aria-hidden />
                    <h1 className="section-title text-fg">No data for {symbol}</h1>
                    <p className="page-subtitle">We couldn&apos;t find this symbol in today&apos;s PSX market data.</p>
                    <button onClick={() => router.push('/stocks')} className="btn btn-primary btn-lg mt-2">
                        <ArrowLeft className="w-4 h-4" aria-hidden /> Back to PSX stocks
                    </button>
                </div>
            </div>
        );
    }

    // Support / resistance (pivot points) from the session high/low/close
    const srLevels = computePivotLevels(stock.high, stock.low, stock.currentPrice);
    const srNext = (srLevels && typeof stock.currentPrice === 'number')
        ? nextLevels(stock.currentPrice, srLevels)
        : { nextResistance: null as number | null, nextSupport: null as number | null };
    const srPriceLines = [
        ...(srNext.nextResistance != null ? [{ price: srNext.nextResistance, color: ct.down, title: 'Resistance' }] : []),
        ...(srNext.nextSupport != null ? [{ price: srNext.nextSupport, color: ct.up, title: 'Support' }] : []),
    ];

    // The day's upper / lower lock prices — fixed for the session off LDCP.
    const circuit = circuitLimits(stock.ldcp, stock.currentPrice, stock.change);

    const metaRow = (label: string, value: ReactNode, valueClass = "text-fg") => (
        <div className="flex justify-between items-center gap-3 py-2">
            <span className="text-sm text-fg-muted">{label}</span>
            <span className={`num text-sm font-semibold text-right ${typeof value === "string" && /^n\/?a$/i.test(value.trim()) ? "text-fg-subtle" : valueClass}`}>{typeof value === "string" && /^n\/?a$/i.test(value.trim()) ? "—" : value}</span>
        </div>
    );
    // A zero bid/ask or "N/A" from the feed means "no quote", not a price of 0.00.
    const orNone = (v: unknown) => {
        const t = String(v ?? '').trim();
        return !t || /^n\/?a$/i.test(t) || Number(t.replace(/,/g, '')) === 0 ? '—' : t;
    };
    // "+12.5%" / "-3.1%" strings from the detail feed → token colour.
    const signTone = (v: string) => (v?.includes('-') ? 'text-down' : /[1-9]/.test(v || '') ? 'text-up' : 'text-flat');

    return (
        <div className="min-h-screen selection:bg-accent/30">
            <PageHeader
                title={stock.symbol}
                subtitle={<>{stock.name} · PSX</>}
                actions={
                    <>
                        <button
                            onClick={() => router.push('/stocks')}
                            className="btn btn-ghost btn-sm min-w-11 min-h-11 sm:min-h-9 px-2.5"
                            aria-label="Back to PSX stocks"
                        >
                            <ArrowLeft className="w-4 h-4" aria-hidden />
                        </button>
                        <Link
                            href={`/stocks/report/${symbol}?exchange=PSX&from=stock`}
                            className="btn btn-primary btn-sm min-h-11 sm:min-h-9"
                            title="View full equity research report"
                        >
                            <BarChart3 className="w-4 h-4" aria-hidden />
                            <span className="hidden sm:inline">Full report</span>
                            <span className="sm:hidden">Report</span>
                        </Link>
                    </>
                }
            />

            <main className="page-shell mx-auto p-4 sm:p-8 space-y-6 sm:space-y-8">
                {/* Price hero: the last price leads, the session figures sit in one
                    divided row underneath instead of four oversized tiles. */}
                <section className="card overflow-hidden" aria-label="Current price">
                    <div className="p-4 sm:p-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
                        <div className="min-w-0">
                            <p className="eyebrow mb-1">Last price</p>
                            <FitText className="kpi-value sm:text-[2rem] text-fg">
                                <span className="text-fg-muted font-medium text-[0.6em] mr-1">Rs</span>
                                <span className="num">{fmt2(stock.currentPrice)}</span>
                            </FitText>
                        </div>
                        <div className="flex items-center gap-2 pb-0.5">
                            <ChangeBadge value={stock.changePercent} variant="pill" className="text-sm" />
                            <ChangeBadge value={stock.change} showArrow={false} format={(a) => `Rs ${fmt2(a)}`} className="text-sm" />
                        </div>
                    </div>
                    <dl className="grid grid-cols-2 sm:grid-cols-4 border-t border-zinc-100 dark:border-white/5 -mb-px -mr-px">
                        {([
                            ["Open", `Rs ${fmt2(stock.open)}`],
                            ["Day high", `Rs ${fmt2(stock.high)}`],
                            ["Day low", `Rs ${fmt2(stock.low)}`],
                            ["Volume", compactFig(stock.volume)],
                        ] as const).map(([label, value]) => (
                            <div key={label} className="min-w-0 px-4 sm:px-6 py-3 sm:py-4 border-r border-b border-zinc-100 dark:border-white/5">
                                <dt className="eyebrow">{label}</dt>
                                <dd className="num mt-1 text-base sm:text-lg font-semibold text-fg truncate">{value}</dd>
                            </div>
                        ))}
                    </dl>
                </section>

                {/* Price chart — TradingChart renders its own "Price chart" eyebrow + title */}
                <section className="card p-4 sm:p-6">
                    <div className="h-[400px] sm:h-[480px] lg:h-[540px] w-full relative">
                        {chartLoading && (
                            <div className="absolute inset-0 z-20 bg-white/60 dark:bg-black/50 backdrop-blur-sm flex items-center justify-center rounded-2xl" role="status">
                                <div className="flex flex-col items-center gap-3">
                                    <div className="w-8 h-8 border-4 border-accent/20 border-t-accent rounded-full animate-spin" aria-hidden />
                                    <p className="page-subtitle">Loading price history…</p>
                                </div>
                            </div>
                        )}
                        <TradingChart
                            title={`${stock.symbol} price`}
                            data={candles}
                            currentTimeframe={timeframe}
                            onTimeframeChange={setTimeframe}
                            currencySymbol="Rs "
                            seamless={true}
                            priceLines={srPriceLines}
                        />
                    </div>
                </section>

                {/* Circuit band + pivot levels: side by side on wide screens. */}
                {(circuit || srLevels) && (
                <div className={`grid grid-cols-1 ${circuit && srLevels ? 'lg:grid-cols-2' : ''} gap-6 sm:gap-8 lg:gap-6 items-stretch`}>
                {/* Daily circuit limits — the prices PSX will halt trading at today */}
                {circuit && (
                    <section className="card p-4 sm:p-6 flex flex-col">
                        <SectionHeader
                            title="Circuit limits"
                            icon={<Lock />}
                            subtitle={<>±{CIRCUIT_CAP}% of last close (<span className="num">Rs {fmt2(circuit.ldcp)}</span>), today</>}
                            right={(circuit.status === 'upper-lock' || circuit.status === 'lower-lock') ? (
                                <span className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${circuit.status === 'upper-lock' ? 'bg-up/10 text-up' : 'bg-down/10 text-down'}`}>
                                    <Lock className="w-3 h-3 shrink-0" strokeWidth={2.5} aria-hidden />
                                    {circuit.status === 'upper-lock' ? 'Upper lock' : 'Lower lock'}
                                </span>
                            ) : undefined}
                        />

                        <div className="grid grid-cols-2 gap-3">
                            <div className="card-inset min-w-0 p-3 sm:p-4">
                                <p className="eyebrow mb-1">Lower lock</p>
                                <FitText className="num text-base sm:text-xl font-bold text-down">Rs {fmt2(circuit.lower)}</FitText>
                                <p className="text-xs text-fg-muted mt-1"><span className="num">{circuit.toLowerPct.toFixed(2)}%</span> below</p>
                            </div>
                            <div className="card-inset min-w-0 p-3 sm:p-4">
                                <p className="eyebrow mb-1">Upper lock</p>
                                <FitText className="num text-base sm:text-xl font-bold text-up">Rs {fmt2(circuit.upper)}</FitText>
                                <p className="text-xs text-fg-muted mt-1"><span className="num">{circuit.toUpperPct.toFixed(2)}%</span> to go</p>
                            </div>
                        </div>

                        {/* Where the price currently sits inside the allowed band */}
                        <div className="mt-auto pt-4">
                            <div className="relative h-2 rounded-full bg-gradient-to-r from-down/40 via-zinc-200 dark:via-zinc-700 to-up/40">
                                <div
                                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-accent border-2 border-white dark:border-zinc-900 shadow"
                                    style={{ left: `${circuit.position}%` }}
                                    title={`Trading at Rs ${fmt2(stock.currentPrice)}`}
                                />
                            </div>
                            <div className="flex justify-between gap-2 mt-1.5 text-xs text-fg-muted">
                                <span className="num">{fmt2(circuit.lower)}</span>
                                <span className="text-fg-2">Now <span className="num">{fmt2(stock.currentPrice)}</span></span>
                                <span className="num">{fmt2(circuit.upper)}</span>
                            </div>
                        </div>
                    </section>
                )}

                {/* Support / Resistance */}
                {srLevels && (
                    <section className="card p-4 sm:p-6">
                        <SectionHeader title="Support & resistance" subtitle="Pivot levels from today's high, low and close" />
                        <div className="grid grid-cols-2 gap-3 mb-4">
                            <div className="card-inset p-3">
                                <p className="eyebrow mb-0.5">Next support</p>
                                <p className="num text-sm sm:text-base font-semibold text-up">{srNext.nextSupport == null ? '—' : `Rs ${fmt2(srNext.nextSupport)}`}</p>
                            </div>
                            <div className="card-inset p-3">
                                <p className="eyebrow mb-0.5">Next resistance</p>
                                <p className="num text-sm sm:text-base font-semibold text-down">{srNext.nextResistance == null ? '—' : `Rs ${fmt2(srNext.nextResistance)}`}</p>
                            </div>
                        </div>
                        <div className="grid grid-cols-3 sm:grid-cols-7 gap-1.5 sm:gap-2">
                            {[
                                { label: 'S3', val: srLevels.s3, tone: 'text-up' },
                                { label: 'S2', val: srLevels.s2, tone: 'text-up' },
                                { label: 'S1', val: srLevels.s1, tone: 'text-up' },
                                { label: 'Pivot', val: srLevels.pivot, tone: 'text-fg', wide: true },
                                { label: 'R1', val: srLevels.r1, tone: 'text-down' },
                                { label: 'R2', val: srLevels.r2, tone: 'text-down' },
                                { label: 'R3', val: srLevels.r3, tone: 'text-down' },
                            ].map((lvl) => (
                                <div key={lvl.label} className={`card-inset px-2 py-2.5 text-center min-w-0 ${lvl.wide ? 'col-span-3 sm:col-span-1' : ''}`}>
                                    <p className="eyebrow mb-0.5">{lvl.label}</p>
                                    <p className={`num text-xs sm:text-sm font-semibold ${lvl.tone}`}>{fmt2(lvl.val)}</p>
                                </div>
                            ))}
                        </div>
                    </section>
                )}
                </div>
                )}

                {/* Market depth & fundamentals */}
                <section>
                    <SectionHeader
                        title="Market depth & fundamentals"
                        icon={<BarChart3 />}
                        right={detailLoading ? <span className="page-subtitle shrink-0" role="status">Loading…</span> : undefined}
                    />

                    {!deepDetails && detailLoading ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 animate-pulse">
                            {[1, 2, 3, 4].map(i => (
                                <div key={i} className="card h-48" />
                            ))}
                        </div>
                    ) : deepDetails ? (
                        <div className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                                <div className="card p-4 sm:p-5">
                                    <SectionHeader as="h3" title="Trading limits" />
                                    <div className="divide-y divide-zinc-100 dark:divide-white/5">
                                        {metaRow("Circuit breaker", deepDetails.limits.circuitBreaker)}
                                        {metaRow("Day range", deepDetails.performance.dayRange)}
                                        {metaRow("52-week range", deepDetails.performance.yearRange)}
                                        {metaRow("Last close (LDCP)", `Rs ${deepDetails.limits.ldcp}`)}
                                    </div>
                                </div>

                                <div className="card p-4 sm:p-5">
                                    <SectionHeader as="h3" title="Order book" />
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="card-inset p-3 min-w-0">
                                            <p className="eyebrow mb-1">Bid</p>
                                            <p className="num text-lg font-bold text-fg truncate">{orNone(deepDetails.orderBook.bid)}</p>
                                            <p className="text-xs text-fg-muted mt-1 truncate">Vol <span className="num">{deepDetails.orderBook.bidVol}</span></p>
                                        </div>
                                        <div className="card-inset p-3 min-w-0">
                                            <p className="eyebrow mb-1">Ask</p>
                                            <p className="num text-lg font-bold text-fg truncate">{orNone(deepDetails.orderBook.ask)}</p>
                                            <p className="text-xs text-fg-muted mt-1 truncate">Vol <span className="num">{deepDetails.orderBook.askVol}</span></p>
                                        </div>
                                    </div>
                                    <div className="mt-2">
                                        {metaRow("Haircut / VaR", `${deepDetails.limits.haircut}% / ${deepDetails.limits.var}%`)}
                                    </div>
                                </div>

                                <div className="card p-4 sm:p-5">
                                    <SectionHeader as="h3" title="Valuation" />
                                    <div className="divide-y divide-zinc-100 dark:divide-white/5">
                                        {metaRow("P/E (TTM)", deepDetails.ratios.pe)}
                                        {metaRow("EPS (TTM)", deepDetails.ratios.eps)}
                                        {metaRow("Dividend yield", deepDetails.ratios.divYield)}
                                        {metaRow("Beta (1Y)", deepDetails.ratios.beta)}
                                    </div>
                                </div>

                                <div className="card p-4 sm:p-5">
                                    <SectionHeader as="h3" title="Performance" />
                                    <div className="divide-y divide-zinc-100 dark:divide-white/5">
                                        {metaRow("Year to date", deepDetails.performance.ytd, signTone(deepDetails.performance.ytd))}
                                        {metaRow("1 year", deepDetails.performance.oneYear, signTone(deepDetails.performance.oneYear))}
                                        {metaRow("Market cap", compactFig(deepDetails.ratios.marketCap))}
                                    </div>
                                </div>
                            </div>

                            {/* Financial history */}
                            {deepDetails.financialHistory && deepDetails.financialHistory.years.length > 0 && (
                                <div className="card p-4 sm:p-6">
                                    {/* Units: the PSX company page reports these in PKR thousands
                                        (OGDC FY2024 sales 463,697,861 = Rs 463.7bn, matching its accounts). */}
                                    <SectionHeader as="h3" title="Financial history" subtitle="PKR thousands · annual" />
                                    <div className="table-scroll">
                                        <table className="data-table">
                                            <thead>
                                                <tr>
                                                    <th scope="col" className="sticky left-0 z-10 bg-white dark:bg-zinc-900">Metric</th>
                                                    {deepDetails.financialHistory.years.map((year: string) => (
                                                        <th key={year} scope="col" className="num">FY {year}</th>
                                                    ))}
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {deepDetails.financialHistory.data.map((row: any, i: number) => (
                                                    <tr key={i}>
                                                        <th scope="row" className="sticky left-0 z-10 bg-white dark:bg-zinc-900 !normal-case !tracking-normal !text-[0.8125rem] font-medium text-fg-2 whitespace-nowrap">
                                                            {row.metric}
                                                        </th>
                                                        {row.values.map((val: string, j: number) => (
                                                            <td key={j} className={`num ${val.includes('(') || val.includes('-') ? 'text-down' : 'text-fg'}`}>
                                                                {val}
                                                            </td>
                                                        ))}
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}

                            {/* Company profile */}
                            <div className="card p-4 sm:p-6">
                                <SectionHeader
                                    as="h3"
                                    title={stock.name}
                                    subtitle={[stock.sector, deepDetails.profile.registration].filter(v => v && orNone(v) !== '—').join(' · ')}
                                />
                                <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                    <div className="min-w-0">
                                        <dt className="eyebrow mb-1">Shares outstanding</dt>
                                        <dd className="num text-sm font-semibold text-fg truncate" title={String(deepDetails.profile.shares ?? '')}>{compactFig(deepDetails.profile.shares)}</dd>
                                    </div>
                                    <div className="min-w-0">
                                        <dt className="eyebrow mb-1">Free float</dt>
                                        <dd className="num text-sm font-semibold text-fg truncate" title={String(deepDetails.profile.freeFloat ?? '')}>{compactFig(deepDetails.profile.freeFloat)}</dd>
                                        {orNone(deepDetails.profile.freeFloatPercentage) !== '—' && (
                                            <dd className="text-xs text-fg-muted mt-0.5"><span className="num">{deepDetails.profile.freeFloatPercentage}</span> of shares</dd>
                                        )}
                                    </div>
                                    <div className="min-w-0">
                                        <dt className="eyebrow mb-1">Market cap (000&apos;s)</dt>
                                        <dd className="num text-sm font-semibold text-fg truncate" title={`Rs ${deepDetails.profile.marketCapDetailed ?? ''}`}>Rs {compactFig(deepDetails.profile.marketCapDetailed)}</dd>
                                    </div>
                                    <div className="min-w-0">
                                        <dt className="eyebrow mb-1">Incorporated</dt>
                                        <dd className="num text-sm font-semibold text-fg truncate">{orNone(deepDetails.profile.incorporation)}</dd>
                                    </div>
                                </dl>
                            </div>
                        </div>
                    ) : (
                        <div className="card-empty p-6 sm:p-10 text-center">
                            <p className="page-subtitle">Detailed figures for {symbol} aren&apos;t available right now.</p>
                        </div>
                    )}
                </section>

                {/* Quick actions + same-sector peers share a row on wide screens. */}
                <div className={`grid grid-cols-1 ${relatedStocks.length > 0 ? 'lg:grid-cols-3' : ''} gap-6 sm:gap-8 lg:gap-6`}>
                    <section className="min-w-0">
                        <SectionHeader title="Quick actions" icon={<Star />} subtitle="Watchlist, compare or alert" />
                        <div className={relatedStocks.length > 0 ? '' : 'w-full lg:max-w-md'}>
                            <StockCard
                                {...stock}
                                exchange="PSX"
                                watchlists={watchlists}
                            />
                        </div>
                    </section>

                    {relatedStocks.length > 0 && (
                        <section className="min-w-0 lg:col-span-2">
                            <SectionHeader title="Same sector" subtitle={stock.sector} />
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 gap-3 sm:gap-4">
                                {relatedStocks.map(s => (
                                    <button
                                        type="button"
                                        key={s.symbol}
                                        onClick={() => router.push(`/stocks/${s.symbol.toLowerCase()}`)}
                                        className="card text-left p-3.5 sm:p-4 hover:border-accent/40 transition-colors group min-h-11 min-w-0"
                                    >
                                        <div className="flex justify-between items-center gap-2 mb-0.5">
                                            <h3 className="font-semibold text-fg group-hover:text-accent transition-colors truncate">{s.symbol}</h3>
                                            <ChangeBadge value={s.changePercent} className="text-xs shrink-0" />
                                        </div>
                                        <p className="text-xs text-fg-muted truncate mb-2.5">{s.name}</p>
                                        <p className="text-base font-semibold text-fg">
                                            <span className="text-fg-muted font-normal text-sm mr-1">Rs</span>
                                            <span className="num">{fmt2(s.currentPrice)}</span>
                                        </p>
                                    </button>
                                ))}
                            </div>
                        </section>
                    )}
                </div>
            </main>
        </div>
    );
}
