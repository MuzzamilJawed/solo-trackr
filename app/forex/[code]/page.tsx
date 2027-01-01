"use client";

// One currency against the display currency: rate, converter and chart.
// The Forex list links here so the list screen stays short.
import { useParams, } from "next/navigation";
import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { useCurrency } from "../../context/CurrencyContext";
import CurrencyToggle from "../../components/CurrencyToggle";
import PageHeader from "../../components/PageHeader";
import SectionHeader from "../../components/SectionHeader";
import ChangeBadge from "../../components/ChangeBadge";
import CurrencyConverter from "../../components/CurrencyConverter";
import { LOADING_CAPTION } from "../../lib/caption";
const TradingChart = dynamic(() => import("../../components/TradingChart"), { ssr: false });

interface Rate { code: string; name: string; usdPrice: number; pkrPrice: number; changePercent: number; hasChange?: boolean }

export default function CurrencyPage() {
    const params = useParams();
    const code = decodeURIComponent(String(params?.code ?? "")).toUpperCase();
    const { currency, sym, conv } = useCurrency();
    const [selectedPair, setSelectedPair] = useState<Rate | null>(() => {
        if (typeof window === "undefined") return null;
        try { return JSON.parse(sessionStorage.getItem(`fx:${code}`) || "null"); } catch { return null; }
    });
    const [notFound, setNotFound] = useState(false);
    const [trendData, setTrendData] = useState<any[]>([]);
    const [trendState, setTrendState] = useState<'loading' | 'ok' | 'unavailable' | 'same'>('loading');
    const [chartTF, setChartTF] = useState("1H");

    useEffect(() => {
        let cancelled = false;
        fetch(`/api/forex/all?page=1&per_page=24&q=${encodeURIComponent(code)}`)
            .then(r => r.json())
            .then(json => {
                if (cancelled) return;
                const hit = (json?.data || []).find((r: Rate) => r.code === code);
                if (hit) setSelectedPair(hit); else setNotFound(true);
            })
            .catch(() => { if (!cancelled) setNotFound(true); });
        return () => { cancelled = true; };
    }, [code]);

    // Real history for the selected currency against the display currency
    // (Yahoo "EURPKR=X"-style pairs via /api/market-history). No synthetic candles.
    const pairCode = selectedPair?.code as string | undefined;
    useEffect(() => {
        if (!pairCode) return;
        if (pairCode === currency) { setTrendData([]); setTrendState('same'); return; }
        let cancelled = false;
        setTrendState('loading');
        fetch(`/api/market-history?symbol=${encodeURIComponent(`${pairCode}${currency}=X`)}&timeframe=${chartTF}`)
            .then(r => r.json())
            .then(json => {
                if (cancelled) return;
                if (json?.success && Array.isArray(json.data) && json.data.length > 1) {
                    setTrendData(json.data);
                    setTrendState('ok');
                } else {
                    setTrendData([]);
                    setTrendState('unavailable');
                }
            })
            .catch(() => { if (!cancelled) { setTrendData([]); setTrendState('unavailable'); } });
        return () => { cancelled = true; };
    }, [pairCode, currency, chartTF]);

    const priceOf = (rate: Rate) => conv(rate.usdPrice, rate.pkrPrice);
    const fmtPrice = (v: number | null | undefined) =>
        v == null ? '—' : v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: v >= 10 ? 2 : 4 });

    return (
        <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))] text-fg">
            <PageHeader title={code} subtitle={selectedPair?.name} back={{ href: "/forex", label: "Back to forex" }} actions={<CurrencyToggle />} />
            <main className="page-shell mx-auto p-4 sm:p-8">
                {!selectedPair && notFound && <p className="card-empty p-8 text-center text-sm text-fg-muted">This currency isn&apos;t in the rates feed.</p>}
                {!selectedPair && !notFound && (
                    <div className="flex justify-center py-16" aria-busy="true"><div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" aria-label={LOADING_CAPTION}></div></div>
                )}
                {selectedPair && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 items-start">
<div className="lg:col-start-3 min-w-0">
                        {selectedPair && (
                            <section className="card p-4 sm:p-6" aria-labelledby="pair-title">
                                <div className="flex items-start justify-between gap-3 mb-3">
                                    <div className="min-w-0">
                                        <p className="eyebrow mb-1">1 {selectedPair.code} in {currency}</p>
                                        <h2 id="pair-title" className="section-title text-fg truncate">{selectedPair.code} <span className="font-medium text-fg-muted">· {selectedPair.name}</span></h2>
                                    </div>
                                    {selectedPair.hasChange !== false && <ChangeBadge value={selectedPair.changePercent} variant="pill" className="shrink-0" />}
                                </div>
                                <p className="kpi-value num text-fg">{sym}{fmtPrice(priceOf(selectedPair))}</p>
                                {currency !== 'USD' && selectedPair.code !== 'USD' && <p className="text-xs text-fg-muted mt-1"><span className="num text-fg-2">${fmtPrice(selectedPair.usdPrice)}</span> in US dollars</p>}
                            </section>
                        )}
</div>
                    <section id="forex-chart" className="lg:col-span-2 lg:row-span-2 lg:row-start-1 h-[420px] sm:h-[560px]" aria-label="Exchange rate chart">
                        {trendState === 'ok' ? (
                            <TradingChart
                                title={`${selectedPair?.code} / ${currency}`}
                                data={trendData}
                                currentTimeframe={chartTF}
                                onTimeframeChange={setChartTF}
                                currencySymbol={sym}
                            />
                        ) : (
                            <div className="card h-full p-4 sm:p-6 flex flex-col">
                                <SectionHeader title={selectedPair ? `${selectedPair.code} / ${currency}` : 'Exchange rate chart'} subtitle="Price chart" />
                                <div className="card-empty flex-1 flex flex-col items-center justify-center gap-3 text-center px-6" aria-busy={trendState === 'loading'}>
                                    {trendState === 'loading' ? (
                                        <div className="w-8 h-8 border-4 border-accent border-t-transparent rounded-full animate-spin" aria-label={LOADING_CAPTION}></div>
                                    ) : (
                                        <p className="text-sm text-fg-muted max-w-sm">
                                            {trendState === 'same'
                                                ? `${currency} is the display currency.`
                                                : `No price history for ${selectedPair?.code ?? 'this currency'} against ${currency}.`}
                                        </p>
                                    )}
                                    {trendState === 'unavailable' && (
                                        <div className="segmented" role="group" aria-label="Timeframe">
                                            {['1H', '1D', '1W'].map(tf => (
                                                <button key={tf} type="button" aria-pressed={chartTF === tf} onClick={() => setChartTF(tf)}>{tf}</button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </section>
<div className="lg:col-start-3 min-w-0">
                        <CurrencyConverter from={selectedPair?.code ?? 'USD'} to={currency} />
</div>
                </div>
                )}
            </main>
        </div>
    );
}
