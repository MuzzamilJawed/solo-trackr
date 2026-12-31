"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
    AreaChart,
    Area,
    XAxis,
    YAxis,
    Tooltip,
    ResponsiveContainer,
    CartesianGrid,
} from "recharts";
import { useChartTheme } from "../lib/chartTheme";
import SectionHeader from "./SectionHeader";
import ChangeBadge from "./ChangeBadge";
import { useSettings } from "../context/SettingsContext";
import { useCurrency } from "../context/CurrencyContext";
import { fetchOilPrices } from "../lib/api";

const TradingChart = dynamic(() => import("./TradingChart"), { ssr: false });
import { LOADING_CAPTION } from "../lib/caption";
import LoadErrorBanner from "./LoadErrorBanner";

const COMPARE_METRICS: { key: 'changePercent' | 'weekly' | 'monthly' | 'yearly'; label: string }[] = [
    { key: 'changePercent', label: '24h' },
    { key: 'weekly', label: '7D' },
    { key: 'monthly', label: '30D' },
    { key: 'yearly', label: '52W' },
];

type Candle = { time: string | number; open: number; high: number; low: number; close: number; volume?: number };

// Real USD futures candles from /api/market-history for one contract/timeframe.
function useOilHistory(key: string, timeframe: string) {
    // Tagged with the request it answers, so a stale result reads as "loading"
    // for the new key/timeframe without setting state inside the effect.
    const [state, setState] = useState<{ req: string; data: Candle[]; status: "ok" | "unavailable" }>({ req: "", data: [], status: "unavailable" });
    const req = `${key}|${timeframe}`;

    useEffect(() => {
        if (!key) return;
        let cancelled = false;
        fetch(`/api/market-history?oil=${encodeURIComponent(key)}&timeframe=${timeframe}`)
            .then((r) => r.json())
            .then((json) => {
                if (cancelled) return;
                const ok = json?.success && Array.isArray(json.data) && json.data.length;
                setState({ req, data: ok ? json.data : [], status: ok ? "ok" : "unavailable" });
            })
            .catch(() => { if (!cancelled) setState({ req, data: [], status: "unavailable" }); });
        return () => { cancelled = true; };
    }, [key, timeframe, req]);

    return state.req === req ? state : { ...state, data: [], status: "loading" as const };
}

