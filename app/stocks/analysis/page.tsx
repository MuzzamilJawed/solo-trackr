"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Activity, AlertTriangle, ArrowRight, Clock, Gauge, Info, Layers, Minus, Ruler, Search, TrendingDown, TrendingUp, X } from "lucide-react";
import {
    Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import LoadErrorBanner from "../../components/LoadErrorBanner";
import PageHeader from "../../components/PageHeader";
import SectionHeader from "../../components/SectionHeader";
import ChangeBadge from "../../components/ChangeBadge";
import { useChartTheme } from "../../lib/chartTheme";
import { analyze, type Analysis, type Lean, type Signal, type VerdictLabel } from "../../lib/analysis";
import type { Candle } from "../../lib/indicators";

const TradingChart = dynamic(() => import("../../components/TradingChart"), { ssr: false });

interface StockRef { symbol: string; name: string }

// Quick picks: liquid, widely followed PSX names.
const POPULAR = ["OGDC", "LUCK", "HBL", "ENGRO", "PPL", "MCB", "SYS", "HUBC"];
const RECENT_KEY = "ta-recent";
const readRecent = (): string[] => {
    try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); return Array.isArray(v) ? v.slice(0, 6) : []; } catch { return []; }
};

const FEATURES = [
    { icon: Gauge, title: "Indicator lean", desc: "Buy / hold / sell score from standard indicators" },
    { icon: Layers, title: "Key levels", desc: "Support, resistance and pivot points" },
    { icon: Ruler, title: "Fibonacci", desc: "Retracements and extensions of the last swing" },
    { icon: Activity, title: "Momentum", desc: "RSI and MACD over the last 90 sessions" },
];

const TIMEFRAMES = [
    { id: "1D", label: "Daily · 1 year" },
    { id: "1W", label: "Weekly · 5 years" },
] as const;

const VERDICT_STYLE: Record<VerdictLabel, { text: string; bg: string; ring: string; bar: string }> = {
    "Strong Buy": { text: "text-up", bg: "bg-up/10", ring: "border-up/30", bar: "bg-up" },
    "Buy": { text: "text-up", bg: "bg-up/10", ring: "border-up/30", bar: "bg-up" },
    "Hold": { text: "text-amber-600 dark:text-amber-400", bg: "bg-amber-500/10", ring: "border-amber-500/30", bar: "bg-amber-500" },
    "Sell": { text: "text-down", bg: "bg-down/10", ring: "border-down/30", bar: "bg-down" },
    "Strong Sell": { text: "text-down", bg: "bg-down/10", ring: "border-down/30", bar: "bg-down" },
};

const num = (n: number | null | undefined, d = 2) => (n == null ? "—" : n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }));

/** Muted "Rs" prefix + tabular value, 2 decimals: the one price format. */
function Price({ value, className = "" }: { value: number | null | undefined; className?: string }) {
    return <span className={`num ${className}`}><span className="text-fg-muted font-normal mr-1">Rs</span>{num(value)}</span>;
}

// Phones get fewer chart price lines so the labels don't pile up.
const PHONE_MQ = "(max-width: 639px)";
const subscribeMq = (cb: () => void) => {
    const mq = window.matchMedia(PHONE_MQ);
    mq.addEventListener("change", cb);
    return () => mq.removeEventListener("change", cb);
};
const useIsPhone = () => useSyncExternalStore(subscribeMq, () => window.matchMedia(PHONE_MQ).matches, () => false);

function Swatch({ color }: { color: string }) {
    return <span className="inline-block w-3 h-0.5 rounded-full align-middle mr-1" style={{ backgroundColor: color }} aria-hidden />;
}

