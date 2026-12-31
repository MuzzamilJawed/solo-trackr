"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, ClipboardList, Download, RefreshCw, WalletCards, X } from "lucide-react";
import CurrencyToggle from "../../components/CurrencyToggle";
import FitText from "../../components/FitText";
import PageHeader from "../../components/PageHeader";
import SectionHeader from "../../components/SectionHeader";
import ChangeBadge from "../../components/ChangeBadge";
import { useCurrency } from "../../context/CurrencyContext";
import { useToast } from "../../context/ToastContext";
import { brokerageAmount, computeHoldings, computePortfolioTotals, fetchTxns, txnsToCsv, valueHoldings, type Txn } from "../../lib/portfolio";
import { convertAmount, currencySymbol } from "../../lib/currency";
import { fetchAllPrices, priceIn, priceKey, type PriceBook } from "../../lib/prices";

type ReportView = "ledger" | "pnl" | "cashflow";

const reportOptions: { value: ReportView; label: string; title: string; description: string }[] = [
    { value: "ledger", label: "Ledger", title: "Complete ledger", description: "Every past and present trade" },
    { value: "pnl", label: "P&L", title: "Profit & loss", description: "Realized and open performance" },
    { value: "cashflow", label: "Cash flow", title: "Monthly cash flow", description: "Money in, money out, and fees" },
];

const formatDate = (value: string) => {
    const [year, month, day] = value.split("-");
    return year && month && day ? `${day}/${month}/${year}` : value;
};

