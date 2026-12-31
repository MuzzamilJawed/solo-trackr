"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Plus, Trash2, X } from "lucide-react";
import { useToast } from "../context/ToastContext";
import { useConfirm } from "../context/ConfirmContext";
import type { Txn } from "../lib/portfolio";
import SectionHeader from "./SectionHeader";
import {
    addAction, daysBetween, deleteAction, entitlementDate, entitlementFor, fetchActions, todayStr,
    type ActionKind, type CorporateAction,
} from "../lib/corporateActions";

const KIND_LABEL: Record<ActionKind, string> = { DIVIDEND: "Dividend", BONUS: "Bonus shares", RIGHT: "Right issue", OTHER: "Other" };
const KIND_TONE: Record<ActionKind, string> = {
    DIVIDEND: "bg-accent/10 text-accent",
    BONUS: "bg-cyan-500/10 text-cyan-700 dark:text-cyan-400",
    RIGHT: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    OTHER: "bg-zinc-500/10 text-fg-muted",
};

const fmtDate = (d: string) => new Date(d + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
// Whole rupees from 1,000 up; per-share amounts keep their paisa.
const rs = (n: number) => `Rs ${n.toLocaleString(undefined, { maximumFractionDigits: n >= 1000 ? 0 : 2 })}`;
const inputCls = "field mt-1";
const labelCls = "text-sm font-medium text-fg-2";

const blank = { symbol: "", kind: "DIVIDEND" as ActionKind, details: "", cashPerShare: "", bonusRatio: "", closureFrom: "", closureTo: "", exDate: "", paymentDate: "" };

// Upcoming dividends / bonuses / rights with their book-closure windows, matched
// against what you actually held, so it can say what you'd receive and the last
// day to own the shares. Entries are added by hand for now.
export default function CorporateActionsCard({ txns, heldSymbols }: { txns: Txn[]; heldSymbols: string[] }) {
    const { success, error } = useToast();
    const confirm = useConfirm();
    const [actions, setActions] = useState<CorporateAction[]>([]);
    const [loadFailed, setLoadFailed] = useState(false);
    const [loaded, setLoaded] = useState(false);
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState(blank);
    const [saving, setSaving] = useState(false);
    const [showPast, setShowPast] = useState(false);
    // Inline validation: one message above Save, plus a red edge on the field.
    const [formError, setFormError] = useState<{ field: "symbol" | "closure" | "exDate"; text: string } | null>(null);

    const reload = useCallback(async () => {
        const res = await fetchActions();
        setActions(res.data);
        setLoadFailed(res.failed);
        setLoaded(true);
    }, []);
    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        reload();
    }, [reload]);

    const today = todayStr();
    const held = useMemo(() => new Set(heldSymbols.map(s => s.toUpperCase())), [heldSymbols]);

    const { upcoming, past } = useMemo(() => {
        const up = actions.filter(a => a.closureTo >= today).sort((a, b) => (a.closureFrom < b.closureFrom ? -1 : 1));
        const pa = actions.filter(a => a.closureTo < today).sort((a, b) => (a.closureTo < b.closureTo ? 1 : -1));
        return { upcoming: up, past: pa };
    }, [actions, today]);

    const set = (patch: Partial<typeof blank>) => { setFormError(null); setForm(f => ({ ...f, ...patch })); };

    const submit = async () => {
        if (saving) return;
        const symbol = form.symbol.trim().toUpperCase();
        if (!symbol) { setFormError({ field: "symbol", text: "Enter the stock symbol, e.g. HUBC" }); return; }
        if (!form.closureFrom || !form.closureTo) { setFormError({ field: "closure", text: "Enter when the book closure starts and ends" }); return; }
        if (form.closureTo < form.closureFrom) { setFormError({ field: "closure", text: "Book closure can't end before it starts" }); return; }
        if (form.exDate && form.exDate > form.closureFrom) { setFormError({ field: "exDate", text: "The ex-date should be on or before the closure starts" }); return; }
        setSaving(true);
        const res = await addAction({
            symbol,
            kind: form.kind,
            details: form.details.trim() || undefined,
            cashPerShare: form.kind === "DIVIDEND" && form.cashPerShare !== "" ? Number(form.cashPerShare) : undefined,
            bonusRatio: form.kind === "BONUS" && form.bonusRatio !== "" ? Number(form.bonusRatio) : undefined,
            closureFrom: form.closureFrom,
            closureTo: form.closureTo,
            exDate: form.exDate || undefined,
            paymentDate: form.paymentDate || undefined,
        });
        setSaving(false);
        if (res.error) { error(res.error); return; }
        success(`${symbol} ${KIND_LABEL[form.kind].toLowerCase()} saved`);
        setForm(blank);
        setShowForm(false);
        reload();
    };

    const remove = async (a: CorporateAction) => {
        if (!(await confirm({ title: `Delete ${a.symbol} announcement?`, message: `${KIND_LABEL[a.kind]} · closure ${fmtDate(a.closureFrom)}`, destructive: true }))) return;
        if (await deleteAction(a.id)) { success("Announcement deleted"); reload(); } else error("Couldn't delete that announcement");
    };

    const row = (a: CorporateAction, isPast: boolean) => {
        const ent = entitlementFor(a, txns);
        const isHeld = ent.quantity > 0;
        const entDate = entitlementDate(a);
        const toEnt = daysBetween(today, entDate);
        const open = a.closureFrom <= today && today <= a.closureTo;
        return (
            <li key={a.id} className={`card-inset px-4 py-3 ${isPast ? "opacity-70" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-fg">{a.symbol}</span>
                            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${KIND_TONE[a.kind]}`}>{KIND_LABEL[a.kind]}</span>
                            {a.cashPerShare != null && <span className="num text-xs font-semibold text-fg-2">{rs(a.cashPerShare)}/share</span>}
                            {a.bonusRatio != null && <span className="text-xs font-semibold text-fg-2"><span className="num">{a.bonusRatio}</span> per 100</span>}
                        </div>
                        {a.details && <p className="text-xs text-fg-muted mt-0.5">{a.details}</p>}
                        <p className="text-xs text-fg-muted mt-1 tabular-nums">
                            Book closure {fmtDate(a.closureFrom)} – {fmtDate(a.closureTo)}
                            {a.exDate && ` · ex-date ${fmtDate(a.exDate)}`}
                            {a.paymentDate && ` · paid ${fmtDate(a.paymentDate)}`}
                        </p>
                    </div>
                    <button type="button" onClick={() => remove(a)} aria-label={`Delete ${a.symbol} announcement`} title="Delete announcement" className="btn-icon -m-2 sm:-m-1 hover:!text-red-600 hover:!bg-red-500/10">
                        <Trash2 aria-hidden />
                    </button>
                </div>
                {!isPast && (
                    <p className={`text-xs font-medium mt-2 ${isHeld ? "text-fg" : "text-fg-muted"}`}>
                        {open ? "Book closure is open now. " : ""}
                        {toEnt >= 0
                            ? <>{isHeld ? `You hold ${ent.quantity.toLocaleString()} — ` : "Not held — "}{toEnt === 0 ? "last day to own it is today" : `buy by ${fmtDate(entDate)} (${toEnt} day${toEnt === 1 ? "" : "s"})`}</>
                            : isHeld ? `Entitled with ${ent.quantity.toLocaleString()} shares` : "Entitlement date has passed"}
                        {isHeld && ent.cash != null && <> · expect <span className="num font-semibold text-up">{rs(ent.cash)}</span> before tax</>}
                        {isHeld && ent.bonusShares != null && <> · expect <span className="num font-semibold text-accent">{ent.bonusShares.toLocaleString()}</span> bonus shares</>}
                    </p>
                )}
            </li>
        );
    };

    return (
        <section aria-label="Dividends and book closures" className="card p-4 sm:p-6">
            <SectionHeader
                title="Upcoming"
                icon={<CalendarClock />}
                subtitle={!loaded ? "Loading…" : upcoming.length ? `${upcoming.length} upcoming · ${upcoming.filter(a => held.has(a.symbol)).length} on stocks you hold` : "Nothing upcoming"}
                right={
                    <button type="button" onClick={() => { setFormError(null); setShowForm(s => !s); }} aria-expanded={showForm} className={`btn ${showForm ? "btn-secondary" : "btn-primary"} min-h-11 sm:min-h-10 shrink-0`}>
                        {showForm ? <><X className="w-4 h-4" aria-hidden /> Close</> : <><Plus className="w-4 h-4" strokeWidth={2.5} aria-hidden /><span>Add<span className="hidden sm:inline"> announcement</span></span></>}
                    </button>
                }
            />

            {loadFailed && <p role="alert" className="pb-3 text-sm text-amber-700 dark:text-amber-400">Couldn&apos;t load your announcements. <button type="button" onClick={reload} className="btn btn-ghost btn-sm underline">Retry</button></p>}

            {showForm && (
                <div className="card-inset p-3 sm:p-4 mb-4 space-y-3">
                    <p className="page-subtitle">Copy the dates from the company&apos;s book-closure notice on PSX. Nothing is fetched automatically yet.</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-3">
                        <label className="block"><span className={labelCls}>Symbol</span>
                            <input list="ca-symbols" value={form.symbol} onChange={e => set({ symbol: e.target.value.toUpperCase() })} autoCapitalize="characters" placeholder="e.g. HUBC" aria-invalid={formError?.field === "symbol"} className={`${inputCls} ${formError?.field === "symbol" ? "!border-red-500" : ""}`} />
                            <datalist id="ca-symbols">{heldSymbols.map(s => <option key={s} value={s} />)}</datalist>
                        </label>
                        <label className="block"><span className={labelCls}>Type</span>
                            <select value={form.kind} onChange={e => set({ kind: e.target.value as ActionKind })} className={inputCls}>
                                {(Object.keys(KIND_LABEL) as ActionKind[]).map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                            </select>
                        </label>
                        {form.kind === "DIVIDEND" && (
                            <label className="block"><span className={labelCls}>Cash per share (Rs)</span>
                                <input type="number" inputMode="decimal" min="0" step="any" value={form.cashPerShare} onChange={e => set({ cashPerShare: e.target.value })} placeholder="e.g. 2.5" className={inputCls} />
                            </label>
                        )}
                        {form.kind === "BONUS" && (
                            <label className="block"><span className={labelCls}>Bonus shares per 100 held</span>
                                <input type="number" inputMode="decimal" min="0" step="any" value={form.bonusRatio} onChange={e => set({ bonusRatio: e.target.value })} placeholder="e.g. 10" className={inputCls} />
                            </label>
                        )}
                        <label className="block"><span className={labelCls}>Note (optional)</span>
                            <input value={form.details} maxLength={200} onChange={e => set({ details: e.target.value })} placeholder="e.g. Final cash dividend 25%" className={inputCls} />
                        </label>
                        <label className="block"><span className={labelCls}>Closure starts</span>
                            <input type="date" value={form.closureFrom} onChange={e => set({ closureFrom: e.target.value, closureTo: form.closureTo || e.target.value })} aria-invalid={formError?.field === "closure"} className={`${inputCls} ${formError?.field === "closure" ? "!border-red-500" : ""}`} />
                        </label>
                        <label className="block"><span className={labelCls}>Closure ends</span>
                            <input type="date" value={form.closureTo} min={form.closureFrom || undefined} onChange={e => set({ closureTo: e.target.value })} aria-invalid={formError?.field === "closure"} className={`${inputCls} ${formError?.field === "closure" ? "!border-red-500" : ""}`} />
                        </label>
                        <label className="block"><span className={labelCls}>Ex-date (optional)</span>
                            <input type="date" value={form.exDate} onChange={e => set({ exDate: e.target.value })} aria-invalid={formError?.field === "exDate"} className={`${inputCls} ${formError?.field === "exDate" ? "!border-red-500" : ""}`} />
                        </label>
                        <label className="block"><span className={labelCls}>Payment date (optional)</span>
                            <input type="date" value={form.paymentDate} onChange={e => set({ paymentDate: e.target.value })} className={inputCls} />
                        </label>
                    </div>
                    <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
                        {formError && <p role="alert" className="sm:mr-auto text-sm font-semibold text-red-600 dark:text-red-400">{formError.text}</p>}
                        <button type="button" onClick={submit} disabled={saving} className="btn btn-primary btn-lg">{saving ? "Saving…" : "Save announcement"}</button>
                    </div>
                </div>
            )}

            {!loaded && (
                <div className="space-y-2.5" aria-busy="true">
                    {[0, 1].map(i => <div key={i} className="card-inset h-[76px] animate-pulse bg-zinc-50 dark:bg-white/[0.03]" />)}
                </div>
            )}
            {loaded && upcoming.length > 0 && <ul className="space-y-2.5">{upcoming.map(a => row(a, false))}</ul>}
            {loaded && upcoming.length === 0 && !showForm && !loadFailed && (
                <div className="card-empty px-6 py-10 flex flex-col items-center text-center">
                    <CalendarClock className="w-8 h-8 text-fg-subtle mb-3" strokeWidth={1.5} aria-hidden />
                    <p className="text-sm font-semibold text-fg-2">No upcoming book closures</p>
                    <p className="page-subtitle mt-1 max-w-sm">Add an announcement to see the last day to own a stock and what you&apos;d receive.</p>
                    <button type="button" onClick={() => setShowForm(true)} className="btn btn-secondary btn-lg mt-4"><Plus className="w-4 h-4" aria-hidden /> Add announcement</button>
                </div>
            )}

            {past.length > 0 && (
                <div className="border-t border-zinc-100 dark:border-white/5 mt-4 pt-3">
                    <button type="button" onClick={() => setShowPast(s => !s)} aria-expanded={showPast} className="btn btn-ghost btn-sm min-h-11 sm:min-h-9 -ml-3">
                        {showPast ? "Hide" : "Show"} past announcements ({past.length})
                    </button>
                    {showPast && <ul className="mt-2 space-y-2.5">{past.map(a => row(a, true))}</ul>}
                </div>
            )}
        </section>
    );
}
