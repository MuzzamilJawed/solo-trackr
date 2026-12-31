"use client";

import { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, ArrowRightLeft, ChevronDown, CircleDollarSign, X } from "lucide-react";

// er-api gives rates as "units of CODE per 1 USD". Converting A→B:
//   result = amount * rates[B] / rates[A]
const PRIORITY = ["USD", "EUR", "GBP", "PKR", "JPY", "AUD", "CAD", "CHF", "CNY", "SAR", "AED", "INR"];

let _dn: Intl.DisplayNames | null = null;
const nameOf = (code: string): string => {
    try { _dn = _dn || new Intl.DisplayNames(["en"], { type: "currency" }); return _dn.of(code) || code; }
    catch { return code; }
};

export default function CurrencyConverter() {
    const [rates, setRates] = useState<Record<string, number>>({});
    const [open, setOpen] = useState(false);
    const [mounted, setMounted] = useState(false);
    const [from, setFrom] = useState("USD");
    const [to, setTo] = useState("PKR");
    const [amount, setAmount] = useState("1");

    useEffect(() => setMounted(true), []);

    useEffect(() => {
        let cancelled = false;
        fetch("/api/forex/rates")
            .then(r => r.json())
            .then(j => { if (!cancelled && j?.success) setRates(j.rates || {}); })
            .catch(() => { });
        return () => { cancelled = true; };
    }, []);

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open]);

    const codes = useMemo(() => {
        const all = Object.keys(rates).filter(c => rates[c] > 0);
        const set = new Set(PRIORITY);
        return [...PRIORITY.filter(c => all.includes(c)), ...all.filter(c => !set.has(c)).sort()];
    }, [rates]);

    const amt = parseFloat(amount) || 0;
    const rate = (rates[from] && rates[to]) ? rates[to] / rates[from] : null;   // 1 from = rate to
    const result = rate != null ? amt * rate : null;
    const inverse = rate ? 1 / rate : null;

    const fmt = (v: number | null, d = 2) => v == null ? "—" : v.toLocaleString(undefined, { minimumFractionDigits: v !== 0 && Math.abs(v) < 1 ? 4 : d, maximumFractionDigits: v !== 0 && Math.abs(v) < 1 ? 6 : d });

    // Quick reference: 1 USD in a few popular currencies
    const quick = ["PKR", "EUR", "GBP"].map(c => ({ code: c, val: (rates.USD && rates[c]) ? rates[c] / rates.USD : null }));

    const swap = () => { setFrom(to); setTo(from); };

    return (
        <>
            {/* Summary card — opens the full converter */}
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-haspopup="dialog"
                className="card w-full text-left p-4 sm:p-5 hover:border-accent/40 transition-colors group"
            >
                <div className="flex items-center justify-between gap-2 mb-3">
                    <p className="eyebrow">Quick rates</p>
                    <span className="link-action min-h-0">Open converter <ArrowRight className="w-4 h-4" aria-hidden /></span>
                </div>
                <dl className="space-y-2">
                    {quick.map(q => (
                        <div key={q.code} className="flex items-center justify-between gap-3">
                            <dt className="text-sm text-fg-muted">1 USD</dt>
                            <dd className="num text-sm font-semibold text-fg">{fmt(q.val)} <span className="text-fg-muted font-normal">{q.code}</span></dd>
                        </div>
                    ))}
                </dl>
            </button>

            {/* Modal — portaled to body to escape the sticky column's stacking context */}
            {mounted && open && createPortal(
                <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200" onClick={() => setOpen(false)} />
                    <div role="dialog" aria-modal="true" aria-labelledby="converter-title" className="card-float relative w-full max-w-md p-5 sm:p-6 space-y-5 animate-in zoom-in-95 fade-in duration-200">
                        <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                                <span className="text-accent" aria-hidden><ArrowRightLeft className="w-5 h-5" /></span>
                                <div>
                                    <h3 id="converter-title" className="section-title text-fg">Currency converter</h3>
                                    <p className="page-subtitle">Live cross rates</p>
                                </div>
                            </div>
                            <button type="button" onClick={() => setOpen(false)} aria-label="Close converter" className="btn btn-ghost min-w-11 min-h-11 px-0 -mr-2 -mt-1"><X className="w-5 h-5" aria-hidden /></button>
                        </div>

                        {/* Amount */}
                        <div>
                            <label htmlFor="converter-amount" className="eyebrow">Amount</label>
                            <input
                                id="converter-amount"
                                type="number"
                                inputMode="decimal"
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                className="field num mt-1.5"
                            />
                        </div>

                        {/* From / swap / To */}
                        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                            <CurrencySelect label="From" value={from} onChange={setFrom} codes={codes} />
                            <button type="button" onClick={swap} title="Swap" aria-label="Swap currencies" className="btn btn-secondary min-w-11 min-h-11 px-0"><ArrowRightLeft className="w-4 h-4" aria-hidden /></button>
                            <CurrencySelect label="To" value={to} onChange={setTo} codes={codes} />
                        </div>

                        {/* Result */}
                        <div className="card-inset p-4" aria-live="polite">
                            <p className="eyebrow">{fmt(amt)} {from} =</p>
                            <p className="num kpi-value text-fg mt-1 break-words">
                                {fmt(result, 2)} <span className="text-base font-semibold text-fg-muted">{to}</span>
                            </p>
                            <div className="mt-3 pt-3 border-t border-zinc-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
                                <span className="num">1 {from} = {fmt(rate, 4)} {to}</span>
                                <span className="num">1 {to} = {fmt(inverse, 4)} {from}</span>
                            </div>
                        </div>

                        <p className="text-xs text-fg-muted text-center">Indicative mid-market rates, not for settlement.</p>
                    </div>
                </div>,
                document.body
            )}
        </>
    );
}

function CurrencySelect({ label, value, onChange, codes }: { label: string; value: string; onChange: (v: string) => void; codes: string[] }) {
    const id = `converter-${label.toLowerCase()}`;
    return (
        <div className="min-w-0">
            <label htmlFor={id} className="eyebrow">{label}</label>
            <div className="relative mt-1.5">
                <CircleDollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle pointer-events-none" aria-hidden />
                <select
                    id={id}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    className="field pl-9 pr-8 appearance-none cursor-pointer truncate"
                >
                    {codes.map(c => <option key={c} value={c}>{c} — {nameOf(c)}</option>)}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle pointer-events-none" aria-hidden />
            </div>
        </div>
    );
}
