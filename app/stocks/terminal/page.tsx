"use client";

import { useState, useEffect, useCallback, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from 'next/dynamic';
const TradingChart = dynamic(() => import('../../components/TradingChart'), { ssr: false });
import { computePivotLevels, nextLevels } from "../../lib/levels";
import { BarChart3, X, PanelLeft, Search, LineChart, ClipboardList, ArrowLeft } from "lucide-react";
import { LOADING_CAPTION } from "../../lib/caption";
import PageHeader from "../../components/PageHeader";
import ChangeBadge from "../../components/ChangeBadge";
import { useChartTheme } from "../../lib/chartTheme";

/** Fewer than this many candles can't show a meaningful chart (one giant bar). */
const MIN_CANDLES = 5;
const TIMEFRAMES = ['1H', '1D', '1W', '1M'];

function TerminalLoading() {
    return (
        <div className="min-h-screen flex items-center justify-center" role="status" aria-live="polite">
            <div className="flex flex-col items-center gap-4">
                <div className="w-10 h-10 border-4 border-accent/20 border-t-accent rounded-full animate-spin" aria-hidden />
                <p className="text-sm text-fg-muted">{LOADING_CAPTION}</p>
            </div>
        </div>
    );
}

/** Muted "Rs" prefix + tabular value, 2 decimals. Index points have no prefix. */
function Price({ value, rs = true, className = "" }: { value: number | string | null | undefined; rs?: boolean; className?: string }) {
    const n = value == null || value === '' ? NaN : Number(value);
    return (
        <span className={`num ${className}`}>
            {rs && <span className="text-fg-muted font-normal mr-1">Rs</span>}
            {Number.isFinite(n) ? n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'}
        </span>
    );
}

export default function MarketTerminalPage() {
    return (
        <Suspense fallback={<TerminalLoading />}>
            <MarketTerminalContent />
        </Suspense>
    );
}

function MarketTerminalContent() {
    const router = useRouter();
    const searchParams = useSearchParams();

    // Read initial state from URL
    const [viewMode, setViewMode] = useState<'stocks' | 'indices' | 'sectors'>((searchParams.get('view') as any) || 'indices');
    const [selectedSector, setSelectedSector] = useState<string | null>(null);
    const [selectedSymbol, setSelectedSymbol] = useState<string | null>(searchParams.get('symbol'));
    // Indices: default to the longest history range (1M) so the chart opens with
    // enough candles; the 1D/1H feeds are often only today's session.
    const [timeframe, setTimeframe] = useState(searchParams.get('tf') || ((searchParams.get('view') || 'indices') === 'indices' ? "1M" : "1D"));
    const [searchTerm, setSearchTerm] = useState(searchParams.get('q') || "");
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);

    const [stocks, setStocks] = useState<any[]>([]);
    const [indices, setIndices] = useState<any[]>([]);
    const [selectedAsset, setSelectedAsset] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [candles, setCandles] = useState<any[]>([]);
    const [dayRange, setDayRange] = useState<{ high: number | null; low: number | null }>({ high: null, low: null });
    const [chartLoading, setChartLoading] = useState(false);
    const ct = useChartTheme();

    const fetchHistory = useCallback(async (symbol: string, tf: string, asset: any) => {
        setChartLoading(true);
        try {
            const res = await fetch(`/api/psx-history?symbol=${symbol}&timeframe=${tf}`);
            const json = await res.json();

            // Session (day) high/low reported by the data provider (indices via PSX feed)
            setDayRange({
                high: typeof json.dayHigh === 'number' ? json.dayHigh : null,
                low: typeof json.dayLow === 'number' ? json.dayLow : null,
            });

            if (json.success && json.data) {
                let history = [...json.data];

                // Inject Live Candle from Real-time Scraped Data
                if (asset && asset.currentPrice) {
                    const now = new Date();
                    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                    const liveTime = Math.floor(now.getTime() / 1000);

                    // Construct a candle from real-time data
                    let currentPrice = parseFloat(asset.currentPrice);
                    let change = parseFloat(asset.change || 0);

                    if (!isNaN(currentPrice)) {
                        const lastIndex = history.length - 1;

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

                        let liveCandle: any = {
                            time: tf === '1H' ? liveTime : todayStr,
                            open: asset.open ? (parseFloat(asset.open) * (currentPrice / parseFloat(asset.currentPrice))) : (currentPrice - change),
                            high: asset.high ? (parseFloat(asset.high) * (currentPrice / parseFloat(asset.currentPrice))) : Math.max(currentPrice, (currentPrice - change)),
                            low: asset.low ? (parseFloat(asset.low) * (currentPrice / parseFloat(asset.currentPrice))) : Math.min(currentPrice, (currentPrice - change)),
                            close: currentPrice,
                            volume: parseInt((asset.volume || '0').replace(/[^0-9]/g, '')) || 0
                        };

                        if (lastIndex >= 0) {
                            const lastTime = history[lastIndex].time;

                            // Expansion: For 1H view, create a series of bars for today
                            if (tf === '1H') {
                                // Deduplicate: remove any daily bar for today from history before expansion
                                if (lastTime === todayStr || (typeof lastTime === 'number' && lastTime === Math.floor(new Date(todayStr).getTime() / 1000))) {
                                    history.splice(lastIndex, 1);
                                }

                                const todayHours = [];
                                const startHour = 9; // PSX Start
                                const currentHour = now.getHours();
                                const marketCloseHour = 16;

                                for (let h = startHour; h <= Math.min(currentHour, marketCloseHour); h++) {
                                    const hTime = new Date(now);
                                    hTime.setHours(h, 0, 0, 0);
                                    const hTimeSec = Math.floor(hTime.getTime() / 1000);

                                    // Progressively approach currentPrice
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

                                if (todayHours.length > 0) {
                                    history.push(...todayHours);
                                }
                            } else {
                                // Standard Injection logic
                                if (lastTime === liveCandle.time) {
                                    history[lastIndex] = { ...history[lastIndex], ...liveCandle };
                                } else if ((typeof lastTime === 'string' && todayStr > lastTime) ||
                                    (typeof lastTime === 'number' && liveTime > lastTime)) {
                                    history.push(liveCandle);
                                }
                            }
                        } else {
                            // If no history, show at least the live candle
                            history = [liveCandle];
                        }
                    }
                }
                setCandles(history);
            } else {
                // If history fails, still try to show a live candle
                const currentPrice = parseFloat(asset?.currentPrice);
                if (asset && !isNaN(currentPrice)) {
                    const now = new Date();
                    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                    const change = parseFloat(asset.change || 0);
                    setCandles([{
                        time: tf === '1H' ? Math.floor(now.getTime() / 1000) : todayStr,
                        open: asset.open ? parseFloat(asset.open) : (currentPrice - change),
                        high: asset.high ? parseFloat(asset.high) : Math.max(currentPrice, (currentPrice - change)),
                        low: asset.low ? parseFloat(asset.low) : Math.min(currentPrice, (currentPrice - change)),
                        close: currentPrice,
                        volume: 0
                    }]);
                } else {
                    setCandles([]);
                }
                console.error('History fetch failed:', json.error);
            }
        } catch (err) {
            console.error('History fetch error:', err);
        } finally {
            setChartLoading(false);
        }
    }, []);

    useEffect(() => {
        async function load() {
            try {
                const res = await fetch('/api/psx-stocks');
                const json = await res.json();
                const stockData = json?.data || [];
                const indexData = (json?.indices || []).map((idx: any) => ({
                    ...idx,
                    symbol: idx.name,
                    currentPrice: idx.value
                }));

                setStocks(stockData);
                setIndices(indexData);

                // Determine which asset to select
                const currentList = (searchParams.get('view') || viewMode) === 'indices' ? indexData : stockData;
                const symbolToFind = selectedSymbol || searchParams.get('symbol');

                let initial = null;
                if (symbolToFind) {
                    initial = currentList.find((s: any) => s.symbol.toLowerCase() === symbolToFind.toLowerCase());
                }

                if (!initial && currentList.length > 0) {
                    initial = currentList[0];
                }

                if (initial) {
                    setSelectedAsset(initial);
                }
            } catch (err) {
                console.error(err);
            } finally {
                setLoading(false);
            }
        }
        load();
    }, []);

    // Sync state to URL with debounce for search
    useEffect(() => {
        if (loading) return;

        const timer = setTimeout(() => {
            const params = new URLSearchParams();
            if (viewMode) params.set('view', viewMode);
            if (selectedAsset?.symbol) params.set('symbol', selectedAsset.symbol);
            if (timeframe) params.set('tf', timeframe);
            if (searchTerm) params.set('q', searchTerm);

            const queryString = params.toString();
            const currentQuery = searchParams.toString();

            if (queryString !== currentQuery) {
                router.replace(`/stocks/terminal?${queryString}`, { scroll: false });
            }
        }, 300); // 300ms debounce

        return () => clearTimeout(timer);
    }, [viewMode, selectedAsset, timeframe, searchTerm, loading, router, searchParams]);

    useEffect(() => {
        if (selectedAsset?.symbol) {
            fetchHistory(selectedAsset.symbol, timeframe, selectedAsset);
        }
    }, [selectedAsset?.symbol, timeframe, fetchHistory, selectedAsset]);

    const displayList = viewMode === 'stocks' ? stocks : indices;
    const filteredAssets = displayList.filter(s =>
        (s.symbol || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (s.name || '').toLowerCase().includes(searchTerm.toLowerCase())
    );

    // ── Sector aggregation: performance per sector for the Sector Watch tab ──
    const parseVol = (v: any) => { const n = parseInt(String(v ?? '').replace(/[^0-9]/g, ''), 10); return isNaN(n) ? 0 : n; };
    const fmtVol = (n: number) => n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : n.toLocaleString();
    const sectorAgg = useMemo(() => {
        const map = new Map<string, any[]>();
        stocks.forEach((s) => {
            if (!s?.symbol) return;
            const key = s.sector || 'Other';
            if (!map.has(key)) map.set(key, []);
            map.get(key)!.push(s);
        });
        const out: any[] = [];
        map.forEach((list, sector) => {
            let w = 0, ws = 0, adv = 0, dec = 0, unch = 0, vol = 0;
            list.forEach((s) => {
                const vv = parseVol(s.volume) || 1;
                ws += (s.changePercent || 0) * vv; w += vv; vol += parseVol(s.volume);
                if ((s.changePercent || 0) > 0) adv++; else if ((s.changePercent || 0) < 0) dec++; else unch++;
            });
            out.push({
                sector, count: list.length, avgChange: w > 0 ? ws / w : 0,
                advancers: adv, decliners: dec, unchanged: unch, totalVolume: vol,
                stocks: [...list].sort((a, b) => (b.changePercent || 0) - (a.changePercent || 0)),
            });
        });
        return out.sort((a, b) => b.totalVolume - a.totalVolume);
    }, [stocks]);

    const filteredSectors = sectorAgg.filter(x => !searchTerm || x.sector.toLowerCase().includes(searchTerm.toLowerCase()));
    const activeSector = sectorAgg.find(x => x.sector === selectedSector) || sectorAgg[0] || null;

    // Support / resistance (pivot points) for the selected asset.
    // Stocks use session high/low; indices use the fetched day high/low.
    const srHigh = viewMode === 'indices' ? dayRange.high : selectedAsset?.high;
    const srLow = viewMode === 'indices' ? dayRange.low : selectedAsset?.low;
    const srClose = selectedAsset?.currentPrice != null ? Number(selectedAsset.currentPrice) : undefined;
    const srLevels = selectedAsset ? computePivotLevels(srHigh, srLow, srClose) : null;
    const srNext = (srLevels && typeof srClose === 'number')
        ? nextLevels(srClose, srLevels)
        : { nextResistance: null as number | null, nextSupport: null as number | null };
    const isIndex = viewMode === 'indices';
    const srPriceLines = [
        ...(srNext.nextResistance != null ? [{ price: srNext.nextResistance, color: ct.down, title: 'Resistance' }] : []),
        ...(srNext.nextSupport != null ? [{ price: srNext.nextSupport, color: ct.up, title: 'Support' }] : []),
    ];
    const tooFewCandles = !chartLoading && candles.length < MIN_CANDLES;
    const chartTitle = selectedAsset ? `${selectedAsset.symbol} price` : 'Price chart';


    if (loading) return <TerminalLoading />;

    const viewTabs = [
        { id: 'stocks' as const, label: 'Stocks', onClick: () => { setViewMode('stocks'); setSelectedAsset(stocks[0] || null); } },
        { id: 'sectors' as const, label: 'Sectors', onClick: () => { setViewMode('sectors'); setSelectedSector((prev) => prev || sectorAgg[0]?.sector || null); } },
        { id: 'indices' as const, label: 'Indices', onClick: () => { setViewMode('indices'); setSelectedAsset(indices[0] || null); } },
    ];

    return (
        <div className="min-h-screen lg:h-screen text-fg flex flex-col lg:overflow-hidden">
            <PageHeader
                title="Trade analytics"
                icon={<BarChart3 />}
                subtitle="Charts and pivot levels for PSX stocks, sectors and indices"
                actions={
                    <>
                        <button
                            type="button"
                            onClick={() => router.push('/stocks')}
                            aria-label="Back to PSX stocks"
                            className="btn btn-ghost w-11 h-11 px-0 hidden sm:inline-flex"
                        >
                            <ArrowLeft className="w-5 h-5" aria-hidden />
                        </button>
                        <button
                            type="button"
                            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                            aria-label={isSidebarOpen ? 'Close list' : 'Open list'}
                            aria-expanded={isSidebarOpen}
                            aria-controls="terminal-list"
                            className="btn btn-secondary w-11 h-11 px-0 lg:hidden"
                        >
                            {isSidebarOpen ? <X className="w-5 h-5" aria-hidden /> : <PanelLeft className="w-5 h-5" aria-hidden />}
                        </button>
                    </>
                }
            />

            <div className="flex-1 flex lg:overflow-hidden relative h-full">
                {/* Mobile Drawer Backdrop Scrim */}
                {isSidebarOpen && (
                    <div
                        onClick={() => setIsSidebarOpen(false)}
                        className="lg:hidden fixed inset-0 bg-black/60 backdrop-blur-sm z-40"
                    />
                )}

                {/* Lateral Navigation Pane - Mobile Drawer & Desktop Sidebar */}
                <aside
                    id="terminal-list"
                    data-testid="equity-watch-list"
                    className={`card rounded-none sm:rounded-none border-y-0 border-l-0 dark:bg-zinc-950 lg:dark:bg-zinc-900/40 fixed lg:relative inset-y-0 left-0 w-[min(380px,calc(100vw-1rem))] h-full flex flex-col shrink-0 overflow-hidden transform transition-transform duration-300 ease-in-out z-50 lg:translate-x-0 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
                    {/* The drawer is fixed from y=0, so on phones its first row lands
                        under the floating nav button (and the status bar cutout in the
                        native shell). Clear both before the view selector. */}
                    <div className="px-4 sm:px-6 pb-4 sm:pb-5 pt-[calc(4rem_+_var(--sa-top))] lg:pt-6 border-b border-zinc-200 dark:border-white/5 space-y-4">
                        <div className="segmented w-full" role="tablist" aria-label="What to browse">
                            {viewTabs.map(t => (
                                <button key={t.id} type="button" role="tab" aria-selected={viewMode === t.id} onClick={t.onClick} className="flex-1">
                                    {t.label}
                                </button>
                            ))}
                        </div>

                        <div className="relative">
                            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-subtle pointer-events-none" aria-hidden />
                            <input
                                type="text"
                                aria-label={`Filter ${viewMode === 'stocks' ? 'stocks' : viewMode === 'sectors' ? 'sectors' : 'indices'}`}
                                placeholder={`Filter ${viewMode === 'stocks' ? 'stocks' : viewMode === 'sectors' ? 'sectors' : 'indices'}…`}
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="field pl-10"
                            />
                        </div>
                    </div>

                    <div className="flex-1 overflow-y-auto min-h-0 custom-scrollbar p-2 pb-12">
                        {viewMode === 'sectors' ? (
                            filteredSectors.map((sec) => {
                                const active = activeSector?.sector === sec.sector;
                                const total = Math.max(1, sec.advancers + sec.decliners + sec.unchanged);
                                return (
                                    <button
                                        key={sec.sector}
                                        type="button"
                                        aria-current={active ? 'true' : undefined}
                                        onClick={() => { setSelectedSector(sec.sector); if (window.innerWidth < 1024) setIsSidebarOpen(false); }}
                                        className={`w-full text-left p-3 sm:p-4 rounded-xl transition-colors mb-1 border ${active ? 'bg-accent/10 border-accent/30' : 'hover:bg-zinc-50 dark:hover:bg-white/5 border-transparent'}`}
                                    >
                                        <div className="flex items-center justify-between gap-2 mb-2">
                                            <p className={`text-sm font-semibold truncate ${active ? 'text-accent' : 'text-fg'}`}>{sec.sector}</p>
                                            <ChangeBadge value={sec.avgChange} className="text-xs shrink-0" />
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className="num text-xs text-up">▲{sec.advancers}</span>
                                            <span className="num text-xs text-down">▼{sec.decliners}</span>
                                            <div className="flex-1 h-1.5 rounded-full overflow-hidden flex bg-zinc-200 dark:bg-white/10" aria-hidden>
                                                <div className="h-full bg-up" style={{ width: `${(sec.advancers / total) * 100}%` }} />
                                                <div className="h-full bg-flat/40" style={{ width: `${(sec.unchanged / total) * 100}%` }} />
                                                <div className="h-full bg-down" style={{ width: `${(sec.decliners / total) * 100}%` }} />
                                            </div>
                                            <span className="num text-xs text-fg-muted shrink-0">{sec.count}</span>
                                        </div>
                                    </button>
                                );
                            })
                        ) : (
                            filteredAssets.map((s) => {
                                const active = selectedAsset?.symbol === s.symbol;
                                return (
                                    <button
                                        key={s.symbol}
                                        type="button"
                                        aria-current={active ? 'true' : undefined}
                                        data-testid={`stock-card-${s.symbol}`}
                                        onClick={() => { setSelectedAsset(s); if (window.innerWidth < 1024) setIsSidebarOpen(false); }}
                                        className={`w-full flex items-center justify-between gap-3 p-3 rounded-xl transition-colors mb-1 border ${active ? 'bg-accent/10 border-accent/30' : 'hover:bg-zinc-50 dark:hover:bg-white/5 border-transparent'}`}
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xs font-semibold shrink-0 ${active ? 'bg-accent text-white' : 'bg-zinc-100 dark:bg-white/5 text-fg-muted'}`} aria-hidden>
                                                {s.symbol.substring(0, 2)}
                                            </div>
                                            <div className="text-left min-w-0">
                                                <p className={`text-sm font-semibold ${active ? 'text-accent' : 'text-fg'}`}>{s.symbol}</p>
                                                <p className="text-xs text-fg-muted truncate max-w-[160px]">{s.name || s.symbol}</p>
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <p className="num text-sm font-semibold text-fg">{s.currentPrice?.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                                            <ChangeBadge value={s.changePercent} className="text-xs" />
                                        </div>
                                    </button>
                                );
                            })
                        )}
                    </div>
                </aside>

                {/* Main Visualization Center */}
                <main className="flex-1 min-w-0 flex flex-col lg:overflow-hidden relative">
                    <div className="py-4 gap-4 border-b border-zinc-200 dark:border-white/5 flex flex-wrap items-center justify-between px-4 sm:px-8 shrink-0">
                        {viewMode === 'sectors' && activeSector && (
                            <div className="flex flex-wrap items-end gap-x-8 gap-y-3 min-w-0">
                                <div className="min-w-0">
                                    <h2 className="section-title text-fg truncate">{activeSector.sector}</h2>
                                    <p className="text-xs text-fg-muted mt-0.5">Sector · <span className="num">{activeSector.count}</span> stocks · <span className="num">{fmtVol(activeSector.totalVolume)}</span> volume</p>
                                </div>
                                <div>
                                    <p className="eyebrow mb-1">Avg change</p>
                                    <ChangeBadge value={activeSector.avgChange} className="text-lg" />
                                </div>
                            </div>
                        )}
                        {viewMode !== 'sectors' && selectedAsset && (
                            <div className="flex flex-wrap items-end gap-x-8 gap-y-3 min-w-0">
                                <div className="min-w-0">
                                    <h2 className="section-title text-fg truncate">{selectedAsset.symbol}</h2>
                                    <p className="text-xs text-fg-muted mt-0.5 truncate max-w-[260px] sm:max-w-none">
                                        {isIndex ? 'Index' : 'Stock'}{selectedAsset.name && selectedAsset.name !== selectedAsset.symbol ? ` · ${selectedAsset.name}` : ''}{selectedAsset.sector ? ` · ${selectedAsset.sector}` : ''}
                                    </p>
                                </div>
                                <div>
                                    <p className="eyebrow mb-1">{isIndex ? 'Level' : 'Price'}</p>
                                    <p className="text-xl sm:text-2xl font-bold leading-none text-fg"><Price value={selectedAsset.currentPrice} rs={!isIndex} /></p>
                                </div>
                                <div>
                                    <p className="eyebrow mb-1">Today</p>
                                    <div className="flex items-center gap-2">
                                        <ChangeBadge value={selectedAsset.change} suffix="" showArrow={false} className="text-sm" />
                                        <ChangeBadge value={selectedAsset.changePercent} variant="pill" />
                                    </div>
                                </div>
                                {viewMode === 'stocks' && selectedAsset.volume && (
                                    <div className="hidden lg:block">
                                        <p className="eyebrow mb-1">Volume</p>
                                        <p className="num text-sm font-semibold text-fg">{selectedAsset.volume}</p>
                                    </div>
                                )}
                                {isIndex && (dayRange.high != null || dayRange.low != null) && (
                                    <div className="hidden lg:block">
                                        <p className="eyebrow mb-1">Day high / low</p>
                                        <p className="text-sm font-semibold text-fg">
                                            <Price value={dayRange.high} rs={false} /> <span className="text-fg-subtle">/</span> <Price value={dayRange.low} rs={false} />
                                        </p>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Details + Full Report */}
                        {selectedAsset && viewMode === 'stocks' && (
                            <div className="flex items-center gap-2 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => router.push(`/stocks/${encodeURIComponent(selectedAsset.symbol)}`)}
                                    className="btn btn-secondary btn-sm min-h-11"
                                    title="Open full stock details"
                                >
                                    <LineChart className="w-4 h-4" aria-hidden />
                                    Details
                                </button>
                                <button
                                    type="button"
                                    onClick={() => router.push(`/stocks/report/${selectedAsset.symbol}?exchange=PSX&from=terminal`)}
                                    className="btn btn-primary btn-sm min-h-11"
                                >
                                    <ClipboardList className="w-4 h-4" aria-hidden />
                                    Full report
                                </button>
                            </div>
                        )}
                    </div>

                    <div className="flex-1 p-4 lg:p-6 relative min-h-[420px] lg:min-h-0">
                        {viewMode === 'sectors' ? (
                            <div className="absolute inset-0 p-4 lg:p-6 overflow-y-auto custom-scrollbar">
                                {activeSector ? (
                                    <div className="space-y-4">
                                        {/* Breadth: one stacked up / flat / down bar */}
                                        <div className="card p-4">
                                            <div className="flex items-center justify-between gap-3 mb-2 text-xs">
                                                <span className="eyebrow">Breadth</span>
                                                <span className="text-fg-muted">Volume <span className="num font-semibold text-fg">{fmtVol(activeSector.totalVolume)}</span></span>
                                            </div>
                                            {(() => {
                                                const total = Math.max(1, activeSector.advancers + activeSector.unchanged + activeSector.decliners);
                                                return (
                                                    <div className="h-2.5 rounded-full overflow-hidden flex bg-zinc-200 dark:bg-white/10" role="img" aria-label={`${activeSector.advancers} up, ${activeSector.unchanged} unchanged, ${activeSector.decliners} down`}>
                                                        <div className="h-full bg-up" style={{ width: `${(activeSector.advancers / total) * 100}%` }} />
                                                        <div className="h-full bg-flat/40" style={{ width: `${(activeSector.unchanged / total) * 100}%` }} />
                                                        <div className="h-full bg-down" style={{ width: `${(activeSector.decliners / total) * 100}%` }} />
                                                    </div>
                                                );
                                            })()}
                                            <div className="flex items-center justify-between mt-2 text-xs">
                                                <span className="text-up font-semibold"><span className="num">{activeSector.advancers}</span> up</span>
                                                <span className="text-flat"><span className="num">{activeSector.unchanged}</span> unchanged</span>
                                                <span className="text-down font-semibold"><span className="num">{activeSector.decliners}</span> down</span>
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between">
                                            <p className="eyebrow">Stocks in sector · <span className="num">{activeSector.count}</span></p>
                                            <p className="text-xs text-fg-muted">Tap a stock to open its chart</p>
                                        </div>

                                        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2 sm:gap-3 pb-4">
                                            {activeSector.stocks.map((s: any) => (
                                                <button
                                                    key={s.symbol}
                                                    type="button"
                                                    onClick={() => { setViewMode('stocks'); setSelectedAsset(s); }}
                                                    className="card text-left p-3 hover:border-accent/40 transition-colors"
                                                >
                                                    <div className="flex items-center justify-between gap-1 mb-1">
                                                        <span className="text-sm font-semibold text-fg truncate">{s.symbol}</span>
                                                        <ChangeBadge value={s.changePercent || 0} className="text-xs shrink-0" />
                                                    </div>
                                                    <p className="text-xs text-fg-muted truncate mb-1">{s.name || s.symbol}</p>
                                                    <p className="text-sm font-semibold text-fg"><Price value={s.currentPrice || 0} /></p>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="card-empty h-full flex items-center justify-center p-6">
                                        <p className="text-sm text-fg-muted">Select a sector</p>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="absolute inset-0 p-4 lg:p-6 flex flex-col">
                                <div className="card flex-1 overflow-hidden relative min-h-[300px]">
                                    <div className="h-full w-full relative p-3 sm:p-5">
                                        {chartLoading && (
                                            <div className="absolute inset-0 z-20 bg-white/60 dark:bg-black/50 backdrop-blur-sm flex items-center justify-center" role="status" aria-live="polite">
                                                <div className="flex flex-col items-center gap-3">
                                                    <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" aria-hidden />
                                                    <p className="text-sm text-fg-muted">Loading price history…</p>
                                                </div>
                                            </div>
                                        )}
                                        {tooFewCandles ? (
                                            <div className="card-empty h-full flex flex-col items-center justify-center gap-4 p-6 text-center">
                                                <div>
                                                    <p className="section-title text-fg">{candles.length <= 1 ? 'No price history yet' : 'Not enough data for this range'}</p>
                                                    <p className="page-subtitle mt-1">
                                                        {timeframe === TIMEFRAMES[TIMEFRAMES.length - 1]
                                                            ? (candles.length <= 1
                                                                ? `The data source has no price history for this ${isIndex ? 'index' : 'stock'} right now. Today's level is shown above.`
                                                                : `Only ${candles.length} candle${candles.length === 1 ? '' : 's'} available for ${selectedAsset?.symbol ?? 'this selection'} at ${timeframe}.`)
                                                            : <>{candles.length === 0 ? 'No price history came back' : `Only ${candles.length} candle${candles.length === 1 ? '' : 's'} available`} for {selectedAsset?.symbol ?? 'this selection'} at {timeframe}. Try a longer range.</>}
                                                    </p>
                                                </div>
                                                <div className="segmented" role="group" aria-label="Candle size">
                                                    {TIMEFRAMES.map(tf => (
                                                        <button key={tf} type="button" aria-pressed={timeframe === tf} onClick={() => setTimeframe(tf)}>{tf}</button>
                                                    ))}
                                                </div>
                                                {isIndex && stocks.length > 0 && (
                                                    <button type="button" onClick={() => { setViewMode('stocks'); setSelectedAsset([...stocks].sort((a, b) => parseVol(b.volume) - parseVol(a.volume))[0] || null); }} className="btn btn-secondary btn-sm min-h-11 sm:min-h-9" title="Opens the most traded stock today">
                                                        Chart the most traded stock
                                                    </button>
                                                )}
                                            </div>
                                        ) : (
                                            <TradingChart
                                                title={chartTitle}
                                                data={candles}
                                                currentTimeframe={timeframe}
                                                onTimeframeChange={setTimeframe}
                                                currencySymbol={isIndex ? '' : 'Rs '}
                                                seamless={true}
                                                priceLines={srPriceLines}
                                            />
                                        )}
                                    </div>
                                </div>

                                {/* Support / Resistance (pivot levels from session high/low) */}
                                <div className="mt-4 lg:mt-6 shrink-0 pb-2">
                                    {srLevels ? (
                                        <>
                                            <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
                                                <p className="eyebrow">Support / resistance · pivot levels</p>
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-up/10 text-xs">
                                                        <span className="text-up font-semibold">Next support</span>
                                                        <Price value={srNext.nextSupport} rs={!isIndex} className="text-up font-semibold" />
                                                    </span>
                                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-down/10 text-xs">
                                                        <span className="text-down font-semibold">Next resistance</span>
                                                        <Price value={srNext.nextResistance} rs={!isIndex} className="text-down font-semibold" />
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="grid grid-cols-3 sm:grid-cols-7 gap-2 sm:gap-3">
                                                {[
                                                    { label: 'S3', val: srLevels.s3, tone: 'text-up' },
                                                    { label: 'S2', val: srLevels.s2, tone: 'text-up' },
                                                    { label: 'S1', val: srLevels.s1, tone: 'text-up' },
                                                    { label: 'Pivot', val: srLevels.pivot, tone: 'text-fg' },
                                                    { label: 'R1', val: srLevels.r1, tone: 'text-down' },
                                                    { label: 'R2', val: srLevels.r2, tone: 'text-down' },
                                                    { label: 'R3', val: srLevels.r3, tone: 'text-down' },
                                                ].map((lvl) => (
                                                    <div key={lvl.label} className={`card-inset px-2 py-2 sm:py-2.5 text-center ${lvl.label === 'Pivot' ? 'col-span-3 sm:col-span-1' : ''}`}>
                                                        <p className="eyebrow mb-0.5">{lvl.label}</p>
                                                        <p className={`num text-xs font-semibold truncate ${lvl.tone}`}>{lvl.val == null ? '—' : lvl.val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                                                    </div>
                                                ))}
                                            </div>
                                        </>
                                    ) : (
                                        <div className="card-inset px-4 py-4 text-center">
                                            <p className="text-sm text-fg-muted">Support and resistance appear once today&apos;s high and low are known.</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                </main>
            </div>

            <style jsx global>{`
                .custom-scrollbar::-webkit-scrollbar {
                    width: 4px;
                }
                .custom-scrollbar::-webkit-scrollbar-track {
                    background: transparent;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb {
                    background: rgba(0, 0, 0, 0.1);
                    border-radius: 10px;
                }
                .dark .custom-scrollbar::-webkit-scrollbar-thumb {
                    background: rgba(255, 255, 255, 0.05);
                }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover {
                    background: rgba(0, 0, 0, 0.2);
                }
                .dark .custom-scrollbar::-webkit-scrollbar-thumb:hover {
                    background: rgba(255, 255, 255, 0.1);
                }
            `}</style>
        </div>
    );
}
