"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Building2, CalendarDays, Check, Filter, Info, Layers, ListOrdered, Loader2, Plus, RefreshCw, SlidersHorizontal, Sparkles, Star, TrendingUp, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useToast } from "../../context/ToastContext";
import PageHeader from "../../components/PageHeader";
import SectionHeader from "../../components/SectionHeader";
import ChangeBadge from "../../components/ChangeBadge";
import FreshnessBadge from "../../components/FreshnessBadge";

function FilterChip({ icon, label, onClear }: { icon: React.ReactNode; label: string; onClear: () => void }) {
    return (
        <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1 h-8 rounded-full border border-accent/25 bg-accent/5 text-accent text-xs font-semibold max-w-full">
            {icon}<span className="truncate">{label}</span>
            <button type="button" onClick={onClear} className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-accent/15 before:absolute relative before:-inset-2 before:content-['']" aria-label={`Clear ${label}`}><X className="w-3.5 h-3.5" aria-hidden /></button>
        </span>
    );
}

interface Stock {
    symbol: string;
    name: string;
    currentPrice: number;
    change: number;
    changePercent: number;
    high: number;
    low: number;
    volume: string;
    sector?: string;
}

interface Index {
    name: string;
    value: number;
    change: number;
    changePercent: number;
}

interface Opportunity {
    stock: Stock;
    score: number;
    reasons: string[];
    metrics: { label: string; value: string }[];
}

interface MonthlyResult {
    symbol: string;
    monthlyChangePercent: number | null;
    monthlyHigh: number | null;
    monthlyLow: number | null;
    averageVolume: number | null;
    volumeRatio: number | null;
    positiveDays: number;
    tradingDays: number;
    score: number;
    reasons: string[];
}

interface Watchlist {
    _id: string;
    name: string;
    symbols?: string[];
    type?: string;
}

