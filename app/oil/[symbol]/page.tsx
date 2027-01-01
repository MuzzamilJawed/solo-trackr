"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { BarChart3, Target, DollarSign, CalendarDays, CalendarRange, Calendar } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import dynamic from 'next/dynamic';
const TradingChart = dynamic(() => import('../../components/TradingChart'), { ssr: false });
import { useSettings } from "../../context/SettingsContext";
import { useCurrency } from "../../context/CurrencyContext";
import CurrencyToggle from "../../components/CurrencyToggle";
import PageHeader from "../../components/PageHeader";
import SectionHeader from "../../components/SectionHeader";
import StatCard from "../../components/StatCard";
import ChangeBadge from "../../components/ChangeBadge";
import { computePivotLevels } from "../../lib/levels";
import { fetchOilPrices } from "../../lib/api";
import PriceAlertsCard from "../../components/PriceAlertsCard";
import { energySymbol } from "../../lib/priceAlerts";
import { LOADING_CAPTION } from "../../lib/caption";

export default function OilDetailPage() {
    const params = useParams();
    const router = useRouter();
    const symbol = params.symbol as string;
    const { settings } = useSettings();
    const { currency: tableCurrency, sym: priceSymbol, conv } = useCurrency();

    const [loading, setLoading] = useState(true);
    const [item, setItem] = useState<any>(null);
    const [loadError, setLoadError] = useState(false);
    const [rawCandles, setRawCandles] = useState<any[]>([]);
    const [historyState, setHistoryState] = useState<"loading" | "ok" | "unavailable">("loading");
    const [timeframe, setTimeframe] = useState("1D");

    const loadDetail = useCallback(async () => {
        setLoading(true);
        setLoadError(false);
        try {
            const data = await fetchOilPrices();
            if (!data) {
                setLoadError(true);
                return;
            }

            // Find the item in featured keys or allEnergy
            let found = data[symbol];
            if (!found && data.allEnergy) {
                found = data.allEnergy.find((i: any) => i.key === symbol);
            }
            setItem(found ?? null);
        } catch (err) {
            console.error("Failed to load oil detail:", err);
            setLoadError(true);
        } finally {
            setLoading(false);
        }
    }, [symbol]);

    useEffect(() => { loadDetail(); }, [loadDetail]);

    // Real futures history (USD). Scaled to the display currency below, so a
    // currency or timeframe switch never regenerates the data.
    useEffect(() => {
        let cancelled = false;
        setHistoryState("loading");
        fetch(`/api/market-history?oil=${encodeURIComponent(symbol)}&timeframe=${timeframe}`)
            .then(r => r.json())
            .then(json => {
                if (cancelled) return;
                if (json?.success && Array.isArray(json.data) && json.data.length) {
                    setRawCandles(json.data);
                    setHistoryState("ok");
                } else {
                    setRawCandles([]);
                    setHistoryState("unavailable");
                }
            })
            .catch(() => {
                if (cancelled) return;
                setRawCandles([]);
                setHistoryState("unavailable");
            });
        return () => { cancelled = true; };
    }, [symbol, timeframe]);

    // USD → display currency, using the same factor as the live price.
    const candles = useMemo(() => {
        if (!item?.price) return [];
        const scale = (conv(item.price, item.pkrPrice) ?? 0) / item.price;
        const s = (n: number) => parseFloat((n * scale).toFixed(4));
        return rawCandles.map(c => ({ ...c, open: s(c.open), high: s(c.high), low: s(c.low), close: s(c.close) }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rawCandles, item, tableCurrency]);

    // Classic floor pivots from the last COMPLETED candle (the newest one may
    // still be forming). Real levels from real history — hidden when there is
    // no history rather than guessed from the live price.
    const pivots = useMemo(() => {
        if (candles.length < 2) return null;
        const prev = candles[candles.length - 2];
        return computePivotLevels(prev.high, prev.low, prev.close);
    }, [candles]);

    // Whole units from 1,000 up (house style), 2 dp above 10, 4 dp for pennies.
    const formatPrice = (val: number) => {
        if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
        const d = val >= 1000 ? 0 : val < 10 ? 4 : 2;
        return val.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
    };
    const BACK = { href: "/oil", label: "Back to oil & energy" };

    if (loading) {
        return (
            <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))]">
                <PageHeader title="Oil & energy" back={BACK} />
                <main className="page-shell mx-auto p-4 sm:p-8 flex items-center justify-center min-h-[50vh]" aria-busy="true">
                    <div className="flex flex-col items-center gap-3">
                        <div className="w-10 h-10 border-4 border-accent border-t-transparent rounded-full animate-spin" aria-hidden></div>
                        <p className="text-sm text-fg-muted">{LOADING_CAPTION}</p>
                    </div>
                </main>
            </div>
        );
    }

    if (!item) {
        return (
            <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))]">
                <PageHeader title="Oil & energy" back={BACK} />
                <main className="page-shell mx-auto p-4 sm:p-8">
                <div className="card-empty p-8 sm:p-12 text-center max-w-lg mx-auto">
                    <h2 className="section-title text-fg mb-2">{loadError ? "Couldn't load prices" : "Not found"}</h2>
                    <p className="page-subtitle mb-6">
                        {loadError ? "Check your connection and try again." : "This isn't in the energy market feed."}
                    </p>
                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                        {loadError && (
                            <button onClick={loadDetail} className="btn btn-primary btn-lg">Retry</button>
                        )}
                        <button onClick={() => router.push('/oil')} className={`btn btn-lg ${loadError ? "btn-secondary" : "btn-primary"}`}>Back to oil & energy</button>
                    </div>
                </div>
                </main>
            </div>
        );
    }

    const currentPrice = conv(item.price, item.pkrPrice) ?? 0;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

    // Real multi-timeframe performance for this contract
    const perf = [
        { label: "24 hours", value: num(item.changePercent) },
        { label: "7 days", value: num(item.weekly) },
        { label: "30 days", value: num(item.monthly) },
        { label: "1 year", value: num(item.yearly) },
    ];
    // Tiles: whole units from 1,000 up (house style); tables keep full precision.
    const tile = (v: number) => v >= 1000 ? v.toLocaleString(undefined, { maximumFractionDigits: 0 }) : formatPrice(v);
    const priceAgo = (pct: number | null) =>
        pct == null || pct <= -100 ? "—" : `${priceSymbol}${tile(currentPrice / (1 + pct / 100))}`;
    const perfMaxAbs = Math.max(1, ...perf.map((p) => Math.abs(p.value ?? 0)));

    const periodName: Record<string, string> = { '1H': 'hour', '1D': 'day', '1W': 'week', '1M': 'month' };
    const levelRows = pivots ? [
        { label: "R2", value: pivots.r2, tone: "text-down" },
        { label: "R1", value: pivots.r1, tone: "text-down" },
        { label: "Pivot", value: pivots.pivot, tone: "text-fg" },
        { label: "S1", value: pivots.s1, tone: "text-up" },
        { label: "S2", value: pivots.s2, tone: "text-up" },
    ] : [];


    return (
        <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))]">
            <PageHeader
                title={item.name}
                subtitle={`Energy futures · ${tableCurrency}`}
                back={BACK}
                actions={<CurrencyToggle />}
            />

            <main className="page-shell mx-auto p-4 sm:p-8 space-y-6 sm:space-y-8">

                {/* KPI row */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    <StatCard label="Price" value={`${priceSymbol}${tile(currentPrice)}`} icon={<DollarSign />} change={num(item.changePercent) ?? undefined} />
                    {/* Price at the start of each window, backed out of the feed's own
                        % change, with that change as the badge — colour-coded like
                        every other move instead of a plain "+1.23%" number. */}
                    <StatCard label="7 days ago" value={priceAgo(perf[1].value)} icon={<CalendarDays />} change={perf[1].value ?? undefined} />
                    <StatCard label="30 days ago" value={priceAgo(perf[2].value)} icon={<CalendarRange />} change={perf[2].value ?? undefined} />
                    <StatCard label="1 year ago" value={priceAgo(perf[3].value)} icon={<Calendar />} change={perf[3].value ?? undefined} />
                </div>

                {/* Chart + side panel — the same detail layout as NASDAQ and crypto */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8 items-start">
                <section className="card p-3 sm:p-6 lg:col-span-2" aria-label="Price chart">
                    <div className="h-[420px] sm:h-[560px] w-full">
                        {historyState === "loading" && candles.length === 0 ? (
                            <div className="card-empty h-full flex flex-col items-center justify-center gap-3 text-center p-4" aria-busy="true">
                                <div className="w-8 h-8 border-4 border-accent border-t-transparent rounded-full animate-spin" aria-hidden></div>
                                <p className="page-subtitle">Loading price history…</p>
                            </div>
                        ) : historyState === "unavailable" ? (
                            <div className="card-empty h-full flex flex-col items-center justify-center gap-3 text-center p-4">
                                <h2 className="section-title text-fg">Price chart</h2>
                                <p className="page-subtitle">Price history unavailable for {item.name}.</p>
                                <div className="segmented" role="group" aria-label="Timeframe">
                                    {["1H", "1D", "1W"].map(tf => (
                                        <button key={tf} onClick={() => setTimeframe(tf)} aria-pressed={timeframe === tf}>{tf}</button>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <TradingChart
                                title={`${item.name} · ${tableCurrency}`}
                                data={candles}
                                currentTimeframe={timeframe}
                                onTimeframeChange={setTimeframe}
                                currencySymbol={priceSymbol}
                                seamless
                            />
                        )}
                    </div>
                </section>

                    <aside className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 items-start gap-6 sm:gap-8 lg:gap-6">
                        <section className="card p-4 sm:p-6">
                            <SectionHeader title="Performance" icon={<BarChart3 />} />
                            <div className="space-y-3">
                                {perf.map((p) => {
                                    const v = p.value ?? 0;
                                    const pos = v >= 0;
                                    const w = (Math.abs(v) / perfMaxAbs) * 100;
                                    return (
                                        <div key={p.label} className="flex items-center gap-3">
                                            <span className="w-16 shrink-0 text-sm text-fg-muted">{p.label}</span>
                                            <div className="flex-1 flex items-center h-5 relative" aria-hidden>
                                                <div className="absolute left-1/2 top-0 bottom-0 w-px bg-zinc-200 dark:bg-white/10" />
                                                <div className="w-1/2 flex justify-end">
                                                    {p.value != null && !pos && <div className="h-3 rounded-l bg-down" style={{ width: `${w}%` }} />}
                                                </div>
                                                <div className="w-1/2 flex justify-start">
                                                    {p.value != null && pos && <div className="h-3 rounded-r bg-up" style={{ width: `${w}%` }} />}
                                                </div>
                                            </div>
                                            <ChangeBadge value={p.value} className="w-[4.5rem] shrink-0 justify-end text-sm" />
                                        </div>
                                    );
                                })}
                            </div>
                        </section>

                        {pivots && (
                            <section className="card p-4 sm:p-6">
                                <SectionHeader
                                    title="Pivot levels"
                                    icon={<Target />}
                                    subtitle={`Previous ${periodName[timeframe] ?? 'period'}`}
                                />
                                <ul className="divide-y divide-zinc-100 dark:divide-white/5">
                                    {levelRows.map((l) => (
                                        <li key={l.label} className="flex items-center justify-between py-2.5">
                                            <span className={`text-sm font-semibold ${l.label === 'Pivot' ? 'text-fg-2' : l.tone}`}>{l.label}</span>
                                            <span className={`num text-sm font-semibold ${l.tone}`}>{priceSymbol}{formatPrice(l.value)}</span>
                                        </li>
                                    ))}
                                </ul>
                                <div className="card-inset mt-3 px-3 py-2.5 flex items-center justify-between">
                                    <span className="eyebrow">Current price</span>
                                    <span className="num text-sm font-semibold text-accent">{priceSymbol}{formatPrice(currentPrice)}</span>
                                </div>
                            </section>
                        )}
                    </aside>
                </div>

                    {/* Price alerts for this contract (app-wide alerts, focused here) */}
                    <PriceAlertsCard defaultType="COMMODITY" symbol={energySymbol(symbol)} showAllLink />
            </main>
        </div>
    );
}
