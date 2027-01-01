"use client";

import { useEffect, useState } from "react";
import { Target, Trash2, X } from "lucide-react";
import { dayRangePosition } from "../lib/stockSignals";
import { getMetalTarget, setMetalTarget, type MetalTarget } from "../lib/stockPrefs";
import { useCurrency } from "../context/CurrencyContext";
import { rateOf } from "../lib/currency";
import FitText from "./FitText";
import ChangeBadge from "./ChangeBadge";

interface MetalStatCardProps {
    metal: "GOLD" | "SILVER";
    label: string;
    icon: string;
    baseUnit: MetalUnit;      // unit used by currentPrice and stored targets
    currentPrice?: number;    // PKR
    change?: number;          // PKR
    changePercent?: number;
    low52?: number | null;    // PKR
    high52?: number | null;   // PKR
    accent: string;           // dot colour class, e.g. "bg-amber-500"
    /** Implied USD→PKR rate from the metal feed (keeps PKR↔USD in step with it). */
    pkrPerUsd?: number;
}

type MetalUnit = "Gram" | "Tola" | "Ounce" | "Kg";

const UNIT_GRAMS: Record<MetalUnit, number> = {
    Gram: 1,
    Tola: 11.6638,
    Ounce: 31.1035,
    Kg: 1000,
};

const UNIT_LABELS: Record<MetalUnit, string> = {
    Gram: "gram",
    Tola: "tola",
    Ounce: "ounce",
    Kg: "kg",
};

