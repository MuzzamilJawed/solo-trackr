"use client";

// Create and manage price alerts for any asset. The checking itself happens
// app-wide in <PriceAlertWatcher>; this card is the editor and the list.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bell, BellRing, Plus, Trash2, X } from "lucide-react";
import SymbolPicker from "./SymbolPicker";
import { ASSET_TYPES, COMMODITY_SYMBOLS, fetchAllPrices, priceIn, priceKey, type AssetType, type PriceBook } from "../lib/prices";
import { addPriceAlert, isHit, loadPriceAlerts, removePriceAlert, PRICE_ALERTS_EVENT, type AlertCondition, type PriceAlert } from "../lib/priceAlerts";
import { useToast } from "../context/ToastContext";

const TYPE_LABEL: Record<AssetType, string> = { PSX: "PSX", NASDAQ: "NASDAQ", CRYPTO: "Crypto", FOREX: "Forex", COMMODITY: "Gold, silver & energy" };

const fmt = (v: number | null | undefined, cur: "PKR" | "USD") =>
    v == null || !Number.isFinite(v) ? "—" : `${cur === "PKR" ? "Rs " : "$"}${v.toLocaleString(undefined, { maximumFractionDigits: v >= 100 ? 0 : v >= 1 ? 2 : 4 })}`;

interface Props {
    /** Asset type the form opens with (e.g. COMMODITY on the oil screen). */
    defaultType?: AssetType;
    /** Only list alerts of this type (the full list lives on /alerts). */
    onlyType?: AssetType;
    /** Show a link to the full alerts screen. */
    showAllLink?: boolean;
    /** Focus on one asset: the form is preset to it and only its alerts list. */
    symbol?: string;
}

