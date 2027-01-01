"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useCallback } from "react";
import { Briefcase, PieChart, Plus } from "lucide-react";
import { useCurrency } from "../context/CurrencyContext";
import { convertAmount, currencySymbol } from "../lib/currency";
import { fetchTxns, computeHoldings, valueHoldings, computePortfolioTotals, type Txn } from "../lib/portfolio";
import { fetchAllPrices, priceKey, priceIn, type PriceBook } from "../lib/prices";
import FitText from "./FitText";
import SectionHeader from "./SectionHeader";
import ChangeBadge from "./ChangeBadge";

// Compact live portfolio snapshot for the dashboard — headline value + today's
// and total change. Full holdings live on the /portfolio screen.
export default function PortfolioSummary() {
    const { currency: displayCur, rates } = useCurrency();

    const [txns, setTxns] = useState<Txn[]>([]);
    const [book, setBook] = useState<PriceBook>({ map: {}, rate: 278, updated: "" });
    const [loading, setLoading] = useState(true);
    // Until the ledger lands we don't know whether there are holdings, so don't
    // flash the "No holdings yet" empty state on every dashboard load.
    const [ledgerReady, setLedgerReady] = useState(false);

    const reload = useCallback(async () => {
        try { setTxns(await fetchTxns()); } finally { setLedgerReady(true); }
    }, []);

    useEffect(() => {
        reload();
        const h = () => { reload(); };
        window.addEventListener("portfolio", h);
        return () => window.removeEventListener("portfolio", h);
    }, [reload]);

    useEffect(() => {
        let active = true;
        (async () => {
            setLoading(true);
            try {
                const b = await fetchAllPrices({ liveHoldings: true, onProgress: (p) => { if (active) { setBook(p); setLoading(false); } } });
                if (active) setBook(b);
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => { active = false; };
    }, []);

    const rate = book.rate;
    const fxRates = useMemo(() => ({ ...rates, PKR: rate || rates.PKR, USD: 1 }), [rates, rate]);
    const { holdings, realized } = useMemo(() => computeHoldings(txns), [txns]);

    const rows = useMemo(() => valueHoldings(holdings, h => {
        const info = book.map[priceKey(h.assetType, h.symbol)];
        return { price: priceIn(info, h.currency, rate), changePct: info?.changePct ?? null, name: info?.name };
    }), [holdings, book, rate]);

    const totals = useMemo(
        () => computePortfolioTotals(rows, realized, (amt, from) => convertAmount(amt, from, displayCur, fxRates) ?? 0),
        [rows, realized, displayCur, fxRates],
    );

    const cs = currencySymbol(displayCur);
    const money = (v: number) => `${cs}${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

    const hasPositions = rows.length > 0;
    const wait = loading && book.updated === "";

    return (
        <div className="card p-4 sm:p-6 flex flex-col">
            <SectionHeader as="h3" title="Portfolio" icon={<Briefcase />} action={{ label: "View portfolio", href: "/portfolio" }} />

            {!ledgerReady ? (
                <div className="space-y-4" aria-busy="true" aria-label="Loading portfolio">
                    <div className="space-y-2">
                        <div className="h-3 w-24 rounded bg-zinc-100 dark:bg-white/5 animate-pulse" />
                        <div className="h-8 w-40 rounded-md bg-zinc-100 dark:bg-white/5 animate-pulse" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        {[0, 1].map(i => <div key={i} className="card-inset h-[76px] animate-pulse" />)}
                    </div>
                </div>
            ) : !hasPositions ? (
                <div className="card-empty flex-1 flex flex-col items-center justify-center text-center px-6 py-10">
                    <PieChart className="w-8 h-8 mb-3 text-fg-subtle" strokeWidth={1.75} aria-hidden />
                    <p className="text-sm font-semibold text-fg-2 mb-1">No holdings yet</p>
                    <p className="page-subtitle mb-4 max-w-[260px]">
                        Record a buy (stocks, crypto, forex or commodities) to track live value and profit / loss here.
                    </p>
                    <Link href="/portfolio" className="btn btn-primary btn-lg"><Plus className="w-4 h-4" aria-hidden /> Add your first trade</Link>
                </div>
            ) : (
                <div className="space-y-4">
                    <div>
                        <p className="eyebrow mb-1">Current value</p>
                        <FitText className="kpi-value num text-fg">
                            {wait ? <span className="block h-8 w-40 rounded-md bg-zinc-100 dark:bg-white/5 animate-pulse" aria-label="Loading value" /> : money(totals.value)}
                        </FitText>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        {[
                            { label: "Today", val: totals.day, pct: totals.dayPct, hint: "Change in value since the last close" },
                            { label: "Total P/L", val: totals.total, pct: totals.totalPct ?? (totals.total != null && totals.invested ? (totals.total / totals.invested) * 100 : null), hint: "Profit or loss since you bought, including gains already taken on sales" },
                        ].map((m) => (
                            <div key={m.label} className="card-inset p-3 min-w-0" title={m.hint}>
                                <p className="eyebrow mb-1.5">{m.label}</p>
                                {wait ? <span className="block h-4 w-16 rounded bg-zinc-100 dark:bg-white/5 animate-pulse" aria-label="Loading" /> : (
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                        <ChangeBadge value={m.val} format={money} showArrow={false} decimals={0} className="text-sm" />
                                        {m.pct != null && <ChangeBadge value={m.pct} variant="pill" />}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>

                    <dl className="grid grid-cols-3 gap-3">
                        <div className="min-w-0">
                            <dt className="eyebrow mb-0.5" title="Gain or loss on what you still hold">Unrealized</dt>
                            <dd>{wait ? <span className="block h-4 w-16 rounded bg-zinc-100 dark:bg-white/5 animate-pulse" aria-label="Loading" /> : <ChangeBadge value={totals.unrealized} format={money} showArrow={false} decimals={0} className="text-xs" />}</dd>
                        </div>
                        <div className="min-w-0">
                            <dt className="eyebrow mb-0.5">Invested</dt>
                            <dd className="num text-xs font-semibold text-fg truncate">{money(totals.invested)}</dd>
                        </div>
                        <div className="min-w-0">
                            <dt className="eyebrow mb-0.5">Holdings</dt>
                            <dd className="num text-xs font-semibold text-fg">{rows.length}</dd>
                        </div>
                    </dl>
                </div>
            )}
        </div>
    );
}
