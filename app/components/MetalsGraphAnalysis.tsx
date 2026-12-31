"use client";

import { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
const TradingChart = dynamic(() => import("./TradingChart"), { ssr: false });
import { useSettings } from "../context/SettingsContext";
import { useCurrency } from "../context/CurrencyContext";
import { useChartTheme } from "../lib/chartTheme";
import SectionHeader from "./SectionHeader";
import { computePivotLevels, nextLevels } from "../lib/levels";

// Self-contained "Graph Analysis" terminal for precious metals: fetches its own
// spot anchors + real history, scales candles to the live spot, and derives pivot
// support/resistance. Rendered on its own route (moved out of the metals page).
export default function MetalsGraphAnalysis({ metal }: { metal: "gold" | "silver" }) {
    const { settings } = useSettings();
    const { currency: tableCurrency, sym: mSym, conv } = useCurrency();

    const ct = useChartTheme();
    const [goldTF, setGoldTF] = useState("1D");
    const [silverTF, setSilverTF] = useState("1D");
    const [goldRaw, setGoldRaw] = useState<any>(null);
    const [silverRaw, setSilverRaw] = useState<any>(null);
    const [spot, setSpot] = useState<{ gold: any; silver: any }>({ gold: null, silver: null });
    const [goldCandles, setGoldCandles] = useState<any[]>([]);
    const [silverCandles, setSilverCandles] = useState<any[]>([]);

    // Live spot quotes (used as the anchor for the last candle close).
    const loadSpot = useCallback(async () => {
        try {
            const [g, s] = await Promise.all([
                fetch("/api/gold-price").then(r => (r.ok ? r.json() : null)).catch(() => null),
                fetch("/api/silver-price").then(r => (r.ok ? r.json() : null)).catch(() => null),
            ]);
            setSpot({ gold: g, silver: s });
        } catch { /* keep previous */ }
    }, []);

    useEffect(() => { loadSpot(); }, [loadSpot]);
    useEffect(() => {
        if (!settings.refreshInterval || settings.refreshInterval <= 0) return;
        const id = setInterval(loadSpot, Math.max(30, settings.refreshInterval) * 1000);
        return () => clearInterval(id);
    }, [settings.refreshInterval, loadSpot]);

    // Real USD/oz history per timeframe.
    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch(`/api/metals-history?metal=gold&timeframe=${goldTF}`);
                const json = await res.json();
                if (!cancelled && json?.success && Array.isArray(json.data) && json.data.length) setGoldRaw(json);
            } catch { /* keep previous */ }
        })();
        return () => { cancelled = true; };
    }, [goldTF]);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch(`/api/metals-history?metal=silver&timeframe=${silverTF}`);
                const json = await res.json();
                if (!cancelled && json?.success && Array.isArray(json.data) && json.data.length) setSilverRaw(json);
            } catch { /* keep previous */ }
        })();
        return () => { cancelled = true; };
    }, [silverTF]);

    // Scale candles so the last close matches the live spot (gold per tola, silver per ounce).
    useEffect(() => {
        const gold = spot.gold, silver = spot.silver;
        const scaleCandles = (raw: any, anchor?: number) => {
            if (!raw?.data?.length) return [];
            const lastClose = raw.data[raw.data.length - 1].close;
            if (!lastClose) return [];
            const scale = (anchor && anchor > 0) ? anchor / lastClose : 1;
            return raw.data.map((c: any) => ({ time: c.time, open: c.open * scale, high: c.high * scale, low: c.low * scale, close: c.close * scale, volume: c.volume }));
        };
        const goldAnchor = conv(gold?.tola24k?.usdPrice, gold?.tola24k?.pkrPrice) ?? undefined;
        const silverAnchor = conv(silver?.ounce?.usdPrice, silver?.ounce?.pkrPrice) ?? undefined;
        setGoldCandles(scaleCandles(goldRaw, goldAnchor));
        setSilverCandles(scaleCandles(silverRaw, silverAnchor));
    }, [goldRaw, silverRaw, spot, tableCurrency]);

    const activeCandles = metal === "gold" ? goldCandles : silverCandles;
    const activeTF = metal === "gold" ? goldTF : silverTF;
    const setActiveTF = metal === "gold" ? setGoldTF : setSilverTF;
    const pivotSrc = [...activeCandles].reverse().find((c: any) => c && c.high > c.low) || activeCandles[activeCandles.length - 1];
    const metalLevels = pivotSrc ? computePivotLevels(pivotSrc.high, pivotSrc.low, pivotSrc.close) : null;
    const metalNext = (metalLevels && pivotSrc) ? nextLevels(pivotSrc.close, metalLevels) : { nextResistance: null, nextSupport: null };
    // Whole units from 1,000 up (house style).
    const fmtLvl = (v?: number | null) => v == null ? "—"
        : `${mSym}${v.toLocaleString(undefined, v >= 1000 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: v > 1 ? 2 : 4 })}`;
    // Short chart labels ("R1", "S2") so they never clip on a phone.
    const levelName = (v: number | null) => {
        if (v == null || !metalLevels) return "";
        const hit = (Object.entries(metalLevels) as [string, number][]).find(([, x]) => x === v);
        return hit ? (hit[0] === "pivot" ? "P" : hit[0].toUpperCase()) : "";
    };
    const metalPriceLines = [
        ...(metalNext.nextResistance != null ? [{ price: metalNext.nextResistance, color: ct.down, title: levelName(metalNext.nextResistance) }] : []),
        ...(metalNext.nextSupport != null ? [{ price: metalNext.nextSupport, color: ct.up, title: levelName(metalNext.nextSupport) }] : []),
    ];
    const unitLabel = metal === "gold" ? "per tola" : "per ounce";
    const hasData = activeCandles.length > 0;

    return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8 items-start">
            <section className="card p-3 sm:p-6 lg:col-span-2" aria-label="Price chart">
                <div className="h-[420px] sm:h-[560px] w-full">
                    {hasData ? (
                        <TradingChart
                            title={`${metal === "gold" ? "Gold 24K" : "Silver 999"} · ${tableCurrency} ${unitLabel}`}
                            data={activeCandles}
                            currentTimeframe={activeTF}
                            onTimeframeChange={setActiveTF}
                            currencySymbol={mSym}
                            priceLines={metalPriceLines}
                            seamless={true}
                        />
                    ) : (
                        <div className="card-empty h-full flex flex-col items-center justify-center gap-3" aria-busy="true">
                            <div className="w-8 h-8 border-4 border-accent border-t-transparent rounded-full animate-spin" aria-hidden></div>
                            <p className="page-subtitle">Loading price history…</p>
                        </div>
                    )}
                </div>
            </section>

            {/* Pivot support / resistance ladder */}
            {metalLevels ? (
                <section className="card p-4 sm:p-6">
                    <SectionHeader
                        title="Pivot levels"
                        subtitle={`R = resistance above, S = support below · latest ${activeTF} candle, ${tableCurrency} ${unitLabel}`}
                    />
                    <div className="grid grid-cols-2 gap-3 mb-4">
                        <div className="card-inset p-3">
                            <p className="eyebrow mb-1">Next support</p>
                            <p className="num text-sm sm:text-base font-semibold text-up">{fmtLvl(metalNext.nextSupport)}</p>
                        </div>
                        <div className="card-inset p-3">
                            <p className="eyebrow mb-1">Next resistance</p>
                            <p className="num text-sm sm:text-base font-semibold text-down">{fmtLvl(metalNext.nextResistance)}</p>
                        </div>
                    </div>
                    <ul className="divide-y divide-zinc-100 dark:divide-white/5">
                        {[
                            { label: "R3", val: metalLevels.r3, tone: "text-down" },
                            { label: "R2", val: metalLevels.r2, tone: "text-down" },
                            { label: "R1", val: metalLevels.r1, tone: "text-down" },
                            { label: "Pivot", val: metalLevels.pivot, tone: "text-fg" },
                            { label: "S1", val: metalLevels.s1, tone: "text-up" },
                            { label: "S2", val: metalLevels.s2, tone: "text-up" },
                            { label: "S3", val: metalLevels.s3, tone: "text-up" },
                        ].map(lvl => (
                            <li key={lvl.label} className="flex items-center justify-between py-2.5">
                                <span className={`text-sm font-semibold ${lvl.label === "Pivot" ? "text-fg-2" : lvl.tone}`}>{lvl.label}</span>
                                <span className={`num text-sm font-semibold ${lvl.tone}`}>{fmtLvl(lvl.val)}</span>
                            </li>
                        ))}
                    </ul>
                    <div className="card-inset mt-3 px-3 py-2.5 flex items-center justify-between">
                        <span className="eyebrow">Last close</span>
                        <span className="num text-sm font-semibold text-accent">{fmtLvl(pivotSrc?.close)}</span>
                    </div>
                </section>
            ) : (
                <section className="card p-4 sm:p-6">
                    <SectionHeader title="Pivot levels" subtitle="Support and resistance from the latest candle" />
                    <p className="card-empty p-6 text-sm text-fg-muted text-center">{hasData ? "Not enough price range to compute levels." : "Waiting for price history…"}</p>
                </section>
            )}
        </div>
    );
}
