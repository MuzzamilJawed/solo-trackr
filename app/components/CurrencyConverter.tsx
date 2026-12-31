"use client";

import { useState, useEffect, useMemo } from "react";
import { ArrowRightLeft, ChevronDown } from "lucide-react";

// er-api gives rates as "units of CODE per 1 USD". Converting A→B:
//   result = amount * rates[B] / rates[A]
const PRIORITY = ["USD", "EUR", "GBP", "PKR", "JPY", "AUD", "CAD", "CHF", "CNY", "SAR", "AED", "INR"];
const QUICK_AMOUNTS = [1, 100, 1000];

let _dn: Intl.DisplayNames | null = null;
const nameOf = (code: string): string => {
    try { _dn = _dn || new Intl.DisplayNames(["en"], { type: "currency" }); return _dn.of(code) || code; }
    catch { return code; }
};

interface CurrencyConverterProps {
    /** Currency to convert from; follows the row picked in the rates table. */
    from?: string;
    /** Currency to convert into; follows the display-currency toggle. */
    to?: string;
}

/**
 * Inline converter card: type an amount and the answer is right there — no
 * modal to open. `from` / `to` re-seed the pickers when the page changes them
 * (e.g. tapping EUR in the table converts EUR → PKR).
 */
export default function CurrencyConverter({ from: fromProp = "USD", to: toProp = "PKR" }: CurrencyConverterProps) {
    const [rates, setRates] = useState<Record<string, number>>({});
    const [state, setState] = useState<"loading" | "ok" | "error">("loading");
    const [from, setFrom] = useState(fromProp);
    const [to, setTo] = useState(toProp === fromProp ? (fromProp === "USD" ? "PKR" : "USD") : toProp);
    const [amount, setAmount] = useState("1");

    // Follow the page's selection without fighting a manual pick in between.
    const [seed, setSeed] = useState(`${fromProp}|${toProp}`);
    if (seed !== `${fromProp}|${toProp}`) {
        setSeed(`${fromProp}|${toProp}`);
        setFrom(fromProp);
        setTo(toProp === fromProp ? (fromProp === "USD" ? "PKR" : "USD") : toProp);
    }

    useEffect(() => {
        let cancelled = false;
        fetch("/api/forex/rates")
            .then(r => r.json())
            .then(j => {
                if (cancelled) return;
                if (j?.success) { setRates(j.rates || {}); setState("ok"); } else setState("error");
            })
            .catch(() => { if (!cancelled) setState("error"); });
        return () => { cancelled = true; };
    }, []);

    const codes = useMemo(() => {
        const all = Object.keys(rates).filter(c => rates[c] > 0);
        const set = new Set(PRIORITY);
        return [...PRIORITY.filter(c => all.includes(c)), ...all.filter(c => !set.has(c)).sort()];
    }, [rates]);

    const amt = parseFloat(amount) || 0;
    const rate = (rates[from] && rates[to]) ? rates[to] / rates[from] : null;   // 1 from = rate to
    const result = rate != null ? amt * rate : null;
    const inverse = rate ? 1 / rate : null;

    // Whole units from 1,000 up; small rates keep enough digits to be useful.
    const fmt = (v: number | null) => {
        if (v == null) return "—";
        const a = Math.abs(v);
        const opts = a >= 1000 ? { maximumFractionDigits: 0 }
            : a >= 1 || a === 0 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
                : { minimumFractionDigits: 4, maximumFractionDigits: 6 };
        return v.toLocaleString(undefined, opts);
    };

    const swap = () => { setFrom(to); setTo(from); };

    return (
        <section className="card p-4 sm:p-6" aria-labelledby="converter-title">
            <div className="flex items-start justify-between gap-3 mb-4">
                <div className="min-w-0">
                    <h2 id="converter-title" className="section-title text-fg">Convert</h2>
                    <p className="page-subtitle mt-0.5">Mid-market rates, for reference only</p>
                </div>
                <span className="text-accent shrink-0 mt-0.5 [&>svg]:w-[18px] [&>svg]:h-[18px]" aria-hidden><ArrowRightLeft /></span>
            </div>

            <div className="space-y-3">
                <div>
                    <label htmlFor="converter-amount" className="eyebrow">Amount</label>
                    <div className="relative mt-1.5">
                        <input
                            id="converter-amount"
                            type="number"
                            inputMode="decimal"
                            min={0}
                            value={amount}
                            onChange={(e) => setAmount(e.target.value)}
                            onFocus={(e) => e.currentTarget.select()}
                            className="field num pr-16"
                        />
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-fg-muted pointer-events-none">{from}</span>
                    </div>
                    <div className="mt-2 flex gap-1.5" role="group" aria-label="Quick amounts">
                        {QUICK_AMOUNTS.map(q => (
                            <button
                                key={q}
                                type="button"
                                onClick={() => setAmount(String(q))}
                                aria-pressed={amt === q}
                                className={`btn btn-sm num min-h-11 sm:min-h-9 flex-1 ${amt === q ? "btn-primary" : "btn-secondary"}`}
                            >
                                {q.toLocaleString()}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                    <CurrencySelect label="From" value={from} onChange={setFrom} codes={codes} />
                    <button type="button" onClick={swap} title="Swap currencies" aria-label="Swap currencies" className="btn btn-secondary min-w-11 min-h-11 px-0">
                        <ArrowRightLeft className="w-4 h-4" aria-hidden />
                    </button>
                    <CurrencySelect label="To" value={to} onChange={setTo} codes={codes} />
                </div>

                <div className="card-inset p-4" aria-live="polite">
                    {state === "error" ? (
                        <p className="text-sm text-fg-muted">Rates are unavailable right now. Try again in a moment.</p>
                    ) : state === "loading" ? (
                        <div className="space-y-2" aria-busy="true">
                            <div className="h-3 w-24 rounded bg-zinc-100 dark:bg-white/10 animate-pulse" />
                            <div className="h-8 w-40 rounded bg-zinc-100 dark:bg-white/10 animate-pulse" />
                        </div>
                    ) : (
                        <>
                            <p className="text-xs text-fg-muted num">{fmt(amt)} {from} =</p>
                            <p className="num kpi-value text-fg mt-1 break-words">
                                {fmt(result)} <span className="text-base font-semibold text-fg-muted">{to}</span>
                            </p>
                            <p className="mt-2 pt-2 border-t border-zinc-200 dark:border-white/10 text-xs text-fg-muted num">
                                1 {from} = {fmt(rate)} {to} · 1 {to} = {fmt(inverse)} {from}
                            </p>
                        </>
                    )}
                </div>
            </div>
        </section>
    );
}

function CurrencySelect({ label, value, onChange, codes }: { label: string; value: string; onChange: (v: string) => void; codes: string[] }) {
    const id = `converter-${label.toLowerCase()}`;
    // Keep the current code selectable before the rate list arrives.
    const options = codes.includes(value) ? codes : [value, ...codes];
    return (
        <div className="min-w-0">
            <label htmlFor={id} className="eyebrow">{label}</label>
            <div className="relative mt-1.5">
                <select
                    id={id}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    className="field pr-8 appearance-none cursor-pointer truncate font-semibold"
                    title={nameOf(value)}
                >
                    {options.map(c => <option key={c} value={c}>{c} — {nameOf(c)}</option>)}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle pointer-events-none" aria-hidden />
            </div>
        </div>
    );
}
