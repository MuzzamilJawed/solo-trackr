"use client";

import PageSkeleton from "../components/PageSkeleton";
import { ArrowRightLeft, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSettings } from "../context/SettingsContext";
import { useCurrency } from "../context/CurrencyContext";
import CurrencyToggle from "../components/CurrencyToggle";
import PageHeader from "../components/PageHeader";
import SectionHeader from "../components/SectionHeader";
import ChangeBadge from "../components/ChangeBadge";
import FreshnessBadge from "../components/FreshnessBadge";
import LoadErrorBanner from "../components/LoadErrorBanner";
import { LOADING_CAPTION } from "../lib/caption";

const PER_PAGE = 24;

interface Rate { code: string; name: string; usdPrice: number; pkrPrice: number; changePercent: number; hasChange?: boolean }

export default function ForexPage() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [forexRates, setForexRates] = useState<any[]>([]);
    const router = useRouter();
    const [fetchedAt, setFetchedAt] = useState<number | null>(null);
    // Headline pairs for the KPI row, from the unfiltered first page.
    const [majors, setMajors] = useState<Rate[]>([]);
    const { settings } = useSettings();
    const { currency, sym, conv } = useCurrency();

    // Market Watch: every currency the feed publishes, pulled a page at a time
    // from the server as you reach the bottom of the list.
    const [search, setSearch] = useState("");
    const [query, setQuery] = useState("");        // debounced -> sent to the server
    const [total, setTotal] = useState(0);
    const [hasMore, setHasMore] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const pageRef = useRef(1);
    const hasMoreRef = useRef(true);
    const loadingMoreRef = useRef(false);
    const queryRef = useRef("");
    const sentinelRef = useRef<HTMLDivElement>(null);

    // mode: 'initial' (new query / first load) | 'more' (next page) | 'refresh' (live prices)
    const loadPage = useCallback(async (pageNum: number, mode: 'initial' | 'more' | 'refresh', q: string) => {
        if (mode === 'more') { setLoadingMore(true); loadingMoreRef.current = true; }
        else if (mode === 'initial') setLoading(true);
        try {
            const res = await fetch(`/api/forex/all?page=${pageNum}&per_page=${PER_PAGE}&q=${encodeURIComponent(q)}`);
            if (!res.ok) throw new Error("Failed to fetch rates");
            const json = await res.json();
            if (!json?.success) throw new Error(json?.error || "Bad response");
            // A slower response for a stale query must not overwrite the current one.
            if (queryRef.current !== q) return;

            const rows: any[] = json.data || [];
            setTotal(json.total ?? rows.length);
            setHasMore(!!json.hasMore); hasMoreRef.current = !!json.hasMore;
            setError("");
            setFetchedAt(Date.now());
            if (q === '' && pageNum === 1) setMajors(rows);

            setForexRates(prev => {
                if (mode === 'initial') return rows;
                if (mode === 'refresh') {
                    const fresh = new Map(rows.map(r => [r.code, r]));
                    return prev.map(r => fresh.get(r.code) || r);   // keep scroll position + appended pages
                }
                const seen = new Set(prev.map(r => r.code));
                return [...prev, ...rows.filter(r => !seen.has(r.code))];
            });

        } catch {
            if (mode !== 'more') setError("Unable to load exchange rates");
        } finally {
            if (mode === 'initial') setLoading(false);
            if (mode === 'more') { setLoadingMore(false); loadingMoreRef.current = false; }
        }
    }, []);

    // Debounce typing before hitting the server.
    useEffect(() => {
        const t = setTimeout(() => setQuery(search.trim()), 300);
        return () => clearTimeout(t);
    }, [search]);

    // New query (and first load) => start over at page 1.
    useEffect(() => {
        queryRef.current = query;
        pageRef.current = 1;
        hasMoreRef.current = true;
        loadPage(1, 'initial', query);
    }, [query, loadPage]);

    // Infinite scroll: pull the next page when the sentinel enters the list.
    // Re-runs once `loading` flips false so it binds after the real list mounts.
    useEffect(() => {
        if (loading) return;
        const target = sentinelRef.current;
        if (!target) return;
        const io = new IntersectionObserver((entries) => {
            if (entries[0]?.isIntersecting && hasMoreRef.current && !loadingMoreRef.current) {
                const next = pageRef.current + 1;
                pageRef.current = next;
                loadPage(next, 'more', queryRef.current);
            }
        }, { rootMargin: "320px" });
        io.observe(target);
        return () => io.disconnect();
    }, [loadPage, loading]);

    // Auto-refresh keeps the visible prices live without disturbing the scroll.
    useEffect(() => {
        if (!settings.refreshInterval || settings.refreshInterval <= 0) return;
        const interval = setInterval(() => loadPage(1, 'refresh', queryRef.current), settings.refreshInterval * 1000);
        return () => clearInterval(interval);
    }, [settings.refreshInterval, loadPage]);


    if (loading && forexRates.length === 0) return <PageSkeleton variant="table" />;

    const priceOf = (rate: Rate) => conv(rate.usdPrice, rate.pkrPrice);
    const fmtPrice = (v: number | null | undefined) =>
        v == null ? '—' : v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: v >= 10 ? 2 : 4 });
    // "1 PKR buys 0.003396 EUR" — enough significant digits for tiny inverses.
    const fmtInverse = (v: number | null | undefined) => {
        if (!v) return '—';
        const inv = 1 / v;
        return inv.toLocaleString(undefined, { maximumSignificantDigits: inv >= 1 ? 6 : 4, maximumFractionDigits: 6 });
    };
    const kpis = ['USD', 'EUR', 'GBP', 'SAR', 'AED', 'CNY']
        .filter(c => c !== currency)
        .map(c => majors.find(r => r.code === c))
        .filter((r): r is Rate => !!r)
        .slice(0, 4);
    // Open the currency's own screen; the cached row paints it instantly.
    const selectRow = (rate: Rate) => {
        try { sessionStorage.setItem(`fx:${rate.code}`, JSON.stringify(rate)); } catch { }
        router.push(`/forex/${encodeURIComponent(rate.code)}`);
    };

    return (
        <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))] text-fg">
            <PageHeader
                title="Forex"
                icon={<ArrowRightLeft />}
                subtitle={<FreshnessBadge fetchedAt={fetchedAt} failed={!!error && forexRates.length > 0} loading={loading} onRetry={() => loadPage(1, 'initial', queryRef.current)} />}
                actions={<CurrencyToggle />}
            />

            <main className="page-shell mx-auto p-4 sm:p-8 space-y-3 sm:space-y-6">
                {error && <LoadErrorBanner hasData={forexRates.length > 0} what="exchange rates" onRetry={() => loadPage(1, 'initial', queryRef.current)} />}

                {kpis.length > 0 && (
                    <section aria-label="Major currencies" className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
                        {kpis.map((r) => (
                            <button key={r.code} type="button" onClick={() => selectRow(r)} title={r.name} className="card p-3 sm:p-5 text-left min-w-0 transition-colors hover:border-accent/40">
                                <div className="flex items-center justify-between gap-2 mb-1 sm:mb-2">
                                    <span className="eyebrow">{r.code}</span>
                                    {r.hasChange !== false && <ChangeBadge value={r.changePercent} variant="pill" />}
                                </div>
                                <p className="num text-lg sm:text-2xl font-bold text-fg truncate">{sym}{fmtPrice(priceOf(r))}</p>
                            </button>
                        ))}
                    </section>
                )}

                {/* All rates — full-width table, loads more as you scroll the page */}
                <section className="card overflow-hidden" aria-labelledby="rates-title">
                    <div className="p-4 sm:p-6 pb-3 sm:pb-4 space-y-3">
                        <SectionHeader
                            title={<span id="rates-title">Exchange rates</span>}
                            subtitle={<><span className="num">{forexRates.length}{total ? ` of ${total}` : ''}</span> currencies · {currency}</>}
                        />
                        <label className="relative block">
                            <span className="sr-only">Search currency</span>
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle pointer-events-none" aria-hidden />
                            <input
                                type="search"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search currency code or name"
                                autoComplete="off"
                                className="field pl-10 pr-12"
                            />
                            {search && (
                                <button
                                    type="button"
                                    onClick={() => setSearch("")}
                                    aria-label="Clear search"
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
                                <th>Currency</th>
                                <th className="num">Price ({currency})</th>
                                <th className="num hidden md:table-cell">1 {currency} buys</th>
                                {currency !== 'USD' && <th className="num hidden lg:table-cell">In USD</th>}
                                <th className="num">24h</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading && forexRates.length === 0 && (
                                <tr><td colSpan={5} className="py-12 text-center text-sm text-fg-muted">{LOADING_CAPTION}</td></tr>
                            )}
                            {!loading && forexRates.length === 0 && (
                                <tr>
                                    <td colSpan={5} className="py-12 text-center text-sm text-fg-muted">
                                        {search ? `No currency matches “${search}”.` : 'No currencies available.'}
                                    </td>
                                </tr>
                            )}
                            {forexRates.map((rate) => {
                                return (
                                    <tr
                                        key={rate.code}
                                        onClick={() => selectRow(rate)}
                                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectRow(rate); } }}
                                        tabIndex={0}
                                        className="cursor-pointer"
                                    >
                                        <td className="min-h-11">
                                            <p className="font-semibold text-fg">{rate.code}</p>
                                            <p className="text-xs text-fg-muted">{rate.name}</p>
                                        </td>
                                        <td className="num font-semibold text-fg whitespace-nowrap">{sym}{fmtPrice(priceOf(rate))}</td>
                                        <td className="num text-fg-2 whitespace-nowrap hidden md:table-cell">{fmtInverse(priceOf(rate))} <span className="text-fg-muted">{rate.code}</span></td>
                                        {currency !== 'USD' && <td className="num text-fg-2 whitespace-nowrap hidden lg:table-cell">${fmtPrice(rate.usdPrice)}</td>}
                                        <td className="num whitespace-nowrap">
                                            {rate.hasChange === false ? <span className="text-flat">—</span> : <ChangeBadge value={rate.changePercent} />}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>

                    {/* Infinite-scroll trigger + status */}
                    <div ref={sentinelRef} className="h-1"></div>
                    {loadingMore && (
                        <div className="py-4 flex items-center justify-center gap-2 text-sm text-fg-muted" role="status">
                            <div className="w-4 h-4 border-2 border-accent border-t-transparent rounded-full animate-spin" aria-hidden></div>
                            Loading more…
                        </div>
                    )}
                    {!hasMore && forexRates.length > 0 && (
                        <p className="py-4 text-center text-sm text-fg-muted">All <span className="num">{forexRates.length}</span> currencies shown</p>
                    )}
                </section>
            </main>
        </div>
    );
}