function LeanChip({ lean }: { lean: Lean }) {
    const map = {
        bullish: { cls: "bg-up/10 text-up", icon: <TrendingUp className="w-3.5 h-3.5" aria-hidden />, label: "Bullish" },
        bearish: { cls: "bg-down/10 text-down", icon: <TrendingDown className="w-3.5 h-3.5" aria-hidden />, label: "Bearish" },
        neutral: { cls: "bg-flat/10 text-flat", icon: <Minus className="w-3.5 h-3.5" aria-hidden />, label: "Neutral" },
    }[lean];
    return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${map.cls}`}>{map.icon}{map.label}</span>;
}

function Card({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
    return (
        <section className="card p-4 sm:p-6">
            <SectionHeader as="h3" title={title} right={aside} />
            {children}
        </section>
    );
}
function AnalysisInner() {
    const router = useRouter();
    const params = useSearchParams();
    const symbol = (params.get("symbol") || "").toUpperCase();
    const [tf, setTf] = useState<"1D" | "1W">("1D");

    const [stocks, setStocks] = useState<StockRef[]>([]);
    const [query, setQuery] = useState(symbol);
    const [open, setOpen] = useState(false);
    const [noMatch, setNoMatch] = useState<string | null>(null);
    const [recent, setRecent] = useState<string[]>([]);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    useEffect(() => { setRecent(readRecent()); }, []);

    const [candles, setCandles] = useState<Candle[] | null>(null);
    const [state, setState] = useState<"idle" | "loading" | "ok" | "no-data" | "error">("idle");

    // Stock list for name/symbol search.
    useEffect(() => {
        let cancelled = false;
        fetch("/api/psx-stocks")
            .then(r => r.json())
            .then(j => { if (!cancelled && Array.isArray(j?.data)) setStocks(j.data.map((s: StockRef) => ({ symbol: s.symbol, name: s.name || "" }))); })
            .catch(() => { /* typing a symbol directly still works */ });
        return () => { cancelled = true; };
    }, []);

    const load = useCallback(async () => {
        if (!symbol) { setState("idle"); setCandles(null); return; }
        setState("loading");
        try {
            const res = await fetch(`/api/psx-history?symbol=${encodeURIComponent(symbol)}&timeframe=${tf}`);
            const json = await res.json();
            if (json?.success && Array.isArray(json.data) && json.data.length >= 30) {
                setCandles(json.data.map((d: Candle) => ({ ...d, volume: Number(d.volume) || 0 })));
                setState("ok");
            } else {
                setCandles(null);
                setState(json?.success === false && json?.error && !/not found|no data|history/i.test(String(json.error)) ? "error" : "no-data");
            }
        } catch {
            setCandles(null);
            setState("error");
        }
    }, [symbol, tf]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        load();
    }, [load]);
    useEffect(() => { setQuery(symbol); }, [symbol]);

    const analysis: Analysis | null = useMemo(() => (candles ? analyze(candles) : null), [candles]);

    const suggestions = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return [];
        return stocks
            .filter(s => s.symbol.toLowerCase().startsWith(q) || s.name.toLowerCase().includes(q))
            .sort((a, b) => Number(b.symbol.toLowerCase() === q) - Number(a.symbol.toLowerCase() === q) || a.symbol.localeCompare(b.symbol))
            .slice(0, 8);
    }, [query, stocks]);

    const go = (sym: string) => {
        const s = sym.trim().toUpperCase();
        if (!s) return;
        setOpen(false);
        const next = [s, ...readRecent().filter(x => x !== s)].slice(0, 6);
        try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* private mode */ }
        setRecent(next);
        router.push(`/stocks/analysis?symbol=${encodeURIComponent(s)}`);
    };
    // Don't send an unknown ticker off to a failed history load: say so here.
    const submit = () => {
        const q = query.trim().toUpperCase();
        if (!q) return;
        if (!suggestions[0] && stocks.length > 0 && !stocks.some(s => s.symbol === q)) { setNoMatch(q); setOpen(false); return; }
        setNoMatch(null);
        go(suggestions[0]?.symbol ?? q);
    };

    const name = stocks.find(s => s.symbol === symbol)?.name;
    const wrapRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const onDoc = (e: MouseEvent) => { if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false); };
        document.addEventListener("mousedown", onDoc);
        return () => document.removeEventListener("mousedown", onDoc);
    }, []);

    const ct = useChartTheme();
    const isPhone = useIsPhone();

    // Chart overlays: Fibonacci retracements + nearest support/resistance.
    // On phones only the nearest support and resistance, so labels stay legible.
    const priceLines = useMemo(() => {
        if (!analysis) return [];
        const lines: { price: number; color: string; title: string }[] = [];
        if (!isPhone) analysis.fib?.retracements.filter(l => l.ratio > 0 && l.ratio < 1).forEach(l => lines.push({ price: l.price, color: ct.series[3], title: `Fib ${l.label}` }));
        analysis.support.slice(0, isPhone ? 1 : 2).forEach(l => lines.push({ price: l.price, color: ct.up, title: "Support" }));
        analysis.resistance.slice(0, isPhone ? 1 : 2).forEach(l => lines.push({ price: l.price, color: ct.down, title: "Resistance" }));
        return lines;
    }, [analysis, isPhone, ct]);

    const sub = useMemo(() => {
        if (!analysis) return { rsi: [], macd: [] };
        const start = Math.max(0, analysis.bars - 90);
        const t = (candles ?? []).slice(start).map(c => String(c.time));
        return {
            rsi: t.map((time, i) => ({ time, rsi: analysis.series.rsi[start + i] })),
            macd: t.map((time, i) => ({ time, hist: analysis.series.macdHist[start + i], macd: analysis.series.macd[start + i], signal: analysis.series.macdSignal[start + i] })),
        };
    }, [analysis, candles]);

    const grouped = useMemo(() => {
        const g = new Map<string, Signal[]>();
        analysis?.signals.forEach(s => { if (!g.has(s.group)) g.set(s.group, []); g.get(s.group)!.push(s); });
        return [...g.entries()];
    }, [analysis]);

    const reasons = useMemo(() => {
        const s = analysis?.signals ?? [];
        const by = (sign: number) => [...s].filter(x => Math.sign(x.score) === sign).sort((a, b) => Math.abs(b.score * b.weight) - Math.abs(a.score * a.weight)).slice(0, 3);
        return { bull: by(1), bear: by(-1) };
    }, [analysis]);


    return (
        <div className="min-h-screen text-fg">
            <PageHeader
                title="Technical analysis"
                icon={<Activity />}
                subtitle="Indicators and key levels, with a buy / hold / sell lean"
            />

            <main className="page-shell mx-auto p-4 sm:p-8 space-y-6 sm:space-y-8">
                {/* Search */}
                <section className="card p-3 sm:p-4">
                    <div ref={wrapRef} className="relative">
                        <form onSubmit={e => { e.preventDefault(); submit(); }} role="search" className="flex gap-2">
                            <div className="relative flex-1">
                                <Search className="w-[18px] h-[18px] absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-subtle pointer-events-none" aria-hidden />
                                <input
                                    value={query}
                                    onChange={e => { setQuery(e.target.value); setOpen(true); setNoMatch(null); }}
                                    onFocus={() => setOpen(true)}
                                    role="combobox"
                                    aria-expanded={open && suggestions.length > 0}
                                    aria-controls="an-list"
                                    aria-label="PSX stock name or symbol"
                                    autoCapitalize="characters"
                                    autoComplete="off"
                                    enterKeyHint="search"
                                    placeholder="Search a PSX stock, e.g. OGDC or Lucky"
                                    className="field pl-11 pr-10"
                                />
                                {query && (
                                    <button type="button" onClick={() => { setQuery(""); setOpen(false); }} className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-fg-subtle hover:text-fg" aria-label="Clear search" title="Clear">
                                        <X className="w-4 h-4" aria-hidden />
                                    </button>
                                )}
                            </div>
                            <button type="submit" className="btn btn-primary shrink-0 px-4" aria-label="Analyse" title="Analyse">
                                <ArrowRight className="w-[18px] h-[18px]" aria-hidden /><span className="hidden sm:inline">Analyse</span>
                            </button>
                        </form>
                        {open && suggestions.length > 0 && (
                            <ul id="an-list" role="listbox" className="card-float absolute z-30 mt-2 w-full overflow-hidden">
                                {suggestions.map(s => (
                                    <li key={s.symbol} role="option" aria-selected={false}>
                                        <button type="button" onClick={() => go(s.symbol)} className="w-full text-left min-h-12 px-4 flex items-baseline gap-3 hover:bg-zinc-100 dark:hover:bg-white/5">
                                            <span className="font-semibold">{s.symbol}</span>
                                            <span className="text-sm text-fg-muted truncate">{s.name}</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    {noMatch && (
                        <p role="alert" className="mt-2 text-sm text-fg-2 flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" aria-hidden />
                            No PSX stock matches &ldquo;{noMatch}&rdquo;. Try the ticker (e.g. OGDC) or part of the company name.
                        </p>
                    )}

                    {/* Quick picks: recent first, then popular. */}
                    <div className="flex items-center gap-2 mt-3 overflow-x-auto no-scrollbar -mx-1 px-1">
                        {recent.length > 0 && <span title="Recent" className="shrink-0"><Clock className="w-4 h-4 text-fg-subtle" aria-label="Recent" /></span>}
                        {recent.map(sym => (
                            <button key={`r-${sym}`} type="button" onClick={() => go(sym)} aria-current={sym === symbol ? "true" : undefined}
                                className={`h-8 px-3 rounded-full text-xs font-semibold shrink-0 border transition-colors ${sym === symbol ? "border-accent/40 bg-accent/10 text-accent" : "border-zinc-200 dark:border-white/10 text-fg-2 hover:border-accent/40 hover:text-accent"}`}>{sym}</button>
                        ))}
                        {recent.length > 0 && <span className="w-px h-5 bg-zinc-200 dark:bg-white/10 shrink-0 mx-0.5" aria-hidden />}
                        <span title="Popular" className="shrink-0"><TrendingUp className="w-4 h-4 text-fg-subtle" aria-label="Popular" /></span>
                        {POPULAR.filter(p => !recent.includes(p)).map(sym => (
                            <button key={sym} type="button" onClick={() => go(sym)} aria-current={sym === symbol ? "true" : undefined}
                                className={`h-8 px-3 rounded-full text-xs font-semibold shrink-0 border transition-colors ${sym === symbol ? "border-accent/40 bg-accent/10 text-accent" : "border-zinc-200 dark:border-white/10 text-fg-2 hover:border-accent/40 hover:text-accent"}`}>{sym}</button>
                        ))}
                    </div>
                </section>

                {state === "idle" && (
                    <section aria-label="What you get">
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                            {FEATURES.map(({ icon: Icon, title, desc }) => (
                                <div key={title} className="card p-4 sm:p-5">
                                    <Icon className="w-5 h-5 text-accent" aria-hidden />
                                    <p className="text-sm font-semibold text-fg mt-3">{title}</p>
                                    <p className="text-xs text-fg-muted mt-1 leading-relaxed">{desc}</p>
                                </div>
                            ))}
                        </div>
                        <p className="text-sm text-fg-muted text-center mt-6">Pick a stock above to analyse its last year of daily prices.</p>
                    </section>
                )}

                {state === "loading" && (
                    <div className="space-y-4" aria-busy="true">
                        <div className="h-48 rounded-2xl bg-zinc-200/60 dark:bg-white/5 animate-pulse" />
                        <div className="h-96 rounded-2xl bg-zinc-200/60 dark:bg-white/5 animate-pulse" />
                    </div>
                )}

                {state === "error" && (stocks.length > 0 && symbol && !stocks.some(s => s.symbol === symbol) ? (
                    <div role="status" className="card-empty p-6 sm:p-8 text-center max-w-2xl mx-auto">
                        <p className="text-sm font-semibold text-fg-2">{symbol} isn&apos;t a listed PSX symbol</p>
                        <p className="page-subtitle mt-1">Search above by ticker or company name, or pick one of the popular stocks.</p>
                    </div>
                ) : <LoadErrorBanner hasData={false} what={`price history for ${symbol}`} onRetry={load} />)}

                {state === "no-data" && (
                    <div role="status" className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-800 dark:text-amber-200 max-w-2xl">
                        <p className="font-semibold mb-1">No price history available for {symbol}.</p>
                        <p>Check the symbol, or note the history provider doesn&apos;t cover every PSX stock (some listings simply have no data there). Try another stock — I won&apos;t guess a signal without real prices.</p>
                    </div>
                )}

                {state === "ok" && analysis && (
                    <>
                        {/* Verdict */}
                        <section className="card p-5 sm:p-6 relative overflow-hidden">
                            <span className={`absolute inset-y-0 left-0 w-1 ${VERDICT_STYLE[analysis.verdict.label].bar}`} aria-hidden />
                            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                                <div className="min-w-0">
                                    <p className="eyebrow">{symbol}{name ? ` · ${name}` : ""}</p>
                                    <p className="kpi-value mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                                        <Price value={analysis.price} />
                                        {analysis.changePct != null && <ChangeBadge value={analysis.changePct} variant="pill" />}
                                    </p>
                                    <p className="text-xs text-fg-muted mt-1.5">Last close {String(analysis.asOf).length > 10 ? new Date(Number(analysis.asOf) * 1000).toLocaleDateString() : String(analysis.asOf)} · {analysis.bars} {tf === "1D" ? "days" : "weeks"} of data</p>
                                </div>
                                <div className="sm:text-right">
                                    <p className="eyebrow">Indicator lean</p>
                                    <p className={`inline-flex items-center gap-2 mt-1 px-3 py-1 rounded-xl text-2xl sm:text-3xl font-bold ${VERDICT_STYLE[analysis.verdict.label].text} ${VERDICT_STYLE[analysis.verdict.label].bg}`}>
                                        <Gauge className="w-6 h-6" aria-hidden />{analysis.verdict.label}
                                    </p>
                                    <p className="text-xs text-fg-muted mt-0.5">Confidence: <span className="font-semibold">{analysis.verdict.confidence}</span> · score <span className="num">{analysis.verdict.score > 0 ? "+" : ""}{analysis.verdict.score}</span></p>
                                </div>
                            </div>

                            {/* Score meter */}
                            <div className="mt-5" role="img" aria-label={`Score ${analysis.verdict.score} on a scale from -100 sell to +100 buy`}>
                                <div className="relative h-3 rounded-full" style={{ background: `linear-gradient(90deg,${ct.down},${ct.series[1]} 50%,${ct.up})` }}>
                                    <span className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-white dark:bg-zinc-900 border-4 border-zinc-900 dark:border-white shadow" style={{ left: `${(analysis.verdict.score + 100) / 2}%` }} />
                                </div>
                                <div className="flex justify-between eyebrow mt-1.5"><span>Sell</span><span>Hold</span><span>Buy</span></div>
                            </div>

                            <p className="text-sm mt-4 text-fg-2">
                                <span className="font-semibold">{analysis.verdict.bullish}</span> of {analysis.signals.length} indicators lean bullish, <span className="font-semibold">{analysis.verdict.bearish}</span> bearish, {analysis.verdict.neutral} neutral.
                            </p>

                            <div className="grid sm:grid-cols-2 gap-3 mt-4">
                                <div className="card-inset p-3 sm:p-4">
                                    <p className="text-xs font-semibold text-up mb-1.5 flex items-center gap-1"><TrendingUp className="w-3.5 h-3.5" aria-hidden /> Supports buying</p>
                                    {reasons.bull.length ? <ul className="space-y-1.5">{reasons.bull.map(r => <li key={r.id} className="text-xs text-fg-2"><span className="font-semibold">{r.name}:</span> {r.note}</li>)}</ul> : <p className="text-xs text-fg-muted">Nothing notable.</p>}
                                </div>
                                <div className="card-inset p-3 sm:p-4">
                                    <p className="text-xs font-semibold text-down mb-1.5 flex items-center gap-1"><TrendingDown className="w-3.5 h-3.5" aria-hidden /> Supports selling</p>
                                    {reasons.bear.length ? <ul className="space-y-1.5">{reasons.bear.map(r => <li key={r.id} className="text-xs text-fg-2"><span className="font-semibold">{r.name}:</span> {r.note}</li>)}</ul> : <p className="text-xs text-fg-muted">Nothing notable.</p>}
                                </div>
                            </div>

                            {analysis.caveats.length > 0 && (
                                <ul className="mt-4 space-y-1">
                                    {analysis.caveats.map((c, i) => <li key={i} className="text-xs text-fg-muted flex gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" aria-hidden />{c}</li>)}
                                </ul>
                            )}
                        </section>

                        {/* Price history range + chart. One range control (the page's); the
                            chart's own 1D/1W buttons drive the same state. */}
                        <section className="card p-4 sm:p-6">
                            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                                <p className="text-xs text-fg-muted">Daily shows the last year, weekly the last five.</p>
                                <div className="segmented" role="group" aria-label="Price history range">
                                    {TIMEFRAMES.map(t => (
                                        <button key={t.id} type="button" aria-pressed={tf === t.id} onClick={() => setTf(t.id)}>{t.label}</button>
                                    ))}
                                </div>
                            </div>
                            <div className="h-[360px] sm:h-[520px] w-full">
                                <TradingChart
                                    title={`${symbol} with key levels`}
                                    data={candles ?? []}
                                    currencySymbol="Rs "
                                    seamless
                                    priceLines={priceLines}
                                    currentTimeframe={tf}
                                    timeframes={[]}
                                />
                            </div>
                            <p className="text-xs text-fg-muted mt-3">
                                {!isPhone && <><Swatch color={ct.series[3]} />Fibonacci retracements · </>}
                                <Swatch color={ct.up} />{isPhone ? "nearest support" : "support"} · <Swatch color={ct.down} />{isPhone ? "nearest resistance" : "resistance"}
                            </p>
                        </section>

                        {/* Reference levels */}
                        {analysis.plan && (
                            <Card title={analysis.plan.side === "long" ? "Reference levels (if buying)" : "Reference levels (if holding)"}>
                                <div className="grid sm:grid-cols-3 gap-3">
                                    <div className="card-inset p-3 sm:p-4">
                                        <p className="eyebrow">Volatility stop (2 × ATR)</p>
                                        <p className="text-lg font-bold mt-1 text-down"><Price value={analysis.plan.stop} /></p>
                                        <p className="text-xs text-fg-muted mt-0.5"><ChangeBadge value={analysis.plan.stopPct} decimals={1} showArrow={false} /> from price</p>
                                    </div>
                                    {analysis.plan.targets.slice(0, 2).map(t => (
                                        <div key={t.label} className="card-inset p-3 sm:p-4">
                                            <p className="eyebrow truncate">{t.label}</p>
                                            <p className="text-lg font-bold mt-1 text-up"><Price value={t.price} /></p>
                                            <p className="text-xs text-fg-muted mt-0.5"><ChangeBadge value={t.pct} decimals={1} showArrow={false} /> from price</p>
                                        </div>
                                    ))}
                                </div>
                                <p className="text-xs text-fg-muted mt-3">
                                    {analysis.plan.riskReward != null ? `Reward-to-risk to the first level ≈ ${analysis.plan.riskReward.toFixed(1)} : 1. ` : ""}
                                    Daily ATR is {num(analysis.values.atrPct)}% of price. These are volatility- and chart-based markers, not instructions.
                                </p>
                            </Card>
                        )}

                        {/* Indicators */}
                        <Card title="Indicators">
                            <div className="space-y-5">
                                {grouped.map(([group, list]) => (
                                    <div key={group}>
                                        <p className="eyebrow mb-1">{group}</p>
                                        <div className="table-scroll -mx-4 sm:mx-0">
                                            <table className="data-table">
                                                <thead>
                                                    <tr><th scope="col">Indicator</th><th scope="col" className="num hidden sm:table-cell">Value</th><th scope="col" className="text-right sm:text-left">Signal</th></tr>
                                                </thead>
                                                <tbody>
                                                    {list.map(s => (
                                                        <tr key={s.id}>
                                                            <td className="align-top sm:min-w-[12rem]">
                                                                <p className="font-semibold text-fg">{s.name}</p>
                                                                <p className="num sm:hidden text-sm text-fg-2 mt-0.5 break-words">{s.value}</p>
                                                                <p className="text-xs text-fg-muted mt-0.5">{s.note}</p>
                                                            </td>
                                                            <td className="num align-top whitespace-nowrap hidden sm:table-cell">{s.value}</td>
                                                            <td className="align-top text-right sm:text-left w-px"><LeanChip lean={s.lean} /></td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </Card>

                        {/* Fibonacci + pivots */}
                        <div className="grid lg:grid-cols-2 gap-5">
                            {analysis.fib && (
                                <Card title={`Fibonacci ${analysis.fib.direction === "up" ? "retracement (up-swing)" : "retracement (down-swing)"}`}>
                                    <p className="text-xs text-fg-muted mb-3">
                                        Swing <span className="num">{num(analysis.fib.swingLow.price)}</span> (low) → <span className="num">{num(analysis.fib.swingHigh.price)}</span> (high) over the last {Math.min(120, analysis.bars)} {tf === "1D" ? "days" : "weeks"}.
                                        {analysis.fib.direction === "up" ? " Pullback levels often act as support." : " Bounce levels often act as resistance."}
                                    </p>
                                    <table className="data-table">
                                        <thead><tr><th scope="col">Level</th><th scope="col" className="num">Price (Rs)</th><th scope="col" className="num">vs now</th></tr></thead>
                                        <tbody>
                                            {[...analysis.fib.retracements, ...analysis.fib.extensions].sort((a, b) => b.price - a.price).map(l => {
                                                const d = ((l.price - analysis.price) / analysis.price) * 100;
                                                const near = Math.abs(d) < 1.5;
                                                return (
                                                    <tr key={`${l.ratio}`} className={near ? "bg-accent/10 font-semibold" : ""}>
                                                        <td>{l.ratio > 1 ? `Extension ${l.label}` : l.label}{near && <span className="ml-2 text-xs text-accent">◄ price is here</span>}</td>
                                                        <td className="num">{num(l.price)}</td>
                                                        <td className="num"><ChangeBadge value={d} decimals={1} showArrow={false} /></td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </Card>
                            )}
                            <Card title="Pivot points & support / resistance">
                                {analysis.pivots && (
                                    <table className="data-table mb-4">
                                        <thead><tr><th scope="col">Level</th><th scope="col" className="num">Price (Rs)</th><th scope="col" className="num">vs now</th></tr></thead>
                                        <tbody>
                                            {([["R3", analysis.pivots.r3], ["R2", analysis.pivots.r2], ["R1", analysis.pivots.r1], ["Pivot", analysis.pivots.pivot], ["S1", analysis.pivots.s1], ["S2", analysis.pivots.s2], ["S3", analysis.pivots.s3]] as [string, number][]).map(([k, p]) => (
                                                <tr key={k}><td className="font-semibold">{k}</td><td className="num">{num(p)}</td><td className="num"><ChangeBadge value={((p - analysis.price) / analysis.price) * 100} decimals={1} showArrow={false} /></td></tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                                <div className="grid grid-cols-2 gap-3 text-sm">
                                    <div><p className="eyebrow text-up mb-1">Support</p>{analysis.support.length ? analysis.support.map(l => <p key={l.price}><span className="num">{num(l.price)}</span> <span className="text-xs text-fg-muted">({l.touches}×)</span></p>) : <p className="text-xs text-fg-muted">None found</p>}</div>
                                    <div><p className="eyebrow text-down mb-1">Resistance</p>{analysis.resistance.length ? analysis.resistance.map(l => <p key={l.price}><span className="num">{num(l.price)}</span> <span className="text-xs text-fg-muted">({l.touches}×)</span></p>) : <p className="text-xs text-fg-muted">None found</p>}</div>
                                </div>
                                {analysis.range52 && (
                                    <div className="mt-4">
                                        <p className="text-xs text-fg-muted mb-1">52-week range: <span className="num">{num(analysis.range52.low)}</span> – <span className="num">{num(analysis.range52.high)}</span> (now at {analysis.range52.positionPct.toFixed(0)}%)</p>
                                        <div className="h-2 rounded-full bg-zinc-100 dark:bg-white/10 relative"><span className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-accent" style={{ left: `${analysis.range52.positionPct}%` }} /></div>
                                    </div>
                                )}
                            </Card>
                        </div>

                        {/* RSI + MACD */}
                        <div className="grid lg:grid-cols-2 gap-5">
                            <Card title="RSI (14)" aside={<span className="num text-sm font-semibold text-fg-muted">{num(analysis.values.rsi, 1)}</span>}>
                                <div className="h-52">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <LineChart data={sub.rsi} margin={{ top: 5, right: 8, bottom: 0, left: -18 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                                            <XAxis dataKey="time" tick={ct.tick} minTickGap={40} tickLine={false} axisLine={false} />
                                            <YAxis domain={[0, 100]} ticks={[0, 30, 50, 70, 100]} tick={ct.tick} tickLine={false} axisLine={false} />
                                            <Tooltip formatter={(v) => [typeof v === "number" ? v.toFixed(1) : v, "RSI"]} contentStyle={ct.tooltip} />
                                            <ReferenceLine y={70} stroke={ct.down} strokeDasharray="4 4" />
                                            <ReferenceLine y={30} stroke={ct.up} strokeDasharray="4 4" />
                                            <Line type="monotone" dataKey="rsi" stroke={ct.accent} strokeWidth={2} dot={false} isAnimationActive={false} />
                                        </LineChart>
                                    </ResponsiveContainer>
                                </div>
                                <p className="text-xs text-fg-muted mt-2">Above 70 = overbought (red line), below 30 = oversold (green line).</p>
                            </Card>
                            <Card title="MACD (12, 26, 9)" aside={<span className="num text-sm font-semibold text-fg-muted">hist {num(analysis.values.macdHist)}</span>}>
                                <div className="h-52">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={sub.macd} margin={{ top: 5, right: 8, bottom: 0, left: -10 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                                            <XAxis dataKey="time" tick={ct.tick} minTickGap={40} tickLine={false} axisLine={false} />
                                            <YAxis tick={ct.tick} tickLine={false} axisLine={false} />
                                            <Tooltip formatter={(v) => [typeof v === "number" ? v.toFixed(2) : v, "Histogram"]} contentStyle={ct.tooltip} />
                                            <ReferenceLine y={0} stroke={ct.axis} />
                                            <Bar dataKey="hist" isAnimationActive={false}>
                                                {sub.macd.map((d, i) => <Cell key={i} fill={(d.hist ?? 0) >= 0 ? ct.up : ct.down} />)}
                                            </Bar>
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                                <p className="text-xs text-fg-muted mt-2">Bars above zero (green) = bullish momentum, below zero (red) = bearish. Crossing zero is the crossover signal.</p>
                            </Card>
                        </div>
                    </>
                )}

                <p className="text-xs text-fg-muted flex gap-2 max-w-3xl">
                    <Info className="w-4 h-4 shrink-0 text-fg-subtle" aria-hidden />
                    <span><span className="font-semibold text-fg-2">Not financial advice.</span> This is an automatic summary of past price action using standard indicators. Indicators lag, often disagree, and can&apos;t see earnings, news or liquidity. Use it to structure your own research, never as the only reason to buy or sell. Price data: Yahoo Finance (daily, may be delayed).</span>
                </p>
            </main>
        </div>
    );
}

export default function AnalysisPage() {
    return (
        <Suspense fallback={<div className="p-8 text-sm text-fg-muted">Loading…</div>}>
            <AnalysisInner />
        </Suspense>
    );
}