export default function PortfolioReportsPage() {
    const { currency: displayCur, rates } = useCurrency();
    const { info } = useToast();
    const [reportView, setReportView] = useState<ReportView>("ledger");
    const [txns, setTxns] = useState<Txn[]>([]);
    const [book, setBook] = useState<PriceBook>({ map: {}, rate: 278, updated: "" });
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [loading, setLoading] = useState(true);
    const [pricing, setPricing] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    // The ledger (fast, from the account) renders as soon as it lands; live
    // prices (slow, many feeds) only feed the P&L view and arrive after.
    const reload = useCallback(async () => {
        setRefreshing(true);
        setPricing(true);
        const prices = fetchAllPrices({ liveHoldings: true, onProgress: setBook })
            .then(setBook)
            .catch(() => undefined)
            .finally(() => setPricing(false));
        try {
            setTxns(await fetchTxns());
        } finally {
            setLoading(false);
        }
        await prices;
        setRefreshing(false);
    }, []);

    useEffect(() => {
        reload();
        const handlePortfolioUpdate = () => reload();
        window.addEventListener("portfolio", handlePortfolioUpdate);
        return () => window.removeEventListener("portfolio", handlePortfolioUpdate);
    }, [reload]);

    const fxRates = useMemo(() => ({ ...rates, PKR: book.rate || rates.PKR, USD: 1 }), [book.rate, rates]);
    const convert = useCallback(
        (amount: number, currency: string) => convertAmount(amount, currency, displayCur, fxRates) ?? 0,
        [displayCur, fxRates],
    );
    const fmt = useCallback((amount: number | null | undefined, currency = displayCur) => (
        amount == null
            ? "—"
            // Whole units from 1,000 up, two decimals below.
            : `${amount < 0 ? "−" : ""}${currencySymbol(currency)}${Math.abs(amount).toLocaleString(undefined, Math.abs(amount) >= 1000 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    ), [displayCur]);
    const fmtDisplay = (amount: number) => fmt(amount, displayCur);
    /** Money-mode formatter for ChangeBadge: absolute value, sign goes in front. */
    const absMoney = (currency: string) => (abs: number) => fmt(abs, currency);

    const filteredTxns = useMemo(() => [...txns]
        .filter(t => (!from || t.date >= from) && (!to || t.date <= to))
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)), [from, to, txns]);

    const reportTotals = useMemo(() => {
        let bought = 0;
        let sold = 0;
        let fees = 0;
        let net = 0;
        filteredTxns.forEach(t => {
            const gross = convert(t.quantity * t.price, t.currency);
            const fee = convert(brokerageAmount(t), t.currency);
            fees += fee;
            if (t.type === "BUY") {
                bought += gross;
                net -= gross + fee;
            } else {
                sold += gross;
                net += gross - fee;
            }
        });
        return { bought, sold, fees, net };
    }, [convert, filteredTxns]);

    const derived = useMemo(() => computeHoldings(txns), [txns]);
    const positionRows = useMemo(() => valueHoldings(derived.holdings, holding => {
        const quote = book.map[priceKey(holding.assetType, holding.symbol)];
        return { price: priceIn(quote, holding.currency, book.rate), changePct: quote?.changePct ?? null, name: quote?.name };
    }), [book, derived.holdings]);

    // Same totals as the Portfolio screen and dashboard (lib/portfolio).
    const pnlTotals = useMemo(
        () => computePortfolioTotals(positionRows, derived.realized, (amount, currency) => convert(amount, currency)),
        [convert, derived.realized, positionRows],
    );

    const cashFlowRows = useMemo(() => {
        const byMonth = new Map<string, { bought: number; sold: number; fees: number; net: number }>();
        filteredTxns.forEach(t => {
            const month = t.date.slice(0, 7);
            const current = byMonth.get(month) || { bought: 0, sold: 0, fees: 0, net: 0 };
            const gross = convert(t.quantity * t.price, t.currency);
            const fee = convert(brokerageAmount(t), t.currency);
            current.fees += fee;
            if (t.type === "BUY") {
                current.bought += gross;
                current.net -= gross + fee;
            } else {
                current.sold += gross;
                current.net += gross - fee;
            }
            byMonth.set(month, current);
        });
        return Array.from(byMonth.entries()).sort(([a], [b]) => b.localeCompare(a)).map(([month, values]) => ({ month, ...values }));
    }, [convert, filteredTxns]);

    const downloadReport = () => {
        if (filteredTxns.length === 0) {
            info("There are no records to export");
            return;
        }
        const blob = new Blob([txnsToCsv(filteredTxns)], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `portfolio-report-${from || "all"}_to_${to || "present"}.csv`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
    };

    const activeReport = reportOptions.find(option => option.value === reportView) || reportOptions[0];

    const tabBtn = "min-h-11 sm:min-h-9 flex-1 sm:flex-none";

    return (
        <div className="min-h-screen text-fg">
            <PageHeader
                title="Reports"
                icon={<ClipboardList />}
                subtitle={activeReport.description}
                actions={
                    <>
                        <button onClick={reload} disabled={refreshing} className="btn btn-ghost min-h-11 min-w-11 px-0 sm:px-3" aria-label="Refresh report data" title="Refresh report data">
                            <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden /> <span className="hidden sm:inline">Refresh</span>
                        </button>
                        <CurrencyToggle />
                    </>
                }
            >
                <div className="segmented flex sm:inline-flex w-full sm:w-auto" role="tablist" aria-label="Report">
                    {reportOptions.map(option => (
                        <button key={option.value} type="button" role="tab" aria-selected={reportView === option.value} onClick={() => setReportView(option.value)} className={tabBtn}>
                            {option.label}
                        </button>
                    ))}
                </div>
            </PageHeader>

            <main className="page-shell mx-auto p-4 sm:p-8 space-y-6 sm:space-y-8">
                {/* Period + export toolbar */}
                <div className="card p-3 sm:p-4 flex flex-wrap items-end gap-3">
                    <div className="min-w-0 flex-1 basis-[8.5rem] sm:flex-none sm:w-48">
                        <label htmlFor="report-from" className="eyebrow block mb-1.5">From</label>
                        <input id="report-from" type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} className="field" />
                    </div>
                    <div className="min-w-0 flex-1 basis-[8.5rem] sm:flex-none sm:w-48">
                        <label htmlFor="report-to" className="eyebrow block mb-1.5">To</label>
                        <input id="report-to" type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)} className="field" />
                    </div>
                    {(from || to) && (
                        <button type="button" onClick={() => { setFrom(""); setTo(""); }} className="btn btn-ghost min-h-11" aria-label="Clear date range">
                            <X className="w-4 h-4" aria-hidden /> Clear
                        </button>
                    )}
                    <button type="button" onClick={downloadReport} disabled={loading || filteredTxns.length === 0} className="btn btn-secondary min-h-11 w-full sm:w-auto sm:ml-auto" title="Download the records in this period as CSV">
                        <Download className="w-4 h-4" aria-hidden /> Export CSV
                    </button>
                </div>

                <SectionHeader
                    title={activeReport.title}
                    subtitle={loading ? "Loading records…" : `${filteredTxns.length} record${filteredTxns.length === 1 ? "" : "s"}${from || to ? " in the selected period" : " in total"}`}
                    action={{ label: "Open portfolio", href: "/portfolio" }}
                />

                {loading ? (
                    <div className="space-y-4" aria-busy="true" aria-label="Loading portfolio records">
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                            {[0, 1, 2, 3].map(i => (
                                <div key={i} className="card p-4 space-y-3">
                                    <div className="h-3 w-16 rounded bg-zinc-100 dark:bg-white/5 animate-pulse" />
                                    <div className="h-6 w-28 max-w-full rounded-md bg-zinc-100 dark:bg-white/5 animate-pulse" />
                                </div>
                            ))}
                        </div>
                        <div className="card p-4 sm:p-6 space-y-3">
                            {[0, 1, 2, 3, 4].map(i => <div key={i} className="h-9 rounded-lg bg-zinc-100 dark:bg-white/5 animate-pulse" />)}
                        </div>
                    </div>
                ) : txns.length === 0 ? (
                    <div className="card-empty py-16 px-4 flex flex-col items-center text-center gap-3">
                        <WalletCards className="w-8 h-8 text-fg-subtle" strokeWidth={1.75} aria-hidden />
                        <p className="text-sm text-fg-muted">No portfolio records yet</p>
                        <Link href="/portfolio" className="btn btn-primary btn-lg">Add your first trade</Link>
                    </div>
                ) : reportView === "ledger" ? (
                    <section className="space-y-4" aria-label="Complete ledger">
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                            {[
                                { label: "Bought", value: fmtDisplay(reportTotals.bought) },
                                { label: "Sold", value: fmtDisplay(reportTotals.sold) },
                                { label: "Brokerage", value: fmtDisplay(reportTotals.fees) },
                            ].map(tile => (
                                <div key={tile.label} className="card p-4 min-w-0">
                                    <p className="eyebrow mb-1">{tile.label}</p>
                                    <FitText className="kpi-value num text-fg">{tile.value}</FitText>
                                </div>
                            ))}
                            <div className="card p-4 min-w-0">
                                <p className="eyebrow mb-1">Net cash flow</p>
                                <FitText className="kpi-value"><ChangeBadge value={reportTotals.net} format={absMoney(displayCur)} showArrow={false} /></FitText>
                                <p className="text-[11px] leading-snug text-fg-subtle mt-1">Sold minus bought, after fees</p>
                            </div>
                        </div>
                        {filteredTxns.length === 0 ? (
                            <div className="card-empty py-14 text-center text-sm text-fg-muted">No records in this date range</div>
                        ) : (
                            <div className="card overflow-hidden">
                                {/* Phones: one row per trade, net cash always visible. */}
                                <ul className="sm:hidden divide-y divide-zinc-100 dark:divide-white/5">
                                    {filteredTxns.map(t => {
                                        const gross = t.quantity * t.price;
                                        const fee = brokerageAmount(t);
                                        const net = t.type === "BUY" ? -(gross + fee) : gross - fee;
                                        return (
                                            <li key={t.id} className="px-4 py-3 flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <p className="text-sm flex items-center gap-1.5 min-w-0">
                                                        <span className="num text-fg-muted">{formatDate(t.date)}</span>
                                                        <span className={`text-[11px] font-semibold px-1.5 py-0.5 rounded ${t.type === "BUY" ? "bg-accent/10 text-accent" : "bg-zinc-500/10 text-fg-2"}`}>{t.type === "BUY" ? "Buy" : "Sell"}</span>
                                                        <span className="font-semibold truncate">{t.symbol}</span>
                                                    </p>
                                                    <p className="text-xs text-fg-muted mt-0.5 truncate">
                                                        <span className="num">{t.quantity.toLocaleString(undefined, { maximumFractionDigits: 6 })}</span> @ <span className="num">{fmt(t.price, t.currency)}</span> · fee <span className="num">{fmt(fee, t.currency)}</span>
                                                    </p>
                                                </div>
                                                <ChangeBadge value={net} format={absMoney(t.currency)} showArrow={false} className="text-sm shrink-0" />
                                            </li>
                                        );
                                    })}
                                </ul>
                                <div className="hidden sm:block table-scroll">
                                    <table className="data-table">
                                        <thead>
                                            <tr>
                                                <th>Date</th>
                                                <th>Trade</th>
                                                <th>Asset</th>
                                                <th className="num">Qty</th>
                                                <th className="num">Price</th>
                                                <th className="num hidden md:table-cell">Gross</th>
                                                <th className="num hidden lg:table-cell">Brokerage</th>
                                                <th className="num">Net cash</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {filteredTxns.map(t => {
                                                const gross = t.quantity * t.price;
                                                const fee = brokerageAmount(t);
                                                const net = t.type === "BUY" ? -(gross + fee) : gross - fee;
                                                return (
                                                    <tr key={t.id}>
                                                        <td className="num !text-left text-fg-muted whitespace-nowrap">{formatDate(t.date)}</td>
                                                        <td><span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${t.type === "BUY" ? "bg-accent/10 text-accent" : "bg-zinc-500/10 text-fg-2"}`}>{t.type === "BUY" ? "Buy" : "Sell"}</span></td>
                                                        <td><div className="font-semibold">{t.symbol}</div><div className="text-xs text-fg-muted">{t.assetType} · {t.currency}</div></td>
                                                        <td className="num">{t.quantity.toLocaleString(undefined, { maximumFractionDigits: 6 })}</td>
                                                        <td className="num">{fmt(t.price, t.currency)}</td>
                                                        <td className="num hidden md:table-cell">{fmt(gross, t.currency)}</td>
                                                        <td className="num hidden lg:table-cell text-fg-muted">{fmt(fee, t.currency)}</td>
                                                        <td className="num whitespace-nowrap"><ChangeBadge value={net} format={absMoney(t.currency)} showArrow={false} /></td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}
                    </section>
                ) : reportView === "pnl" ? (
                    <section className="space-y-4" aria-label="Profit and loss">
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                            <div className="card p-4 min-w-0">
                                <p className="eyebrow mb-1">Open cost basis</p>
                                <FitText className="kpi-value num text-fg">{fmtDisplay(pnlTotals.invested)}</FitText>
                                <p className="text-[11px] leading-snug text-fg-subtle mt-1">What you paid for shares you still hold</p>
                            </div>
                            <div className="card p-4 min-w-0">
                                <p className="eyebrow mb-1">Current value</p>
                                <FitText className="kpi-value num text-fg">{pricing ? <span className="text-fg-subtle">…</span> : fmtDisplay(pnlTotals.value)}</FitText>
                                <p className="text-[11px] leading-snug text-fg-subtle mt-1">{pricing ? "Loading live prices…" : "Those shares at today's price"}</p>
                            </div>
                            <div className="card p-4 min-w-0">
                                <p className="eyebrow mb-1">Realized P/L</p>
                                <FitText className="kpi-value"><ChangeBadge value={pnlTotals.realized} format={absMoney(displayCur)} showArrow={false} /></FitText>
                                <p className="text-[11px] leading-snug text-fg-subtle mt-1">Locked in from shares you sold</p>
                            </div>
                            <div className="card p-4 min-w-0">
                                <p className="eyebrow mb-1">Total P/L</p>
                                <FitText className="kpi-value">{pricing ? <span className="num text-fg-subtle">…</span> : <ChangeBadge value={pnlTotals.total} format={absMoney(displayCur)} showArrow={false} />}</FitText>
                                {!pricing && pnlTotals.totalPct != null && <ChangeBadge value={pnlTotals.totalPct} variant="pill" className="mt-1.5" />}
                                <p className="text-[11px] leading-snug text-fg-subtle mt-1">Unrealized plus realized</p>
                            </div>
                        </div>
                        <div className="card p-4 sm:p-6">
                            <SectionHeader as="h3" title="Current positions" icon={<BarChart3 />} subtitle="Unrealized P/L: gain or loss on each open position at today's price" />
                            <ul className="sm:hidden divide-y divide-zinc-100 dark:divide-white/5 -mx-4">
                                {positionRows.map(row => (
                                    <li key={`${row.assetType}:${row.symbol}:${row.currency}`} className="px-4 py-3 flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="text-sm font-semibold truncate">{row.symbol} <span className="text-xs font-normal text-fg-muted">{row.assetType}</span></p>
                                            <p className="text-xs text-fg-muted mt-0.5 truncate"><span className="num">{row.quantity.toLocaleString(undefined, { maximumFractionDigits: 6 })}</span> units · cost <span className="num">{fmt(row.invested, row.currency)}</span></p>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <p className="num text-sm font-semibold">{fmt(row.value, row.currency)}</p>
                                            {row.pnl == null ? <p className="text-xs text-fg-muted">{pricing ? "Pricing…" : "No price"}</p> : <ChangeBadge value={row.pnl} format={absMoney(row.currency)} showArrow={false} className="text-xs" />}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                            <div className="hidden sm:block table-scroll -mx-6">
                                <table className="data-table">
                                    <thead><tr><th>Position</th><th className="num">Units</th><th className="num">Cost basis</th><th className="num">Current value</th><th className="num">P/L</th></tr></thead>
                                    <tbody>
                                        {positionRows.map(row => (
                                            <tr key={`${row.assetType}:${row.symbol}:${row.currency}`}>
                                                <td><span className="font-semibold">{row.symbol}</span><span className="ml-2 text-xs text-fg-muted">{row.assetType}</span></td>
                                                <td className="num">{row.quantity.toLocaleString(undefined, { maximumFractionDigits: 6 })}</td>
                                                <td className="num">{fmt(row.invested, row.currency)}</td>
                                                <td className="num">{fmt(row.value, row.currency)}</td>
                                                <td className="num whitespace-nowrap">{row.pnl == null ? <span className="text-fg-muted">{pricing ? "Pricing…" : "No price"}</span> : <ChangeBadge value={row.pnl} format={absMoney(row.currency)} showArrow={false} />}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </section>
                ) : (
                    <section className="card p-4 sm:p-6" aria-label="Monthly cash flow">
                        <p className="page-subtitle mb-4">Buys include brokerage; sells show net proceeds. Amounts in {displayCur}.</p>
                        {cashFlowRows.length === 0 ? (
                            <div className="card-empty py-14 text-center text-sm text-fg-muted">No records in this date range</div>
                        ) : (
                            <>
                                <ul className="sm:hidden divide-y divide-zinc-100 dark:divide-white/5 -mx-4">
                                    {cashFlowRows.map(row => (
                                        <li key={row.month} className="px-4 py-3 flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="num text-sm font-semibold">{row.month}</p>
                                                <p className="text-xs text-fg-muted mt-0.5">Bought <span className="num">{fmtDisplay(row.bought)}</span> · sold <span className="num">{fmtDisplay(row.sold)}</span></p>
                                                <p className="text-xs text-fg-muted">Fees <span className="num">{fmtDisplay(row.fees)}</span></p>
                                            </div>
                                            <ChangeBadge value={row.net} format={absMoney(displayCur)} showArrow={false} className="text-sm shrink-0" />
                                        </li>
                                    ))}
                                </ul>
                                <div className="hidden sm:block table-scroll -mx-6">
                                    <table className="data-table">
                                        <thead><tr><th>Month</th><th className="num">Bought</th><th className="num">Sold</th><th className="num">Brokerage</th><th className="num">Net flow</th></tr></thead>
                                        <tbody>
                                            {cashFlowRows.map(row => (
                                                <tr key={row.month}>
                                                    <td className="num !text-left font-semibold">{row.month}</td>
                                                    <td className="num">{fmtDisplay(row.bought)}</td>
                                                    <td className="num">{fmtDisplay(row.sold)}</td>
                                                    <td className="num text-fg-muted">{fmtDisplay(row.fees)}</td>
                                                    <td className="num whitespace-nowrap"><ChangeBadge value={row.net} format={absMoney(displayCur)} showArrow={false} /></td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )}
                    </section>
                )}
            </main>
        </div>
    );
}
