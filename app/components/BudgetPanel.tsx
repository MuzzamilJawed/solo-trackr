"use client";

import { useEffect, useMemo, useState } from "react";
import { PiggyBank, Pencil, Check } from "lucide-react";
import SectionHeader from "./SectionHeader";
import { currencySymbol } from "../lib/currency";

interface Spend { category: string; amount: number; date: string }

const KEY = "expenses.budgets.v1";
const load = (): Record<string, number> => {
    try {
        const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
        return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    } catch {
        return {};
    }
};

// Monthly per-category budgets for the CURRENT calendar month, with a bar that
// in the accent colour, amber from 80% and red when the limit is passed.
export default function BudgetPanel({ expenses, categories, currency = "PKR" }: { expenses: Spend[]; categories: string[]; currency?: string }) {
    const [budgets, setBudgets] = useState<Record<string, number>>({});
    const [loaded, setLoaded] = useState(false);
    const [editing, setEditing] = useState(false);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setBudgets(load());
        setLoaded(true);
    }, []);
    useEffect(() => {
        if (!loaded) return;
        try { localStorage.setItem(KEY, JSON.stringify(budgets)); } catch { /* private mode */ }
    }, [budgets, loaded]);

    const month = new Date().toISOString().slice(0, 7); // YYYY-MM
    const spent = useMemo(() => {
        const m: Record<string, number> = {};
        for (const e of expenses) if (e.date?.startsWith(month)) m[e.category] = (m[e.category] || 0) + e.amount;
        return m;
    }, [expenses, month]);

    const fmt = (n: number) => `${currencySymbol(currency)}${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
    const withBudget = categories.filter(c => (budgets[c] ?? 0) > 0);
    const over = withBudget.filter(c => (spent[c] || 0) > budgets[c]);

    return (
        <section aria-label="Monthly budgets" className="card p-4 sm:p-6">
            <SectionHeader
                title="Monthly budgets"
                icon={<PiggyBank />}
                subtitle={withBudget.length === 0 ? "Set a limit per category to track this month" : over.length ? `${over.length} over budget this month` : "All within budget this month"}
                right={
                    <button
                        type="button"
                        onClick={() => setEditing(e => !e)}
                        aria-expanded={editing}
                        className="btn btn-secondary btn-lg sm:min-h-10 shrink-0"
                    >
                        {editing ? <><Check className="w-4 h-4" aria-hidden /> Done</> : <><Pencil className="w-4 h-4" aria-hidden /> Set budgets</>}
                    </button>
                }
            />

            {editing ? (
                // Fill the width it gets (half a row next to a chart, or the full row).
                <>
                <p className="page-subtitle -mt-1 mb-3">Limits for this month, in {currency}. Leave a box empty for no limit. Changes save as you type.</p>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
                    {categories.map(c => (
                        <label key={c} className="block">
                            <span className="text-sm font-medium text-fg-2">{c}</span>
                            <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="any"
                                value={budgets[c] ?? ""}
                                placeholder="No limit"
                                onChange={e => {
                                    const v = parseFloat(e.target.value);
                                    setBudgets(b => {
                                        const next = { ...b };
                                        if (Number.isFinite(v) && v > 0) next[c] = v; else delete next[c];
                                        return next;
                                    });
                                }}
                                className="field mt-1"
                            />
                        </label>
                    ))}
                </div>
                </>
            ) : (
                <ul className="space-y-4">
                    {withBudget.map(c => {
                        const s = spent[c] || 0;
                        const ratio = s / budgets[c];
                        const state = ratio > 1 ? "over" : ratio >= 0.8 ? "near" : "ok";
                        return (
                            <li key={c}>
                                <div className="flex items-baseline justify-between gap-3 text-sm">
                                    <span className="font-semibold text-fg">{c}</span>
                                    <span className={`num text-xs font-semibold text-right ${state === "over" ? "text-red-600 dark:text-red-400" : state === "near" ? "text-amber-600 dark:text-amber-400" : "text-fg-muted"}`}>
                                        {fmt(s)} of {fmt(budgets[c])}{state === "over" ? ` · ${fmt(s - budgets[c])} over` : state === "near" ? " · nearly there" : ""}
                                    </span>
                                </div>
                                <div
                                    role="progressbar"
                                    aria-label={`${c} budget used`}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                    aria-valuenow={Math.min(100, Math.round(ratio * 100))}
                                    className="mt-1.5 h-2 rounded-full bg-zinc-100 dark:bg-white/10 overflow-hidden"
                                >
                                    <div className={`h-full rounded-full ${state === "over" ? "bg-red-500" : state === "near" ? "bg-amber-500" : "bg-accent"}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
