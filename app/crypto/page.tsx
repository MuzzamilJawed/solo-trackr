"use client";

import { Bitcoin, Search, SearchX, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { CoinMark } from "./CoinMark";

import PageSkeleton from "../components/PageSkeleton";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSettings } from "../context/SettingsContext";
import { useCurrency } from "../context/CurrencyContext";
import CurrencyToggle from "../components/CurrencyToggle";
import PageHeader from "../components/PageHeader";
import SectionHeader from "../components/SectionHeader";
import ChangeBadge from "../components/ChangeBadge";
import FitText from "../components/FitText";
import FreshnessBadge from "../components/FreshnessBadge";
import LoadErrorBanner from "../components/LoadErrorBanner";
import { rateOf } from "../lib/currency";

const PER_PAGE = 20;

export default function CryptoPage() {
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [hasMore, setHasMore] = useState(true);
    const [error, setError] = useState("");
    const [cryptoData, setCryptoData] = useState<any[]>([]);
    const [fetchedAt, setFetchedAt] = useState<number | null>(null);
    const [search, setSearch] = useState("");
    const router = useRouter();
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
    const compactMoney = (coin: any) => {
        const usd = coin?.marketCap;
        if (typeof usd !== 'number' || !(usd > 0)) return '—';
        const v = conv(usd, usd * impliedFx(coin));
        return v == null ? '—' : `${sym}${new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(v)}`;
    };
    // Open the coin's own screen; the cached row paints it instantly.
    const openCoin = (coin: any) => {
        try { sessionStorage.setItem(`coin:${coin.id}`, JSON.stringify(coin)); } catch { }
        router.push(`/crypto/${encodeURIComponent(coin.id)}`);
    };
    const q = search.trim().toLowerCase();
    const visibleCoins = q
        ? cryptoData.filter((c: any) => (c.symbol || '').toLowerCase().includes(q) || (c.name || '').toLowerCase().includes(q))
        : cryptoData;
    return (
        <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))] text-fg">
            <PageHeader
                title="Crypto"
                icon={<Bitcoin />}
                subtitle={<FreshnessBadge fetchedAt={fetchedAt} failed={!!error && cryptoData.length > 0} loading={loading} onRetry={() => loadPage(1, 'initial')} />}
                actions={<CurrencyToggle />}
            />

            <main className="page-shell mx-auto p-4 sm:p-8 space-y-3 sm:space-y-6">
                {error && <LoadErrorBanner hasData={cryptoData.length > 0} what="crypto prices" onRetry={() => loadPage(1, 'initial')} />}

                {/* Top coins */}
                <section aria-label="Top coins" className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
                    {cryptoData.slice(0, 4).map((coin) => {
                        return (
                            <button
                                key={coin.id}
                                type="button"
                                onClick={() => openCoin(coin)}
                                className="card p-3 sm:p-5 text-left min-w-0 transition-colors hover:border-accent/40"
                            >
                                <div className="flex items-center justify-between gap-2 mb-1 sm:mb-2">
                                    <span className="eyebrow">{coin.symbol}</span>
                                    <ChangeBadge value={coin.changePercent} variant="pill" />
                                </div>
                                <FitText className="num text-lg sm:text-2xl font-bold text-fg" min={0.55} title={`${coin.name} ${coinPrice(coin)}`}>{coinPrice(coin)}</FitText>
                            </button>
                        );
                    })}
                </section>

                {/* All coins — full-width table, more rows load as you scroll the page */}
                <section className="card overflow-hidden" aria-labelledby="coins-title">
                    <div className="p-4 sm:p-6 pb-3 sm:pb-4 space-y-3">
                        <SectionHeader
                            title={<span id="coins-title">All coins</span>}
                            subtitle={<><span className="num">{q ? `${visibleCoins.length} of ${cryptoData.length}` : cryptoData.length}</span> coins · {displayCurrency}</>}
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
                    <table className="data-table max-sm:[&_td]:!py-2">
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
                                return (
                                    <tr
                                        key={coin.id}
                                        onClick={() => openCoin(coin)}
                                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCoin(coin); } }}
                                        tabIndex={0}
                                        className="cursor-pointer"
                                    >
                                        <td className="num text-fg-muted hidden md:table-cell">{coin.rank ?? '—'}</td>
                                        <td className="max-w-[9rem] sm:max-w-none">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <CoinMark symbol={coin.symbol} image={coin.image} />
                                                <div className="min-w-0">
                                                    <p className="font-semibold text-fg">{coin.symbol}</p>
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
                                        <td className="num text-fg-2 whitespace-nowrap hidden md:table-cell">{compactMoney(coin)}</td>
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
            <div className="mt-1 flex justify-between gap-2 text-xs text-fg-muted num">
                <span>{fmt(low)}</span><span>{fmt(high)}</span>
            </div>
        </div>
    );
}
