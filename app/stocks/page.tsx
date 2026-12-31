"use client";

import { CandlestickChart, LayoutGrid, Table, Grid3x3, Search, SearchX, Folder, Scale, Download, RotateCcw, X, SlidersHorizontal, ChevronDown, ArrowUpDown, ArrowUp, ArrowDown, Plus } from "lucide-react";
import PageHeader from "../components/PageHeader";
import SectionHeader from "../components/SectionHeader";
import ChangeBadge from "../components/ChangeBadge";

import StockCard from "../components/StockCard";
import { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from 'next/navigation';
import { useSettings } from "../context/SettingsContext";
import { useToast } from "../context/ToastContext";
import SectorHeatmap from "../components/SectorHeatmap";
import CompareTray from "../components/CompareTray";
import PageSkeleton from "../components/PageSkeleton";
import { usePullRefresh } from "../lib/pullRefresh";
import LoadErrorBanner from "../components/LoadErrorBanner";
import { dayRangePosition, parseVolume } from "../lib/stockSignals";
import { rollLeaders } from "../lib/stockPrefs";

const ANALYSIS_OPEN_KEY = "psx.analysis.open";

function abbreviateCount(raw?: string | number | null): string {
    if (raw == null) return "—";
    const value = typeof raw === "number" ? raw : parseFloat(String(raw).replace(/,/g, ""));
    if (!Number.isFinite(value)) return String(raw);
    const absolute = Math.abs(value);
    if (absolute >= 1e12) return `${(value / 1e12).toFixed(1).replace(/\.0$/, "")}T`;
    if (absolute >= 1e9) return `${(value / 1e9).toFixed(1).replace(/\.0$/, "")}B`;
    if (absolute >= 1e6) return `${(value / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
    if (absolute >= 1e3) return `${(value / 1e3).toFixed(1).replace(/\.0$/, "")}K`;
    return value.toLocaleString();
}

export default function StocksPage() {
    return (
        <Suspense fallback={<PageSkeleton variant="explorer" />}>
            <StocksContent />
        </Suspense>
    );
}

function StocksContent() {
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
        /** Last Day Closing Price — the feed sends it; the card shows prev close + open gap. */
        ldcp?: number | null;
        targetPrice?: number;
        sector?: string;
        history?: { time: string; price: number }[];
    }

    interface Index {
        name: string;
        value: number;
        change: number;
        changePercent: number;
    }

    const router = useRouter();
    const searchParams = useSearchParams();

    // Persisted states from URL
    const [filter, setFilter] = useState(searchParams.get('f') || "all");
    const [categoryFilter, setCategoryFilter] = useState<string>(searchParams.get('cat') || "all");
    const [indexFilter, setIndexFilter] = useState<string | null>(searchParams.get('idx') || "all");
    const [searchTerm, setSearchTerm] = useState(searchParams.get('q') || "");
    const [activeWatchlistId, setActiveWatchlistId] = useState<string | null>(searchParams.get('w'));
    const [viewType, setViewType] = useState<'card' | 'table' | 'heatmap'>((searchParams.get('v') as any) || 'card');
    const [currentPage, setCurrentPage] = useState(parseInt(searchParams.get('p') || "1"));

    // Daily-analysis: compare mode + "new since yesterday"
    const [compareMode, setCompareMode] = useState(false);
    const [compareSymbols, setCompareSymbols] = useState<string[]>([]);
    const [newLeaders, setNewLeaders] = useState<Set<string>>(new Set());

    const [stocks, setStocks] = useState<Stock[]>([]);
    const [indices, setIndices] = useState<Index[]>([]);
    const [marketStats, setMarketStats] = useState<any>(null);
    const [sectors, setSectors] = useState<string[]>([]);
    const [filteredStocks, setFilteredStocks] = useState<Stock[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [selectedIndex, setSelectedIndex] = useState<Index | null>(null);
    const [indexMenuOpen, setIndexMenuOpen] = useState(false);
    const [indexDayRange, setIndexDayRange] = useState<{ high: number | null; low: number | null }>({ high: null, low: null });
    const [sortConfig, setSortConfig] = useState<{ key: keyof Stock; direction: 'asc' | 'desc' } | null>(null);
    const [watchlists, setWatchlists] = useState<any[]>([]);
    const [newWatchlistName, setNewWatchlistName] = useState("");
    const [isCreatingWatchlist, setIsCreatingWatchlist] = useState(false);
    const itemsPerPage = 15;
    const [showFilters, setShowFilters] = useState(false); // mobile: collapse the filter panel
    // Market Analysis panel: collapsed keeps only the headline + active filters.
    const [analysisOpen, setAnalysisOpen] = useState(true);
    // Phones show the search as an icon that grows into a field on focus; desktop
    // always renders it full width.
    const searchInputRef = useRef<HTMLInputElement | null>(null);
    const [searchFocused, setSearchFocused] = useState(false);
    const searchExpanded = searchFocused || searchTerm.trim().length > 0;
    // While it is open the view toggle keeps only its icons, so the field has room
    // to grow. Desktop always has space for the labels.
    const labelWhenSearching = searchExpanded ? "hidden sm:inline" : "";
    const PAGE_SIZE = 24; // infinite-scroll: how many rows/cards to reveal per step
    const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
    const loadMoreRef = useRef<HTMLDivElement | null>(null);
    const activeIndex = selectedIndex ?? indices[0] ?? null;

    const { settings } = useSettings();
    const { success, error } = useToast();

    // The auto-refresh interval holds a closure from the render that armed it, so
    // `indexFilter` would be read stale inside `load`. Mirror it in a ref.
    const indexFilterRef = useRef(indexFilter);
    useEffect(() => { indexFilterRef.current = indexFilter; }, [indexFilter]);

    const load = async (isManual = true) => {
        try {
            if (isManual) setLoading(true);
            const res = await fetch('/api/psx-stocks');
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            const rawData: Stock[] = json?.data || [];
            setLoadError(false);
            const rawIndices: Index[] = json?.indices || [];

            const stockData = rawData
                .filter(s => s && s.symbol)
                .map(s => ({
                    ...s,
                    history: []
                })).sort((a, b) => (a.symbol || "").localeCompare(b.symbol || ""));

            setStocks(stockData);
            setIndices(rawIndices);
            setMarketStats(json.stats);

            // "New since yesterday": leaders = top gainers ∪ most active. Compare
            // against the previous session's leaders (persisted client-side).
            const topGainers = [...stockData].sort((a, b) => (b.changePercent || 0) - (a.changePercent || 0)).slice(0, 20);
            const topActive = [...stockData].sort((a, b) => parseVolume(b.volume) - parseVolume(a.volume)).slice(0, 20);
            const leaderSyms = Array.from(new Set([...topGainers, ...topActive].map(s => s.symbol.toUpperCase())));
            const prev = rollLeaders(leaderSyms, Date.now());
            setNewLeaders(new Set(leaderSyms.filter(sym => !prev.has(sym))));

            if (rawIndices.length > 0) {
                if (!isManual) {
                    // Background refresh: never touch the user's choice. Only re-point
                    // the card at the same index so its numbers update — the card stays
                    // until they dismiss it themselves.
                    setSelectedIndex(prev => prev ? (rawIndices.find(idx => idx.name === prev.name) || prev) : prev);
                } else {
                    // Priority: 1. URL search param 2. Explicit "all" 3. First index from list
                    const urlIdxName = searchParams.get('idx') || indexFilterRef.current;

                    if (urlIdxName === 'all') {
                        setSelectedIndex(null);
                    } else {
                        const foundIdx = urlIdxName
                            ? rawIndices.find(idx => idx.name.toLowerCase() === urlIdxName.toLowerCase())
                            : null;

                        if (foundIdx) {
                            setSelectedIndex(foundIdx);
                        } else if (!searchParams.has('idx')) {
                            // Only force default if no param exists at all (first landing)
                            setSelectedIndex(rawIndices[0]);
                            setIndexFilter(rawIndices[0].name);
                        }
                    }
                }
            }

            const allSectorsArr = Array.from(new Set(stockData.map((s) => s.sector || 'Other'))).sort();
            setSectors(['All', ...allSectorsArr]);
        } catch (err) {
            console.error('Failed to load PSX stocks', err);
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
    }, []);

    // Remember whether the Market Analysis panel was left open or collapsed.
    useEffect(() => {
        const saved = localStorage.getItem(ANALYSIS_OPEN_KEY);
        if (saved !== null) setAnalysisOpen(saved === '1');
    }, []);

    const toggleAnalysis = () => {
        setAnalysisOpen(v => {
            const next = !v;
            try { localStorage.setItem(ANALYSIS_OPEN_KEY, next ? '1' : '0'); } catch { /* private mode */ }
            return next;
        });
    };

    // Fetch the session (day) high/low for the visible index, including the
    // first index shown before the user changes the selector.
    useEffect(() => {
        if (!activeIndex) {
            setIndexDayRange({ high: null, low: null });
            return;
        }
        let cancelled = false;
        setIndexDayRange({ high: null, low: null });
        (async () => {
            try {
                const res = await fetch(`/api/psx-history?symbol=${encodeURIComponent(activeIndex.name)}&timeframe=1D`);
                const json = await res.json();
                if (cancelled) return;
                setIndexDayRange({
                    high: typeof json.dayHigh === 'number' ? json.dayHigh : null,
                    low: typeof json.dayLow === 'number' ? json.dayLow : null,
                });
            } catch {
                if (!cancelled) setIndexDayRange({ high: null, low: null });
            }
        })();
        return () => { cancelled = true; };
    }, [activeIndex?.name]);

    useEffect(() => {
        if (!settings.refreshInterval || settings.refreshInterval <= 0) return;
        const interval = setInterval(() => {
            load(false);
        }, settings.refreshInterval * 1000);
        return () => clearInterval(interval);
    }, [settings.refreshInterval]);

    const requestSort = (key: keyof Stock) => {
        let direction: 'asc' | 'desc' = 'asc';
        if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
            direction = 'desc';
        }
        setSortConfig({ key, direction });
    };

    const toggleCompare = (symbol: string) => {
        const sym = symbol.toUpperCase();
        setCompareSymbols(prev => {
            if (prev.includes(sym)) return prev.filter(s => s !== sym);
            if (prev.length >= 4) return prev; // cap at 4
            return [...prev, sym];
        });
    };

    const compareStocks = compareSymbols
        .map(sym => stocks.find(s => s.symbol.toUpperCase() === sym))
        .filter(Boolean) as Stock[];

    // What's actually narrowing the list right now — surfaced as chips so the
    // collapsed panel still says what you're looking at.
    const VIEW_LABELS: Record<string, string> = {
        gainers: 'Top gainers', active: 'Most active', losers: 'Top losers',
    };
    const activeFilters: string[] = [
        indexFilter && indexFilter !== 'all' ? indexFilter : null,
        filter !== 'all' ? filter : null,
        categoryFilter !== 'all' ? (VIEW_LABELS[categoryFilter] || categoryFilter) : null,
        activeWatchlistId ? (watchlists.find(w => w._id === activeWatchlistId)?.name || 'Watchlist') : null,
        searchTerm.trim() ? `"${searchTerm.trim()}"` : null,
        compareMode ? 'Compare on' : null,
    ].filter(Boolean) as string[];

    const exportCSV = () => {
        const rows = [
            ['Symbol', 'Name', 'Sector', 'Price', 'Change', 'Change%', 'Open', 'High', 'Low', 'Volume'],
            ...filteredStocks.map(s => [
                s.symbol,
                `"${(s.name || '').replace(/"/g, '""')}"`,
                `"${s.sector || ''}"`,
                s.currentPrice ?? '',
                s.change ?? '',
                (s.changePercent ?? 0).toFixed(2),
                s.open ?? '',
                s.high ?? '',
                s.low ?? '',
                `"${s.volume || ''}"`,
            ]),
        ];
        const csv = rows.map(r => r.join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const stamp = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = `psx-screen-${stamp}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    useEffect(() => {
        let updated = stocks;
        if (activeWatchlistId) {
            const activeWL = watchlists.find(wl => wl._id === activeWatchlistId);
            if (activeWL && activeWL.symbols) {
                updated = updated.filter(s => activeWL.symbols.includes(s.symbol.toUpperCase()));
            } else if (activeWL && activeWL.symbols.length === 0) {
                updated = [];
            }
        }
        if (indexFilter && indexFilter !== 'all') {
            const idxName = indexFilter.toUpperCase();
            if (idxName.includes('100')) {
                updated = [...updated].sort((a, b) => {
                    const valA = (a.currentPrice || 0) * (parseInt(a.volume.replace(/,/g, '')) || 0);
                    const valB = (b.currentPrice || 0) * (parseInt(b.volume.replace(/,/g, '')) || 0);
                    return valB - valA;
                }).slice(0, 100);
            } else if (idxName.includes('KMI')) {
                const shariahSectors = ['technology', 'cement', 'oil & gas', 'fertilizer', 'pharmaceuticals', 'chemical', 'power', 'engineering', 'food', 'textile', 'automobile', 'refinery'];
                updated = updated.filter(s => shariahSectors.some(target => (s.sector || '').toLowerCase().includes(target)) || s.symbol === 'MEBL');
                if (idxName.includes('30')) {
                    updated = [...updated].sort((a, b) => {
                        const valA = (a.currentPrice || 0) * (parseInt(a.volume.replace(/,/g, '')) || 0);
                        const valB = (b.currentPrice || 0) * (parseInt(b.volume.replace(/,/g, '')) || 0);
                        return valB - valA;
                    }).slice(0, 30);
                }
            }
        }
        if (filter !== 'all') {
            updated = updated.filter((s) => (s.sector || 'Other').toLowerCase() === filter.toLowerCase());
        }
        if (categoryFilter && categoryFilter !== 'all') {
            if (categoryFilter === 'gainers') updated = [...updated].sort((a, b) => (b.changePercent || 0) - (a.changePercent || 0)).slice(0, 50);
            else if (categoryFilter === 'losers') updated = [...updated].sort((a, b) => (a.changePercent || 0) - (b.changePercent || 0)).slice(0, 50);
            else if (categoryFilter === 'active') updated = [...updated].sort((a, b) => (parseInt(b.volume.replace(/,/g, '')) || 0) - (parseInt(a.volume.replace(/,/g, '')) || 0)).slice(0, 50);
        }
        if (searchTerm) {
            const lowSearch = searchTerm.toLowerCase();
            updated = updated.filter((s) => s.symbol.toLowerCase().includes(lowSearch) || s.name.toLowerCase().includes(lowSearch));
        }
        if (sortConfig) {
            updated = [...updated].sort((a, b) => {
                const aVal = a[sortConfig.key];
                const bVal = b[sortConfig.key];
                // `== null` covers both undefined and null (ldcp can be null).
                if (aVal == null || bVal == null) return 0;
                if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
                if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
                return 0;
            });
        }
        setFilteredStocks(updated);
    }, [filter, stocks, searchTerm, sortConfig, indexFilter, activeWatchlistId, watchlists, categoryFilter]);

    // Handle initial page load and URL sync
    useEffect(() => {
        if (loading) return;

        const timer = setTimeout(() => {
            const params = new URLSearchParams();
            if (filter !== 'all') params.set('f', filter);
            if (categoryFilter !== 'all') params.set('cat', categoryFilter);
            if (indexFilter && indexFilter !== 'all') params.set('idx', indexFilter);
            else if (indexFilter === 'all') params.set('idx', 'all');
            if (searchTerm) params.set('q', searchTerm);
            if (activeWatchlistId) params.set('w', activeWatchlistId);
            if (viewType !== 'card') params.set('v', viewType);
            if (currentPage > 1) params.set('p', currentPage.toString());

            const queryString = params.toString();
            if (queryString !== searchParams.toString()) {
                router.replace(`/stocks?${queryString}`, { scroll: false });
            }
        }, 300);

        return () => clearTimeout(timer);
    }, [filter, categoryFilter, indexFilter, searchTerm, activeWatchlistId, viewType, currentPage, loading, router, searchParams]);

    // Reset pagination when central filters change (but not when only page changes)
    useEffect(() => {
        setCurrentPage(1);
    }, [filter, categoryFilter, indexFilter, searchTerm, activeWatchlistId]);

    // Infinite scroll: reveal the first PAGE_SIZE, then grow as the sentinel scrolls
    // into view. Reset back to the first page whenever the result set changes.
    useEffect(() => {
        setVisibleCount(PAGE_SIZE);
    }, [filter, categoryFilter, indexFilter, searchTerm, activeWatchlistId, sortConfig, viewType]);

    useEffect(() => {
        const el = loadMoreRef.current;
        if (!el) return;
        const io = new IntersectionObserver((entries) => {
            if (entries[0]?.isIntersecting) {
                setVisibleCount((v) => Math.min(v + PAGE_SIZE, filteredStocks.length));
            }
        }, { rootMargin: "600px 0px" });
        io.observe(el);
        return () => io.disconnect();
    }, [filteredStocks.length, viewType, visibleCount]);

    // The heatmap toggle is desktop-only, so a shared ?v=heatmap link (or resizing
    // down) would otherwise strand a phone on a view it can't switch away from.
    useEffect(() => {
        if (viewType !== 'heatmap') return;
        const check = () => { if (window.innerWidth < 640) setViewType('card'); };
        check();
        window.addEventListener('resize', check);
        return () => window.removeEventListener('resize', check);
    }, [viewType]);

    const paginatedStocks = filteredStocks.slice(0, visibleCount);

    // Percentage split behind the phone breadth bar. The feed's `total` is not
    // always the sum (it reports 0 on some sessions), so derive it.
    const breadthSplit = (() => {
        const adv = Number(marketStats?.advanced) || 0;
        const dec = Number(marketStats?.declined) || 0;
        const unch = Number(marketStats?.unchanged) || 0;
        const sum = adv + dec + unch;
        if (!sum) return { adv: 0, dec: 0, unch: 100 };
        return { adv: (adv / sum) * 100, dec: (dec / sum) * 100, unch: (unch / sum) * 100 };
    })();

    const SortIcon = ({ column }: { column: keyof Stock }) => {
        const isActive = sortConfig?.key === column;
        const Icon = !isActive ? ArrowUpDown : sortConfig?.direction === 'asc' ? ArrowUp : ArrowDown;
        return <Icon aria-hidden className={`inline w-3.5 h-3.5 ml-1 align-[-2px] ${isActive ? 'text-accent' : 'text-fg-subtle'}`} strokeWidth={2.5} />;
    };
    const ariaSort = (column: keyof Stock): 'ascending' | 'descending' | 'none' =>
        sortConfig?.key === column ? (sortConfig.direction === 'asc' ? 'ascending' : 'descending') : 'none';
    const sortableTh = "cursor-pointer select-none hover:text-accent transition-colors";
    const fmtPrice = (v: number) => v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const resetFilters = () => { setFilter('all'); setCategoryFilter('all'); setIndexFilter('all'); setSelectedIndex(null); setSearchTerm(""); };

    if (loading && stocks.length === 0) return <PageSkeleton variant="explorer" />;

    const loadMoreStatus = (
        visibleCount < filteredStocks.length ? (
            <>
                <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" aria-hidden></div>
                <p className="text-xs text-fg-muted">Loading more · <span className="num">{Math.min(visibleCount, filteredStocks.length)} / {filteredStocks.length}</span></p>
            </>
        ) : (
            <p className="text-xs text-fg-muted">All <span className="num">{filteredStocks.length}</span> stocks shown</p>
        )
    );

    const emptyState = (
        <div className="flex flex-col items-center gap-3">
            <SearchX className="w-10 h-10 text-fg-subtle" strokeWidth={1.5} aria-hidden />
            <p className="text-sm text-fg-muted">No stocks match these filters</p>
            <button type="button" onClick={resetFilters} className="btn btn-secondary btn-sm">Reset filters</button>
        </div>
    );

    return (
        <div className="min-h-screen text-fg selection:bg-accent/30">
            {loading && (
                <div className="fixed top-[var(--sa-top)] left-0 w-full h-1 z-[100] bg-accent/10">
                    <div className="h-full bg-accent animate-[loading_2s_infinite]"></div>
                </div>
            )}

            {/* Header + market strip pin as one block: the strip rides in the
                PageHeader's sticky children row so nothing scrolls through a gap. */}
            <PageHeader
                title="PSX stocks"
                icon={<CandlestickChart />}
                subtitle={<span className="hidden sm:inline">Every listed company on the Pakistan Stock Exchange, live through the session.</span>}
            >
                <div className="card relative overflow-visible">
                    {indices.length > 0 && (
                        <div className="py-2 sm:py-2.5">
                            <div className="px-3 sm:px-5 flex items-center gap-2 sm:gap-5">
                                <div className="relative min-w-0 flex-1 flex items-center gap-2 sm:gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setIndexMenuOpen(open => !open)}
                                        aria-label="Choose market index"
                                        aria-expanded={indexMenuOpen}
                                        title="Choose market index"
                                        className={`min-w-0 max-w-[55%] min-h-11 inline-flex items-center gap-1 rounded-lg px-2 text-left text-sm font-semibold transition-colors ${indexMenuOpen ? "bg-accent/10 text-accent" : "text-fg hover:bg-zinc-100 dark:hover:bg-white/10"}`}
                                    >
                                        <span className="min-w-0 truncate">{activeIndex?.name || "Index"}</span>
                                        <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${indexMenuOpen ? "rotate-180" : ""}`} strokeWidth={2.5} aria-hidden />
                                    </button>
                                    {activeIndex && (
                                        <span className="num shrink-0 text-base sm:text-lg font-bold text-fg">{activeIndex.value.toLocaleString(undefined, { maximumFractionDigits: 0 })}</span>
                                    )}
                                    {indexMenuOpen && (
                                        <div className="card-float absolute left-0 top-12 z-50 w-56 max-w-[calc(100vw-2rem)] p-1.5">
                                            {indices.map(index => (
                                                <button
                                                    key={index.name}
                                                    type="button"
                                                    onClick={() => { setSelectedIndex(index); setIndexFilter(index.name); setIndexMenuOpen(false); }}
                                                    className={`w-full min-h-11 flex items-center justify-between gap-2 rounded-lg px-2.5 text-left text-sm font-medium transition-colors ${activeIndex?.name === index.name ? "bg-accent/10 text-accent" : "text-fg-2 hover:bg-zinc-100 dark:hover:bg-white/10"}`}
                                                >
                                                    <span className="truncate">{index.name}</span>
                                                    <ChangeBadge value={index.changePercent} className="shrink-0 text-xs" />
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                                {activeIndex && (
                                    <div className="flex items-center gap-2 sm:gap-4 shrink-0 text-xs sm:text-sm">
                                        <span className="hidden sm:inline">
                                            <ChangeBadge value={activeIndex.change} showArrow={false} format={(v) => v.toFixed(2)} />
                                        </span>
                                        <ChangeBadge value={activeIndex.changePercent} variant="pill" />
                                        {/* Only when the session range is known — "H — / L —" reads as broken. */}
                                        {(indexDayRange.high != null || indexDayRange.low != null) && (
                                            <span className="hidden md:inline num text-fg-muted whitespace-nowrap">
                                                <span className="text-fg-subtle">H</span> {indexDayRange.high != null ? indexDayRange.high.toLocaleString(undefined, { maximumFractionDigits: 0 }) : "—"}
                                                <span className="mx-1.5 text-fg-subtle">/</span>
                                                <span className="text-fg-subtle">L</span> {indexDayRange.low != null ? indexDayRange.low.toLocaleString(undefined, { maximumFractionDigits: 0 }) : "—"}
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {marketStats && (
                        <div className="border-t border-zinc-200 dark:border-white/10">
                            <div className="px-3 sm:px-5">
                                <div className="flex flex-col md:flex-row divide-y md:divide-y-0 md:divide-x divide-zinc-200 dark:divide-white/10">
                                    <div className="flex-1 py-2.5 sm:py-3 md:pr-6 space-y-1.5">
                                        <div className="flex items-center gap-2">
                                            <span aria-hidden className={`w-2 h-2 rounded-full ${marketStats?.status?.toLowerCase().includes('open') ? 'bg-up animate-pulse' : 'bg-zinc-400 dark:bg-zinc-600'}`}></span>
                                            <p className="eyebrow">Exchange {marketStats?.status || '—'}</p>
                                        </div>
                                        {/* Phones get abbreviated figures — 25,369,263,260 is
                                            eleven digits of precision nobody reads on a list screen. */}
                                        <dl className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                                            {([
                                                ["Volume", marketStats.volume],
                                                ["Value (PKR)", marketStats.value],
                                                ["Trades", marketStats.trades],
                                            ] as const).map(([label, v]) => (
                                                <div key={label}>
                                                    <dt className="eyebrow">{label}</dt>
                                                    <dd className="num text-sm font-semibold text-fg">
                                                        <span className="sm:hidden">{abbreviateCount(v)}</span>
                                                        <span className="hidden sm:inline">{v}</span>
                                                    </dd>
                                                </div>
                                            ))}
                                        </dl>
                                    </div>
                                    <div className="flex-1 py-2.5 sm:py-3 md:pl-6">
                                        <div className="flex items-baseline justify-between gap-2 mb-1.5">
                                            <p className="eyebrow">Gainers &amp; losers</p>
                                            <p className="eyebrow num">{marketStats.total} traded</p>
                                        </div>
                                        {/* One stacked advance / unchanged / decline bar on every size. */}
                                        <div className="flex items-baseline justify-between text-xs font-semibold mb-1.5">
                                            <span className="text-up num">▲ {marketStats.advanced} <span className="font-normal text-fg-muted hidden sm:inline">up</span></span>
                                            <span className="text-flat num">{marketStats.unchanged} <span className="font-normal">unchanged</span></span>
                                            <span className="text-down num"><span className="font-normal text-fg-muted hidden sm:inline">down</span> {marketStats.declined} ▼</span>
                                        </div>
                                        <div
                                            className="flex h-2 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800"
                                            role="img"
                                            aria-label={`${marketStats.advanced} advancing, ${marketStats.unchanged} unchanged, ${marketStats.declined} declining`}
                                        >
                                            <div className="bg-up" style={{ width: `${breadthSplit.adv}%` }} />
                                            <div className="bg-flat/50" style={{ width: `${breadthSplit.unch}%` }} />
                                            <div className="bg-down" style={{ width: `${breadthSplit.dec}%` }} />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </PageHeader>

            <main className={`px-4 sm:px-8 py-5 sm:py-8 page-shell mx-auto w-full space-y-5 sm:space-y-8 ${compareStocks.length > 0 ? 'pb-64' : ''}`}>
                {loadError && <LoadErrorBanner hasData={stocks.length > 0} what="PSX stocks" onRetry={() => load(true)} />}
                {/* gap-* rather than space-y-*: the filter panels below collapse to
                    display:none on phones, and space-y still reserved their margin,
                    leaving dead space under the Filters button. */}
                <div className={`card transition-all ${analysisOpen ? 'p-4 sm:p-6 flex flex-col gap-4 sm:gap-6' : 'px-4 sm:px-6 py-3.5 sm:py-5'}`}>
                    <div className={`w-full ${analysisOpen ? 'flex flex-col gap-4 sm:gap-5' : ''}`}>
                        {/* flex-wrap: between sm and lg the title and the control
                            group together are wider than the row; the controls drop
                            to their own line instead of squeezing the heading. */}
                        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
                            <div className="min-w-0 sm:shrink-0 [&>div:first-child]:mb-0">
                                <SectionHeader
                                    title={
                                        <button
                                            type="button"
                                            onClick={toggleAnalysis}
                                            aria-expanded={analysisOpen}
                                            aria-controls="market-analysis-body"
                                            title={analysisOpen ? 'Hide filters' : 'Show filters'}
                                            className="inline-flex items-center gap-1.5 min-h-11 hover:text-accent transition-colors"
                                        >
                                            Browse stocks
                                            <ChevronDown aria-hidden className={`w-4 h-4 shrink-0 text-fg-subtle transition-transform duration-300 ${analysisOpen ? '' : '-rotate-90'}`} strokeWidth={2.5} />
                                        </button>
                                    }
                                    subtitle={<span className="num">{filteredStocks.length} stocks</span>}
                                />
                                {/* Collapsed: keep the active filters visible so the list is never unexplained */}
                                {!analysisOpen && (
                                    <div className="flex flex-wrap items-center gap-1.5 pt-2">
                                        {activeFilters.length === 0 ? (
                                            <span className="text-xs font-medium px-2 py-1 rounded-lg bg-zinc-100 dark:bg-white/5 text-fg-muted">All stocks</span>
                                        ) : activeFilters.map(f => (
                                            <span key={f} className="text-xs font-medium px-2 py-1 rounded-lg bg-accent/10 text-accent max-w-[160px] truncate">{f}</span>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <div className="flex items-center gap-2 w-full sm:w-auto">
                                {/* Search lives on this row in every state. Desktop shows a
                                    real field; phones show an icon that grows into one on tap,
                                    and the view toggle drops its labels while it is open. */}
                                <div className={`relative transition-[flex-grow,width] duration-300 ease-out sm:flex-none sm:w-56 lg:w-64 ${searchExpanded ? 'flex-1' : 'w-11'}`}>
                                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle pointer-events-none" strokeWidth={2.5} aria-hidden />
                                    <input
                                        ref={searchInputRef}
                                        type="text"
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                        onFocus={() => setSearchFocused(true)}
                                        onBlur={() => setSearchFocused(false)}
                                        placeholder="Search symbol…"
                                        aria-label="Search symbols"
                                        title="Search symbols"
                                        // Collapsed on a phone the field is only 44px wide, so the
                                        // placeholder would poke out beside the icon — hide it
                                        // until the field actually opens.
                                        className={`field pl-10 sm:placeholder:text-fg-subtle ${searchExpanded ? 'pr-10 cursor-text placeholder:text-fg-subtle' : 'pr-0 cursor-pointer placeholder:text-transparent'} sm:pr-10 sm:cursor-text`}
                                    />
                                    {searchTerm && (
                                        <button
                                            type="button"
                                            onMouseDown={(e) => e.preventDefault()}
                                            onClick={() => { setSearchTerm(""); searchInputRef.current?.focus(); }}
                                            aria-label="Clear search"
                                            className={`absolute right-0.5 top-1/2 -translate-y-1/2 w-10 h-10 items-center justify-center rounded-lg text-fg-subtle hover:text-fg-2 ${searchExpanded ? 'flex' : 'hidden sm:flex'}`}
                                        >
                                            <X className="w-4 h-4" strokeWidth={2.5} />
                                        </button>
                                    )}
                                </div>

                                {/* Filters toggle rides the same row on phones; desktop always
                                    shows the dropdowns so it has no button. */}
                                {analysisOpen && (
                                    <button
                                        type="button"
                                        onClick={() => setShowFilters(v => !v)}
                                        aria-label="Toggle filters"
                                        aria-expanded={showFilters}
                                        title="Filters"
                                        className={`lg:hidden shrink-0 w-11 h-11 flex items-center justify-center rounded-xl border transition-colors ${showFilters ? 'bg-accent text-white border-transparent' : 'bg-white dark:bg-white/5 border-zinc-200 dark:border-white/10 text-fg-muted'}`}
                                    >
                                        <SlidersHorizontal className="w-4 h-4" strokeWidth={2.5} />
                                    </button>
                                )}

                                <div className={`segmented ${searchExpanded ? 'shrink-0' : 'flex-1 sm:flex-none'}`} role="group" aria-label="View">
                                    <button type="button" aria-pressed={viewType === 'card'} onClick={() => setViewType('card')} className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 max-sm:min-h-10">
                                        <LayoutGrid className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden />
                                        <span className={labelWhenSearching}>Cards</span>
                                    </button>
                                    <button type="button" aria-pressed={viewType === 'table'} onClick={() => setViewType('table')} className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 max-sm:min-h-10">
                                        <Table className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden />
                                        <span className={labelWhenSearching}>Table</span>
                                    </button>
                                    {/* Heatmap needs width to be legible — desktop only. */}
                                    <button type="button" aria-pressed={viewType === 'heatmap'} onClick={() => setViewType('heatmap')} className="hidden sm:inline-flex items-center justify-center gap-1.5">
                                        <Grid3x3 className="w-4 h-4" strokeWidth={2} aria-hidden /> Heatmap
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Filter dropdowns — collapsible on mobile, always shown on desktop.
                            One column on phones so option text isn't clipped. */}
                        <div id="market-analysis-body" className={`${analysisOpen ? (showFilters ? 'grid' : 'hidden') : 'hidden'} ${analysisOpen ? 'lg:grid' : ''} grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4`}>
                            <label className="block">
                                <span className="eyebrow block mb-1.5">Index</span>
                                <select
                                    value={indexFilter || "all"}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        setIndexFilter(val);
                                        const idxObj = indices.find(i => i.name === val);
                                        setSelectedIndex(idxObj || null);
                                    }}
                                    className="field truncate cursor-pointer"
                                >
                                    <option value="all">All stocks</option>
                                    {indices.map(idx => (
                                        <option key={idx.name} value={idx.name}>{idx.name}</option>
                                    ))}
                                </select>
                            </label>

                            <label className="block">
                                <span className="eyebrow block mb-1.5">Sector</span>
                                <select
                                    value={filter}
                                    onChange={(e) => setFilter(e.target.value)}
                                    className="field truncate cursor-pointer"
                                >
                                    <option value="all">All sectors</option>
                                    {sectors.filter(s => s !== 'All').map(s => <option key={s} value={s}>{s}</option>)}
                                </select>
                            </label>

                            {/* Span must track the column count — a hard col-span-2 in a
                                one-column grid spawns an implicit column. */}
                            <label className="block col-span-1 sm:col-span-2 lg:col-span-1">
                                <span className="eyebrow block mb-1.5">Show</span>
                                <select
                                    value={categoryFilter}
                                    onChange={(e) => setCategoryFilter(e.target.value)}
                                    className="field truncate cursor-pointer"
                                >
                                    <option value="all">All</option>
                                    <option value="gainers">Top gainers</option>
                                    <option value="active">Most active</option>
                                    <option value="losers">Top losers</option>
                                </select>
                            </label>
                        </div>
                    </div>

                    <div className={`${analysisOpen ? (showFilters ? 'flex' : 'hidden') : 'hidden'} ${analysisOpen ? 'lg:flex' : ''} flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-6 pt-4 border-t border-zinc-100 dark:border-white/5`}>
                        <div className="flex items-center gap-2 sm:gap-3 overflow-x-auto no-scrollbar py-1 -mx-1 px-1 w-full lg:w-auto">
                            <span className="eyebrow whitespace-nowrap shrink-0">Watchlist</span>
                            <div className="segmented shrink-0" role="group" aria-label="Watchlist">
                                <button type="button" aria-pressed={!activeWatchlistId} onClick={() => setActiveWatchlistId(null)} className="max-sm:min-h-10">
                                    All stocks
                                </button>
                                {watchlists.map(wl => (
                                    <button
                                        type="button"
                                        key={wl._id}
                                        aria-pressed={activeWatchlistId === wl._id}
                                        onClick={() => setActiveWatchlistId(wl._id)}
                                        className="inline-flex items-center gap-1.5 max-sm:min-h-10"
                                    >
                                        <Folder className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden /> <span className="max-w-[9rem] truncate">{wl.name}</span>
                                    </button>
                                ))}
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsCreatingWatchlist(!isCreatingWatchlist)}
                                aria-expanded={isCreatingWatchlist}
                                className="btn btn-ghost btn-sm shrink-0 max-sm:min-h-11"
                            >
                                <Plus className="w-4 h-4" strokeWidth={2.5} aria-hidden /> New list
                            </button>
                        </div>

                        <div className="flex items-center justify-end gap-1 shrink-0 w-full sm:w-auto">
                            <button
                                type="button"
                                onClick={() => { setCompareMode(m => !m); if (compareMode) setCompareSymbols([]); }}
                                aria-pressed={compareMode}
                                className={`btn btn-sm max-sm:min-h-11 mr-auto sm:mr-1 ${compareMode ? 'btn-secondary text-accent' : 'btn-ghost'}`}
                                title="Select cards to compare side by side"
                            >
                                <Scale className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden /> Compare
                            </button>
                            <button
                                type="button"
                                onClick={exportCSV}
                                className="btn-icon"
                                aria-label="Export the current view to CSV"
                                title="Export CSV"
                            >
                                <Download aria-hidden />
                            </button>
                            <button
                                type="button"
                                onClick={resetFilters}
                                className="btn-icon"
                                aria-label="Reset filters"
                                title="Reset filters"
                            >
                                <RotateCcw aria-hidden />
                            </button>
                        </div>
                    </div>

                    {analysisOpen && isCreatingWatchlist && (
                        <div className="card-inset flex flex-wrap sm:flex-nowrap gap-2 p-3 animate-in zoom-in-95 duration-200">
                            <input
                                type="text"
                                placeholder="List name"
                                aria-label="New watchlist name"
                                value={newWatchlistName}
                                onChange={(e) => setNewWatchlistName(e.target.value)}
                                className="field flex-1 min-w-0"
                                onKeyPress={(e) => e.key === 'Enter' && handleCreateWatchlist()}
                            />
                            <button type="button" onClick={handleCreateWatchlist} className="btn btn-primary btn-lg">Save</button>
                            <button type="button" onClick={() => setIsCreatingWatchlist(false)} aria-label="Cancel" className="btn btn-ghost btn-lg px-3"><X className="w-4 h-4" strokeWidth={2.5} /></button>
                        </div>
                    )}
                </div>

                {/* Results */}
                <div className="space-y-6 sm:space-y-8 min-h-[400px] sm:min-h-[800px]">
                    {viewType === 'heatmap' ? (
                        <SectorHeatmap
                            stocks={filteredStocks}
                            onSelectSector={(sector) => { setFilter(sector); setViewType('card'); }}
                            onSelectSymbol={(symbol) => router.push(`/stocks/${symbol.toLowerCase()}`)}
                        />
                    ) : viewType === 'card' ? (
                        <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-500">
                            <div className="card-grid gap-2 sm:gap-6">
                                {paginatedStocks.map((stock) => (
                                    <StockCard
                                        key={stock.symbol}
                                        compact
                                        {...stock}
                                        onClick={() => router.push(`/stocks/${stock.symbol.toLowerCase()}`)}
                                        watchlists={watchlists}
                                        activeWatchlistId={activeWatchlistId}
                                        onAddToWatchlist={handleAddToWatchlist}
                                        onRemoveFromWatchlist={handleRemoveFromWatchlist}
                                        onWatchlistCreated={(newList) => setWatchlists([newList, ...watchlists])}
                                        isNew={newLeaders.has(stock.symbol.toUpperCase())}
                                        selectable={compareMode}
                                        selected={compareSymbols.includes(stock.symbol.toUpperCase())}
                                        onToggleSelect={toggleCompare}
                                    />
                                ))}
                                {filteredStocks.length === 0 && (
                                    <div className="card-empty col-span-full py-24 sm:py-40 text-center">{emptyState}</div>
                                )}
                            </div>

                            {/* Infinite scroll sentinel + counter */}
                            {filteredStocks.length > 0 && (
                                <div ref={loadMoreRef} className="pt-4 flex flex-col items-center gap-2">{loadMoreStatus}</div>
                            )}
                        </div>
                    ) : (
                        <div className="card overflow-hidden animate-in fade-in duration-500">
                            <div className="table-scroll">
                                <table className="data-table">
                                    <thead>
                                        <tr>
                                            {/* Company sits under the symbol; the width goes to
                                                today's Low/High, which show from tablet up. */}
                                            <th onClick={() => requestSort('symbol')} aria-sort={ariaSort('symbol')} className={sortableTh}>Symbol <SortIcon column="symbol" /></th>
                                            <th onClick={() => requestSort('currentPrice')} aria-sort={ariaSort('currentPrice')} className={`num ${sortableTh}`}>Price <SortIcon column="currentPrice" /></th>
                                            <th onClick={() => requestSort('changePercent')} aria-sort={ariaSort('changePercent')} className={`num ${sortableTh}`}>Change <SortIcon column="changePercent" /></th>
                                            <th onClick={() => requestSort('low')} aria-sort={ariaSort('low')} className={`num ${sortableTh} hidden sm:table-cell`}>Low <SortIcon column="low" /></th>
                                            <th onClick={() => requestSort('high')} aria-sort={ariaSort('high')} className={`num ${sortableTh} hidden sm:table-cell`}>High <SortIcon column="high" /></th>
                                            <th className="text-center hidden lg:table-cell">Day range</th>
                                            <th onClick={() => requestSort('volume')} aria-sort={ariaSort('volume')} className={`num ${sortableTh} hidden md:table-cell`}>Volume <SortIcon column="volume" /></th>
                                            <th className="num hidden lg:table-cell"><span className="sr-only">Action</span></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {paginatedStocks.map((stock) => (
                                            <tr key={stock.symbol} onClick={() => router.push(`/stocks/${stock.symbol.toLowerCase()}`)} className="group cursor-pointer">
                                                <td>
                                                    <div className="flex flex-col gap-0.5 min-w-0">
                                                        <span className="font-semibold text-fg group-hover:text-accent transition-colors">{stock.symbol}</span>
                                                        <span className="text-xs text-fg-muted truncate max-w-[130px] sm:max-w-[200px]">{stock.name}</span>
                                                    </div>
                                                </td>
                                                <td className="num font-semibold text-sm whitespace-nowrap">
                                                    <span className="text-xs font-normal text-fg-subtle mr-1">Rs</span>{fmtPrice(stock.currentPrice)}
                                                </td>
                                                <td className="num"><ChangeBadge value={stock.changePercent} className="text-sm" /></td>
                                                <td className="num text-fg-muted hidden sm:table-cell">
                                                    {stock.low > 0 ? fmtPrice(stock.low) : '—'}
                                                </td>
                                                <td className="num text-fg-muted hidden sm:table-cell">
                                                    {stock.high > 0 ? fmtPrice(stock.high) : '—'}
                                                </td>
                                                <td className="hidden lg:table-cell">
                                                    {(() => {
                                                        const pos = dayRangePosition(stock.low, stock.high, stock.currentPrice);
                                                        if (pos == null) return <div className="text-center text-fg-subtle">—</div>;
                                                        return (
                                                            <div className="min-w-[90px]" title={`${pos.toFixed(0)}% of today's range`}>
                                                                <div className="relative h-1.5 rounded-full bg-gradient-to-r from-down/30 via-zinc-300 dark:via-zinc-700 to-up/30">
                                                                    <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-accent border-2 border-white dark:border-zinc-900" style={{ left: `${pos}%` }}></div>
                                                                </div>
                                                                <div className="num text-[11px] text-fg-muted text-center mt-1">{pos.toFixed(0)}%</div>
                                                            </div>
                                                        );
                                                    })()}
                                                </td>
                                                <td className="num text-fg-muted hidden md:table-cell">{stock.volume}</td>
                                                <td className="num hidden lg:table-cell">
                                                    <button type="button" onClick={(e) => { e.stopPropagation(); router.push(`/stocks/${stock.symbol.toLowerCase()}`); }} className="btn btn-secondary btn-sm">View</button>
                                                </td>
                                            </tr>
                                        ))}
                                        {filteredStocks.length === 0 && (
                                            <tr>
                                                <td colSpan={8} className="py-20 text-center">{emptyState}</td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            {/* Infinite scroll sentinel + counter */}
                            {filteredStocks.length > 0 && (
                                <div ref={loadMoreRef} className="card-inset m-3 sm:m-4 px-4 py-5 flex flex-col items-center gap-2">{loadMoreStatus}</div>
                            )}
                        </div>
                    )}
                </div>
            </main>

            {compareMode && (
                <CompareTray
                    stocks={compareStocks}
                    onRemove={toggleCompare}
                    onClear={() => setCompareSymbols([])}
                    onOpen={(symbol) => router.push(`/stocks/${symbol.toLowerCase()}`)}
                />
            )}

            <style jsx global>{`
                @keyframes loading {
                    0% { transform: translateX(-100%); }
                    100% { transform: translateX(100%); }
                }
                .no-scrollbar::-webkit-scrollbar { display: none; }
                .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
            `}</style>
        </div>
    );
}
