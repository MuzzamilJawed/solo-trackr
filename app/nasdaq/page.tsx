"use client";

import { Globe, Search, SearchX, FolderOpen, Plus, X, Info, ChevronRight, SlidersHorizontal, ChevronDown } from "lucide-react";

import PageSkeleton from "../components/PageSkeleton";
import { usePullRefresh } from "../lib/pullRefresh";
import LoadErrorBanner from "../components/LoadErrorBanner";
import StockCard from "../components/StockCard";
import PageHeader from "../components/PageHeader";
import SectionHeader from "../components/SectionHeader";
import ChangeBadge from "../components/ChangeBadge";
import FreshnessBadge from "../components/FreshnessBadge";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter } from 'next/navigation';
import { useSettings } from "../context/SettingsContext";
import { useToast } from "../context/ToastContext";
import dynamic from 'next/dynamic';
const TradingChart = dynamic(() => import('../components/TradingChart'), { ssr: false });

export default function NasdaqPage() {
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
        targetPrice?: number;
        sector?: string;
        pkrPrice?: number;
        history?: { time: string; price: number }[];
    }

    interface Candle { time: string | number; open: number; high: number; low: number; close: number; volume?: number }

    interface Index {
        name: string;
        /** Yahoo symbol served by /api/market-history. */
        symbol: string;
        value: number | null;
        change: number | null;
        changePercent: number | null;
    }

    // Filter & View State
    const [viewType, setViewType] = useState<'card' | 'table'>('card');
    const [filter, setFilter] = useState("all");
    const [categoryFilter, setCategoryFilter] = useState<string>("all");
    const [indexFilter, setIndexFilter] = useState<string | null>(null);
    const [searchTerm, setSearchTerm] = useState("");
    const [filtersOpen, setFiltersOpen] = useState(false);

    // Data State
    const [stocks, setStocks] = useState<Stock[]>([]);
    const [sectors, setSectors] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [exchangeRate, setExchangeRate] = useState(280);
    // Live prices vs the API's sample list (isLive=false) — never show samples as live.
    const [isLive, setIsLive] = useState(true);
    const [fetchedAt, setFetchedAt] = useState<number | null>(null);
    // Index tiles come from real daily history (/api/market-history), not constants.
    const [indices, setIndices] = useState<Index[]>([
        { name: "NASDAQ 100", symbol: "^NDX", value: null, change: null, changePercent: null },
        { name: "S&P 500", symbol: "^GSPC", value: null, change: null, changePercent: null },
        { name: "Dow Jones", symbol: "^DJI", value: null, change: null, changePercent: null },
    ]);
    const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
    const selectedIndex = indices.find(i => i.symbol === selectedSymbol) ?? null;
    const [indexTimeframe, setIndexTimeframe] = useState("1D");
    const [indexCandles, setIndexCandles] = useState<Candle[]>([]);
    const [indexChartState, setIndexChartState] = useState<'idle' | 'loading' | 'error'>('idle');

    // Watchlist State
    const [watchlists, setWatchlists] = useState<any[]>([]);
    const [activeWatchlistId, setActiveWatchlistId] = useState<string | null>(null);
    const [newWatchlistName, setNewWatchlistName] = useState("");
    const [isCreatingWatchlist, setIsCreatingWatchlist] = useState(false);

    // Global Settings
    const { settings } = useSettings();
    const { success, error } = useToast();
    const router = useRouter();
    // NASDAQ is a USD market — prices here are always quoted in USD and never
    // follow the display-currency setting, so this screen has no toggle.

    // Pagination
    const [currentPage, setCurrentPage] = useState(1);
    // 24 divides evenly into the 2/3/4/6/8-column card grid, so no page ends
    // on a ragged half-row.
    const itemsPerPage = 24;

    // Sorting
    const [sortConfig, setSortConfig] = useState<{ key: keyof Stock; direction: 'asc' | 'desc' } | null>(null);

    const fetchHistory = useCallback(async (symbol: string, timeframe: string): Promise<Candle[]> => {
        const res = await fetch(`/api/market-history?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (!json?.success || !Array.isArray(json.data)) throw new Error('No history');
        return json.data as Candle[];
    }, []);

    // Index tiles: last close and the move from the previous daily close.
    const loadIndices = useCallback(async () => {
        const next = await Promise.all(indices.map(async (idx) => {
            try {
                const candles = await fetchHistory(idx.symbol, '1D');
                const last = candles[candles.length - 1]?.close;
                const prev = candles[candles.length - 2]?.close;
                if (last == null) return { ...idx, value: null, change: null, changePercent: null };
                const change = prev != null ? last - prev : null;
                return { ...idx, value: last, change, changePercent: change != null && prev ? (change / prev) * 100 : null };
            } catch {
                return { ...idx, value: null, change: null, changePercent: null };
            }
        }));
        setIndices(next);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fetchHistory]);

    // Chart for the selected index, refetched when the timeframe changes.
    useEffect(() => {
        if (!selectedSymbol) return;
        let cancelled = false;
        setIndexChartState('loading');
        fetchHistory(selectedSymbol, indexTimeframe)
            .then(c => { if (!cancelled) { setIndexCandles(c); setIndexChartState('idle'); } })
            .catch(() => { if (!cancelled) { setIndexCandles([]); setIndexChartState('error'); } });
        return () => { cancelled = true; };
    }, [selectedSymbol, indexTimeframe, fetchHistory]);

    const load = async (isManual = true) => {
        try {
            if (isManual) setLoading(true);

            // Fetch exchange rate
            try {
                const exRes = await fetch('https://open.er-api.com/v6/latest/USD');
                const exData = await exRes.json();
                if (exData?.rates?.PKR) setExchangeRate(Math.round(exData.rates.PKR));
            } catch (e) {
                console.warn("Failed to fetch exchange rate", e);
            }

            const res = await fetch('/api/nasdaq-stocks');
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            const rawData: Stock[] = json?.data || [];
            setLoadError(false);
            setIsLive(json?.isLive !== false);
            setFetchedAt(json?.timestamp ? Date.parse(json.timestamp) || Date.now() : Date.now());

            const data = rawData
                .filter(s => s && s.symbol)
                .map(s => {
                    const usdPrice = s.currentPrice || 0;
                    return {
                        ...s,
                        currentPrice: usdPrice,
                        pkrPrice: usdPrice * exchangeRate
                    }
                }).sort((a, b) => (a.symbol || "").localeCompare(b.symbol || ""));

            setStocks(data);
            const allSectorsArr = Array.from(new Set(data.map((s) => s.sector || 'Other'))).sort();
            setSectors(['All', ...allSectorsArr]);
        } catch (err) {
            console.error('Failed to load NASDAQ stocks', err);
            setLoadError(true);
        } finally {
            if (isManual) setLoading(false);
        }
    };

    usePullRefresh(() => load(false));

    const fetchWatchlists = async () => {
        try {
            const res = await fetch('/api/watchlists');
            const json = await res.json();
            if (json.success) setWatchlists(json.data);
        } catch (err) {
            console.error('Failed to fetch watchlists', err);
        }
    };

    const handleCreateWatchlist = async () => {
        if (!newWatchlistName.trim()) return;
        try {
            const res = await fetch('/api/watchlists', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: newWatchlistName, symbols: [] }),
            });
            const json = await res.json();
            if (json.success) {
                setWatchlists([json.data, ...watchlists]);
                success(`Watchlist "${newWatchlistName.trim()}" created`);
                setNewWatchlistName("");
                setIsCreatingWatchlist(false);
            } else {
                error(json.error || "Couldn't create watchlist");
            }
        } catch (err) {
            console.error('Failed to create watchlist', err);
            error("Network error — couldn't create watchlist");
        }
    };

    const handleAddToWatchlist = async (watchlistId: string, symbol: string) => {
        const watchlist = watchlists.find(wl => wl._id === watchlistId);
        if (!watchlist || !symbol) return;
        const currentSymbols = watchlist.symbols || [];
        if (currentSymbols.includes(symbol.toUpperCase())) return;
        const newSymbols = [...currentSymbols, symbol.toUpperCase()];
        try {
            const res = await fetch(`/api/watchlists/${watchlistId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ symbols: newSymbols }),
            });
            const json = await res.json();
            if (json.success) {
                setWatchlists(watchlists.map(wl => wl._id === watchlistId ? json.data : wl));
                success(`${symbol.toUpperCase()} added to "${watchlist.name}"`);
            } else {
                error(json.error || "Couldn't add symbol");
            }
        } catch (err) {
            console.error('Failed to add symbol to watchlist', err);
            error("Network error — couldn't add symbol");
        }
    };

    const handleRemoveFromWatchlist = async (watchlistId: string, symbol: string) => {
        const watchlist = watchlists.find(wl => wl._id === watchlistId);
        if (!watchlist || !symbol) return;
        const currentSymbols = watchlist.symbols || [];
        const newSymbols = currentSymbols.filter((s: string) => s !== symbol.toUpperCase());
        try {
            const res = await fetch(`/api/watchlists/${watchlistId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ symbols: newSymbols }),
            });
            const json = await res.json();
            if (json.success) {
                setWatchlists(watchlists.map(wl => wl._id === watchlistId ? json.data : wl));
                success(`${symbol.toUpperCase()} removed from "${watchlist.name}"`);
            } else {
                error(json.error || "Couldn't remove symbol");
            }
        } catch (err) {
            console.error('Failed to remove symbol from watchlist', err);
            error("Network error — couldn't remove symbol");
        }
    };

    useEffect(() => {
        load(true);
        fetchWatchlists();
        loadIndices();
    }, []);

    // Reset pagination when filters/search/watchlist change
    useEffect(() => {
        setCurrentPage(1);
    }, [filter, categoryFilter, searchTerm, activeWatchlistId]);

    const filteredStocks = useMemo(() => {
        let updated = [...stocks];

        // Watchlist Filtering
        if (activeWatchlistId) {
            const activeWL = watchlists.find(wl => wl._id === activeWatchlistId);
            if (activeWL) {
                updated = updated.filter(s => activeWL.symbols.includes(s.symbol.toUpperCase()));
            }
        }

        // Sector Filtering
        if (filter !== 'all') {
            updated = updated.filter((s) => (s.sector || 'Other').toLowerCase() === filter.toLowerCase());
        }

        // Category Filtering
        if (categoryFilter !== 'all') {
            // Gainers / losers only list stocks that actually moved that way.
            if (categoryFilter === 'gainers') updated = updated.filter(s => (s.changePercent || 0) > 0).sort((a, b) => (b.changePercent || 0) - (a.changePercent || 0)).slice(0, 50);
            else if (categoryFilter === 'losers') updated = updated.filter(s => (s.changePercent || 0) < 0).sort((a, b) => (a.changePercent || 0) - (b.changePercent || 0)).slice(0, 50);
            else if (categoryFilter === 'active') updated = updated.sort((a, b) => (parseInt(b.volume.replace(/,/g, '')) || 0) - (parseInt(a.volume.replace(/,/g, '')) || 0)).slice(0, 50);
        }

        // Search
        if (searchTerm) {
            const lowSearch = searchTerm.toLowerCase();
            updated = updated.filter((s) => s.symbol.toLowerCase().includes(lowSearch) || s.name.toLowerCase().includes(lowSearch));
        }

        // Manual Sort for Table
        if (sortConfig) {
            updated.sort((a, b) => {
                const aVal = a[sortConfig.key];
                const bVal = b[sortConfig.key];
                if (aVal === undefined || bVal === undefined) return 0;
                if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
                if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
                return 0;
            });
        }

        return updated;
    }, [stocks, filter, categoryFilter, searchTerm, activeWatchlistId, watchlists, sortConfig]);

    const startIndex = (currentPage - 1) * itemsPerPage;
    const paginatedStocks = filteredStocks.slice(startIndex, startIndex + itemsPerPage);

    const requestSort = (key: keyof Stock) => {
        let direction: 'asc' | 'desc' = 'asc';
        if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
            direction = 'desc';
        }
        setSortConfig({ key, direction });
    };

    const getVisiblePages = () => {
        const totalPages = Math.ceil(filteredStocks.length / itemsPerPage);
        const pages = [];
        for (let i = 1; i <= totalPages; i++) {
            if (i === 1 || i === totalPages || (i >= currentPage - 1 && i <= currentPage + 1)) {
                pages.push(i);
            } else if (pages[pages.length - 1] !== '...') {
                pages.push('...');
            }
        }
        return pages;
    };

    if (loading && stocks.length === 0) return <PageSkeleton variant="nasdaq" />;

    const totalPages = Math.ceil(filteredStocks.length / itemsPerPage);
    const rangeLabel = `${startIndex + 1}–${Math.min(startIndex + itemsPerPage, filteredStocks.length)} of ${filteredStocks.length}`;
    const goToPage = (p: number) => {
        setCurrentPage(p);
        document.getElementById('nasdaq-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const openStock = (symbol: string) => router.push(`/nasdaq/${symbol.toLowerCase()}`);
    const usd = (v: number) => `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const sortAria = (key: keyof Stock): 'ascending' | 'descending' | 'none' =>
        sortConfig?.key === key ? (sortConfig.direction === 'asc' ? 'ascending' : 'descending') : 'none';
    const activeFilters: { key: string; label: string; clear: () => void }[] = [
        ...(filter !== 'all' ? [{ key: 'sector', label: filter, clear: () => setFilter('all') }] : []),
        ...(categoryFilter !== 'all' ? [{ key: 'cat', label: categoryFilter === 'active' ? 'Most active' : categoryFilter === 'gainers' ? 'Gainers' : 'Losers', clear: () => setCategoryFilter('all') }] : []),
        ...(activeWatchlistId ? [{ key: 'wl', label: watchlists.find(w => w._id === activeWatchlistId)?.name ?? 'Watchlist', clear: () => setActiveWatchlistId(null) }] : []),
    ];
    const categories: { id: string; label: string }[] = [
        { id: 'all', label: 'All' },
        { id: 'gainers', label: 'Gainers' },
        { id: 'losers', label: 'Losers' },
        { id: 'active', label: 'Most active' },
    ];

    const pagination = totalPages > 1 && (
        <nav aria-label="Pages" className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-2">
            <p className="text-sm text-fg-muted">Showing <span className="num">{rangeLabel}</span> stocks</p>
            <div className="flex items-center gap-1.5 flex-wrap justify-center">
                <button
                    type="button"
                    onClick={() => goToPage(currentPage - 1)}
                    disabled={currentPage <= 1}
                    className="btn btn-secondary btn-sm min-h-11"
                >
                    Prev
                </button>
                {getVisiblePages().map((p, i) => (
                    p === '...' ? (
                        <span key={i} className="px-1 text-fg-subtle" aria-hidden>…</span>
                    ) : (
                        <button
                            key={i}
                            type="button"
                            onClick={() => goToPage(p as number)}
                            aria-current={p === currentPage ? 'page' : undefined}
                            aria-label={`Page ${p}`}
                            className={`btn num min-w-11 min-h-11 px-0 ${p === currentPage ? 'btn-primary' : 'btn-secondary'}`}
                        >
                            {p}
                        </button>
                    )
                ))}
                <button
                    type="button"
                    onClick={() => goToPage(currentPage + 1)}
                    disabled={currentPage >= totalPages}
                    className="btn btn-secondary btn-sm min-h-11"
                >
                    Next
                </button>
            </div>
        </nav>
    );

    return (
        <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))] text-fg">
            <PageHeader
                title="NASDAQ stocks"
                icon={<Globe />}
                subtitle={<FreshnessBadge fetchedAt={fetchedAt} failed={loadError} loading={loading} onRetry={() => load(true)} />}
            />

            <main className="page-shell mx-auto p-4 sm:p-8 space-y-6 sm:space-y-8">
                {loadError && <LoadErrorBanner hasData={stocks.length > 0} what="NASDAQ stocks" onRetry={() => load(true)} />}
                {!isLive && stocks.length > 0 && (
                    <div role="status" className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-amber-700 dark:text-amber-300">
                        <Info className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
                        <p className="text-sm font-medium">The live NASDAQ feed is unavailable, so these are sample prices — not current quotes.</p>
                    </div>
                )}

                {/* Indices — real daily closes from Yahoo history */}
                <section aria-labelledby="indices-title">
                    <SectionHeader
                        title={<span id="indices-title">US indices</span>}
                        subtitle="Last daily close"
                        right={selectedIndex && (
                            <button type="button" onClick={() => setSelectedSymbol(null)} className="btn-icon" aria-label="Hide chart" title="Hide chart">
                                <X aria-hidden />
                            </button>
                        )}
                    />
                    <div className="grid grid-cols-3 gap-2 sm:gap-4">
                        {indices.map(idx => {
                            const isSelected = selectedSymbol === idx.symbol;
                            return (
                                <button
                                    key={idx.symbol}
                                    type="button"
                                    aria-pressed={isSelected}
                                    onClick={() => setSelectedSymbol(isSelected ? null : idx.symbol)}
                                    className={`card p-3 sm:p-5 text-left min-w-0 transition-colors ${isSelected ? 'border-accent ring-1 ring-accent' : 'hover:border-accent/40'}`}
                                >
                                    <p className="eyebrow mb-1 truncate">{idx.name}</p>
                                    <p className="num text-base sm:text-2xl font-bold text-fg truncate">
                                        {idx.value != null ? idx.value.toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 }) : '—'}
                                    </p>
                                    <ChangeBadge value={idx.changePercent} className="text-xs sm:text-sm mt-1" />
                                </button>
                            );
                        })}
                    </div>
                </section>

                {selectedIndex && (
                    <section className="card p-3 sm:p-6" aria-label={`${selectedIndex.name} chart`}>
                        <div className="h-[340px] sm:h-[520px] w-full relative">
                            {indexChartState === 'error' ? (
                                <div className="card-empty h-full flex items-center justify-center text-sm text-fg-muted px-6 text-center">History for this index is unavailable right now.</div>
                            ) : indexChartState === 'loading' && indexCandles.length === 0 ? (
                                <div className="h-full rounded-xl bg-zinc-100 dark:bg-white/5 animate-pulse" aria-busy="true" />
                            ) : (
                                <TradingChart
                                    title={selectedIndex.name}
                                    data={indexCandles}
                                    currentTimeframe={indexTimeframe}
                                    onTimeframeChange={setIndexTimeframe}
                                    currencySymbol=""
                                    seamless={true}
                                />
                            )}
                        </div>
                    </section>
                )}

                {/* Filters */}
                <section className="card p-4 sm:p-5 space-y-3" aria-label="Filters">
                    <div className="flex gap-2 sm:gap-3">
                        <label className="relative flex-1 min-w-0">
                            <span className="sr-only">Search NASDAQ stocks</span>
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle pointer-events-none" aria-hidden />
                            <input
                                type="search"
                                placeholder="Search symbol or company"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="field pl-10"
                            />
                        </label>
                        <button
                            type="button"
                            onClick={() => setFiltersOpen(o => !o)}
                            aria-expanded={filtersOpen}
                            aria-controls="nasdaq-filters"
                            className={`btn btn-secondary shrink-0 min-h-11 px-3 gap-1.5 ${filtersOpen ? '!border-accent/50 text-accent' : ''}`}
                        >
                            <SlidersHorizontal className="w-4 h-4" aria-hidden />
                            <span className="hidden sm:inline">Filters</span>
                            {activeFilters.length > 0 && <span className="num min-w-5 h-5 px-1 rounded-full bg-accent text-white text-xs font-bold inline-flex items-center justify-center">{activeFilters.length}</span>}
                            <ChevronDown className={`w-4 h-4 transition-transform ${filtersOpen ? 'rotate-180' : ''}`} aria-hidden />
                        </button>
                    </div>

                    {/* What is applied, at a glance; each chip removes its filter. */}
                    {activeFilters.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5" aria-label="Active filters">
                            {activeFilters.map(f => (
                                <button key={f.key} type="button" onClick={f.clear} className="inline-flex items-center gap-1 h-8 pl-2.5 pr-1.5 rounded-full text-xs font-semibold bg-accent/10 text-accent hover:bg-accent/15" aria-label={`Remove filter ${f.label}`} title="Remove">
                                    {f.label}<X className="w-3.5 h-3.5" aria-hidden />
                                </button>
                            ))}
                            {activeFilters.length > 1 && (
                                <button type="button" onClick={() => activeFilters.forEach(f => f.clear())} className="h-8 px-2 text-xs font-semibold text-fg-muted hover:text-fg">Clear all</button>
                            )}
                        </div>
                    )}

                    {filtersOpen && (
                    <div id="nasdaq-filters" className="space-y-3 pt-3 border-t border-zinc-100 dark:border-white/5">
                        <label className="block sm:w-64">
                            <span className="sr-only">Sector</span>
                            <select value={filter} onChange={(e) => setFilter(e.target.value)} className="field cursor-pointer">
                                <option value="all">All sectors</option>
                                {sectors.filter(s => s !== 'All').map(s => <option key={s} value={s}>{s}</option>)}
                            </select>
                        </label>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="segmented w-full sm:w-auto overflow-x-auto no-scrollbar" role="group" aria-label="Show">
                            {categories.map(c => (
                                <button key={c.id} type="button" aria-pressed={categoryFilter === c.id} onClick={() => setCategoryFilter(c.id)} className="flex-1 sm:flex-none">
                                    {c.label}
                                </button>
                            ))}
                        </div>
                        <div className="segmented hidden sm:inline-flex" role="group" aria-label="View">
                            <button type="button" aria-pressed={viewType === 'card'} onClick={() => setViewType('card')}>Cards</button>
                            <button type="button" aria-pressed={viewType === 'table'} onClick={() => setViewType('table')}>Table</button>
                        </div>
                    </div>

                    {/* Watchlist filter */}
                    <div className="flex items-center gap-2">
                        <span className="eyebrow shrink-0 hidden sm:inline">Watchlist</span>
                        <div className="min-w-0 flex-1 overflow-x-auto no-scrollbar">
                        <div className="segmented" role="group" aria-label="Watchlist">
                            <button type="button" aria-pressed={!activeWatchlistId} onClick={() => setActiveWatchlistId(null)}>All stocks</button>
                            {watchlists.map(wl => (
                                <button key={wl._id} type="button" aria-pressed={activeWatchlistId === wl._id} onClick={() => setActiveWatchlistId(wl._id)} className="inline-flex items-center gap-1.5">
                                    <FolderOpen className="w-3.5 h-3.5 shrink-0" aria-hidden /> {wl.name}
                                </button>
                            ))}
                        </div>
                        </div>
                        <button type="button" onClick={() => setIsCreatingWatchlist(!isCreatingWatchlist)} aria-expanded={isCreatingWatchlist} aria-label="New watchlist" title="New watchlist" className={`btn-icon border border-zinc-200 dark:border-white/10 ${isCreatingWatchlist ? 'text-accent' : ''}`}>
                            <Plus aria-hidden />
                        </button>
                    </div>
                    </div>
                    )}

                    {isCreatingWatchlist && (
                        <div className="card-inset p-3 flex flex-col sm:flex-row gap-2">
                            <label className="flex-1">
                                <span className="sr-only">Watchlist name</span>
                                <input
                                    type="text"
                                    placeholder="Watchlist name, e.g. AI stocks"
                                    value={newWatchlistName}
                                    onChange={(e) => setNewWatchlistName(e.target.value)}
                                    className="field"
                                    autoFocus
                                    onKeyDown={(e) => e.key === 'Enter' && handleCreateWatchlist()}
                                />
                            </label>
                            <div className="flex gap-2">
                                <button type="button" onClick={handleCreateWatchlist} className="btn btn-primary btn-lg flex-1 sm:flex-none">Create</button>
                                <button type="button" onClick={() => setIsCreatingWatchlist(false)} className="btn btn-secondary btn-lg">Cancel</button>
                            </div>
                        </div>
                    )}
                </section>

                {/* Results */}
                <section id="nasdaq-results" className="space-y-4 scroll-mt-24" aria-label="Stocks">
                    {!loading && filteredStocks.length === 0 ? (
                        <div className="card-empty py-16 text-center px-6">
                            <SearchX className="w-8 h-8 mx-auto mb-3 text-fg-subtle" strokeWidth={1.5} aria-hidden />
                            <p className="text-sm text-fg-muted">
                                {categoryFilter === 'losers' ? 'No stocks are down right now.' : categoryFilter === 'gainers' ? 'No stocks are up right now.' : activeWatchlistId ? 'No stocks in this watchlist match.' : 'No stocks match these filters.'}
                            </p>
                            {(searchTerm || filter !== 'all' || categoryFilter !== 'all' || activeWatchlistId) && (
                                <button
                                    type="button"
                                    onClick={() => { setSearchTerm(''); setFilter('all'); setCategoryFilter('all'); setActiveWatchlistId(null); }}
                                    className="btn btn-secondary mt-4"
                                >
                                    Clear filters
                                </button>
                            )}
                        </div>
                    ) : (
                        <>
                            {/* Phones: compact list */}
                            <ul className="sm:hidden card divide-y divide-zinc-100 dark:divide-white/5 overflow-hidden">
                                {paginatedStocks.map(stock => (
                                    <li key={stock.symbol}>
                                        <button type="button" onClick={() => openStock(stock.symbol)} className="w-full min-h-14 px-4 py-3 flex items-center gap-3 text-left active:bg-zinc-50 dark:active:bg-white/5">
                                            <div className="min-w-0 flex-1">
                                                <p className="font-semibold text-fg">{stock.symbol}</p>
                                                <p className="text-xs text-fg-muted truncate">{stock.name}</p>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <p className="num font-semibold text-fg">{usd(stock.currentPrice)}</p>
                                                <ChangeBadge value={stock.changePercent} className="text-xs" />
                                            </div>
                                            <ChevronRight className="w-4 h-4 text-fg-subtle shrink-0" aria-hidden />
                                        </button>
                                    </li>
                                ))}
                            </ul>

                            {viewType === 'card' ? (
                                <div className="hidden sm:block">
                                <div className="card-grid gap-4 sm:gap-6">
                                    {paginatedStocks.map((stock) => (
                                        <StockCard
                                            key={stock.symbol}
                                            {...stock}
                                            currentPrice={stock.currentPrice}
                                            change={stock.change}
                                            open={stock.open}
                                            high={stock.high}
                                            low={stock.low}
                                            currencySymbol="$"
                                            exchange="NASDAQ"
                                            onClick={() => openStock(stock.symbol)}
                                            watchlists={watchlists}
                                            activeWatchlistId={activeWatchlistId}
                                            onAddToWatchlist={handleAddToWatchlist}
                                            onRemoveFromWatchlist={handleRemoveFromWatchlist}
                                            onWatchlistCreated={(newList) => setWatchlists([newList, ...watchlists])}
                                        />
                                    ))}
                                </div>
                                </div>
                            ) : (
                                <div className="hidden sm:block card overflow-hidden">
                                    <div className="table-scroll">
                                        <table className="data-table">
                                            <thead>
                                                <tr>
                                                    <th aria-sort={sortAria('symbol')}><button type="button" onClick={() => requestSort('symbol')} className="uppercase hover:text-accent">Symbol</button></th>
                                                    <th className="num" aria-sort={sortAria('currentPrice')}><button type="button" onClick={() => requestSort('currentPrice')} className="uppercase hover:text-accent">Price (USD)</button></th>
                                                    <th className="num" aria-sort={sortAria('changePercent')}><button type="button" onClick={() => requestSort('changePercent')} className="uppercase hover:text-accent">Change</button></th>
                                                    <th className="num hidden md:table-cell" aria-sort={sortAria('volume')}><button type="button" onClick={() => requestSort('volume')} className="uppercase hover:text-accent">Volume</button></th>
                                                    <th className="hidden lg:table-cell">Sector</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {paginatedStocks.map((stock) => (
                                                    <tr
                                                        key={stock.symbol}
                                                        onClick={() => openStock(stock.symbol)}
                                                        onKeyDown={(e) => { if (e.key === 'Enter') openStock(stock.symbol); }}
                                                        tabIndex={0}
                                                        className="cursor-pointer"
                                                    >
                                                        <td>
                                                            <p className="font-semibold text-fg">{stock.symbol}</p>
                                                            <p className="text-xs text-fg-muted truncate max-w-[260px]" title={stock.name}>{stock.name}</p>
                                                        </td>
                                                        <td className="num font-semibold">{usd(stock.currentPrice)}</td>
                                                        <td className="num"><ChangeBadge value={stock.changePercent} /></td>
                                                        <td className="num text-fg-muted hidden md:table-cell">{compactVolume(stock.volume)}</td>
                                                        <td className="text-fg-muted hidden lg:table-cell">{stock.sector || 'Other'}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                            {pagination}
                        </>
                    )}
                </section>
            </main>
        </div>
    );
}

/** "52500000" / "52,500,000" → "52.5M". */
function compactVolume(v: string | number | undefined): string {
    const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/,/g, ''));
    if (!Number.isFinite(n) || n <= 0) return '—';
    return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}
