"use client";

import { Bitcoin, TrendingDown, Search, SearchX, X } from "lucide-react";

import PageSkeleton from "../components/PageSkeleton";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useSettings } from "../context/SettingsContext";
import { useCurrency } from "../context/CurrencyContext";
import CurrencyToggle from "../components/CurrencyToggle";
import PageHeader from "../components/PageHeader";
import SectionHeader from "../components/SectionHeader";
import ChangeBadge from "../components/ChangeBadge";
import FitText from "../components/FitText";
import FreshnessBadge from "../components/FreshnessBadge";
import LoadErrorBanner from "../components/LoadErrorBanner";
import { useChartTheme } from "../lib/chartTheme";
import { rateOf } from "../lib/currency";
import { computePivotLevels, nextLevels } from "../lib/levels";
import dynamic from 'next/dynamic';
const TradingChart = dynamic(() => import('../components/TradingChart'), { ssr: false });
import { LOADING_CAPTION } from "../lib/caption";

const PER_PAGE = 20;

export default function CryptoPage() {
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [hasMore, setHasMore] = useState(true);
    const [error, setError] = useState("");
    const [cryptoData, setCryptoData] = useState<any[]>([]);
    const [selectedCoin, setSelectedCoin] = useState<any>(null);
    const [trendData, setTrendData] = useState<any[]>([]);   // raw USD candles
    const [chartLoading, setChartLoading] = useState(false);
    const [chartTF, setChartTF] = useState("1W");
    const [fetchedAt, setFetchedAt] = useState<number | null>(null);
    const [search, setSearch] = useState("");
    const ct = useChartTheme();
    const { settings } = useSettings();
    const { currency: displayCurrency, sym, rates, conv } = useCurrency();

    const pageRef = useRef(1);
    const hasMoreRef = useRef(true);
    const loadingMoreRef = useRef(false);
    const sentinelRef = useRef<HTMLDivElement>(null);

    // Fetch one page of coins. mode: 'initial' | 'refresh' | 'more'
    const loadPage = useCallback(async (pageNum: number, mode: 'initial' | 'refresh' | 'more') => {
        if (mode === 'more') { setLoadingMore(true); loadingMoreRef.current = true; }
        else if (mode === 'initial') setLoading(true);
        try {
            const res = await fetch(`/api/crypto?page=${pageNum}&per_page=${PER_PAGE}`);
            if (!res.ok) throw new Error("Failed to fetch crypto prices");
            const data = await res.json();
            if (!Array.isArray(data)) throw new Error("Bad crypto response");
            setError("");
            setFetchedAt(Date.now());
            const more = data.length === PER_PAGE;
            setHasMore(more); hasMoreRef.current = more;

            setCryptoData(prev => {
                if (mode === 'refresh') {
                    // update prices in place, keep any already-appended coins
                    const map = new Map(prev.map((c: any) => [c.id, c]));
                    data.forEach((c: any) => map.set(c.id, c));
                    return Array.from(map.values());
                }
                if (mode === 'initial') return data;
                const ids = new Set(prev.map((c: any) => c.id));
                return [...prev, ...data.filter((c: any) => !ids.has(c.id))];
            });
            setSelectedCoin((prev: any) => prev ? (data.find((c: any) => c.id === prev.id) || prev) : (data[0] || null));
        } catch {
            if (mode !== 'more') setError("Unable to load crypto market data");
        } finally {
            setLoading(false);
            setLoadingMore(false); loadingMoreRef.current = false;
        }
    }, []);

    useEffect(() => { loadPage(1, 'initial'); }, [loadPage]);

    // Auto-refresh keeps the first page's prices live without disturbing scroll.
    useEffect(() => {
        if (!settings.refreshInterval || settings.refreshInterval <= 0) return;
        const interval = setInterval(() => loadPage(1, 'refresh'), settings.refreshInterval * 1000);
        return () => clearInterval(interval);
    }, [settings.refreshInterval, loadPage]);

    // Infinite scroll: load the next page when the sentinel enters the list.
    // Re-runs once `loading` flips false so it attaches after the real list
    // (and its refs) mount — the initial render shows a skeleton with null refs.
    useEffect(() => {
        if (loading) return;
        const target = sentinelRef.current;
        if (!target) return;
        const io = new IntersectionObserver((entries) => {
            if (entries[0]?.isIntersecting && hasMoreRef.current && !loadingMoreRef.current) {
                const next = pageRef.current + 1;
                pageRef.current = next;
                loadPage(next, 'more');
            }
        }, { rootMargin: "320px" });
        io.observe(target);
        return () => io.disconnect();
    }, [loadPage, loading]);

    // Real OHLC candles for the selected coin + timeframe.
    useEffect(() => {
        if (!selectedCoin?.id) { setTrendData([]); return; }
        let cancelled = false;
        setChartLoading(true);
        (async () => {
            try {
                const res = await fetch(`/api/crypto-history?id=${encodeURIComponent(selectedCoin.id)}&timeframe=${chartTF}`);
                const json = await res.json();
                if (cancelled) return;
                setTrendData(Array.isArray(json?.data) ? json.data : []);
            } catch {
                if (!cancelled) setTrendData([]);
            } finally {
                if (!cancelled) setChartLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [selectedCoin?.id, chartTF]);

    // USD -> display-currency factor. PKR uses the feed's own implied rate so it
    // matches the pkrPrice the API returns; every other currency uses live FX.
    const impliedPkr = selectedCoin?.usdPrice ? (selectedCoin.pkrPrice / selectedCoin.usdPrice) : rateOf(rates, 'PKR');
    const fx = displayCurrency === 'USD' ? 1 : displayCurrency === 'PKR' ? impliedPkr : rateOf(rates, displayCurrency);
    const inDisplay = (usd: number) => usd * fx;
    // Whole units from 1,000 up (house style), 2 dp above 1, more for sub-unit coins.
    const fmtLevel = (usd: number | null | undefined) => {
        if (usd == null) return '—';
        const v = inDisplay(usd);
        const opts = v >= 1000 ? { maximumFractionDigits: 0 } : v > 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { minimumFractionDigits: 4, maximumFractionDigits: 6 };
        return `${sym}${v.toLocaleString(undefined, opts)}`;
    };
    // Pivot support/resistance from real 24h high/low/close
    const levels = selectedCoin ? computePivotLevels(selectedCoin.high24h, selectedCoin.low24h, selectedCoin.usdPrice) : null;
    const nl = (levels && typeof selectedCoin?.usdPrice === 'number')
        ? nextLevels(selectedCoin.usdPrice, levels)
        : { nextResistance: null, nextSupport: null };

    // Candles converted to display currency + S/R price lines in the same units
    const displayTrend = useMemo(() => {
        if (fx === 1) return trendData;
        return trendData.map((c: any) => ({ ...c, open: c.open * fx, high: c.high * fx, low: c.low * fx, close: c.close * fx }));
    }, [trendData, fx]);

    // Name of a pivot level by value, for short chart labels ("R1", "S1", "P").
    const levelName = (v: number | null): string => {
        if (!levels || v == null) return '';
        const names: [keyof typeof levels, string][] = [['pivot', 'P'], ['r1', 'R1'], ['r2', 'R2'], ['r3', 'R3'], ['s1', 'S1'], ['s2', 'S2'], ['s3', 'S3']];
        return names.find(([k]) => levels[k] === v)?.[1] ?? '';
    };

    const priceLines = useMemo(() => {
        const lines: { price: number; color: string; title: string }[] = [];
        if (nl.nextResistance != null) lines.push({ price: inDisplay(nl.nextResistance), color: ct.down, title: levelName(nl.nextResistance) || 'R' });
        if (nl.nextSupport != null) lines.push({ price: inDisplay(nl.nextSupport), color: ct.up, title: levelName(nl.nextSupport) || 'S' });
        return lines;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [nl.nextResistance, nl.nextSupport, displayCurrency, fx, ct.up, ct.down]);

    if (loading && cryptoData.length === 0) return <PageSkeleton variant="cards" />;

    const coinPrice = (coin: { usdPrice?: number; pkrPrice?: number }) => {
        const v = conv(coin.usdPrice, coin.pkrPrice);
        if (v == null) return '—';
        // Whole units from 1,000 up (house style), 2 dp above 1, more for sub-unit coins.
        const opts = v >= 1000 ? { maximumFractionDigits: 0 } : v > 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { minimumFractionDigits: 4, maximumFractionDigits: 6 };
        return `${sym}${v.toLocaleString(undefined, opts)}`;
    };
    // Each coin's own USD→PKR factor, so its range matches its quoted price.
    const impliedFx = (coin: any) => (coin?.usdPrice ? coin.pkrPrice / coin.usdPrice : rateOf(rates, 'PKR'));
    const compactMoney = (usd: number | null | undefined) => {
        if (typeof usd !== 'number' || !(usd > 0)) return '—';
        return `${sym}${new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(inDisplay(usd))}`;
    };
    const selectCoin = (coin: (typeof cryptoData)[number], scroll = false) => {
        setSelectedCoin(coin);
        if (scroll) document.getElementById('crypto-chart')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const q = search.trim().toLowerCase();
    const visibleCoins = q
        ? cryptoData.filter((c: any) => (c.symbol || '').toLowerCase().includes(q) || (c.name || '').toLowerCase().includes(q))
        : cryptoData;
    const ladder = levels ? [
        { label: 'R2', val: levels.r2, tone: 'text-down' },
        { label: 'R1', val: levels.r1, tone: 'text-down' },
        { label: 'Pivot', val: levels.pivot, tone: 'text-fg' },
        { label: 'S1', val: levels.s1, tone: 'text-up' },
        { label: 'S2', val: levels.s2, tone: 'text-up' },
    ] : [];

    return (
        <div className="min-h-screen text-fg">
            <PageHeader
                title="Crypto"
                icon={<Bitcoin />}
                subtitle={<FreshnessBadge fetchedAt={fetchedAt} failed={!!error && cryptoData.length > 0} loading={loading} onRetry={() => loadPage(1, 'initial')} />}
                actions={<CurrencyToggle />}
            />

            <main className="page-shell mx-auto p-4 sm:p-8 space-y-6 sm:space-y-8">
                {error && <LoadErrorBanner hasData={cryptoData.length > 0} what="crypto prices" onRetry={() => loadPage(1, 'initial')} />}

                {/* Top coins — tap to chart */}
                <section aria-label="Top coins" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    {cryptoData.slice(0, 4).map((coin) => {
                        const selected = selectedCoin?.id === coin.id;
                        return (
                            <button
                                key={coin.id}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => selectCoin(coin)}
                                className={`card p-4 sm:p-5 text-left min-w-0 transition-colors ${selected ? 'border-accent ring-1 ring-accent' : 'hover:border-accent/40'}`}
                            >
                                <div className="flex items-center justify-between gap-2 mb-2">
                                    <span className="eyebrow">{coin.symbol}</span>
                                    <ChangeBadge value={coin.changePercent} variant="pill" />
                                </div>
                                <FitText className="num text-lg sm:text-2xl font-bold text-fg" min={0.55} title={coinPrice(coin)}>{coinPrice(coin)}</FitText>
                                <p className="text-xs text-fg-muted truncate mt-1">{coin.name}</p>
                            </button>
                        );
                    })}
                </section>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8 items-start">
                    <section id="crypto-chart" className="lg:col-span-2 h-[420px] sm:h-[560px] relative scroll-mt-28" aria-label="Price chart">
                        {chartLoading && (
                            <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/40 dark:bg-black/40 rounded-2xl" aria-busy="true">
                                <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" aria-label={LOADING_CAPTION}></div>
                            </div>
                        )}
                        {!chartLoading && displayTrend.length === 0 ? (
                            <div className="card h-full p-4 sm:p-6 flex flex-col">
                                <SectionHeader title={selectedCoin ? `${selectedCoin.name} (${selectedCoin.symbol})` : 'Price chart'} subtitle="Price chart" />
                                <div className="card-empty flex-1 flex flex-col items-center justify-center gap-2 text-center px-6">
                                    <TrendingDown className="w-8 h-8 text-fg-subtle" aria-hidden />
                                    <p className="text-sm text-fg-muted">No chart data for this coin.</p>
                                </div>
                            </div>
                        ) : (
                            <TradingChart
                                title={`${selectedCoin?.name || ''} (${selectedCoin?.symbol || ''}) · ${displayCurrency}`}
                                data={displayTrend}
                                currentTimeframe={chartTF}
                                onTimeframeChange={setChartTF}
                                currencySymbol={sym}
                                priceLines={priceLines}
                            />
                        )}
                    </section>

                    {/* Selected coin + pivot support / resistance from the real 24h high, low and close */}
                    <aside className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 items-start gap-4 sm:gap-6" aria-label="Selected coin">
                    {selectedCoin && (
                        <section className="card p-4 sm:p-6" aria-labelledby="coin-title">
                            <div className="flex items-start justify-between gap-3 mb-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <CoinMark symbol={selectedCoin.symbol} image={selectedCoin.image} always />
                                    <div className="min-w-0">
                                        <p className="eyebrow mb-0.5">Selected coin{selectedCoin.rank != null ? ` · #${selectedCoin.rank}` : ''}</p>
                                        <h2 id="coin-title" className="section-title text-fg truncate">{selectedCoin.symbol} <span className="font-medium text-fg-muted">· {selectedCoin.name}</span></h2>
                                    </div>
                                </div>
                                <ChangeBadge value={selectedCoin.changePercent} variant="pill" className="shrink-0" />
                            </div>
                            <FitText className="kpi-value num text-fg" min={0.55} title={coinPrice(selectedCoin)}>{coinPrice(selectedCoin)}</FitText>
                            <dl className="mt-4 pt-3 grid grid-cols-2 gap-x-3 gap-y-3 border-t border-zinc-100 dark:border-white/5">
                                <div className="min-w-0">
                                    <dt className="eyebrow mb-1">24h low</dt>
                                    <dd className="num text-sm font-semibold text-fg truncate">{typeof selectedCoin.low24h === 'number' ? coinPrice({ usdPrice: selectedCoin.low24h, pkrPrice: selectedCoin.low24h * impliedFx(selectedCoin) }) : '—'}</dd>
                                </div>
                                <div className="min-w-0">
                                    <dt className="eyebrow mb-1">24h high</dt>
                                    <dd className="num text-sm font-semibold text-fg truncate">{typeof selectedCoin.high24h === 'number' ? coinPrice({ usdPrice: selectedCoin.high24h, pkrPrice: selectedCoin.high24h * impliedFx(selectedCoin) }) : '—'}</dd>
                                </div>
                                <div className="min-w-0">
                                    <dt className="eyebrow mb-1">Market cap</dt>
                                    <dd className="num text-sm font-semibold text-fg truncate">{compactMoney(selectedCoin.marketCap)}</dd>
                                </div>
                            </dl>
                        </section>
                    )}
                    <section className="card p-4 sm:p-6" aria-labelledby="levels-title">
                        <SectionHeader title={<span id="levels-title">Support &amp; resistance</span>} subtitle="Where buyers (support) or sellers (resistance) often step in · last 24 hours" />
                        {levels ? (
                            <>
                                <div className="grid grid-cols-2 gap-3 mb-4">
                                    <div className="card-inset p-3">
                                        <p className="eyebrow mb-1">Next support</p>
                                        <p className="num font-semibold text-up">{fmtLevel(nl.nextSupport)}</p>
                                    </div>
                                    <div className="card-inset p-3">
                                        <p className="eyebrow mb-1">Next resistance</p>
                                        <p className="num font-semibold text-down">{fmtLevel(nl.nextResistance)}</p>
                                    </div>
                                </div>
                                <ul className="divide-y divide-zinc-100 dark:divide-white/5">
                                    {ladder.map(lvl => (
                                        <li key={lvl.label} className="flex items-center justify-between gap-3 py-2.5">
                                            <span className={`text-sm font-semibold ${lvl.label === 'Pivot' ? 'text-fg-2' : lvl.tone}`}>{lvl.label}</span>
                                            <span className={`num text-sm font-semibold ${lvl.tone}`}>{fmtLevel(lvl.val)}</span>
                                        </li>
                                    ))}
                                </ul>
                            </>
                        ) : (
                            <p className="card-empty p-6 text-sm text-fg-muted text-center">Not enough 24h data to compute levels.</p>
                        )}
                    </section>
                    </aside>
                </div>

                {/* All coins — full-width table, more rows load as you scroll the page */}
                <section className="card overflow-hidden" aria-labelledby="coins-title">
                    <div className="p-4 sm:p-6 pb-3 sm:pb-4 space-y-3">
                        <SectionHeader
                            title={<span id="coins-title">All coins</span>}
                            subtitle={<>Prices in {displayCurrency} · <span className="num">{q ? `${visibleCoins.length} of ${cryptoData.length}` : cryptoData.length}</span> coins · tap one to chart it</>}
                        />
                        <label className="relative block">
                            <span className="sr-only">Search coins</span>
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle pointer-events-none" aria-hidden />
                            <input
                                type="search"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search coin name or symbol"
                                autoComplete="off"
                                className="field pl-10 pr-12"
                            />
                            {search && (
                                <button
                                    type="button"
                                    onClick={() => setSearch("")}
                                    aria-label="Clear search"
                                    title="Clear search"
                                    className="absolute right-1 top-1/2 -translate-y-1/2 btn btn-ghost min-w-10 px-0"
                                >
                                    <X className="w-4 h-4" aria-hidden />
                                </button>
                            )}
                        </label>
                    </div>
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th className="w-10 hidden md:table-cell">#</th>
                                <th>Coin</th>
                                <th className="num">Price</th>
                                <th className="num hidden sm:table-cell">24h</th>
                                <th className="hidden lg:table-cell">24h range</th>
                                <th className="num hidden md:table-cell">Market cap</th>
                            </tr>
                        </thead>
                        <tbody>
                            {visibleCoins.length === 0 && (
                                <tr>
                                    <td colSpan={6} className="py-12 text-center">
                                        <SearchX className="w-7 h-7 mx-auto mb-2 text-fg-subtle" strokeWidth={1.5} aria-hidden />
                                        <p className="text-sm text-fg-muted">{loadingMore || hasMore ? `Looking further for “${search}”…` : `No coin matches “${search}”.`}</p>
                                    </td>
                                </tr>
                            )}
                            {visibleCoins.map((coin) => {
                                const selected = selectedCoin?.id === coin.id;
                                return (
                                    <tr
                                        key={coin.id}
                                        onClick={() => selectCoin(coin, true)}
                                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectCoin(coin, true); } }}
                                        tabIndex={0}
                                        aria-selected={selected}
                                        className={`cursor-pointer ${selected ? 'bg-accent/10 dark:bg-accent/15' : ''}`}
                                    >
                                        <td className="num text-fg-muted hidden md:table-cell">{coin.rank ?? '—'}</td>
                                        <td className="max-w-[9rem] sm:max-w-none">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <CoinMark symbol={coin.symbol} image={coin.image} />
                                                <div className="min-w-0">
                                                    <p className={`font-semibold ${selected ? 'text-accent' : 'text-fg'}`}>{coin.symbol}</p>
                                                    <p className="text-xs text-fg-muted truncate">{coin.name}</p>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="num font-semibold text-fg whitespace-nowrap">
                                            {coinPrice(coin)}
                                            <div className="sm:hidden mt-0.5 text-xs font-medium"><ChangeBadge value={coin.changePercent} /></div>
                                        </td>
                                        <td className="num whitespace-nowrap hidden sm:table-cell"><ChangeBadge value={coin.changePercent} /></td>
                                        <td className="hidden lg:table-cell"><RangeBar low={coin.low24h} high={coin.high24h} value={coin.usdPrice} fmt={(u) => coinPrice({ usdPrice: u, pkrPrice: u * impliedFx(coin) })} /></td>
                                        <td className="num text-fg-2 whitespace-nowrap hidden md:table-cell">{compactMoney(coin.marketCap)}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>

                    {/* Infinite-scroll sentinel + status */}
                    <div ref={sentinelRef} className="h-1"></div>
                    {loadingMore && (
                        <div className="py-4 flex items-center justify-center gap-2 text-sm text-fg-muted" role="status">
                            <div className="w-4 h-4 border-2 border-accent border-t-transparent rounded-full animate-spin" aria-hidden></div>
                            Loading more…
                        </div>
                    )}
                    {!hasMore && cryptoData.length > 0 && !q && (
                        <p className="py-4 text-center text-sm text-fg-muted">All <span className="num">{cryptoData.length}</span> coins shown</p>
                    )}
                </section>
            </main>
        </div>
    );
}

/** Coin logo from the feed, falling back to its ticker initials. */
function CoinMark({ symbol, image, always = false }: { symbol?: string; image?: string; always?: boolean }) {
    const [broken, setBroken] = useState(false);
    if (image && !broken) {
        // eslint-disable-next-line @next/next/no-img-element
        return <img src={image} alt="" width={32} height={32} loading="lazy" onError={() => setBroken(true)} className={`${always ? "block" : "hidden sm:block"} w-8 h-8 shrink-0 rounded-full bg-zinc-100 dark:bg-white/10`} />;
    }
    return (
        <span className={`${always ? "flex" : "hidden sm:flex"} w-8 h-8 shrink-0 rounded-full bg-zinc-100 dark:bg-white/10 text-fg-2 items-center justify-center text-[11px] font-bold`} aria-hidden>
            {symbol?.slice(0, 3)}
        </span>
    );
}

/** Where the price sits inside the 24h low–high band. */
function RangeBar({ low, high, value, fmt }: { low?: number; high?: number; value?: number; fmt: (v: number) => string }) {
    if (typeof low !== 'number' || typeof high !== 'number' || !(high > low) || typeof value !== 'number') {
        return <span className="text-flat">—</span>;
    }
    const pos = Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100));
    return (
        <div className="min-w-[140px] max-w-[200px]">
            <div className="relative h-1.5 rounded-full bg-zinc-100 dark:bg-white/10" role="img" aria-label={`${pos.toFixed(0)}% of the 24 hour range`}>
                <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-accent border-2 border-white dark:border-zinc-900" style={{ left: `${pos}%` }} />
            </div>
            <div className="mt-1 flex justify-between gap-2 text-[11px] text-fg-muted num">
                <span>{fmt(low)}</span><span>{fmt(high)}</span>
            </div>
        </div>
    );
}