// Interactive candlestick + momentum trend + head-to-head matrix for energy
// contracts. Moved off the main Energy Markets screen into its own route.
export default function OilGraphAnalysis() {
    const { settings } = useSettings();
    const { sym, conv } = useCurrency();
    const { currency: tableCurrency } = useCurrency();
    const router = useRouter();
    const ct = useChartTheme();

    const [allEnergy, setAllEnergy] = useState<any[]>([]);
    const [selected, setSelected] = useState("crudeOil");
    const [candleTimeframe, setCandleTimeframe] = useState("1D"); // 1H | 1D | 1W | 1M
    const [trendTimeframe, setTrendTimeframe] = useState("Daily"); // Daily | Weekly | Monthly | Yearly
    const [compareMetric, setCompareMetric] = useState<'changePercent' | 'weekly' | 'monthly' | 'yearly'>('changePercent');
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);

    const loadPrices = useCallback(async (isManual = true) => {
        try {
            if (isManual) setLoading(true);
            const data = await fetchOilPrices();
            if (!data) {
                setLoadError(true);
                return;
            }
            setLoadError(false);
            const list: any[] = data.allEnergy || [];
            setAllEnergy(list);
            // Default to the first available contract if the current one is gone.
            if (list.length && !list.some((i) => i.key === selected)) {
                setSelected(list[0].key);
            }
        } catch (err) {
            console.error("Failed to fetch energy data:", err);
            setLoadError(true);
        } finally {
            if (isManual) setLoading(false);
        }
    }, [selected]);

    useEffect(() => {
        loadPrices(true);
    }, []);

    useEffect(() => {
        if (!settings.refreshInterval || settings.refreshInterval <= 0) return;
        const interval = setInterval(() => loadPrices(false), settings.refreshInterval * 1000);
        return () => clearInterval(interval);
    }, [settings.refreshInterval, loadPrices]);

    const selectedItem = useMemo(
        () => allEnergy.find((i) => i.key === selected) || allEnergy[0],
        [allEnergy, selected]
    );
    const activeName = selectedItem?.name || "Markets";

    // USD -> display currency, using the same factor as the live price.
    const scale = useMemo(() => {
        if (!selectedItem?.price) return 0;
        return (conv(selectedItem.price, selectedItem.pkrPrice) ?? 0) / selectedItem.price;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedItem, tableCurrency, conv]);

    // ── Real candlestick series (OHLC) for the selected contract ─────────────────
    const candleHistory = useOilHistory(selected, candleTimeframe);
    const candles = useMemo(() => {
        if (!scale) return [];
        const s = (n: number) => parseFloat((n * scale).toFixed(4));
        return candleHistory.data.map((c) => ({ ...c, open: s(c.open), high: s(c.high), low: s(c.low), close: s(c.close) }));
    }, [candleHistory.data, scale]);

    // ── Momentum trend (area): closes of the matching real candle series ─────────
    const TREND_SOURCE: Record<string, { tf: string; points: number }> = {
        Daily: { tf: "1H", points: 24 },
        Weekly: { tf: "1D", points: 7 },
        Monthly: { tf: "1D", points: 30 },
        Yearly: { tf: "1W", points: 52 },
    };
    const trendSrc = TREND_SOURCE[trendTimeframe];
    const trendHistory = useOilHistory(selected, trendSrc.tf);
    const trendData = useMemo(() => {
        if (!scale) return [];
        const coarse = (selectedItem?.price ?? 0) * scale >= 1000;
        return trendHistory.data.slice(-trendSrc.points).filter((c) => Number.isFinite(c.close) && c.close > 0).map((c) => {
            const label = typeof c.time === "number"
                ? new Date(c.time * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                : new Date(c.time + "T00:00:00").toLocaleDateString([], { month: "short", day: "numeric" });
            const price = c.close * scale;
            return { name: label, price: coarse ? Math.round(price) : parseFloat(price.toFixed(2)) };
        });
    }, [trendHistory.data, trendSrc.points, scale, selectedItem]);

    // Y axis: tight padded domain + 4 evenly spaced ticks whose labels carry
    // enough decimals to stay distinct (a narrow 21.8k–22.4k range used to
    // print "Rs.22k" three times).
    const trendAxis = useMemo(() => {
        const prices = trendData.map((d) => d.price);
        if (prices.length < 2) return null;
        const lo = Math.min(...prices);
        const hi = Math.max(...prices);
        const pad = hi > lo ? (hi - lo) * 0.1 : Math.max(Math.abs(hi) * 0.01, 0.01);
        const min = lo - pad;
        const max = hi + pad;
        const count = 4;
        const step = (max - min) / (count - 1);
        const ticks = Array.from({ length: count }, (_, i) => min + step * i);
        const big = Math.max(Math.abs(min), Math.abs(max));
        const unit = big >= 1e6 ? 1e6 : big >= 1e4 ? 1e3 : 1;
        const suffix = unit === 1e6 ? "M" : unit === 1e3 ? "k" : "";
        const decimals = Math.min(3, Math.max(0, Math.ceil(-Math.log10(step / unit))));
        const format = (v: number) => `${sym}${(v / unit).toFixed(decimals)}${suffix}`;
        return { domain: [min, max] as [number, number], ticks, format };
    }, [trendData, sym]);

    // ── Cross-market comparison ranked by the selected timeframe ─────────────────
    const comparison = useMemo(() => {
        const rows = allEnergy
            .map((i) => ({ key: i.key, name: i.name, value: Number(i[compareMetric] ?? 0) }))
            .sort((a, b) => b.value - a.value);
        const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
        return { rows, maxAbs };
    }, [allEnergy, compareMetric]);

    const compactMoney = (v: number) => {
        const a = Math.abs(v);
        if (a >= 1e6) return `${sym}${(v / 1e6).toFixed(1)}M`;
        if (a >= 1e3) return `${sym}${(v / 1e3).toFixed(a >= 1e4 ? 0 : 1)}k`;
        return `${sym}${v.toFixed(a < 10 ? 2 : 0)}`;
    };

    if (loading && allEnergy.length === 0) {
        return (
            <div className="flex items-center justify-center py-32" aria-busy="true">
                <div className="flex flex-col items-center gap-4">
                    <div className="w-10 h-10 border-4 border-accent border-t-transparent rounded-full animate-spin"></div>
                    <p className="page-subtitle">{LOADING_CAPTION}</p>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6 sm:space-y-8">
            {loadError && <LoadErrorBanner hasData={allEnergy.length > 0} what="energy prices" onRetry={() => loadPrices(true)} />}
            {/* Contract picker: one tap per contract (there are only a handful),
                with its live price and day move so the row doubles as a summary. */}
            <div className="-mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto no-scrollbar">
                <div className="flex gap-2 sm:gap-3 min-w-max sm:min-w-0 sm:grid sm:grid-cols-[repeat(auto-fit,minmax(160px,1fr))]" role="group" aria-label="Contract">
                    {allEnergy.map((item) => {
                        const active = item.key === (selectedItem?.key ?? selected);
                        const price = conv(item.price, item.pkrPrice);
                        return (
                            <button
                                key={item.key}
                                type="button"
                                onClick={() => setSelected(item.key)}
                                aria-pressed={active}
                                className={`card min-h-11 px-3.5 py-3 sm:px-4 text-left min-w-[150px] transition-colors ${active ? 'border-accent ring-1 ring-accent' : 'hover:border-accent/40'}`}
                            >
                                <p className={`text-sm font-semibold truncate ${active ? 'text-accent' : 'text-fg'}`}>{item.name}</p>
                                <div className="mt-1 flex items-baseline justify-between gap-2">
                                    <span className="num text-sm text-fg-2 whitespace-nowrap">{price != null ? `${sym}${price.toLocaleString(undefined, price >= 1000 ? { maximumFractionDigits: 0 } : { maximumFractionDigits: 2, minimumFractionDigits: 2 })}` : '—'}</span>
                                    <ChangeBadge value={typeof item.changePercent === 'number' ? item.changePercent : null} className="text-xs" />
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Chart beside the ranking — the same chart + side panel layout as the other market screens */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8 items-start">
            {/* ── Interactive candlestick ── */}
            <section className="card p-3 sm:p-6 lg:col-span-2" aria-label="Price chart">
                <div className="h-[420px] sm:h-[560px] w-full">
                    {candleHistory.status === "unavailable" ? (
                        <div className="card-empty h-full flex flex-col items-center justify-center gap-2 text-center p-4">
                            <h2 className="section-title text-fg">Price chart</h2>
                            <p className="page-subtitle">Price history unavailable for {activeName}.</p>
                        </div>
                    ) : candles.length === 0 ? (
                        <div className="card-empty h-full flex flex-col items-center justify-center gap-3 text-center p-4" aria-busy="true">
                            <div className="w-8 h-8 border-4 border-accent border-t-transparent rounded-full animate-spin" aria-hidden></div>
                            <p className="page-subtitle">Loading {activeName} history…</p>
                        </div>
                    ) : (
                        <TradingChart
                            title={`${activeName} · ${tableCurrency}`}
                            data={candles}
                            currentTimeframe={candleTimeframe}
                            onTimeframeChange={setCandleTimeframe}
                            currencySymbol={sym}
                            seamless
                        />
                    )}
                </div>
            </section>

                {/* ── Performance comparison ── */}
                <section className="card p-4 sm:p-6 flex flex-col min-w-0">
                    <SectionHeader title="Performance comparison" subtitle="Every contract ranked by % change · tap one for details" />
                    <div className="segmented w-full mb-4" role="group" aria-label="Comparison period">
                        {COMPARE_METRICS.map((m) => (
                            <button key={m.key} onClick={() => setCompareMetric(m.key)} aria-pressed={compareMetric === m.key} className="flex-1">
                                {m.label}
                            </button>
                        ))}
                    </div>

                    <div className="space-y-1">
                        {comparison.rows.map((row) => {
                            const pos = row.value >= 0;
                            const widthPct = (Math.abs(row.value) / comparison.maxAbs) * 100;
                            return (
                                <button
                                    key={row.key}
                                    onClick={() => router.push(`/oil/${row.key}`)}
                                    className="w-full min-h-11 group flex items-center gap-2 sm:gap-4 text-left rounded-lg px-1 hover:bg-zinc-50 dark:hover:bg-white/[0.03]"
                                >
                                    <span className="w-24 sm:w-28 shrink-0 text-sm text-fg-2 group-hover:text-accent transition-colors truncate" title={row.name}>
                                        {row.name}
                                    </span>
                                    <div className="flex-1 flex items-center h-6 relative" aria-hidden>
                                        <div className="absolute left-1/2 top-0 bottom-0 w-px bg-zinc-200 dark:bg-white/10" />
                                        <div className="w-1/2 flex justify-end">
                                            {!pos && <div className="h-3 rounded-l bg-down" style={{ width: `${widthPct}%` }} />}
                                        </div>
                                        <div className="w-1/2 flex justify-start">
                                            {pos && <div className="h-3 rounded-r bg-up" style={{ width: `${widthPct}%` }} />}
                                        </div>
                                    </div>
                                    <ChangeBadge value={row.value} className="w-[72px] shrink-0 justify-end text-sm" />
                                </button>
                            );
                        })}
                        {comparison.rows.length === 0 && (
                            <p className="card-empty py-10 text-center page-subtitle">No comparison data available.</p>
                        )}
                    </div>
                </section>
            </div>

            {/* Closing-price trend, full width under the chart */}
            <div>
                {/* ── Price trend (area) ── */}
                <section className="card p-4 sm:p-6 flex flex-col min-w-0">
                    <SectionHeader title="Price trend" subtitle={`${activeName}, closing price in ${tableCurrency}`} />
                    <div className="segmented w-full mb-4" role="group" aria-label="Trend period">
                        {['Daily', 'Weekly', 'Monthly', 'Yearly'].map((tf) => (
                            <button key={tf} onClick={() => setTrendTimeframe(tf)} aria-pressed={trendTimeframe === tf} className="flex-1">
                                {tf}
                            </button>
                        ))}
                    </div>

                    <div className="h-[300px] sm:h-[360px] w-full min-w-0 overflow-hidden">
                        {trendHistory.status === "loading" ? (
                            <div className="h-full rounded-xl bg-zinc-100 dark:bg-white/5 animate-pulse" aria-busy="true" aria-label="Loading trend" />
                        ) : trendHistory.status === "unavailable" || trendData.length < 2 ? (
                            <div className="card-empty h-full flex items-center justify-center text-center p-4">
                                <p className="page-subtitle">Trend unavailable for {activeName}.</p>
                            </div>
                        ) : (
                            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                                <AreaChart data={trendData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                                    <defs>
                                        <linearGradient id="colorOilAnalysis" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor={ct.accent} stopOpacity={0.25} />
                                            <stop offset="95%" stopColor={ct.accent} stopOpacity={0} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid stroke={ct.grid} vertical={false} />
                                    {/* minTickGap keeps the labels readable at half width */}
                                    <XAxis dataKey="name" tick={ct.tick} tickLine={false} axisLine={false} minTickGap={24} />
                                    <YAxis
                                        tick={ct.tick}
                                        tickLine={false}
                                        axisLine={false}
                                        width={76}
                                        domain={trendAxis?.domain ?? ['dataMin', 'dataMax']}
                                        ticks={trendAxis?.ticks}
                                        tickCount={4}
                                        allowDataOverflow
                                        tickFormatter={(v) => (trendAxis ? trendAxis.format(Number(v)) : compactMoney(Number(v)))}
                                    />
                                    <Tooltip
                                        contentStyle={ct.tooltip}
                                        labelStyle={{ color: ct.axis, marginBottom: 4 }}
                                        formatter={(v: any) => [`${sym}${Number(v).toLocaleString()}`, 'Close']}
                                    />
                                    <Area type="monotone" dataKey="price" stroke={ct.accent} fillOpacity={1} fill="url(#colorOilAnalysis)" strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
                                </AreaChart>
                            </ResponsiveContainer>
                        )}
                    </div>
                </section>

            </div>
        </div>
    );
}