export default function MetalStatCard({
    metal, label, baseUnit, currentPrice, change = 0, changePercent = 0, low52, high52, accent, pkrPerUsd,
}: MetalStatCardProps) {
    // Every figure arrives in PKR; targets are stored in PKR too. `fx` scales
    // PKR into whichever currency the user is viewing.
    const { currency, sym, rates } = useCurrency();
    const usdPkr = pkrPerUsd && pkrPerUsd > 0 ? pkrPerUsd : rateOf(rates, "PKR");
    const fx = currency === "PKR" ? 1 : rateOf(rates, currency) / usdPkr;
    const show = (v?: number | null) => (v == null ? null : v * fx);

    const [target, setTargetState] = useState<MetalTarget | null>(null);
    const [editing, setEditing] = useState(false);
    const [input, setInput] = useState("");
    const [selectedUnit, setSelectedUnit] = useState<MetalUnit>(baseUnit);

    useEffect(() => {
        const load = () => setTargetState(getMetalTarget(metal));
        load();
        window.addEventListener("stockprefs", load);
        return () => window.removeEventListener("stockprefs", load);
    }, [metal]);

    const rangePos = dayRangePosition(low52 ?? undefined, high52 ?? undefined, currentPrice);
    const unitRatio = UNIT_GRAMS[selectedUnit] / UNIT_GRAMS[baseUnit];
    const toSelectedUnit = (value?: number | null) => value == null ? null : value * unitRatio;
    const selectedPrice = toSelectedUnit(currentPrice);
    const selectedChange = toSelectedUnit(change);

    // Target status
    let hit = false, awayPct: number | null = null;
    if (target && currentPrice) {
        hit = target.dir === "above" ? currentPrice >= target.value : currentPrice <= target.value;
        awayPct = ((target.value - currentPrice) / currentPrice) * 100;
    }

    const save = () => {
        // Targets stay normalized to the feed's base unit while the editor follows the selected unit.
        const v = parseFloat(input.replace(/,/g, ""));
        const baseValue = Number.isFinite(v) && v > 0 ? (v / fx) / unitRatio : null;
        setMetalTarget(metal, baseValue, currentPrice || 0);
        setEditing(false);
    };

    const fmt = (n?: number | null) =>
        n == null ? "—" : n.toLocaleString(undefined, { maximumFractionDigits: Math.abs(n) < 100 ? 2 : 0 });
    const fmtPkr = (n?: number | null) => fmt(show(toSelectedUnit(n)));
    // Pakistani buyers think in tola and gram: show the other one under the price.
    const altUnit: MetalUnit = selectedUnit === "Tola" ? "Gram" : "Tola";
    const altPrice = currentPrice == null ? null : currentPrice * (UNIT_GRAMS[altUnit] / UNIT_GRAMS[baseUnit]);

    return (
        <div className="card p-4 sm:p-6">
            <div className="flex items-start justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${accent}`} aria-hidden />
                    <h3 className="text-sm sm:text-base font-semibold text-fg truncate">{label}</h3>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                    <label className="sr-only" htmlFor={`${metal.toLowerCase()}-unit`}>Price unit</label>
                    <select
                        id={`${metal.toLowerCase()}-unit`}
                        value={selectedUnit}
                        onChange={(event) => setSelectedUnit(event.target.value as MetalUnit)}
                        aria-label={`${label} price unit`}
                        className="field !min-h-11 sm:!min-h-9 !w-auto !pl-3 !pr-2 !text-sm cursor-pointer"
                    >
                        {(Object.keys(UNIT_LABELS) as MetalUnit[]).map(unit => <option key={unit} value={unit}>per {UNIT_LABELS[unit]}</option>)}
                    </select>
                    {!editing && (target ? (
                        <button
                            onClick={() => { setInput(String(Number(((show(toSelectedUnit(target.value)) ?? 0)).toFixed(2)))); setEditing(true); }}
                            title={hit ? "Target reached — tap to edit" : "Tap to edit your price target"}
                            className={`btn btn-sm ${hit ? "bg-accent/10 text-accent" : "btn-secondary"}`}
                        >
                            <Target className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden />
                            {hit ? "Target hit" : (
                                <>
                                    <span className="num">{sym}{fmtPkr(target.value)}</span>
                                    {awayPct != null && (
                                        <span className="num text-fg-muted">{(awayPct > 0 ? "+" : awayPct < 0 ? "−" : "") + Math.abs(awayPct).toFixed(1)}%</span>
                                    )}
                                </>
                            )}
                        </button>
                    ) : (
                        <button
                            onClick={() => { setInput(""); setEditing(true); }}
                            title="Set a price target"
                            aria-label={`Set a ${label} price target`}
                            className="btn-icon border border-zinc-200 dark:border-white/10"
                        >
                            <Target strokeWidth={2} aria-hidden />
                        </button>
                    ))}
                </div>
            </div>

            <div className="flex items-end justify-between gap-3 mb-3 sm:mb-4">
                <div className="min-w-0 flex-1">
                    <p className="eyebrow mb-1">Price per {UNIT_LABELS[selectedUnit]}</p>
                    <FitText className="kpi-value num text-fg leading-none">
                        <span className="text-base font-semibold mr-1 text-fg-2">{sym}</span>{fmt(show(selectedPrice))}
                    </FitText>
                    {altPrice != null && (
                        <p className="mt-1.5 text-sm text-fg-2">
                            <span className="num font-semibold text-fg">{sym}{fmt(show(altPrice))}</span> per {UNIT_LABELS[altUnit]}
                        </p>
                    )}
                </div>
                <div className="text-right shrink-0 flex flex-col items-end gap-1">
                    <ChangeBadge value={changePercent} variant="pill" />
                    {/* The absolute move only adds information when there is one. */}
                    {Math.abs(show(selectedChange || 0) ?? 0) >= 0.005 && (
                        <ChangeBadge
                            value={show(selectedChange || 0)}
                            showArrow={false}
                            format={(a) => `${sym}${a.toLocaleString(undefined, { maximumFractionDigits: a < 100 ? 2 : 0 })}`}
                            className="text-xs"
                        />
                    )}
                </div>
            </div>

            {/* 52-week range bar */}
            <div>
                <div className="flex items-center justify-between gap-2 text-sm text-fg-2 mb-2">
                    <span title="Lowest price in the last 52 weeks">52-week low <span className="num font-semibold text-fg">{low52 != null ? `${sym}${fmtPkr(low52)}` : "—"}</span></span>
                    <span title="Highest price in the last 52 weeks">high <span className="num font-semibold text-fg">{high52 != null ? `${sym}${fmtPkr(high52)}` : "—"}</span></span>
                </div>
                <div className="relative h-1.5 rounded-full bg-zinc-100 dark:bg-white/10">
                    {rangePos != null && (
                        <div
                            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-accent border-2 border-white dark:border-zinc-900 shadow"
                            style={{ left: `${rangePos}%` }}
                            title={`${rangePos.toFixed(0)}% of 52-week range`}
                        ></div>
                    )}
                </div>
            </div>

            {/* The editor only exists while it is being used, so the card keeps
                its short resting height. */}
            {editing && (
                <div className="mt-4 pt-3 border-t border-zinc-100 dark:border-white/5">
                    <div className="flex items-center gap-2">
                        <div className="flex-1 relative min-w-0">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-muted text-sm">{sym}</span>
                            <input
                                type="number"
                                inputMode="decimal"
                                autoFocus
                                value={input}
                                onChange={(e) => setInput(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && save()}
                                placeholder={`Target per ${UNIT_LABELS[selectedUnit]}`}
                                aria-label={`Target price per ${UNIT_LABELS[selectedUnit]}`}
                                className="field num pl-10"
                            />
                        </div>
                        <button onClick={save} className="btn btn-primary shrink-0 min-h-11">Save</button>
                        <button
                            onClick={() => setEditing(false)}
                            aria-label="Cancel"
                            className="btn btn-ghost shrink-0 w-11 h-11 p-0"
                        >
                            <X className="w-4 h-4" strokeWidth={2.5} aria-hidden />
                        </button>
                        {target && (
                            <button
                                onClick={() => { setMetalTarget(metal, null, currentPrice || 0); setEditing(false); }}
                                aria-label="Remove target"
                                title="Remove target"
                                className="btn btn-ghost shrink-0 w-11 h-11 p-0"
                            >
                                <Trash2 className="w-4 h-4" strokeWidth={2} aria-hidden />
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