export default function PriceAlertsCard({ defaultType = "PSX", onlyType, showAllLink = false, symbol: fixedSymbol }: Props) {
    const { success, error: toastError } = useToast();
    const [alerts, setAlerts] = useState<PriceAlert[]>([]);
    const [book, setBook] = useState<PriceBook | null>(null);
    const [open, setOpen] = useState(false);
    const [type, setType] = useState<AssetType>(defaultType);
    const [symbol, setSymbol] = useState(fixedSymbol ?? "");
    const [condition, setCondition] = useState<AlertCondition>("above");
    const [target, setTarget] = useState("");
    const [currency, setCurrency] = useState<"PKR" | "USD">(ASSET_TYPES.find(a => a.value === defaultType)?.currency ?? "PKR");

    // Alerts list, kept in sync with the watcher and other cards.
    useEffect(() => {
        const load = () => setAlerts(loadPriceAlerts());
        load();
        window.addEventListener(PRICE_ALERTS_EVENT, load);
        return () => window.removeEventListener(PRICE_ALERTS_EVENT, load);
    }, []);

    // Prices for the listed alerts and the form's asset type.
    const shown = useMemo(() => alerts.filter(a => (!onlyType || a.assetType === onlyType) && (!fixedSymbol || a.symbol === fixedSymbol)), [alerts, onlyType, fixedSymbol]);
    const typesKey = useMemo(() => Array.from(new Set([...shown.map(a => a.assetType), ...(open ? [type] : [])])).sort().join(","), [shown, open, type]);
    useEffect(() => {
        if (!typesKey) return;
        let alive = true;
        fetchAllPrices({ types: typesKey.split(",") as AssetType[] }).then(b => { if (alive) setBook(b); }).catch(() => { });
        return () => { alive = false; };
    }, [typesKey]);

    const priceOf = (t: AssetType, s: string, cur: "PKR" | "USD") => (book ? priceIn(book.map[priceKey(t, s)], cur, book.rate) : null);

    const options = useMemo(() => {
        if (!book) return [];
        const prefix = `${type}:`;
        const list = Object.keys(book.map).filter(k => k.startsWith(prefix)).map(k => ({ symbol: k.slice(prefix.length), name: book.map[k]?.name }));
        if (type === "COMMODITY") list.sort((a, b) => (COMMODITY_SYMBOLS.indexOf(a.symbol) + 1 || 99) - (COMMODITY_SYMBOLS.indexOf(b.symbol) + 1 || 99));
        else list.sort((a, b) => a.symbol.localeCompare(b.symbol));
        return list;
    }, [book, type]);

    const sym = symbol.trim().toUpperCase();
    const known = options.find(o => o.symbol === sym);
    const now = known ? priceOf(type, sym, currency) : null;

    const pickType = (t: AssetType) => {
        setType(t); setSymbol(""); setTarget("");
        setCurrency(ASSET_TYPES.find(a => a.value === t)?.currency ?? "PKR");
    };

    const save = () => {
        const value = parseFloat(target);
        if (!known) { toastError("Pick a symbol from the list"); return; }
        if (!(value > 0)) { toastError("Enter a target price"); return; }
        addPriceAlert({ assetType: type, symbol: sym, name: known.name || sym, condition, target: value, currency });
        // Ask once for system notifications, where the device supports them.
        try { if (typeof Notification !== "undefined" && Notification.permission === "default") Notification.requestPermission().catch(() => { }); } catch { }
        success(`Alert set: ${sym} ${condition} ${fmt(value, currency)}`);
        setSymbol(fixedSymbol ?? ""); setTarget(""); setOpen(false);
    };

    const reached = shown.filter(a => a.triggeredAt).length;

    return (
        <section className="card p-4 sm:p-6" aria-labelledby="alerts-title">
            <div className="flex items-center justify-between gap-3 mb-4">
                <div className="min-w-0">
                    <h2 id="alerts-title" className="section-title text-fg flex items-center gap-2"><Bell className="w-5 h-5 text-accent shrink-0" aria-hidden /> Price alerts</h2>
                    {shown.length > 0 && <p className="page-subtitle mt-0.5"><span className="num">{shown.length}</span> set{reached ? <> · <span className="num">{reached}</span> reached</> : null}</p>}
                </div>
                <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className={`btn btn-sm min-h-11 sm:min-h-9 shrink-0 ${open ? "btn-secondary" : "btn-primary"}`}>
                    {open ? <><X className="w-4 h-4" aria-hidden /> Cancel</> : <><Plus className="w-4 h-4" aria-hidden /> New alert</>}
                </button>
            </div>

            {open && (
                <div className="card-inset p-3 sm:p-4 mb-4 space-y-3">
                    {!fixedSymbol && <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="block">
                            <span className="eyebrow mb-1.5 block">Market</span>
                            <select value={type} onChange={e => pickType(e.target.value as AssetType)} className="field">
                                {ASSET_TYPES.map(a => <option key={a.value} value={a.value}>{TYPE_LABEL[a.value]}</option>)}
                            </select>
                        </label>
                        <div>
                            <label htmlFor="alert-symbol" className="eyebrow mb-1.5 block">Symbol</label>
                            <SymbolPicker id="alert-symbol" value={symbol} onChange={setSymbol} options={options} placeholder={book ? "Search symbol or name" : "Loading symbols…"} ariaLabel="Symbol" />
                        </div>
                    </div>}
                    {known && (
                        <p className="text-sm text-fg-2">{known.name} · now <span className="num font-semibold text-fg">{fmt(now, currency)}</span></p>
                    )}
                    <div className="flex flex-wrap items-end gap-3">
                        <div className="segmented" role="group" aria-label="When the price goes">
                            <button type="button" aria-pressed={condition === "above"} onClick={() => setCondition("above")}>▲ Above</button>
                            <button type="button" aria-pressed={condition === "below"} onClick={() => setCondition("below")}>▼ Below</button>
                        </div>
                        <label className="flex-1 min-w-[9rem]">
                            <span className="sr-only">Target price</span>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-fg-muted">{currency === "PKR" ? "Rs" : "$"}</span>
                                <input type="number" inputMode="decimal" min="0" step="any" value={target} onChange={e => setTarget(e.target.value)} onKeyDown={e => e.key === "Enter" && save()} placeholder="Target price" className="field num pl-10" />
                            </div>
                        </label>
                        <div className="segmented" role="group" aria-label="Currency">
                            {(["PKR", "USD"] as const).map(c => <button key={c} type="button" aria-pressed={currency === c} onClick={() => setCurrency(c)}>{c}</button>)}
                        </div>
                    </div>
                    <button type="button" onClick={save} className="btn btn-primary w-full sm:w-auto min-h-11"><BellRing className="w-4 h-4" aria-hidden /> Set alert</button>
                </div>
            )}

            {shown.length === 0 ? (
                !open && (
                    <div className="card-empty py-8 px-4 text-center">
                        <Bell className="w-7 h-7 mx-auto mb-2 text-fg-subtle" strokeWidth={2} aria-hidden />
                        <p className="text-sm font-medium text-fg-2">No alerts yet</p>
                        <p className="page-subtitle mt-1">Get notified when a price hits your target.</p>
                    </div>
                )
            ) : (
                <ul className="divide-y divide-zinc-100 dark:divide-white/5">
                    {shown.map(a => {
                        const p = priceOf(a.assetType, a.symbol, a.currency);
                        const hit = p != null ? isHit(a, p) : !!a.triggeredAt;
                        return (
                            <li key={a.id} className="flex items-center justify-between gap-3 py-3">
                                <div className="min-w-0">
                                    <p className="font-semibold text-fg truncate">{a.symbol} <span className="text-xs font-medium text-fg-muted">{TYPE_LABEL[a.assetType]}</span></p>
                                    <p className="text-sm text-fg-2">
                                        <span className={a.condition === "above" ? "text-up" : "text-down"}>{a.condition === "above" ? "▲" : "▼"}</span>{" "}
                                        <span className="num font-semibold">{fmt(a.target, a.currency)}</span>
                                        <span className="text-fg-muted"> · now <span className="num">{fmt(p, a.currency)}</span></span>
                                    </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                    <span className={`text-xs font-semibold px-2 py-1 rounded-full ${hit ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-accent/10 text-accent"}`}>{hit ? "Reached" : "Watching"}</span>
                                    <button type="button" onClick={() => removePriceAlert(a.id)} aria-label={`Delete alert for ${a.symbol}`} title="Delete" className="btn-icon text-fg-muted hover:!text-red-600 hover:!bg-red-500/10">
                                        <Trash2 aria-hidden />
                                    </button>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
            {showAllLink && (
                <Link href="/alerts" className="mt-3 inline-flex text-sm font-semibold text-accent hover:underline underline-offset-2">All price alerts</Link>
            )}
        </section>
    );
}
