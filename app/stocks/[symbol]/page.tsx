"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import dynamic from 'next/dynamic';
const TradingChart = dynamic(() => import('../../components/TradingChart'), { ssr: false });
import { useSettings } from "../../context/SettingsContext";
import FitText from "../../components/FitText";
import { computePivotLevels, nextLevels } from "../../lib/levels";
import { circuitLimits, CIRCUIT_CAP } from "../../lib/stockSignals";
import { Activity, AlertTriangle, ArrowLeft, BarChart3, Check, ChevronDown, Lock, Plus, Star } from "lucide-react";
import { useToast } from "../../context/ToastContext";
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

/** PSX company-page figures are in PKR thousands: "449,190,752" → "449.19" (Rs bn).
 *  "(1,234)" is a loss. Anything that isn't a number is shown as-is. */
const inBillions = (v: string): string => {
    const t = String(v ?? '').trim();
    const neg = /^\(.*\)$/.test(t) || t.startsWith('-');
    const n = parseFloat(t.replace(/[(),\s-]/g, ''));
    if (!Number.isFinite(n)) return t || '—';
    const b = n / 1e6;
    return `${neg ? '-' : ''}${b.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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
    const { success, error: toastError } = useToast();
    const [wlMenuOpen, setWlMenuOpen] = useState(false);
    const wlMenuRef = useRef<HTMLDivElement>(null);

    // Close the watchlist menu on an outside tap or Escape.
    useEffect(() => {
        if (!wlMenuOpen) return;
        const onDown = (e: MouseEvent) => { if (wlMenuRef.current && !wlMenuRef.current.contains(e.target as Node)) setWlMenuOpen(false); };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setWlMenuOpen(false); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
    }, [wlMenuOpen]);

    /** Add the symbol to a watchlist, or take it out if it is already there. */
    const toggleWatchlist = async (wl: any) => {
        if (!symbol) return;
        const current: string[] = wl.symbols || [];
        const has = current.includes(symbol);
        const next = has ? current.filter(s => s !== symbol) : [...current, symbol];
        try {
            const res = await fetch(`/api/watchlists/${wl._id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ symbols: next }),
            });
            const json = await res.json();
            if (!json.success) throw new Error(json.error);
            setWatchlists(lists => lists.map(l => l._id === wl._id ? json.data : l));
            success(has ? `${symbol} removed from "${wl.name}"` : `${symbol} added to "${wl.name}"`);
        } catch {
            toastError("Couldn't update the watchlist. Try again.");
        }
    };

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
            <div className="min-h-screen flex flex-col">
                <PageHeader title={symbol ?? 'Stock'} subtitle="PSX" />
                <div className="flex-1 flex items-center justify-center p-6">
                <div className="flex flex-col items-center gap-4" role="status" aria-live="polite">
                    <div className="w-10 h-10 border-4 border-accent/20 border-t-accent rounded-full animate-spin" aria-hidden />
                    <p className="page-subtitle">{LOADING_CAPTION}</p>
                </div>
                </div>
            </div>
        );
    }

    if (!stock) {
        return (
            <div className="min-h-screen flex flex-col">
                <PageHeader title={symbol ?? 'Stock'} subtitle="PSX" />
                <div className="flex-1 flex items-center justify-center p-4">
                <div className="card-empty p-8 sm:p-12 text-center max-w-md w-full flex flex-col items-center gap-3">
                    <AlertTriangle className="w-8 h-8 text-amber-500" strokeWidth={2} aria-hidden />
                    <h1 className="section-title text-fg">No data for {symbol}</h1>
                    <p className="page-subtitle">We couldn&apos;t find this symbol in today&apos;s PSX market data. Check the spelling, or search by company name.</p>
                    <button onClick={() => router.push('/stocks')} className="btn btn-primary btn-lg mt-2">
                        <ArrowLeft className="w-4 h-4" aria-hidden /> Browse PSX stocks
                    </button>
                </div>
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

    const metaRow = (label: string, value: ReactNode, valueClass = "text-fg", hint?: string) => (
        <div className="flex justify-between items-center gap-3 py-2">
            <span className={`text-sm text-fg-muted ${hint ? 'underline decoration-dotted decoration-fg-subtle underline-offset-4 cursor-help' : ''}`} title={hint}>{label}</span>
            <span className={`num text-sm font-semibold text-right ${typeof value === "string" && /^n\/?a$/i.test(value.trim()) ? "text-fg-subtle" : valueClass}`}>{typeof value === "string" && /^n\/?a$/i.test(value.trim()) ? "—" : value}</span>
        </div>
    );
    // A zero bid/ask or "N/A" from the feed means "no quote", not a price of 0.00.
    const orNone = (v: unknown) => {
        const t = String(v ?? '').trim();
        return !t || /^n\/?a$/i.test(t) || Number(t.replace(/,/g, '')) === 0 ? '—' : t;
    };
    // Market cap from today's price × shares outstanding. The PSX page quotes it
    // in thousands, which read as "Rs 1.18B" for a Rs 1.18 trillion company.
    const toNum = (v: unknown) => { const n = parseFloat(String(v ?? '').replace(/[,\s]/g, '')); return Number.isFinite(n) ? n : null; };
    const shares = toNum(deepDetails?.profile?.shares);
    const capThousands = toNum(deepDetails?.profile?.marketCapDetailed) ?? toNum(deepDetails?.ratios?.marketCap);
    const marketCap = shares && stock.currentPrice ? shares * stock.currentPrice : capThousands != null ? capThousands * 1000 : null;
    const marketCapLabel = marketCap == null ? '—' : `Rs ${new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(marketCap)}`;
    const psxWatchlists = watchlists.filter(w => !w.type || w.type === 'PSX');
    const inLists = psxWatchlists.filter(w => (w.symbols || []).includes(symbol));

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
                            title="Back to PSX stocks"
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
                    {/* One row of next steps, so nothing important sits at the bottom of the page. */}
                    <div className="flex flex-wrap items-center gap-2 px-4 sm:px-6 py-3 border-t border-zinc-100 dark:border-white/5">
                        <div ref={wlMenuRef} className="relative">
                            <button
                                type="button"
                                onClick={() => setWlMenuOpen(o => !o)}
                                aria-haspopup="menu"
                                aria-expanded={wlMenuOpen}
                                className={`btn btn-sm min-h-11 sm:min-h-9 ${inLists.length ? 'btn-secondary !text-accent' : 'btn-primary'}`}
                            >
                                {inLists.length ? <Check className="w-4 h-4" aria-hidden /> : <Star className="w-4 h-4" aria-hidden />}
                                {inLists.length ? (inLists.length === 1 ? `In ${inLists[0].name}` : `In ${inLists.length} watchlists`) : 'Add to watchlist'}
                                <ChevronDown className={`w-4 h-4 transition-transform ${wlMenuOpen ? 'rotate-180' : ''}`} aria-hidden />
                            </button>
                            {wlMenuOpen && (
                                <div role="menu" aria-label={`Watchlists for ${symbol}`} className="card-float absolute left-0 top-full mt-2 z-40 w-64 max-w-[calc(100vw-2rem)] p-1.5">
                                    {psxWatchlists.length === 0 ? (
                                        <div className="p-3 space-y-3">
                                            <p className="text-sm text-fg-2">You don&apos;t have a PSX watchlist yet.</p>
                                            <Link href="/watchlist" className="btn btn-primary btn-sm w-full"><Plus className="w-4 h-4" aria-hidden /> Create a watchlist</Link>
                                        </div>
                                    ) : psxWatchlists.map(wl => {
                                        const has = (wl.symbols || []).includes(symbol);
                                        return (
                                            <button
                                                key={wl._id}
                                                type="button"
                                                role="menuitemcheckbox"
                                                aria-checked={has}
                                                onClick={() => toggleWatchlist(wl)}
                                                className="w-full min-h-11 px-3 flex items-center justify-between gap-3 rounded-lg text-sm text-left text-fg-2 hover:bg-zinc-100 dark:hover:bg-white/5"
                                            >
                                                <span className="truncate">{wl.name}</span>
                                                {has ? <Check className="w-4 h-4 text-accent shrink-0" aria-hidden /> : <Plus className="w-4 h-4 text-fg-subtle shrink-0" aria-hidden />}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                        <Link href={`/stocks/analysis?symbol=${symbol}`} className="btn btn-secondary btn-sm min-h-11 sm:min-h-9" title="Indicators, trend and key price levels">
                            <Activity className="w-4 h-4" aria-hidden /> Technical analysis
                        </Link>
                    </div>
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
                    <p className="text-xs text-fg-muted mt-3">
                        1H, 1D, 1W and 1M set the candle size: each bar is one hour, day, week or month of trading. Lines mark the next support (green) and resistance (red).
                    </p>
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
                            subtitle={<>PSX halts trading beyond ±{CIRCUIT_CAP}% of yesterday&apos;s close (<span className="num">Rs {fmt2(circuit.ldcp)}</span>)</>}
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
                        <SectionHeader title="Support & resistance" subtitle="Price levels where buying (support) or selling (resistance) often shows up, from today's high, low and close" />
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
                                        {metaRow("Circuit breaker", deepDetails.limits.circuitBreaker, undefined, "Today's lowest and highest allowed price")}
                                        {metaRow("Day range", deepDetails.performance.dayRange)}
                                        {metaRow("52-week range", deepDetails.performance.yearRange)}
                                        {metaRow("Last close", `Rs ${deepDetails.limits.ldcp}`, undefined, "LDCP: last day's closing price, the base for today's limits")}
                                    </div>
                                </div>

                                <div className="card p-4 sm:p-5">
                                    <SectionHeader as="h3" title="Order book" subtitle="Best buy (bid) and sell (ask) offers now" />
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
                                        {metaRow("Haircut / VaR", `${deepDetails.limits.haircut}% / ${deepDetails.limits.var}%`, undefined, "Haircut: share of value not counted as collateral. VaR: estimated worst one-day loss")}
                                    </div>
                                </div>

                                <div className="card p-4 sm:p-5">
                                    <SectionHeader as="h3" title="Valuation" subtitle="P/E: price vs yearly profit per share. Beta: swing vs the market" />
                                    <div className="divide-y divide-zinc-100 dark:divide-white/5">
                                        {metaRow("P/E (TTM)", deepDetails.ratios.pe, undefined, "Price ÷ earnings per share over the last 12 months. Lower can mean cheaper")}
                                        {metaRow("EPS (TTM)", deepDetails.ratios.eps, undefined, "Earnings per share over the last 12 months")}
                                        {metaRow("Dividend yield", deepDetails.ratios.divYield, undefined, "Yearly dividends as a share of the price")}
                                        {metaRow("Beta (1Y)", deepDetails.ratios.beta, undefined, "How much the stock moves with the market. 1 = same as the market")}
                                    </div>
                                </div>

                                <div className="card p-4 sm:p-5">
                                    <SectionHeader as="h3" title="Performance" />
                                    <div className="divide-y divide-zinc-100 dark:divide-white/5">
                                        {metaRow("Year to date", deepDetails.performance.ytd, signTone(deepDetails.performance.ytd))}
                                        {metaRow("1 year", deepDetails.performance.oneYear, signTone(deepDetails.performance.oneYear))}
                                        {metaRow("Market cap", marketCapLabel, undefined, "Price × shares outstanding")}
                                    </div>
                                </div>
                            </div>

                            {/* Financial history */}
                            {deepDetails.financialHistory && deepDetails.financialHistory.years.length > 0 && (
                                <div className="card p-4 sm:p-6">
                                    {/* Units: the PSX company page reports these in PKR thousands
                                        (OGDC FY2024 sales 463,697,861 = Rs 463.7bn, matching its accounts). */}
                                    <SectionHeader as="h3" title="Financial history" subtitle="Rs billions, by fiscal year · EPS in Rs per share" />
                                    <div className="table-scroll">
                                        <table className="data-table">
                                            <thead>
                                                <tr>
                                                    <th scope="col" className="sticky left-0 z-10 bg-[var(--glass-float)]">Metric</th>
                                                    {deepDetails.financialHistory.years.map((year: string) => (
                                                        <th key={year} scope="col" className="num">FY {year}</th>
                                                    ))}
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {deepDetails.financialHistory.data.map((row: any, i: number) => (
                                                    <tr key={i}>
                                                        <th scope="row" className="sticky left-0 z-10 bg-[var(--glass-float)] !normal-case !tracking-normal !text-[0.8125rem] font-medium text-fg-2 whitespace-nowrap">
                                                            {row.metric}
                                                        </th>
                                                        {row.values.map((val: string, j: number) => (
                                                            <td key={j} className={`num ${val.includes('(') || val.includes('-') ? 'text-down' : 'text-fg'}`} title={/eps|per share|%/i.test(row.metric) ? undefined : `Rs ${val} thousand`}>
                                                                {/eps|per share|%/i.test(row.metric) ? val : inBillions(val)}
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
                                        <dt className="eyebrow mb-1">Market cap</dt>
                                        <dd className="num text-sm font-semibold text-fg truncate">{marketCapLabel}</dd>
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

                {/* Same-sector peers */}
                {relatedStocks.length > 0 && (
                    <section className="min-w-0">
                        <SectionHeader title="Same sector" subtitle={stock.sector} />
                        <div className={`grid grid-cols-2 sm:grid-cols-3 ${relatedStocks.length > 3 ? 'lg:grid-cols-6' : 'lg:grid-cols-3'} gap-3 sm:gap-4`}>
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
            </main>
        </div>
    );
}