const parseVolume = (value: string | number | null | undefined) => {
    const parsed = Number(String(value ?? "").replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : 0;
};

const compactNumber = (value: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);

const shariahSectors = ["technology", "cement", "oil & gas", "fertilizer", "pharmaceuticals", "chemical", "power", "engineering", "food", "textile", "automobile", "refinery"];

function isIndexMember(stock: Stock, indexName: string, liquidityRank: number) {
    const index = indexName.toUpperCase();
    if (index === "ALLSHR" || index.includes("ALL SHARES")) return true;
    if (index.includes("KMI")) return shariahSectors.some(sector => (stock.sector || "").toLowerCase().includes(sector)) || stock.symbol.toUpperCase() === "MEBL";
    if (index.includes("KSE30")) return liquidityRank <= 30;
    if (index.includes("KSE100")) return liquidityRank <= 100;
    return true;
}

function scoreDaily(stocks: Stock[]): Opportunity[] {
    const volumes = stocks.map(stock => parseVolume(stock.volume)).filter(Boolean);
    const averageVolume = volumes.length ? volumes.reduce((sum, value) => sum + value, 0) / volumes.length : 1;

    return stocks.map(stock => {
        const volume = parseVolume(stock.volume);
        const range = Math.max(0, stock.high - stock.low);
        const rangePosition = range > 0 ? Math.max(0, Math.min(1, (stock.currentPrice - stock.low) / range)) : 0.5;
        const changeScore = Math.min(40, Math.max(0, stock.changePercent) * 5);
        const volumeScore = Math.min(25, Math.max(0, (volume / averageVolume) * 10));
        const rangeScore = rangePosition * 20;
        const liquidityScore = volume > 0 ? 15 : 0;
        const score = changeScore + volumeScore + rangeScore + liquidityScore;
        const reasons: string[] = [];

        if (stock.changePercent >= 2) reasons.push(`${stock.changePercent.toFixed(1)}% daily momentum`);
        else if (stock.changePercent > 0) reasons.push(`${stock.changePercent.toFixed(1)}% daily gain`);
        if (rangePosition >= 0.7) reasons.push(`near day high (${Math.round(rangePosition * 100)}% of range)`);
        if (volume / averageVolume >= 1.25) reasons.push(`${(volume / averageVolume).toFixed(1)}x market-average volume`);
        if (reasons.length === 0) reasons.push("Liquid stock for closer review");

        return {
            stock,
            score,
            reasons,
            metrics: [
                { label: "Move", value: Math.abs(stock.changePercent) < 0.005 ? "0.00%" : `${stock.changePercent > 0 ? "+" : ""}${stock.changePercent.toFixed(2)}%` },
                { label: "Volume", value: compactNumber(volume) },
                { label: "Day range", value: `${Math.round(rangePosition * 100)}%` },
            ],
        };
    });
}

export default function OpportunitiesPage() {
    const router = useRouter();
    const { success, error } = useToast();
    const [stocks, setStocks] = useState<Stock[]>([]);
    const [indices, setIndices] = useState<Index[]>([]);
    const [sectors, setSectors] = useState<string[]>([]);
    const [watchlists, setWatchlists] = useState<Watchlist[]>([]);
    const [watchlistId, setWatchlistId] = useState("");
    const [horizon, setHorizon] = useState<"daily" | "monthly">("daily");
    const [sector, setSector] = useState("all");
    const [index, setIndex] = useState("all");
    const [importantOnly, setImportantOnly] = useState(true);
    const [monthlyData, setMonthlyData] = useState<Record<string, MonthlyResult>>({});
    const [loading, setLoading] = useState(true);
    const [monthlyLoading, setMonthlyLoading] = useState(false);
    const [fetchedAt, setFetchedAt] = useState<number | null>(null);
    const [loadFailed, setLoadFailed] = useState(false);

    const loadStocks = useCallback(async () => {
        setLoading(true);
        try {
            const [stockResponse, watchlistResponse] = await Promise.all([fetch("/api/psx-stocks"), fetch("/api/watchlists")]);
            const stockJson = await stockResponse.json();
            const watchlistJson = await watchlistResponse.json();
            const data: Stock[] = (stockJson?.data || []).filter((stock: Stock) => stock?.symbol);
            setStocks(data);
            setIndices(stockJson?.indices || []);
            setSectors(Array.from(new Set(data.map(stock => stock.sector || "Other"))).sort());
            if (watchlistJson?.success) {
                const psxLists = (watchlistJson.data || []).filter((list: Watchlist) => !list.type || list.type === "PSX");
                setWatchlists(psxLists);
                setWatchlistId(current => current || psxLists[0]?._id || "");
            }
            setFetchedAt(Date.now());
            setLoadFailed(false);
        } catch {
            setLoadFailed(true);
            error("Unable to load PSX opportunity data");
        } finally {
            setLoading(false);
        }
    }, [error]);

    useEffect(() => { loadStocks(); }, [loadStocks]);

    useEffect(() => {
        if (horizon !== "monthly" || stocks.length === 0) return;
        let cancelled = false;
        const loadMonthly = async () => {
            setMonthlyLoading(true);
            try {
                const response = await fetch("/api/psx-opportunities", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ stocks: stocks.map(stock => ({ symbol: stock.symbol })) }),
                });
                const json = await response.json();
                if (!cancelled && json.success) {
                    setMonthlyData(Object.fromEntries((json.data || []).map((item: MonthlyResult) => [item.symbol, item])));
                }
            } catch {
                if (!cancelled) error("Monthly history could not be loaded");
            } finally {
                if (!cancelled) setMonthlyLoading(false);
            }
        };
        loadMonthly();
        return () => { cancelled = true; };
    }, [horizon, stocks, error]);

    const liquidityRanks = useMemo(() => {
        const ranked = [...stocks].sort((a, b) => parseVolume(b.volume) - parseVolume(a.volume));
        return new Map(ranked.map((stock, position) => [stock.symbol, position + 1]));
    }, [stocks]);

    // Sectors that actually have stocks in the chosen index, with counts, so a
    // pick never leads to an empty list.
    const sectorOptions = useMemo(() => {
        const counts = new Map<string, number>();
        stocks.forEach(stock => {
            if (index !== "all" && !isIndexMember(stock, index, liquidityRanks.get(stock.symbol) || Number.MAX_SAFE_INTEGER)) return;
            const key = stock.sector || "Other";
            counts.set(key, (counts.get(key) || 0) + 1);
        });
        return sectors.filter(name => counts.has(name)).map(name => ({ name, count: counts.get(name) || 0 }));
    }, [stocks, sectors, index, liquidityRanks]);
    useEffect(() => {
        if (sector !== "all" && stocks.length > 0 && !sectorOptions.some(o => o.name === sector)) setSector("all");
    }, [sector, sectorOptions, stocks.length]);

    const filteredUniverse = useMemo(() => stocks.filter(stock => {
        const sectorMatches = sector === "all" || (stock.sector || "Other") === sector;
        const indexMatches = index === "all" || isIndexMember(stock, index, liquidityRanks.get(stock.symbol) || Number.MAX_SAFE_INTEGER);
        return sectorMatches && indexMatches;
    }), [stocks, sector, index, liquidityRanks]);

    const opportunities = useMemo(() => {
        const daily = scoreDaily(filteredUniverse);
        if (horizon === "daily") return daily.sort((a, b) => b.score - a.score);
        return filteredUniverse.map(stock => {
            const monthly = monthlyData[stock.symbol];
            return {
                stock,
                score: monthly?.score || 0,
                reasons: monthly?.reasons || ["Monthly history unavailable"],
                metrics: monthly ? [
                    { label: "Month", value: `${monthly.monthlyChangePercent?.toFixed(2) || "0.00"}%` },
                    { label: "Sessions", value: `${monthly.positiveDays}/${monthly.tradingDays}` },
                    { label: "Volume", value: monthly.volumeRatio ? `${monthly.volumeRatio.toFixed(1)}x avg` : "—" },
                ] : [],
            };
        }).sort((a, b) => b.score - a.score);
    }, [filteredUniverse, horizon, monthlyData]);

    const [showFilters, setShowFilters] = useState(false);
    const activeFilters = (index !== "all" ? 1 : 0) + (sector !== "all" ? 1 : 0);

    const visibleOpportunities = importantOnly ? opportunities.filter(item => item.score >= (horizon === "daily" ? 30 : 35)) : opportunities;

    const [savingSymbol, setSavingSymbol] = useState<string | null>(null);
    const addToWatchlist = async (symbol: string) => {
        const list = watchlists.find(item => item._id === watchlistId);
        if (!list) {
            setShowFilters(true);
            error("Pick a watchlist in the filters first");
            return;
        }
        const symbols = Array.from(new Set([...(list.symbols || []), symbol.toUpperCase()]));
        setSavingSymbol(symbol);
        try {
            const response = await fetch(`/api/watchlists/${list._id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ symbols }),
            });
            const json = await response.json();
            if (!json.success) throw new Error(json.error);
            setWatchlists(current => current.map(item => item._id === list._id ? json.data : item));
            success(`${symbol.toUpperCase()} added to ${list.name}`);
        } catch {
            error("Couldn't add to the watchlist. Try again.");
        } finally {
            setSavingSymbol(null);
        }
    };

    return (
        <div className="min-h-screen text-fg">
            <PageHeader
                title="Opportunities"
                icon={<Filter />}
                subtitle={<>
                    <span className="hidden sm:inline">A ranked shortlist from the full PSX universe. Daily uses today&apos;s session; monthly checks about 22 sessions.</span>
                    <span className="sm:hidden"><FreshnessBadge fetchedAt={fetchedAt} failed={loadFailed} loading={loading} onRetry={loadStocks} /></span>
                </>}
                actions={<>
                    <span className="hidden sm:inline text-xs text-fg-muted"><FreshnessBadge fetchedAt={fetchedAt} failed={loadFailed} loading={loading} onRetry={loadStocks} /></span>
                    <button type="button" onClick={loadStocks} className="btn btn-secondary w-11 min-h-[44px] px-0" title="Refresh PSX data" aria-label="Refresh PSX data">
                        <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
                    </button>
                </>}
            />

            <main className="page-shell mx-auto p-4 sm:p-8 space-y-6">
                <section className="card p-3 sm:p-4" aria-label="Filters">
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                        <div className="segmented" role="group" aria-label="Ranking horizon">
                            <button type="button" aria-pressed={horizon === "daily"} onClick={() => setHorizon("daily")} className="inline-flex items-center gap-1.5" title="Today's session"><Activity className="w-4 h-4" aria-hidden /> Daily</button>
                            <button type="button" aria-pressed={horizon === "monthly"} onClick={() => setHorizon("monthly")} className="inline-flex items-center gap-1.5" title="About 22 sessions"><CalendarDays className="w-4 h-4" aria-hidden /> Monthly</button>
                        </div>
                        <div className="segmented" role="group" aria-label="Which stocks to show">
                            <button type="button" aria-pressed={importantOnly} onClick={() => setImportantOnly(true)} className="inline-flex items-center gap-1.5" title="Only strong scores"><Sparkles className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Top scores</span><span className="sm:hidden">Top</span></button>
                            <button type="button" aria-pressed={!importantOnly} onClick={() => setImportantOnly(false)} className="inline-flex items-center gap-1.5" title="Every ranked stock"><ListOrdered className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">All ranked</span><span className="sm:hidden">All</span></button>
                        </div>
                        {!showFilters && (index !== "all" || sector !== "all" || watchlistId) && (
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                            {index !== "all" && <FilterChip icon={<Layers className="w-3.5 h-3.5" aria-hidden />} label={index} onClear={() => setIndex("all")} />}
                            {sector !== "all" && <FilterChip icon={<Building2 className="w-3.5 h-3.5" aria-hidden />} label={sector} onClear={() => setSector("all")} />}
                            {watchlistId && (
                                <button type="button" onClick={() => setShowFilters(true)} className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-full border border-zinc-200 dark:border-white/10 text-fg-2 text-xs font-semibold hover:border-accent/40 hover:text-accent" title="Change the watchlist that + adds to">
                                    <Plus className="w-3.5 h-3.5" aria-hidden /><span className="text-fg-muted font-medium">Adds to</span> {watchlists.find(w => w._id === watchlistId)?.name ?? "Watchlist"}
                                </button>
                            )}
                        </div>
                        )}
                        <div className="ml-auto flex items-center gap-1">
                            <span className="text-xs text-fg-muted whitespace-nowrap mr-1" aria-live="polite"><span className="num font-semibold text-fg">{visibleOpportunities.length}</span> of <span className="num">{opportunities.length}</span></span>
                            {horizon === "monthly" && (
                                <span className="btn-icon cursor-help" tabIndex={0} title="Monthly ranking uses price history, how many sessions closed up, and current volume against the recent average. KSE30 / KSE100 use liquidity rank where the PSX feed doesn't list constituents." aria-label="How monthly ranking works">
                                    <Info aria-hidden />
                                </span>
                            )}
                            <button
                                type="button"
                                onClick={() => setShowFilters(v => !v)}
                                aria-expanded={showFilters}
                                aria-controls="opp-filters"
                                className={`btn btn-secondary btn-sm min-h-11 sm:min-h-9 px-3 ${showFilters || activeFilters > 0 ? "!text-accent" : ""}`}
                                aria-label={`${showFilters ? "Hide" : "Show"} filters${activeFilters ? ` (${activeFilters} active)` : ""}`}
                                title={showFilters ? "Hide filters" : "Filter by index, sector or watchlist"}
                            >
                                <SlidersHorizontal className="w-4 h-4" aria-hidden />
                                <span className="hidden sm:inline">Filters</span>
                                {activeFilters > 0 && <span className="min-w-5 h-5 px-1 rounded-full bg-accent text-white text-[11px] font-bold leading-5 text-center num">{activeFilters}</span>}
                            </button>
                        </div>
                    </div>

                    {showFilters && (
                        <div id="opp-filters" className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3 pt-3 border-t border-zinc-100 dark:border-white/5">
                            <label className="block"><span className="eyebrow inline-flex items-center gap-1.5"><Layers className="w-3.5 h-3.5" aria-hidden /> Index</span><select value={index} onChange={event => setIndex(event.target.value)} className="field mt-1"><option value="all">All market</option>{indices.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}</select></label>
                            <label className="block"><span className="eyebrow inline-flex items-center gap-1.5"><Building2 className="w-3.5 h-3.5" aria-hidden /> Sector</span><select value={sector} onChange={event => setSector(event.target.value)} className="field mt-1"><option value="all">All sectors</option>{sectorOptions.map(item => <option key={item.name} value={item.name}>{item.name} ({item.count})</option>)}</select></label>
                            <label className="block"><span className="eyebrow inline-flex items-center gap-1.5"><Star className="w-3.5 h-3.5" aria-hidden /> Add to watchlist</span><select value={watchlistId} onChange={event => setWatchlistId(event.target.value)} className="field mt-1"><option value="">Select watchlist</option>{watchlists.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>
                        </div>
                    )}
                </section>

                {monthlyLoading && <div role="status" className="card-inset px-4 py-3 flex items-center gap-3 text-sm text-fg-2"><Loader2 className="w-4 h-4 animate-spin text-accent" /> Loading monthly history for the PSX universe. This can take a moment.</div>}

                <section className="card overflow-hidden">
                    <div className="px-4 sm:px-6 pt-4 sm:pt-5">
                        <SectionHeader title="Ranked list" icon={<TrendingUp />} right={<span className="eyebrow shrink-0 cursor-help underline decoration-dotted underline-offset-4" title={horizon === "daily" ? "Higher means a stronger day: bigger gain, heavier volume and a close near the day's high" : "Higher means a stronger month: price trend, how many sessions closed up and volume against its average"}>Score out of 100</span>} />
                    </div>
                    {loading ? (
                        <div className="h-48 flex items-center justify-center"><Loader2 className="w-7 h-7 text-accent animate-spin" aria-label="Loading" /></div>
                    ) : visibleOpportunities.length === 0 ? (
                        <div className="card-empty m-4 sm:m-6 p-8 text-center">
                            <p className="text-sm font-semibold text-fg-2">No strong scores for these filters</p>
                            <p className="page-subtitle mt-1">Show every ranked stock, or widen the filters.</p>
                            <div className="mt-4 flex flex-wrap justify-center gap-2">
                                {importantOnly && <button type="button" onClick={() => setImportantOnly(false)} className="btn btn-primary btn-sm min-h-11 sm:min-h-9">Show all ranked</button>}
                                {activeFilters > 0 && <button type="button" onClick={() => { setIndex("all"); setSector("all"); }} className="btn btn-secondary btn-sm min-h-11 sm:min-h-9">Clear filters</button>}
                            </div>
                        </div>
                    ) : (
                        <ul className="divide-y divide-zinc-100 dark:divide-white/5 border-t border-zinc-100 dark:border-white/5">
                            {visibleOpportunities.slice(0, 100).map(item => {
                                const saved = watchlists.some(list => list._id === watchlistId && (list.symbols || []).includes(item.stock.symbol.toUpperCase()));
                                const movePct = horizon === "daily" ? item.stock.changePercent : monthlyData[item.stock.symbol]?.monthlyChangePercent ?? null;
                                const detail = item.metrics.filter(m => m.label !== "Move" && m.label !== "Month").map(m => `${m.label} ${m.value}`).join(" · ");
                                const pct = Math.max(0, Math.min(100, item.score));
                                return (
                                    <li key={item.stock.symbol} className="px-4 sm:px-6 py-3 sm:py-4 hover:bg-zinc-50 dark:hover:bg-white/[0.02]">
                                        <div className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(150px,1.2fr)_minmax(110px,0.8fr)_minmax(160px,1.6fr)_5.5rem_auto] lg:grid-cols-[minmax(180px,1.3fr)_minmax(140px,0.8fr)_minmax(200px,1.6fr)_6rem_auto] gap-x-4 gap-y-2 items-center">
                                            <button type="button" onClick={() => router.push(`/stocks/${item.stock.symbol.toLowerCase()}`)} className="text-left min-w-0 min-h-[44px]" aria-label={`Open ${item.stock.symbol}`}>
                                                <span className="flex items-center gap-2 min-w-0"><span className="font-bold">{item.stock.symbol}</span><span className="eyebrow truncate">{item.stock.sector || "Other"}</span></span>
                                                <span className="block text-xs text-fg-muted line-clamp-1 mt-0.5">{item.stock.name}</span>
                                            </button>
                                            <div className="flex items-center gap-2 justify-end md:hidden">
                                                <ChangeBadge value={movePct} variant="pill" />
                                            </div>
                                            <div className="col-span-2 md:col-span-1 flex items-center gap-2.5" title={`Score ${item.score.toFixed(1)} of 100`}>
                                                <div className="flex-1 h-1.5 rounded-full bg-zinc-100 dark:bg-white/10 overflow-hidden" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(item.score)} aria-label={`${item.stock.symbol} score`}>
                                                    <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                                                </div>
                                                <span className="num text-sm font-semibold text-accent w-10 text-right">{item.score.toFixed(0)}</span>
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-sm text-fg-2 leading-snug line-clamp-1 first-letter:uppercase">{item.reasons[0]}</p>
                                                {detail && <p className="eyebrow mt-1 truncate normal-case tracking-normal">{detail}</p>}
                                            </div>
                                            <div className="hidden md:flex justify-end"><ChangeBadge value={movePct} variant="pill" /></div>
                                            <div className="flex justify-end">
                                                <button
                                                    type="button"
                                                    onClick={() => addToWatchlist(item.stock.symbol)}
                                                    disabled={saved || savingSymbol === item.stock.symbol}
                                                    aria-busy={savingSymbol === item.stock.symbol}
                                                    className={`btn-icon ${saved ? "!text-accent" : ""}`}
                                                    aria-label={saved ? `${item.stock.symbol} is in the selected watchlist` : `Add ${item.stock.symbol} to watchlist`}
                                                    title={saved ? "Already in selected watchlist" : watchlistId ? "Add to selected watchlist" : "Pick a watchlist in the filters first"}
                                                >
                                                    {saved ? <Check aria-hidden /> : savingSymbol === item.stock.symbol ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
                                                </button>
                                            </div>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>
            </main>
        </div>
    );
}
