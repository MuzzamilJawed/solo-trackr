"use client";

// One coin: price, 24h stats, the candle chart and pivot levels. The Crypto
// list links here so the list screen stays short.
import { TrendingDown } from "lucide-react";
import { useParams, } from "next/navigation";
import { useState, useEffect, useMemo } from "react";
import dynamic from "next/dynamic";
import { useCurrency } from "../../context/CurrencyContext";
import CurrencyToggle from "../../components/CurrencyToggle";
import PageHeader from "../../components/PageHeader";
import SectionHeader from "../../components/SectionHeader";
import ChangeBadge from "../../components/ChangeBadge";
import FitText from "../../components/FitText";
import { useChartTheme } from "../../lib/chartTheme";
import { rateOf } from "../../lib/currency";
import { computePivotLevels, nextLevels } from "../../lib/levels";
import { LOADING_CAPTION } from "../../lib/caption";
import { CoinMark } from "../CoinMark";
const TradingChart = dynamic(() => import("../../components/TradingChart"), { ssr: false });

export default function CoinPage() {
    const params = useParams();
    const id = decodeURIComponent(String(params?.id ?? ""));
    const ct = useChartTheme();
    const { currency: displayCurrency, sym, rates, conv } = useCurrency();
    const [selectedCoin, setSelectedCoin] = useState<any>(() => {
        if (typeof window === "undefined") return null;
        try { return JSON.parse(sessionStorage.getItem(`coin:${id}`) || "null"); } catch { return null; }
    });
    const [notFound, setNotFound] = useState(false);
    const [trendData, setTrendData] = useState<any[]>([]);
    const [chartLoading, setChartLoading] = useState(false);
    const [chartTF, setChartTF] = useState("1W");

    // Live quote: the coin is somewhere in the first few pages of the feed.
    useEffect(() => {
        let cancelled = false;
        (async () => {
            for (let page = 1; page <= 5; page++) {
                try {
                    const res = await fetch(`/api/crypto?page=${page}&per_page=50`);
                    const data = await res.json();
                    if (cancelled || !Array.isArray(data)) return;
                    const hit = data.find((c: any) => c.id === id);
                    if (hit) { setSelectedCoin(hit); return; }
                    if (data.length < 50) break;
                } catch { break; }
            }
            if (!cancelled) setNotFound(true);
        })();
        return () => { cancelled = true; };
    }, [id]);

    useEffect(() => {
        if (!id) return;
        let cancelled = false;
        setChartLoading(true);
        (async () => {
            try {
                const res = await fetch(`/api/crypto-history?id=${encodeURIComponent(id)}&timeframe=${chartTF}`);
                const json = await res.json();
                if (!cancelled) setTrendData(Array.isArray(json?.data) ? json.data : []);
            } catch {
                if (!cancelled) setTrendData([]);
            } finally {
                if (!cancelled) setChartLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [id, chartTF]);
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

    const coinPrice = (coin: { usdPrice?: number; pkrPrice?: number }) => {
        const v = conv(coin.usdPrice, coin.pkrPrice);
        if (v == null) return '—';
        const opts = v >= 1000 ? { maximumFractionDigits: 0 } : v > 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { minimumFractionDigits: 4, maximumFractionDigits: 6 };
        return `${sym}${v.toLocaleString(undefined, opts)}`;
    };
    const impliedFx = (coin: any) => (coin?.usdPrice ? coin.pkrPrice / coin.usdPrice : rateOf(rates, 'PKR'));
    const compactMoney = (usd: number | null | undefined) => {
        if (typeof usd !== 'number' || !(usd > 0)) return '—';
        return `${sym}${new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(inDisplay(usd))}`;
    };
    const ladder = levels ? [
        { label: 'R2', val: levels.r2, tone: 'text-down' },
        { label: 'R1', val: levels.r1, tone: 'text-down' },
        { label: 'Pivot', val: levels.pivot, tone: 'text-fg' },
        { label: 'S1', val: levels.s1, tone: 'text-up' },
        { label: 'S2', val: levels.s2, tone: 'text-up' },
    ] : [];


    return (
        <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))] text-fg">
            <PageHeader
                title={selectedCoin?.symbol ?? "Crypto"}
                subtitle={selectedCoin ? `${selectedCoin.name}${selectedCoin.rank != null ? ` · #${selectedCoin.rank}` : ""}` : undefined}
                back={{ href: "/crypto", label: "Back to crypto" }}
                actions={<CurrencyToggle />}
            />
            <main className="page-shell mx-auto p-4 sm:p-8 space-y-4 sm:space-y-6">
                {!selectedCoin && notFound && (
                    <p className="card-empty p-8 text-center text-sm text-fg-muted">This coin isn&apos;t in the crypto feed.</p>
                )}
                {!selectedCoin && !notFound && (
                    <div className="flex justify-center py-16" aria-busy="true"><div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" aria-label={LOADING_CAPTION}></div></div>
                )}
                {selectedCoin && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 items-start">
<div className="lg:col-start-3 min-w-0">
                    {selectedCoin && (
                        <section className="card p-4 sm:p-6" aria-labelledby="coin-title">
                            <div className="flex items-start justify-between gap-3 mb-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <CoinMark symbol={selectedCoin.symbol} image={selectedCoin.image} always />
                                    <div className="min-w-0">
                                        <p className="eyebrow mb-0.5">{selectedCoin.rank != null ? `Rank #${selectedCoin.rank}` : 'Coin'}</p>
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
</div>
                    <section id="crypto-chart" className="lg:col-span-2 lg:row-span-2 lg:row-start-1 h-[420px] sm:h-[560px] relative" aria-label="Price chart">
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
<div className="lg:col-start-3 min-w-0">
                    <section className="card p-4 sm:p-6" aria-labelledby="levels-title">
                        <SectionHeader title={<span id="levels-title">Support &amp; resistance</span>} subtitle="Last 24 hours" />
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
</div>
                </div>
                )}
            </main>
        </div>
    );
}
