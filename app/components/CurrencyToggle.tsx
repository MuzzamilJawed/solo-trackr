"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftRight, Check, ChevronDown } from "lucide-react";
import { useCurrency } from "../context/CurrencyContext";
import { CURRENCIES } from "../lib/currency";

// Per-screen display-currency switcher. Renders nothing unless the user enabled
// more than one currency in Settings — with a single currency the default one
// simply displays everywhere. Never shown on PSX / NASDAQ screens: those markets
// are always quoted in PKR and USD respectively.
//
// Phones get a compact trigger. With exactly two currencies it flips between
// them in one tap; with more it opens a bottom sheet: a segmented control
// costs more width than a header has to spare, and shrinks every option to a
// sub-30px tap target as soon as a third currency is enabled. Tablets and up keep
// the segmented control (or a select once the list outgrows it).
export default function CurrencyToggle({ className = "" }: { className?: string }) {
    const { currency, setCurrency, options, canSwitch, symbolOf } = useCurrency();
    const [sheetOpen, setSheetOpen] = useState(false);
    const [mounted, setMounted] = useState(false);

    useEffect(() => setMounted(true), []);

    // Lock background scrolling and wire Escape while the sheet is up.
    useEffect(() => {
        if (!sheetOpen) return;
        const prev = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSheetOpen(false); };
        window.addEventListener("keydown", onKey);
        return () => {
            document.body.style.overflow = prev;
            window.removeEventListener("keydown", onKey);
        };
    }, [sheetOpen]);

    if (!canSwitch) return null;

    const twoWay = options.length === 2;
    const other = options.find(c => c !== currency) ?? currency;
    const nameOf = (code: string) => CURRENCIES.find(c => c.code === code)?.name ?? code;

    const sheet = sheetOpen && mounted ? createPortal(
        <div className="sm:hidden fixed inset-0 z-[160]" role="dialog" aria-modal="true" aria-label="Select display currency">
            <div
                className="sheet-scrim absolute inset-0 bg-black/50 backdrop-blur-[2px]"
                onClick={() => setSheetOpen(false)}
            />
            <div className="sheet-panel card-float absolute inset-x-0 bottom-0 max-h-[75vh] flex flex-col !rounded-b-none !rounded-t-3xl pb-safe">
                <div className="shrink-0 pt-2.5 pb-1 flex justify-center">
                    <span className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
                </div>
                <p className="shrink-0 px-5 pb-2 pt-1 eyebrow">
                    Display currency
                </p>
                <div className="overflow-y-auto px-2 pb-2">
                    {options.map(code => {
                        const active = code === currency;
                        return (
                            <button
                                key={code}
                                type="button"
                                onClick={() => { setCurrency(code); setSheetOpen(false); }}
                                aria-pressed={active}
                                className={`w-full flex items-center gap-3 px-3 py-3 min-h-[52px] rounded-2xl text-left transition-colors ${active
                                    ? "bg-accent/10"
                                    : "active:bg-zinc-100 dark:active:bg-zinc-800"
                                    }`}
                            >
                                <span className={`w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-sm font-semibold ${active
                                    ? "bg-accent text-white"
                                    : "bg-zinc-100 dark:bg-zinc-800 text-fg-muted"
                                    }`}>
                                    {symbolOf(code).trim()}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className={`block text-sm font-semibold truncate ${active ? "text-accent" : "text-fg"}`}>
                                        {code}
                                    </span>
                                    <span className="block text-xs text-fg-muted truncate">{nameOf(code)}</span>
                                </span>
                                {active && <Check className="w-5 h-5 shrink-0 text-accent" strokeWidth={3} aria-hidden />}
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>,
        document.body,
    ) : null;

    return (
        <>
            {/* Phone: compact trigger + bottom sheet */}
            <button
                type="button"
                // Two currencies: one tap flips between them. Three or more: bottom sheet.
                onClick={() => twoWay ? setCurrency(other) : setSheetOpen(true)}
                aria-haspopup={twoWay ? undefined : "dialog"}
                aria-expanded={twoWay ? undefined : sheetOpen}
                aria-label={twoWay ? `Display currency: ${currency}. Switch to ${other}` : `Display currency: ${currency}. Change`}
                title={twoWay ? `Switch to ${other}` : "Change display currency"}
                className={`btn btn-secondary sm:hidden !gap-1.5 shrink-0 !px-3 min-h-11 min-w-[4.75rem] ${className}`}
            >
                <span className="text-sm font-semibold leading-none">{currency}</span>
                {twoWay
                    ? <ArrowLeftRight className="w-3.5 h-3.5 shrink-0 text-fg-muted" strokeWidth={2.5} aria-hidden />
                    : <ChevronDown className="w-4 h-4 shrink-0 text-fg-muted" strokeWidth={2.5} aria-hidden />}
            </button>
            {sheet}

            {/* Tablet and up: segmented control, or a select once it gets crowded */}
            {options.length > 4 ? (
                <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    aria-label="Display currency"
                    title="Display currency"
                    className={`field hidden sm:block !w-auto !min-h-10 !text-sm font-semibold ${className}`}
                >
                    {options.map(code => <option key={code} value={code}>{code}</option>)}
                </select>
            ) : (
                <div
                    role="group"
                    aria-label="Display currency"
                    className={`segmented hidden sm:inline-flex shrink-0 ${className}`}
                >
                    {options.map(code => (
                        <button
                            key={code}
                            type="button"
                            onClick={() => setCurrency(code)}
                            aria-pressed={currency === code}
                            className="!min-h-8"
                        >
                            {code}
                        </button>
                    ))}
                </div>
            )}
        </>
    );
}
