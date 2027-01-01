"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import Link from "next/link";
import { Briefcase, Check, CheckCircle2, Coins, Download, RotateCcw, BarChart3, ChevronDown, ArrowDownToLine, Upload, Plus, X, Trash2, MoreHorizontal, Pencil, ClipboardList, CalendarClock, PieChart as PieChartIcon, TrendingUp, History } from "lucide-react";
import {
    PieChart, Pie, Cell, Sector, BarChart, Bar, AreaChart, Area,
    XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";
import { useSettings } from "../context/SettingsContext";
import { useCurrency } from "../context/CurrencyContext";
import CurrencyToggle from "../components/CurrencyToggle";
import FitText from "../components/FitText";
import PageHeader from "../components/PageHeader";
import SectionHeader from "../components/SectionHeader";
import ChangeBadge from "../components/ChangeBadge";
import { useChartTheme, assetColor, assetBadgeStyle } from "../lib/chartTheme";
import { convertAmount, currencySymbol } from "../lib/currency";
import { useToast } from "../context/ToastContext";
import { useConfirm } from "../context/ConfirmContext";
import BenchmarkCard from "../components/BenchmarkCard";
import SymbolPicker from "../components/SymbolPicker";
import Dialog from "../components/Dialog";
import {
    fetchTxns, addTxn, updateTxn, deleteTxn, clearTxns, computeHoldings, valueHoldings, computePortfolioTotals, brokerageAmount, tradeTotal, txnsToCsv, importTxns, newTradesOnly, type BrokerageMode, type Txn,
} from "../lib/portfolio";
import {
    fetchAllPrices, priceKey, priceIn, ASSET_TYPES,
    COMMODITY_SYMBOLS, type AssetType, type PriceBook, cachedPrices,
} from "../lib/prices";

const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

type UploadTxn = Omit<Txn, "id">;

const parseCsv = (text: string): string[][] => {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = "";
    let quoted = false;

    for (let index = 0; index < text.length; index += 1) {
        const char = text[index];
        const next = text[index + 1];
        if (char === '"') {
            if (quoted && next === '"') {
                field += '"';
                index += 1;
            } else {
                quoted = !quoted;
            }
        } else if (char === "," && !quoted) {
            row.push(field.trim());
            field = "";
        } else if ((char === "\n" || char === "\r") && !quoted) {
            if (char === "\r" && next === "\n") index += 1;
            row.push(field.trim());
            if (row.some(value => value.length > 0)) rows.push(row);
            row = [];
            field = "";
        } else {
            field += char;
        }
    }

    row.push(field.trim());
    if (row.some(value => value.length > 0)) rows.push(row);
    return rows;
};

const categoryValue = (value: string): AssetType | null => {
    const normalized = value.trim().toUpperCase().replace(/[\s_-]+/g, "");
    const aliases: Record<string, AssetType> = {
        PSX: "PSX", PSXSTOCK: "PSX", STOCK: "PSX",
        NASDAQ: "NASDAQ", NASDAQSTOCK: "NASDAQ",
        CRYPTO: "CRYPTO", CRYPTOCURRENCY: "CRYPTO",
        FOREX: "FOREX", FX: "FOREX",
        COMMODITY: "COMMODITY", COMMODITIES: "COMMODITY",
    };
    return aliases[normalized] || null;
};

const parseUpload = (text: string, book: PriceBook): { txns: UploadTxn[]; errors: string[] } => {
    const table = parseCsv(text);
    if (table.length < 2) return { txns: [], errors: ["The CSV must contain a header row and at least one trade row."] };

    const headers = table[0].map(value => value.replace(/^\uFEFF/, "").toLowerCase().replace(/[\s_-]+/g, ""));
    const findColumn = (...names: string[]) => names.map(name => headers.indexOf(name)).find(index => index >= 0) ?? -1;
    const categoryColumn = findColumn("category", "asset", "assettype");
    const symbolColumn = findColumn("symbol", "ticker");
    const quantityColumn = findColumn("quantity", "qty", "shares");
    const priceColumn = findColumn("price", "buyprice", "sellprice");
    const brokerageColumn = findColumn("brokerage", "commission", "fee");
    const brokerageModeColumn = findColumn("brokeragemode", "brokeragetype", "feemode");
    const dateColumn = findColumn("date");
    const typeColumn = findColumn("type", "transactiontype");
    const currencyColumn = findColumn("currency");
    const nameColumn = findColumn("name");
    const noteColumn = findColumn("note");
    const missingHeaders = [
        categoryColumn < 0 ? "category" : "",
        symbolColumn < 0 ? "symbol" : "",
        quantityColumn < 0 ? "quantity" : "",
        priceColumn < 0 ? "price" : "",
    ].filter(Boolean);
    if (missingHeaders.length) return { txns: [], errors: [`Missing required column(s): ${missingHeaders.join(", ")}.`] };

    const errors: string[] = [];
    const txns: UploadTxn[] = [];
    table.slice(1).forEach((row, rowIndex) => {
        const line = rowIndex + 2;
        const valueAt = (column: number) => column >= 0 ? (row[column] || "").trim() : "";
        const category = categoryValue(valueAt(categoryColumn));
        const symbol = valueAt(symbolColumn).toUpperCase();
        const quantity = Number(valueAt(quantityColumn));
        const price = Number(valueAt(priceColumn));
        const brokerage = valueAt(brokerageColumn) ? Number(valueAt(brokerageColumn)) : 0;
        const rawBrokerageMode = valueAt(brokerageModeColumn).toUpperCase();
        const brokerageMode: BrokerageMode = ["AMOUNT", "RS", "PKR", "FIXED", "FLAT"].includes(rawBrokerageMode) ? "AMOUNT" : "PERCENT";
        const rowErrors: string[] = [];
        if (!category) rowErrors.push("category must be PSX, NASDAQ, CRYPTO, FOREX, or COMMODITY");
        if (!symbol) rowErrors.push("symbol is required");
        if (!Number.isFinite(quantity) || quantity <= 0) rowErrors.push("quantity must be greater than 0");
        if (!Number.isFinite(price) || price <= 0) rowErrors.push("price must be greater than 0");
        if (!Number.isFinite(brokerage) || brokerage < 0) rowErrors.push("brokerage must be zero or greater");
        if (brokerageMode === "PERCENT" && brokerage > 100) rowErrors.push("brokerage percentage cannot exceed 100");
        if (rawBrokerageMode && !["PERCENT", "PERCENTAGE", "%", "AMOUNT", "RS", "PKR", "FIXED", "FLAT"].includes(rawBrokerageMode)) rowErrors.push("brokerage mode must be PERCENT or AMOUNT");

        const date = valueAt(dateColumn) || todayStr();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) rowErrors.push("date must be YYYY-MM-DD");
        const rawType = valueAt(typeColumn).toUpperCase() || "BUY";
        if (rawType !== "BUY" && rawType !== "SELL") rowErrors.push("type must be BUY or SELL");
        const defaultCurrency = category ? ASSET_TYPES.find(item => item.value === category)?.currency || "USD" : "USD";
        const currency = (valueAt(currencyColumn).toUpperCase() || defaultCurrency) as "PKR" | "USD";
        if (currency !== "PKR" && currency !== "USD") rowErrors.push("currency must be PKR or USD");

        if (rowErrors.length) {
            errors.push(`Row ${line}: ${rowErrors.join("; ")}`);
            return;
        }
        const info = book.map[priceKey(category as AssetType, symbol)];
        txns.push({
            date, type: rawType as "BUY" | "SELL", assetType: category as AssetType,
            symbol, name: valueAt(nameColumn) || info?.name, quantity, price, currency, brokerage, brokerageMode,
            note: valueAt(noteColumn) || undefined,
        });
    });
    return { txns, errors };
};

/**
 * "· PSX prices as of 1:58 PM (44 min old)". PSX's market summary is a snapshot
 * that can lag the market, so show when PSX published it, not when we fetched
 * it, and say how old it is once that's more than 10 minutes.
 */
const pricesLabel = (book: PriceBook, hasPsx: boolean): string => {
    if (hasPsx && book.psxLive?.asOf) {
        const at = new Date(book.psxLive.asOf);
        return ` · PSX prices live, as of ${at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
    }
    if (hasPsx && book.psxAsOf) {
        const at = new Date(book.psxAsOf);
        const mins = Math.round((Date.now() - at.getTime()) / 60_000);
        const time = at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        const sameDay = at.toDateString() === new Date().toDateString();
        const when = sameDay ? time : `${at.toLocaleDateString([], { day: "numeric", month: "short" })} ${time}`;
        return ` · PSX prices as of ${when}${mins > 10 && sameDay ? ` (${mins} min old)` : ""}`;
    }
    return book.updated ? ` · prices ${book.updated}` : "";
};

export default function PortfolioPage() {
    const { settings } = useSettings();
    const { success, info, error } = useToast();
    const confirm = useConfirm();
    // Holdings stay in their own currency (PSX in PKR, NASDAQ in USD); only the
    // aggregate figures are converted to the active display currency.
    const { currency: displayCur, rates, options: curOptions, canSwitch: canSwitchCur, setCurrency } = useCurrency();

    const [txns, setTxns] = useState<Txn[]>([]);
    // Start from the last prices this tab loaded, so totals show at once on a revisit.
    const [book, setBook] = useState<PriceBook>(() => cachedPrices() ?? { map: {}, rate: 278, updated: "" });
    const [pricesLoading, setPricesLoading] = useState(true);
    const [ledgerLoading, setLedgerLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [showAdd, setShowAdd] = useState(false);
    const [portTab, setPortTab] = useState<"analytics" | "benchmark" | "holdings" | "history">("holdings");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [chartView, setChartView] = useState<"alloc" | "perf" | "timeline">("alloc");
    const [allocBy, setAllocBy] = useState<"pos" | "type">("pos");
    const [perfMetric, setPerfMetric] = useState<"total" | "day">("total");
    const [activeIdx, setActiveIdx] = useState<number | null>(null);
    const [selectedCategory, setSelectedCategory] = useState<AssetType | "ALL">("ALL");
    const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
    const actionsMenuRef = useRef<HTMLDivElement>(null);
    // Phone holding rows are compact; tapping one expands its details + actions.
    const [expandedKey, setExpandedKey] = useState<string | null>(null);
    const ct = useChartTheme();
    const uploadInputRef = useRef<HTMLInputElement>(null);
    const [uploading, setUploading] = useState(false);
    const [resetting, setResetting] = useState(false);
    const [uploadErrors, setUploadErrors] = useState<string[]>([]);

    // Add-transaction form state
    const [form, setForm] = useState({
        date: todayStr(), type: "BUY" as "BUY" | "SELL", assetType: "PSX" as AssetType,
        symbol: "", quantity: "", price: "", currency: "PKR" as "PKR" | "USD", brokerage: "", brokerageMode: "PERCENT" as BrokerageMode, note: "",
    });

    // Narrow History to one stock (set from a holding's "Trades" button).
    const [symbolFilter, setSymbolFilter] = useState<{ assetType: string; symbol: string; currency: string } | null>(null);

    // Id of the trade being edited in the form (null = recording a new one).
    const [editingId, setEditingId] = useState<string | null>(null);

    // Inline form feedback: field errors under each input, and a confirmation
    // line after a save (the form stays open so several trades can be entered).
    type FormField = "symbol" | "quantity" | "price" | "brokerage";
    const [formErrors, setFormErrors] = useState<Partial<Record<FormField, string>>>({});
    const [lastSaved, setLastSaved] = useState<string | null>(null);
    useEffect(() => {
        setFormErrors({});
    }, [form]);
    // The form is a dialog now, so nothing to scroll to; kept so callers stay simple.
    const scrollToForm = () => {};

    const reload = useCallback(async () => {
        setLedgerLoading(true);
        try { setTxns(await fetchTxns()); } finally { setLedgerLoading(false); }
    }, []);

    useEffect(() => {
        reload();
        const h = () => { reload(); };
        window.addEventListener("portfolio", h);
        return () => window.removeEventListener("portfolio", h);
    }, [reload]);

    const loadPrices = useCallback(async () => {
        setPricesLoading(true);
        // Held markets first (totals render fast), then every market in the
        // background for the trade form's symbol list and CSV upload.
        let held: PriceBook | null = null;
        try { held = await fetchAllPrices({ liveHoldings: true, onProgress: setBook }); setBook(held); } finally { setPricesLoading(false); }
        fetchAllPrices().then(all => setBook(cur => {
            const top = held ?? cur;
            return { ...all, map: { ...all.map, ...top.map }, psxLive: top.psxLive, psxAsOf: top.psxAsOf ?? all.psxAsOf };
        })).catch(() => {});
    }, []);

    useEffect(() => {
        loadPrices();
        if (!settings.refreshInterval || settings.refreshInterval <= 0) return;
        const id = setInterval(loadPrices, Math.max(30, settings.refreshInterval) * 1000);
        return () => clearInterval(id);
    }, [loadPrices, settings.refreshInterval]);

    // Close the "More" menu on an outside click or Escape.
    useEffect(() => {
        if (!actionsMenuOpen) return;
        const handleClickOutside = (event: MouseEvent) => {
            if (actionsMenuRef.current && !actionsMenuRef.current.contains(event.target as Node)) setActionsMenuOpen(false);
        };
        const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setActionsMenuOpen(false); };
        document.addEventListener("mousedown", handleClickOutside);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
            document.removeEventListener("keydown", onKey);
        };
    }, [actionsMenuOpen]);

    const rate = book.rate;
    // Use the price book's own USD→PKR rate so PKR totals line up with the feeds.
    const fxRates = useMemo(() => ({ ...rates, PKR: rate || rates.PKR, USD: 1 }), [rates, rate]);
    const convert = useCallback(
        (amt: number, from: string, to: string) => convertAmount(amt, from, to, fxRates) ?? 0,
        [fxRates],
    );
    const { holdings, realized } = useMemo(() => computeHoldings(txns), [txns]);

    // Asset classes with at least one open position (drives the class filter).
    const heldTypes = useMemo(() => ASSET_TYPES.filter(type => holdings.some(h => h.assetType === type.value)), [holdings]);

    // A class filter that no longer matches anything (last holding sold) falls back to All.
    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (selectedCategory !== "ALL" && !heldTypes.some(t => t.value === selectedCategory)) setSelectedCategory("ALL");
    }, [heldTypes, selectedCategory]);

    // Filter holdings by selected category
    const filteredHoldings = useMemo(() => {
        if (selectedCategory === "ALL") return holdings;
        return holdings.filter(h => h.assetType === selectedCategory);
    }, [holdings, selectedCategory]);

    // Enrich holdings with live prices + P/L (in each holding's own currency)
    const rows = useMemo(() => valueHoldings(filteredHoldings, h => {
        const info = book.map[priceKey(h.assetType, h.symbol)];
        return { price: priceIn(info, h.currency, rate), changePct: info?.changePct ?? null, name: info?.name };
    }), [filteredHoldings, book, rate]);

    // Current value of ALL open PSX holdings in PKR (null until every one is priced),
    // for the KSE100 comparison.
    const psxValueNow = useMemo(() => {
        let total = 0;
        for (const h of holdings) {
            if (h.assetType !== "PSX" || h.currency !== "PKR") continue;
            const current = priceIn(book.map[priceKey(h.assetType, h.symbol)], h.currency, rate);
            if (current == null) return null;
            total += h.quantity * current;
        }
        return total;
    }, [holdings, book, rate]);


    // Portfolio totals converted to the display currency
    // The ledger loads first and live prices later. Until prices are in, any number
    // that depends on them (value, unrealised, day and total P/L) is unknown — showing
    // 0 would read as a real, alarming valuation, so show a placeholder instead.
    // Only blank the totals before the first prices arrive; a background
    // refresh keeps showing the last numbers until the new ones land.
    const priceWait = ledgerLoading || (pricesLoading && txns.length > 0 && book.updated === "");

    // One shared definition (lib/portfolio): Total P/L = unrealized + realized.
    const totals = useMemo(
        () => computePortfolioTotals(rows, realized, (amt, from) => convert(amt, from, displayCur)),
        [rows, realized, displayCur, convert],
    );

    // Date-filtered ledger (most recent first)
    const ledger = useMemo(() => {
        return [...txns]
            .filter(t => (!from || t.date >= from) && (!to || t.date <= to))
            .filter(t => !symbolFilter || (t.assetType === symbolFilter.assetType && t.symbol.toUpperCase() === symbolFilter.symbol && t.currency === symbolFilter.currency))
            .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    }, [txns, from, to, symbolFilter]);

    // ── Interactive analytics data (all in display currency) ─────────────────

    const allocData = useMemo(() => {
        const priced = rows.filter(r => r.value != null);
        if (allocBy === "type") {
            const byType = new Map<string, number>();
            priced.forEach(r => byType.set(r.assetType, (byType.get(r.assetType) || 0) + convert(r.value as number, r.currency, displayCur)));
            return Array.from(byType.entries()).map(([name, value]) => ({ name, value, color: assetColor(name) })).sort((a, b) => b.value - a.value);
        }
        return priced
            .map(r => ({ name: r.symbol, value: convert(r.value as number, r.currency, displayCur) }))
            .sort((a, b) => b.value - a.value)
            .map((d, i) => ({ ...d, color: ct.series[i % ct.series.length] }));
    }, [rows, allocBy, displayCur, convert, ct.series]);
    const allocTotal = useMemo(() => allocData.reduce((a, d) => a + d.value, 0), [allocData]);

    const perfData = useMemo(() => {
        const pick = (r: typeof rows[number]) => (perfMetric === "day" ? r.dayPnl : r.pnl);
        return rows.filter(r => pick(r) != null)
            .map(r => ({ name: r.symbol, pnl: convert(pick(r) as number, r.currency, displayCur) }))
            .sort((a, b) => a.pnl - b.pnl); // worst → best
    }, [rows, displayCur, convert, perfMetric]);

    const timelineData = useMemo(() => {
        const sorted = [...txns].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
        const byDate = new Map<string, number>();
        let running = 0;
        sorted.forEach(t => {
            const v = convert(t.quantity * t.price, t.currency, displayCur) * (t.type === "BUY" ? 1 : -1);
            running += v;
            byDate.set(t.date, running);
        });
        return Array.from(byDate.entries()).map(([date, invested]) => ({ date, invested }));
    }, [txns, displayCur, convert]);

    // Money: whole units from 1,000 up (Rs 55,123), two decimals below (Rs 9.47).
    const money = (abs: number) => abs.toLocaleString(undefined, abs >= 1000 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const fmt = (amt: number | null | undefined, cur: string = displayCur) =>
        amt == null ? "—" : `${amt < 0 ? "−" : ""}${currencySymbol(cur)}${money(Math.abs(amt))}`;
    // |x| < 0.005 rounds to 0.00 — show it flat, never "+0.00".
    const signed = (amt: number | null | undefined, cur: string = displayCur) =>
        amt == null ? "—" : `${Math.abs(amt) < 0.005 ? "" : amt > 0 ? "+" : "−"}${currencySymbol(cur)}${money(Math.abs(amt))}`;
    /** ChangeBadge money mode: formats the absolute amount; the sign goes in front. */
    const absMoney = (cur: string = displayCur) => (abs: number) => fmt(abs, cur);
    const fmtUnit = (abs: number, cur: string) =>
        `${currencySymbol(cur)}${abs.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    // Today's move on one unit: "▼ Rs 0.01 (0.12%)". The rupee amount is
    // derived from price and percent (price − price ÷ (1 + pct/100)).
    const unitMove = (price: number | null | undefined, pct: number, cur: string) => {
        if (price == null || !Number.isFinite(pct) || pct <= -100) return <ChangeBadge value={pct} />;
        const amt = price - price / (1 + pct / 100);
        return <ChangeBadge value={pct} format={abs => `${fmtUnit(Math.abs(amt), cur)} (${abs.toFixed(2)}%)`} />;
    };
    const compact = (v: number) => `${currencySymbol(displayCur)}${new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(v)}`;
    // Pop-out shape for the selected donut slice (tap / hover)
    const renderActiveSlice = (props: unknown) => {
        const { cx, cy, innerRadius, outerRadius, startAngle, endAngle, fill } = props as {
            cx: number; cy: number; innerRadius: number; outerRadius: number;
            startAngle: number; endAngle: number; fill: string;
        };
        return (
            <g>
                <Sector cx={cx} cy={cy} innerRadius={innerRadius} outerRadius={outerRadius + 10} startAngle={startAngle} endAngle={endAngle} fill={fill} />
                <Sector cx={cx} cy={cy} innerRadius={outerRadius + 13} outerRadius={outerRadius + 16} startAngle={startAngle} endAngle={endAngle} fill={fill} opacity={0.55} />
            </g>
        );
    };

    // Every listed symbol for the chosen asset type, with its company name so the
    // picker can search by name too (no truncation: PSX alone has ~500 symbols).
    const symbolOptions = useMemo(() => {
        if (form.assetType === "COMMODITY") return COMMODITY_SYMBOLS.map(symbol => ({ symbol, name: book.map[priceKey("COMMODITY", symbol)]?.name }));
        const prefix = `${form.assetType}:`;
        return Object.keys(book.map)
            .filter(k => k.startsWith(prefix))
            .map(k => ({ symbol: k.slice(prefix.length), name: book.map[k]?.name }))
            .sort((a, b) => a.symbol.localeCompare(b.symbol));
    }, [book, form.assetType]);

    const onPickType = (assetType: AssetType) => {
        const def = ASSET_TYPES.find(a => a.value === assetType);
        setForm(f => ({ ...f, assetType, currency: def?.currency || "PKR", symbol: "", price: "" }));
    };

    const autofillPrice = () => {
        const info = book.map[priceKey(form.assetType, form.symbol)];
        const p = priceIn(info, form.currency, rate);
        if (p != null) setForm(f => ({ ...f, price: String(Number(p.toFixed(p < 1 ? 6 : 2))) }));
    };

    const submit = async () => {
        if (saving) return;
        const q = parseFloat(form.quantity), p = parseFloat(form.price), b = form.brokerage.trim() === "" ? 0 : parseFloat(form.brokerage);
        const errs: Partial<Record<FormField, string>> = {};
        if (!form.symbol.trim()) errs.symbol = "Pick or type a symbol";
        if (!Number.isFinite(q) || q <= 0) errs.quantity = "Enter how many units, more than 0";
        if (!Number.isFinite(p) || p <= 0) errs.price = "Enter the price per unit, more than 0";
        if (!Number.isFinite(b) || b < 0) errs.brokerage = "Brokerage can't be negative";
        else if (form.brokerageMode === "PERCENT" && b > 100) errs.brokerage = "A percentage can't be over 100";
        if (form.type === "SELL" && !errs.symbol && !errs.quantity) {
            const base = editingId ? computeHoldings(txns.filter(x => x.id !== editingId)).holdings : holdings;
            const holding = base.find(h => h.assetType === form.assetType && h.symbol.toUpperCase() === form.symbol.trim().toUpperCase() && h.currency === form.currency);
            if (!holding || q > holding.quantity + 1e-9) {
                errs.quantity = holding ? `You can sell up to ${holding.quantity.toLocaleString(undefined, { maximumFractionDigits: 6 })}` : `You don't hold ${form.symbol.trim().toUpperCase()}`;
            }
        }
        const firstBad = (["symbol", "quantity", "price", "brokerage"] as const).find(k => errs[k]);
        if (firstBad) {
            setFormErrors(errs);
            setLastSaved(null);
            const ids = { symbol: "tf-symbol-wrap", quantity: "tf-qty", price: "tf-price", brokerage: "tf-brk" } as const;
            const el = document.getElementById(ids[firstBad]);
            // Symbol: scroll only, since focusing opens its suggestion list over the message.
            if (firstBad === "symbol") el?.scrollIntoView({ behavior: "smooth", block: "center" });
            else (el as HTMLInputElement | null)?.focus();
            return;
        }
        const info2 = book.map[priceKey(form.assetType, form.symbol)];
        setSaving(true);
        const payload = {
            date: form.date || todayStr(), type: form.type, assetType: form.assetType,
            symbol: form.symbol, name: info2?.name, quantity: q, price: p, currency: form.currency,
            brokerage: b, brokerageMode: form.brokerageMode, note: form.note.trim() || undefined,
        };
        const res = editingId ? await updateTxn(editingId, payload) : await addTxn(payload);
        setSaving(false);
        if (res.error) { error(res.error); return; }
        if (editingId) {
            success(`${form.type} ${form.symbol.toUpperCase()} updated`);
            setEditingId(null);
            setShowAdd(false);
        } else {
            success(`${form.type} ${q} ${form.symbol.toUpperCase()} recorded`);
            setLastSaved(`${form.type === "SELL" ? "Sold" : "Bought"} ${q.toLocaleString(undefined, { maximumFractionDigits: 6 })} ${form.symbol.trim().toUpperCase()}. It's in your holdings. Add another, or close.`);
        }
        setForm(f => ({ ...f, symbol: "", quantity: "", price: "", brokerage: "", note: "" }));
    };

    const startEdit = (t: Txn) => {
        setEditingId(t.id);
        setForm({
            date: t.date, type: t.type, assetType: t.assetType, symbol: t.symbol,
            quantity: String(t.quantity), price: String(t.price), currency: t.currency,
            brokerage: t.brokerage ? String(t.brokerage) : "", brokerageMode: t.brokerageMode ?? "PERCENT", note: t.note ?? "",
        });
        setLastSaved(null);
        setShowAdd(true);
        scrollToForm();
    };

    const closeForm = () => { setEditingId(null); setShowAdd(false); setLastSaved(null); };

    // Jump to this stock's trades, where each row can be edited or deleted.
    const viewTrades = (holding: typeof rows[number]) => {
        setSymbolFilter({ assetType: holding.assetType, symbol: holding.symbol.toUpperCase(), currency: holding.currency });
        setPortTab("history");
        window.setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 0);
    };

    // Remove a stock entirely = delete every trade recorded for it.
    const removeStock = async (holding: typeof rows[number]) => {
        const mine = txns.filter(t => t.assetType === holding.assetType && t.symbol.toUpperCase() === holding.symbol.toUpperCase() && t.currency === holding.currency);
        if (!(await confirm({
            title: `Remove ${holding.symbol} from your portfolio?`,
            message: `This deletes all ${mine.length} trade${mine.length === 1 ? "" : "s"} for ${holding.symbol} (buys and sells), including its realised profit/loss. It can't be undone. To change just one trade, use Trades instead.`,
            confirmLabel: `Remove ${holding.symbol}`,
            destructive: true,
            requireText: holding.symbol.toUpperCase(),
        }))) return;
        let failed = 0;
        for (const t of mine) if (!(await deleteTxn(t.id))) failed++;
        if (failed === 0) success(`${holding.symbol} removed (${mine.length} trade${mine.length === 1 ? "" : "s"})`);
        else error(`${failed} of ${mine.length} trades couldn't be deleted — try again`);
    };

    const startSell = (holding: typeof rows[number]) => {
        setEditingId(null);
        setForm({
            date: todayStr(), type: "SELL", assetType: holding.assetType,
            symbol: holding.symbol, quantity: "", price: holding.current != null ? String(Number(holding.current.toFixed(holding.current < 1 ? 6 : 2))) : "",
            currency: holding.currency, brokerage: "", brokerageMode: form.brokerageMode, note: "Partial sale",
        });
        setLastSaved(null);
        setShowAdd(true);
        scrollToForm();
    };

    const openAddTrade = () => {
        setEditingId(null);
        setForm({
            date: todayStr(), type: "BUY", assetType: "PSX",
            symbol: "", quantity: "", price: "", currency: "PKR", brokerage: "", brokerageMode: form.brokerageMode, note: "",
        });
        setLastSaved(null);
        setShowAdd(true);
        scrollToForm();
    };

    const availableForForm = form.type === "SELL"
        ? holdings.find(h => h.assetType === form.assetType && h.symbol.toUpperCase() === form.symbol.trim().toUpperCase() && h.currency === form.currency)?.quantity
        : undefined;
    const enteredQuantity = Number(form.quantity);
    // Company name + live price for the symbol being typed (shown under the field).
    const pickedInfo = book.map[priceKey(form.assetType, form.symbol.trim())];
    const pickedLive = pickedInfo ? priceIn(pickedInfo, form.currency, rate) : null;

    // Live total for the trade being entered, fees included.
    const tradePreview = useMemo(() => {
        const q = parseFloat(form.quantity), p = parseFloat(form.price);
        if (!(q > 0) || !(p > 0)) return null;
        const b = form.brokerage.trim() === "" ? 0 : parseFloat(form.brokerage);
        const t = { type: form.type, quantity: q, price: p, brokerage: Number.isFinite(b) && b >= 0 ? b : 0, brokerageMode: form.brokerageMode };
        const fee = brokerageAmount(t);
        const net = tradeTotal(t);
        const held = holdings.find(h => h.assetType === form.assetType && h.symbol.toUpperCase() === form.symbol.trim().toUpperCase() && h.currency === form.currency);
        return { gross: q * p, fee, net, perUnit: net / q, remaining: form.type === "SELL" ? Math.max(0, (held?.quantity ?? 0) - q) : null };
    }, [form, holdings]);

    const quantityExceedsAvailable = form.type === "SELL" && availableForForm != null && Number.isFinite(enteredQuantity) && enteredQuantity > availableForForm + 1e-9;

    const remove = async (t: Txn) => {
        if (!(await confirm({
            title: "Delete this transaction?",
            message: `${t.type} ${t.quantity} ${t.symbol} on ${t.date}`,
            destructive: true,
        }))) return;
        if (await deleteTxn(t.id)) info("Transaction deleted");
        else error("Couldn't delete that transaction");
    };

    const resetPortfolio = async () => {
        if (txns.length === 0 || resetting) return;
        if (!(await confirm({
            title: "Reset portfolio?",
            message: `This permanently deletes all ${txns.length} transaction records from the database. It can't be undone.`,
            confirmLabel: "Reset portfolio",
            destructive: true,
            requireText: "RESET",
        }))) return;
        setResetting(true);
        const cleared = await clearTxns();
        setResetting(false);
        if (cleared.success && cleared.deleted > 0) {
            setFrom("");
            setTo("");
            success(`${cleared.deleted} portfolio record${cleared.deleted === 1 ? "" : "s"} reset`);
        } else if (cleared.success) {
            error("No portfolio records were deleted. Refresh and try again.");
        } else {
            error("Could not reset portfolio records");
        }
    };

    const download = () => {
        const csv = txnsToCsv(ledger);
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `portfolio-${from || "all"}_to_${to || todayStr()}.csv`;
        document.body.appendChild(a); a.click(); a.remove();
        URL.revokeObjectURL(url);
        success("Ledger exported to CSV");
    };

    const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        setUploading(true);
        setUploadErrors([]);
        try {
            const parsed = parseUpload(await file.text(), book);
            if (parsed.errors.length > 0) {
                setUploadErrors(parsed.errors.slice(0, 8));
                error(`Upload blocked: ${parsed.errors.length} validation issue${parsed.errors.length === 1 ? "" : "s"}`);
                return;
            }
            // A row is "already there" only if every field matches a stored trade
            // (date, type, symbol, quantity, price, brokerage); same-size trades
            // on other days or of the other side are new.
            const newRows = newTradesOnly(parsed.txns, txns);
            const skipped = parsed.txns.length - newRows.length;
            const imported = await importTxns(newRows);
            if (imported !== newRows.length) {
                error(`Only ${imported} of ${newRows.length} new rows were imported`);
                return;
            }
            if (imported === 0) {
                info(`No changes found. ${skipped} row${skipped === 1 ? "" : "s"} already had the same quantity`);
            } else {
                success(`${imported} new row${imported === 1 ? "" : "s"} uploaded${skipped ? `; ${skipped} unchanged row${skipped === 1 ? "" : "s"} skipped` : ""}`);
            }
        } catch {
            error("Could not read that CSV file");
        } finally {
            setUploading(false);
        }
    };

    const fieldLabelCls = "block text-sm font-medium text-fg-2 mb-1.5";
    const assetBadge = (t: string) => (
        <span className="text-[11px] font-semibold leading-none px-1.5 py-1 rounded shrink-0" style={assetBadgeStyle(t)}>{t}</span>
    );
    const typeChip = (type: "BUY" | "SELL") => (
        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${type === "BUY" ? "bg-accent/10 text-accent" : "bg-zinc-500/10 text-fg-2"}`}>{type === "BUY" ? "Buy" : "Sell"}</span>
    );
    const waitNum = <span className="num text-fg-subtle">…</span>;
    const holdKey = (r: { assetType: string; symbol: string; currency: string }) => `${r.assetType}:${r.symbol}:${r.currency}`;
    const toggleSlice = (i: number) => setActiveIdx(cur => (cur === i ? null : i));
    const tabs = [
        { id: "holdings" as const, label: "Holdings" },
        { id: "analytics" as const, label: "Analytics" },
        { id: "benchmark" as const, label: "vs KSE100", short: "Benchmark" },
        { id: "history" as const, label: "History" },
    ];
    const menuItemCls = "w-full min-h-11 inline-flex items-center gap-3 rounded-xl px-3 text-left text-sm font-medium disabled:opacity-40";

    return (
        <div className="min-h-screen text-fg">
            <PageHeader
                title="Portfolio"
                icon={<Briefcase />}
                subtitle="Holdings and profit & loss"
                actions={
                    <>
                        {/* Phones: the currency switch lives in the tab row below so the title keeps its width. */}
                        <div className="hidden sm:flex"><CurrencyToggle /></div>
                        <button
                            type="button"
                            onClick={openAddTrade}
                            disabled={showAdd}
                            aria-label="Add trade"
                            className="btn btn-primary min-h-11 min-w-11 px-0 sm:px-4"
                        >
                            <Plus className="w-4 h-4" strokeWidth={2.5} aria-hidden />
                            <span className="hidden sm:inline">Add trade</span>
                        </button>
                        <input ref={uploadInputRef} type="file" accept=".csv,text/csv" onChange={handleUpload} className="hidden" />
                        <div ref={actionsMenuRef} className="relative">
                            <button
                                type="button"
                                onClick={() => setActionsMenuOpen(open => !open)}
                                aria-label="More portfolio actions"
                                aria-haspopup="menu"
                                aria-expanded={actionsMenuOpen}
                                title="More portfolio actions"
                                className="btn btn-secondary min-h-11 min-w-11 px-0"
                            >
                                <MoreHorizontal className="w-5 h-5" aria-hidden />
                            </button>
                            {actionsMenuOpen && (
                                <div role="menu" className="card-float absolute right-0 top-[calc(100%+0.5rem)] z-50 w-60 p-1.5">
                                    {/* Phones: the display currency lives here so the tab row stays tabs-only. */}
                                    {canSwitchCur && (
                                        <div className="sm:hidden" role="group" aria-label="Display currency">
                                            <p className="eyebrow px-3 pt-2 pb-1 flex items-center gap-1.5"><Coins className="w-3.5 h-3.5" aria-hidden /> Show totals in</p>
                                            {curOptions.map(code => (
                                                <button key={code} type="button" role="menuitemradio" aria-checked={displayCur === code} onClick={() => { setCurrency(code); setActionsMenuOpen(false); }} className={`${menuItemCls} justify-between ${displayCur === code ? "text-fg font-semibold" : "text-fg-2"} hover:bg-zinc-100 dark:hover:bg-white/10`}>
                                                    {code}{displayCur === code && <Check className="w-4 h-4 text-accent" aria-hidden />}
                                                </button>
                                            ))}
                                            <div className="h-px bg-zinc-200 dark:bg-white/10 my-1" />
                                        </div>
                                    )}
                                    <button type="button" role="menuitem" onClick={() => { setActionsMenuOpen(false); uploadInputRef.current?.click(); }} disabled={uploading} className={`${menuItemCls} text-fg-2 hover:bg-zinc-100 dark:hover:bg-white/10`}>
                                        <Upload className="w-4 h-4 shrink-0" aria-hidden /> {uploading ? "Validating…" : "Upload CSV"}
                                    </button>
                                    <button type="button" role="menuitem" onClick={() => { setActionsMenuOpen(false); download(); }} disabled={ledger.length === 0} className={`${menuItemCls} text-fg-2 hover:bg-zinc-100 dark:hover:bg-white/10`}>
                                        <Download className="w-4 h-4 shrink-0" aria-hidden /> Download CSV
                                    </button>
                                    <Link href="/portfolio/reports" role="menuitem" onClick={() => setActionsMenuOpen(false)} className={`${menuItemCls} text-fg-2 hover:bg-zinc-100 dark:hover:bg-white/10`}>
                                        <ClipboardList className="w-4 h-4 shrink-0" aria-hidden /> Reports
                                    </Link>
                                    <Link href="/portfolio/dividends" role="menuitem" onClick={() => setActionsMenuOpen(false)} className={`${menuItemCls} text-fg-2 hover:bg-zinc-100 dark:hover:bg-white/10`}>
                                        <CalendarClock className="w-4 h-4 shrink-0" aria-hidden /> Dividends
                                    </Link>
                                    <div className="h-px bg-zinc-200 dark:bg-white/10 my-1" />
                                    <button type="button" role="menuitem" onClick={() => { setActionsMenuOpen(false); resetPortfolio(); }} disabled={txns.length === 0 || resetting} className={`${menuItemCls} text-red-600 dark:text-red-400 hover:bg-red-500/10`}>
                                        <Trash2 className="w-4 h-4 shrink-0" aria-hidden /> {resetting ? "Resetting…" : "Reset portfolio"}
                                    </button>
                                </div>
                            )}
                        </div>
                    </>
                }
            >
                {/* Phones: four equal tabs that fit 358px with no scrolling; the
                    currency switch moves into the "…" menu. sm+: inline tabs. */}
                <div>
                    <div className="segmented flex w-full sm:inline-flex sm:w-auto" role="tablist" aria-label="Portfolio sections">
                        {tabs.map(t => (
                            <button
                                key={t.id}
                                type="button"
                                role="tab"
                                id={`pf-tab-${t.id}`}
                                aria-selected={portTab === t.id}
                                aria-controls="pf-panel"
                                onClick={() => setPortTab(t.id)}
                                className="min-h-11 sm:min-h-9 flex-1 sm:flex-none min-w-0 !px-1 sm:!px-3.5 inline-flex items-center justify-center"
                            >
                                {t.short ? <><span className="sm:hidden">{t.short}</span><span className="hidden sm:inline">{t.label}</span></> : t.label}
                                {t.id === "holdings" && rows.length > 0 && <span className="num ml-1 sm:ml-1.5 text-fg-subtle">{rows.length}</span>}
                                {t.id === "history" && ledger.length > 0 && <span className="num ml-1 sm:ml-1.5 text-fg-subtle">{ledger.length}</span>}
                            </button>
                        ))}
                    </div>
                </div>
            </PageHeader>

            <main className="page-shell mx-auto p-4 sm:p-8 space-y-6 sm:space-y-8">
                {uploadErrors.length > 0 && (
                    <div role="alert" className="rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-red-700 dark:text-red-400">
                        <p className="text-sm font-semibold mb-2">Upload rejected. Fix these CSV issues:</p>
                        <ul className="space-y-1 text-xs list-disc pl-4">
                            {uploadErrors.map(issue => <li key={issue}>{issue}</li>)}
                        </ul>
                    </div>
                )}

                {/* Asset-class filter (narrows holdings and the totals below). */}
                {/* Only classes you actually hold; hidden when there's just one. */}
                {heldTypes.length > 1 && (
                    <div>
                        <div className="segmented flex-wrap" role="group" aria-label="Asset class">
                            <button type="button" aria-pressed={selectedCategory === "ALL"} onClick={() => setSelectedCategory("ALL")} className="min-h-11 sm:min-h-9">All assets</button>
                            {heldTypes.map(type => (
                                <button key={type.value} type="button" aria-pressed={selectedCategory === type.value} onClick={() => setSelectedCategory(type.value)} className="min-h-11 sm:min-h-9 inline-flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full" style={{ background: assetColor(type.value) }} aria-hidden />
                                    {type.label.replace(" Stock", "")}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {/* Hero: what it's worth, today, overall */}
                {/* One summary card: the value is the hero, today's move sits beside
                    it, and the four P/L figures share a divided strip underneath
                    (2×2 on phones, one row from sm) instead of floating tiles. */}
                <section aria-label="Portfolio summary" className="card overflow-hidden">
                    <div className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 sm:gap-6">
                        <div className="min-w-0">
                            <p className="eyebrow mb-1.5">Current value{selectedCategory !== "ALL" ? ` · ${ASSET_TYPES.find(t => t.value === selectedCategory)?.label}` : ""}</p>
                            <FitText className="kpi-value num text-fg sm:!text-4xl">{priceWait ? "…" : fmt(totals.value)}</FitText>
                            <p className="text-xs text-fg-muted mt-1.5">{priceWait ? "Loading live prices…" : `${totals.count} holding${totals.count === 1 ? "" : "s"}${pricesLabel(book, rows.some(r => r.assetType === "PSX"))}`}</p>
                        </div>
                        <div className="min-w-0 sm:text-right">
                            <p className="eyebrow mb-1.5">Today</p>
                            <div className="flex flex-wrap items-center sm:justify-end gap-2">
                                {priceWait ? waitNum : <>
                                    <ChangeBadge value={totals.day} format={absMoney()} showArrow={false} className="text-lg sm:text-xl" />
                                    <ChangeBadge value={totals.dayPct} variant="pill" />
                                </>}
                            </div>
                        </div>
                    </div>
                    <dl className="grid grid-cols-2 sm:grid-cols-4 border-t border-zinc-100 dark:border-white/5 bg-zinc-50/60 dark:bg-white/[0.02] [&>div]:border-zinc-100 dark:[&>div]:border-white/5 [&>div:nth-child(odd)]:border-r [&>div:nth-child(-n+2)]:border-b sm:[&>div]:!border-b-0 sm:[&>div:not(:last-child)]:border-r">
                        <div className="min-w-0 px-4 py-3 sm:px-6 sm:py-4">
                            <dt className="eyebrow mb-1">Invested</dt>
                            <dd className="num text-[15px] sm:text-base font-semibold text-fg truncate">{ledgerLoading ? waitNum : fmt(totals.invested)}</dd>
                            <p className="text-[11px] leading-snug text-fg-subtle mt-0.5">Cost of what you hold, fees in</p>
                        </div>
                        <div className="min-w-0 px-4 py-3 sm:px-6 sm:py-4">
                            <dt className="eyebrow mb-1">Unrealized</dt>
                            <dd className="flex flex-wrap items-baseline gap-x-1.5 text-[15px] sm:text-base">
                                {priceWait ? waitNum : <>
                                    <ChangeBadge value={totals.unrealized} format={absMoney()} showArrow={false} />
                                    <ChangeBadge value={totals.unrealizedPct} className="text-xs" />
                                </>}
                            </dd>
                            <p className="text-[11px] leading-snug text-fg-subtle mt-0.5">Paper gain on shares you still hold</p>
                        </div>
                        <div className="min-w-0 px-4 py-3 sm:px-6 sm:py-4">
                            <dt className="eyebrow mb-1">Realized</dt>
                            <dd className="text-[15px] sm:text-base">{ledgerLoading ? waitNum : <ChangeBadge value={totals.realized} format={absMoney()} showArrow={false} />}</dd>
                            <p className="text-[11px] leading-snug text-fg-subtle mt-0.5">Locked in from shares you sold</p>
                        </div>
                        <div className="min-w-0 px-4 py-3 sm:px-6 sm:py-4">
                            <dt className="eyebrow mb-1" title="Unrealized plus realized profit and loss">Total P/L</dt>
                            <dd className="flex flex-wrap items-baseline gap-x-1.5 text-[15px] sm:text-base">
                                {priceWait ? waitNum : <>
                                    <ChangeBadge value={totals.total} format={absMoney()} showArrow={false} />
                                    {totals.totalPct != null && <ChangeBadge value={totals.totalPct} className="text-xs" />}
                                </>}
                            </dd>
                            <p className="text-[11px] leading-snug text-fg-subtle mt-0.5">Unrealized plus realized</p>
                        </div>
                    </dl>
                </section>

                {/* Add / edit transaction */}
                {/* Add / edit / sell: a dialog (bottom sheet on phones) over the page. */}
                <Dialog open={showAdd} onClose={closeForm} labelledBy="record-trade-title">
                    <section id="record-trade" aria-labelledby="record-trade-title" className="p-4 sm:p-6">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                            <div className="min-w-0">
                                <h2 id="record-trade-title" className="section-title text-fg">
                                    {editingId ? "Edit trade" : "Record a trade"}
                                </h2>
                                <p className="page-subtitle mt-0.5">{form.type === "SELL" ? "Sell units you hold — profit is worked out from your average cost." : "Add units you bought — brokerage is included in your cost."}</p>
                            </div>
                            <div className="segmented grid grid-cols-2 sm:w-64 shrink-0" role="group" aria-label="Trade type">
                                <button type="button" onClick={() => setForm(f => ({ ...f, type: "BUY" }))} aria-pressed={form.type === "BUY"} className="min-h-11 inline-flex items-center justify-center gap-1.5">
                                    <Plus className="w-4 h-4" aria-hidden /> Buy
                                </button>
                                <button type="button" onClick={() => setForm(f => ({ ...f, type: "SELL" }))} aria-pressed={form.type === "SELL"} className="min-h-11 inline-flex items-center justify-center gap-1.5">
                                    <ArrowDownToLine className="w-4 h-4" aria-hidden /> Sell
                                </button>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 lg:grid-cols-12 gap-x-4 gap-y-5">
                            {/* Row 1 — what */}
                            <div className="col-span-1 order-1 lg:order-none lg:col-span-3">
                                <label htmlFor="tf-asset" className={fieldLabelCls}>Asset type</label>
                                <select id="tf-asset" value={form.assetType} onChange={e => onPickType(e.target.value as AssetType)} className="field">
                                    {ASSET_TYPES.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
                                </select>
                            </div>
                            <div className="col-span-2 order-3 lg:order-none lg:col-span-5">
                                <label htmlFor="tf-symbol" className={fieldLabelCls}>Symbol <span className="text-accent" aria-hidden="true">*</span></label>
                                <div id="tf-symbol-wrap" className={formErrors.symbol ? "[&_input]:!border-red-500" : undefined}>
                                <SymbolPicker
                                    value={form.symbol}
                                    onChange={symbol => setForm(f => ({ ...f, symbol }))}
                                    options={symbolOptions}
                                    placeholder={form.assetType === "COMMODITY" ? "GOLD" : "Symbol or company name, e.g. PPL"}
                                    className="field"
                                />
                                </div>
                                <p className={`mt-1.5 text-xs min-h-4 truncate ${formErrors.symbol ? "text-red-600 dark:text-red-400 font-semibold" : "text-fg-muted"}`} role={formErrors.symbol ? "alert" : undefined}>
                                    {formErrors.symbol ? formErrors.symbol : pickedInfo
                                        ? <><span className="font-semibold text-fg-2">{pickedInfo.name || form.symbol}</span>{pickedLive != null && <> · live <span className="num">{fmt(pickedLive, form.currency)}</span></>}</>
                                        : form.symbol.trim() ? "Not in the live list — it will be saved as typed." : "Start typing a symbol or company name."}
                                </p>
                            </div>
                            <div className="col-span-2 order-4 lg:order-none lg:col-span-4">
                                <label htmlFor="tf-date" className={fieldLabelCls}>Trade date</label>
                                <input id="tf-date" type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} className="field" />
                            </div>

                            {/* Row 2 — how much */}
                            <div className="col-span-1 order-5 lg:order-none lg:col-span-3">
                                <label htmlFor="tf-qty" className={fieldLabelCls}>Quantity <span className="text-accent" aria-hidden="true">*</span></label>
                                <input
                                    id="tf-qty"
                                    type="number"
                                    inputMode="decimal"
                                    min="0"
                                    max={availableForForm}
                                    step="any"
                                    value={form.quantity}
                                    onChange={e => setForm(f => ({ ...f, quantity: e.target.value }))}
                                    placeholder="0"
                                    aria-describedby="quantity-help"
                                    aria-invalid={quantityExceedsAvailable || !!formErrors.quantity}
                                    className={`field num ${quantityExceedsAvailable || formErrors.quantity ? "!border-red-500" : ""}`}
                                />
                                <p id="quantity-help" className={`mt-1.5 text-xs min-h-4 ${quantityExceedsAvailable || formErrors.quantity ? "text-red-600 dark:text-red-400 font-semibold" : "text-fg-muted"}`}>
                                    {formErrors.quantity ? formErrors.quantity : quantityExceedsAvailable
                                        ? `You only hold ${availableForForm?.toLocaleString(undefined, { maximumFractionDigits: 6 })}`
                                        : availableForForm != null
                                            ? `You hold ${availableForForm.toLocaleString(undefined, { maximumFractionDigits: 6 })}`
                                            : "Number of shares / units"}
                                </p>
                            </div>
                            <div className="col-span-1 order-6 lg:order-none lg:col-span-3">
                                <label htmlFor="tf-price" className={fieldLabelCls}>Price per unit <span className="text-accent" aria-hidden="true">*</span></label>
                                <div className="relative">
                                    <input id="tf-price" type="number" inputMode="decimal" min="0" step="any" value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} placeholder="0.00" aria-invalid={!!formErrors.price} aria-describedby="price-help" className={`field num pr-[4.75rem] ${formErrors.price ? "!border-red-500" : ""}`} />
                                    <button type="button" onClick={autofillPrice} title="Fill with the live market price" className="btn btn-ghost btn-sm absolute right-1 top-1/2 -translate-y-1/2 text-accent"><RotateCcw className="w-3.5 h-3.5" aria-hidden /> Live</button>
                                </div>
                                <p id="price-help" className={`mt-1.5 text-xs min-h-4 ${formErrors.price ? "text-red-600 dark:text-red-400 font-semibold" : "text-fg-muted"}`}>{formErrors.price ?? `In ${form.currency}. Live fills today's price.`}</p>
                            </div>
                            <div className="col-span-2 order-7 lg:order-none lg:col-span-4">
                                <label htmlFor="tf-brk" className={fieldLabelCls}>Brokerage <span className="font-normal text-fg-muted">(optional)</span></label>
                                <div className="flex gap-2">
                                    <input
                                        id="tf-brk"
                                        type="number"
                                        inputMode="decimal"
                                        min="0"
                                        max={form.brokerageMode === "PERCENT" ? 100 : undefined}
                                        step="any"
                                        value={form.brokerage}
                                        onChange={e => setForm(f => ({ ...f, brokerage: e.target.value }))}
                                        placeholder="0"
                                        aria-invalid={!!formErrors.brokerage}
                                        aria-describedby="brk-help"
                                        className={`field num min-w-0 ${formErrors.brokerage ? "!border-red-500" : ""}`}
                                    />
                                    <select
                                        value={form.brokerageMode}
                                        onChange={e => setForm(f => ({ ...f, brokerageMode: e.target.value as BrokerageMode }))}
                                        aria-label="Brokerage is a percentage or a fixed amount"
                                        className="field !w-24 shrink-0"
                                    >
                                        <option value="PERCENT">%</option>
                                        <option value="AMOUNT">{form.currency}</option>
                                    </select>
                                </div>
                                <p id="brk-help" className={`mt-1.5 text-xs min-h-4 ${formErrors.brokerage ? "text-red-600 dark:text-red-400 font-semibold" : "text-fg-muted"}`}>{formErrors.brokerage ?? (form.brokerageMode === "PERCENT" ? "Percent of the trade value" : `Flat fee in ${form.currency}`)}</p>
                            </div>
                            <div className="col-span-1 order-2 lg:order-none lg:col-span-2">
                                <label htmlFor="tf-cur" className={fieldLabelCls}>Currency</label>
                                <select id="tf-cur" value={form.currency} onChange={e => setForm(f => ({ ...f, currency: e.target.value as "PKR" | "USD" }))} className="field">
                                    <option value="PKR">PKR</option>
                                    <option value="USD">USD</option>
                                </select>
                            </div>
                        </div>

                        {/* Live total: what this trade will really cost / return */}
                        <div className="card-inset mt-6 px-4 py-3.5" aria-live="polite">
                            {tradePreview ? (
                                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3">
                                    <div><dt className="eyebrow">Trade value</dt><dd className="num text-sm font-semibold mt-0.5">{fmt(tradePreview.gross, form.currency)}</dd></div>
                                    <div><dt className="eyebrow">Brokerage</dt><dd className="num text-sm font-semibold mt-0.5">{fmt(tradePreview.fee, form.currency)}</dd></div>
                                    <div><dt className="eyebrow">{form.type === "SELL" ? "You receive" : "Total cost"}</dt><dd className="num text-base font-bold mt-0.5 text-fg">{fmt(tradePreview.net, form.currency)}</dd></div>
                                    <div><dt className="eyebrow">{form.type === "SELL" ? "Left after sale" : "Cost per unit"}</dt><dd className="num text-sm font-semibold mt-0.5">{form.type === "SELL" ? (tradePreview.remaining != null ? tradePreview.remaining.toLocaleString(undefined, { maximumFractionDigits: 6 }) : "—") : fmt(tradePreview.perUnit, form.currency)}</dd></div>
                                </dl>
                            ) : (
                                <p className="text-sm text-fg-muted">Enter a quantity and price to see the total including brokerage.</p>
                            )}
                        </div>

                        {/* Pinned to the bottom of the dialog, so Save is always in reach on phones. */}
                        <div className="sticky bottom-0 z-10 -mx-4 sm:-mx-6 -mb-4 sm:-mb-6 mt-5 px-4 sm:px-6 py-3 sm:py-4 bg-[var(--glass-float)] backdrop-blur-xl border-t border-zinc-100 dark:border-white/5 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
                            {lastSaved && (
                                <p role="status" className="sm:mr-auto flex items-start gap-2 text-sm font-medium text-up">
                                    <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> {lastSaved}
                                </p>
                            )}
                            <button type="button" onClick={closeForm} className="btn btn-secondary btn-lg">
                                {editingId ? "Cancel" : "Close"}
                            </button>
                            <button onClick={submit} disabled={saving} className="btn btn-primary btn-lg">
                                {saving ? "Saving…" : <>{form.type === "SELL" ? <ArrowDownToLine className="w-4 h-4" aria-hidden /> : <Plus className="w-4 h-4" aria-hidden />}{editingId ? "Save changes" : form.type === "SELL" ? "Record sale" : "Add purchase"}</>}
                            </button>
                        </div>
                    </section>
                </Dialog>

                <div id="pf-panel" role="tabpanel" aria-labelledby={`pf-tab-${portTab}`} className="space-y-6">
                {portTab === "benchmark" && (
                    txns.some(t => t.assetType === "PSX" && t.currency === "PKR")
                        ? <BenchmarkCard txns={txns} psxValueNow={psxValueNow} />
                        : <div className="card-empty py-14 px-4 text-center text-sm text-fg-muted">Record a PSX trade to compare your returns with the KSE100.</div>
                )}

                {portTab === "analytics" && (
                    <section className="card p-4 sm:p-6" aria-label="Portfolio analytics">
                        <SectionHeader
                            title={chartView === "alloc" ? `Allocation, ${displayCur}` : chartView === "perf" ? `P/L by holding, ${displayCur}` : `Capital deployed, ${displayCur}`}
                            icon={chartView === "alloc" ? <PieChartIcon /> : chartView === "perf" ? <BarChart3 /> : <TrendingUp />}
                            subtitle={chartView === "alloc" ? "Current value of priced holdings" : chartView === "perf" ? "Sorted worst to best" : "Net amount bought minus sold over time"}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                            <div className="segmented" role="group" aria-label="Chart">
                                {([["alloc", "Allocation"], ["perf", "Performance"], ["timeline", "Timeline"]] as const).map(([v, l]) => (
                                    <button key={v} type="button" aria-pressed={chartView === v} onClick={() => setChartView(v)} className="min-h-11 sm:min-h-9 px-3">{l}</button>
                                ))}
                            </div>
                            {chartView === "alloc" && (
                                <div className="segmented" role="group" aria-label="Group allocation by">
                                    <button type="button" aria-pressed={allocBy === "pos"} onClick={() => { setAllocBy("pos"); setActiveIdx(null); }} className="min-h-11 sm:min-h-9 px-3">By position</button>
                                    <button type="button" aria-pressed={allocBy === "type"} onClick={() => { setAllocBy("type"); setActiveIdx(null); }} className="min-h-11 sm:min-h-9 px-3">By class</button>
                                </div>
                            )}
                            {chartView === "perf" && (
                                <div className="segmented" role="group" aria-label="P/L period">
                                    <button type="button" aria-pressed={perfMetric === "total"} onClick={() => setPerfMetric("total")} className="min-h-11 sm:min-h-9 px-3">Total</button>
                                    <button type="button" aria-pressed={perfMetric === "day"} onClick={() => setPerfMetric("day")} className="min-h-11 sm:min-h-9 px-3">Today</button>
                                </div>
                            )}
                        </div>

                        {ledgerLoading && txns.length === 0 ? (
                            <div className="card-empty h-[280px] sm:h-[340px] flex items-center justify-center text-sm text-fg-muted">Loading your trades…</div>
                        ) : rows.length === 0 && chartView !== "timeline" ? (
                            <div className="card-empty h-[300px] flex flex-col items-center justify-center gap-3 px-4 text-center">
                                <p className="text-sm text-fg-muted">Add a holding to see analytics.</p>
                                <button type="button" onClick={openAddTrade} className="btn btn-primary btn-lg"><Plus className="w-4 h-4" aria-hidden /> Add trade</button>
                            </div>
                        ) : chartView === "alloc" && allocData.length === 0 ? (
                            /* Prices not in yet: don't draw an empty "Rs 0.00" donut. */
                            <div className="card-empty h-[280px] sm:h-[340px] flex items-center justify-center text-sm text-fg-muted px-4 text-center">
                                {pricesLoading ? "Loading live prices…" : "None of your holdings has a live price right now."}
                            </div>
                        ) : chartView === "alloc" ? (
                            /* minmax(0,…): a bare `fr` track floors at its content's min
                               width, so the chart column could push past the viewport. */
                            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-6 items-center">
                                <div className="min-w-0 w-full h-[280px] sm:h-[340px] relative">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <PieChart>
                                            <Pie
                                                data={allocData} dataKey="value" nameKey="name" cx="50%" cy="50%"
                                                innerRadius="58%" outerRadius="86%" paddingAngle={2} stroke="none"
                                                onClick={(_: unknown, i: number) => toggleSlice(i)}
                                                {...({
                                                    activeIndex: activeIdx ?? undefined,
                                                    activeShape: renderActiveSlice,
                                                } as Record<string, unknown>)}
                                            >
                                                {allocData.map((d, i) => <Cell key={d.name} fill={d.color} opacity={activeIdx == null || activeIdx === i ? 1 : 0.35} style={{ transition: "opacity .2s", cursor: "pointer" }} />)}
                                            </Pie>
                                        </PieChart>
                                    </ResponsiveContainer>
                                    {/* Centre readout follows the selected slice */}
                                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-10 text-center" aria-live="polite">
                                        {activeIdx != null && allocData[activeIdx] ? (
                                            <>
                                                <span className="eyebrow truncate max-w-full">{allocData[activeIdx].name}</span>
                                                <span className="num text-base sm:text-xl font-bold">{fmt(allocData[activeIdx].value)}</span>
                                                <span className="num text-xs text-fg-muted">{allocTotal > 0 ? ((allocData[activeIdx].value / allocTotal) * 100).toFixed(1) : "0.0"}%</span>
                                            </>
                                        ) : (
                                            <>
                                                <span className="eyebrow">Total value</span>
                                                <span className="num text-base sm:text-xl font-bold">{fmt(allocTotal)}</span>
                                                <span className="text-xs text-fg-muted mt-0.5">{allocData.length} {allocBy === "type" ? "classes" : "assets"} · tap a slice</span>
                                            </>
                                        )}
                                    </div>
                                </div>
                                <ul className="space-y-1 max-h-[340px] overflow-y-auto custom-scrollbar pr-1 min-w-0">
                                    {allocData.map((d, i) => (
                                        <li key={d.name}>
                                            <button
                                                type="button"
                                                aria-pressed={activeIdx === i}
                                                onClick={() => toggleSlice(i)}
                                                className={`w-full min-h-11 flex items-center justify-between gap-2 px-2.5 rounded-xl text-left transition-colors ${activeIdx === i ? "bg-zinc-100 dark:bg-white/[0.06]" : "hover:bg-zinc-50 dark:hover:bg-white/[0.03]"}`}
                                            >
                                                <span className="flex items-center gap-2 min-w-0"><span className="w-3 h-3 rounded-sm shrink-0" style={{ background: d.color }} aria-hidden /><span className="text-sm font-medium truncate">{d.name}</span></span>
                                                <span className="text-right shrink-0"><span className="num text-sm font-semibold">{fmt(d.value)}</span><span className="num text-xs text-fg-muted ml-2">{allocTotal > 0 ? ((d.value / allocTotal) * 100).toFixed(1) : "0.0"}%</span></span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ) : chartView === "perf" ? (
                            perfData.length === 0 ? (
                                <div className="card-empty h-[240px] flex items-center justify-center text-sm text-fg-muted px-4 text-center">{pricesLoading ? "Loading live prices…" : "No priced holdings to compare yet."}</div>
                            ) : (
                                <ResponsiveContainer width="100%" height={Math.max(220, perfData.length * 36 + 40)}>
                                    <BarChart data={perfData} layout="vertical" margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                                        <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} horizontal={false} />
                                        <XAxis type="number" tick={ct.tick} axisLine={false} tickLine={false} tickFormatter={(v) => compact(Number(v))} />
                                        <YAxis type="category" dataKey="name" tick={ct.tick} axisLine={false} tickLine={false} width={76} interval={0} />
                                        <Tooltip contentStyle={ct.tooltip} itemStyle={{ color: ct.tooltip.color }} labelStyle={{ color: ct.tooltip.color }} cursor={{ fill: ct.grid }} formatter={(v: unknown) => [signed(Number(v)), perfMetric === "day" ? "Today's P/L" : "Total P/L"]} />
                                        <Bar dataKey="pnl" radius={4} barSize={20}>
                                            {perfData.map(d => <Cell key={d.name} fill={d.pnl >= 0 ? ct.up : ct.down} />)}
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                            )
                        ) : (
                            timelineData.length === 0 ? (
                                <div className="card-empty h-[280px] flex items-center justify-center text-sm text-fg-muted px-4 text-center">Record trades to build your timeline.</div>
                            ) : (
                                <ResponsiveContainer width="100%" height={280}>
                                    <AreaChart data={timelineData} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                                        <defs><linearGradient id="pf-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={ct.accent} stopOpacity={0.35} /><stop offset="100%" stopColor={ct.accent} stopOpacity={0} /></linearGradient></defs>
                                        <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                                        <XAxis dataKey="date" tick={ct.tick} axisLine={false} tickLine={false} minTickGap={32} />
                                        <YAxis tick={ct.tick} axisLine={false} tickLine={false} width={60} tickFormatter={(v) => compact(Number(v))} />
                                        <Tooltip contentStyle={ct.tooltip} itemStyle={{ color: ct.tooltip.color }} labelStyle={{ color: ct.tooltip.color }} formatter={(v: unknown) => [fmt(Number(v)), "Capital deployed"]} />
                                        <Area type="monotone" dataKey="invested" stroke={ct.accent} strokeWidth={2} fill="url(#pf-grad)" />
                                    </AreaChart>
                                </ResponsiveContainer>
                            )
                        )}
                    </section>
                )}

                {/* Current holdings */}
                {portTab === "holdings" && (
                    <section className="card p-4 sm:p-6" aria-label="Current holdings">
                        <SectionHeader
                            title="Current holdings"
                            subtitle={ledgerLoading ? "Loading…" : pricesLoading ? "Pricing…" : `${rows.length} position${rows.length === 1 ? "" : "s"}`}
                        />
                        {ledgerLoading && rows.length === 0 ? (
                            <div className="py-16 flex items-center justify-center">
                                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent" />
                            </div>
                        ) : rows.length === 0 ? (
                            <div className="card-empty py-12 px-4 flex flex-col items-center text-center gap-3">
                                <BarChart3 className="w-8 h-8 text-fg-subtle" strokeWidth={1.5} aria-hidden />
                                <p className="text-sm font-semibold text-fg-2">No open positions</p>
                                <p className="page-subtitle max-w-xs">Add a buy (stocks, crypto, forex or commodities) to start tracking profit and loss.</p>
                                <button type="button" onClick={openAddTrade} className="btn btn-primary btn-lg"><Plus className="w-4 h-4" aria-hidden /> Add your first trade</button>
                            </div>
                        ) : (
                            <>
                                {/* Phones: compact rows; tap to expand details + actions. */}
                                <ul className="sm:hidden -mx-4 divide-y divide-zinc-100 dark:divide-white/5 border-t border-zinc-100 dark:border-white/5">
                                    {rows.map(r => {
                                        const key = holdKey(r);
                                        const open = expandedKey === key;
                                        return (
                                            <li key={key}>
                                                <button
                                                    type="button"
                                                    onClick={() => setExpandedKey(open ? null : key)}
                                                    aria-expanded={open}
                                                    aria-controls={`hold-${key}`}
                                                    className="w-full min-h-14 px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-zinc-50 dark:active:bg-white/[0.03]"
                                                >
                                                    <span className="flex items-center gap-2 min-w-0">
                                                        {assetBadge(r.assetType)}
                                                        <span className="min-w-0">
                                                            <span className="block text-sm font-semibold truncate">{r.symbol}</span>
                                                            {/* Price and today's move, the numbers that change during the day,
                                                                stay visible without expanding; the company name moves inside. */}
                                                            <span className="flex items-center gap-1.5 text-xs whitespace-nowrap" title={r.name || undefined}>
                                                                <span className="num text-fg-muted">{r.current == null ? (pricesLoading ? "Pricing…" : "No price") : fmt(r.current, r.currency)}</span>
                                                                {r.dayPct != null && <ChangeBadge value={r.dayPct} />}
                                                            </span>
                                                        </span>
                                                    </span>
                                                    <span className="flex items-center gap-2 shrink-0">
                                                        <span className="text-right">
                                                            <span className="block num text-sm font-semibold">{fmt(r.value, r.currency)}</span>
                                                            <span className="block text-xs">{r.pnl == null ? <span className="text-fg-muted">{pricesLoading ? "Pricing…" : "No price"}</span> : <ChangeBadge value={r.pnl} format={absMoney(r.currency)} showArrow={false} />}</span>
                                                        </span>
                                                        <ChevronDown className={`w-4 h-4 text-fg-subtle transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
                                                    </span>
                                                </button>
                                                {open && (
                                                    <div id={`hold-${key}`} className="px-4 pb-4 space-y-3">
                                                        {r.name && <p className="text-xs text-fg-muted -mt-1">{r.name}</p>}
                                                        <dl className="card-inset p-3 grid grid-cols-2 gap-x-4 gap-y-3">
                                                            <div><dt className="eyebrow">Units</dt><dd className="num text-sm mt-0.5">{r.quantity.toLocaleString(undefined, { maximumFractionDigits: 6 })}</dd></div>
                                                            <div><dt className="eyebrow">Avg cost</dt><dd className="num text-sm mt-0.5">{fmt(r.avgCost, r.currency)}</dd></div>
                                                            <div><dt className="eyebrow">Price</dt><dd className="num text-sm mt-0.5">{fmt(r.current, r.currency)}</dd>{r.dayPct != null && <dd className="text-xs mt-0.5 whitespace-nowrap">{unitMove(r.current, r.dayPct, r.currency)}</dd>}</div>
                                                            <div><dt className="eyebrow">Invested</dt><dd className="num text-sm mt-0.5">{fmt(r.invested, r.currency)}</dd></div>
                                                            <div><dt className="eyebrow">Today</dt><dd className="text-sm mt-0.5">{r.dayPnl == null ? "—" : <ChangeBadge value={r.dayPnl} format={absMoney(r.currency)} showArrow={false} />}</dd></div>
                                                            <div><dt className="eyebrow">Unrealized</dt><dd className="text-sm mt-0.5">{r.pnlPct == null ? "—" : <ChangeBadge value={r.pnlPct} />}</dd></div>
                                                        </dl>
                                                        <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
                                                            <button type="button" onClick={() => startSell(r)} className="btn btn-secondary btn-lg" title={`Sell ${r.symbol}`}>
                                                                <ArrowDownToLine className="w-4 h-4" aria-hidden /> Sell
                                                            </button>
                                                            <button type="button" onClick={() => viewTrades(r)} className="btn btn-secondary btn-lg" aria-label={`Edit or delete ${r.symbol} trades`} title="Edit / delete trades">
                                                                <Pencil className="w-4 h-4" aria-hidden /> Trades
                                                            </button>
                                                            <button type="button" onClick={() => removeStock(r)} className="btn btn-ghost btn-lg px-0 min-w-11 hover:text-red-600" aria-label={`Remove ${r.symbol} from portfolio`} title="Remove stock">
                                                                <Trash2 className="w-4 h-4" aria-hidden />
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </li>
                                        );
                                    })}
                                </ul>

                                <div className="hidden sm:block table-scroll -mx-6">
                                    <table className="data-table">
                                        <thead>
                                            <tr>
                                                <th>Asset</th>
                                                <th className="num">Qty</th>
                                                <th className="num hidden lg:table-cell">Avg cost</th>
                                                <th className="num hidden md:table-cell">Price</th>
                                                <th className="num hidden lg:table-cell">Invested</th>
                                                <th className="num">Value</th>
                                                <th className="num hidden md:table-cell">Today</th>
                                                <th className="num" title="Gain or loss on shares you still hold, at today's price">Unrealized P/L</th>
                                                {/* pr-8 below lg keeps the last icon clear of the .table-scroll edge fade. */}
                                                <th className="text-right pr-8 lg:pr-4"><span className="sr-only">Actions</span></th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {rows.map(r => (
                                                <tr key={holdKey(r)}>
                                                    <td>
                                                        <div className="flex items-center gap-2">
                                                            {assetBadge(r.assetType)}
                                                            <div className="min-w-0">
                                                                <div className="font-semibold truncate">{r.symbol}</div>
                                                                <div className="text-xs text-fg-muted truncate max-w-[160px]">{r.name || "—"}</div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="num">{r.quantity.toLocaleString(undefined, { maximumFractionDigits: 6 })}</td>
                                                    <td className="num text-fg-muted hidden lg:table-cell">{fmt(r.avgCost, r.currency)}</td>
                                                    <td className="num hidden md:table-cell">
                                                        <div>{fmt(r.current, r.currency)}</div>
                                                        {/* Today's move on one unit; the Today column is the whole position. */}
                                                        {r.dayPct != null && <div className="text-xs whitespace-nowrap">{unitMove(r.current, r.dayPct, r.currency)}</div>}
                                                    </td>
                                                    <td className="num text-fg-muted hidden lg:table-cell">{fmt(r.invested, r.currency)}</td>
                                                    <td className="num font-semibold">{fmt(r.value, r.currency)}</td>
                                                    <td className="num hidden md:table-cell whitespace-nowrap">{r.dayPnl == null ? <span className="text-fg-subtle">—</span> : <ChangeBadge value={r.dayPnl} format={absMoney(r.currency)} showArrow={false} />}</td>
                                                    <td className="num whitespace-nowrap">
                                                        {r.pnl == null ? <span className="text-fg-subtle">—</span> : <div><ChangeBadge value={r.pnl} format={absMoney(r.currency)} showArrow={false} /></div>}
                                                        {r.pnlPct != null && <div className="text-xs"><ChangeBadge value={r.pnlPct} /></div>}
                                                    </td>
                                                    <td className="text-right whitespace-nowrap pr-8 lg:pr-4">
                                                        <div className="inline-flex items-center gap-0.5">
                                                            <button type="button" onClick={() => startSell(r)} className="btn-icon" aria-label={`Sell ${r.symbol}`} title={`Sell ${r.symbol}`}>
                                                                <ArrowDownToLine aria-hidden />
                                                            </button>
                                                            <button type="button" onClick={() => viewTrades(r)} className="btn-icon" aria-label={`Edit or delete ${r.symbol} trades`} title="View, edit or delete trades">
                                                                <History aria-hidden />
                                                            </button>
                                                            <button type="button" onClick={() => removeStock(r)} className="btn-icon hover:!text-red-600 hover:!bg-red-500/10" aria-label={`Remove ${r.symbol} from portfolio`} title={`Remove ${r.symbol}`}>
                                                                <Trash2 aria-hidden />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )}
                    </section>
                )}

                {/* Trade ledger with date filter */}
                {portTab === "history" && (
                    <section className="card p-4 sm:p-6" aria-label="Trade history">
                        <SectionHeader
                            title="Trade history"
                            icon={<History />}
                            subtitle={`${ledger.length} trade${ledger.length === 1 ? "" : "s"}`}
                            action={{ label: "Open full reports (ledger, P&L, cash flow)", href: "/portfolio/reports" }}
                            right={symbolFilter ? (
                                <button type="button" onClick={() => setSymbolFilter(null)} className="btn btn-secondary btn-sm min-h-11 sm:min-h-9 shrink-0" aria-label={`Showing only ${symbolFilter.symbol}. Clear filter`}>
                                    {symbolFilter.symbol} only <X className="w-4 h-4" aria-hidden />
                                </button>
                            ) : undefined}
                        />
                        <div className="grid grid-cols-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,12rem)_auto] gap-3 items-end mb-4">
                            <div className="min-w-0">
                                <label htmlFor="hist-from" className={fieldLabelCls}>From</label>
                                <input id="hist-from" type="date" value={from} onChange={e => setFrom(e.target.value)} className="field" />
                            </div>
                            <div className="min-w-0">
                                <label htmlFor="hist-to" className={fieldLabelCls}>To</label>
                                <input id="hist-to" type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} className="field" />
                            </div>
                            {(from || to) && (
                                <button type="button" onClick={() => { setFrom(""); setTo(""); }} aria-label="Clear date filter" className="btn btn-ghost btn-sm min-h-11 col-span-2 sm:col-span-1 justify-self-start">
                                    Clear dates
                                </button>
                            )}
                        </div>
                        {ledger.length === 0 ? (
                            <div className="card-empty py-12 text-center text-sm text-fg-muted">No trades {from || to ? "in this date range" : "yet"}</div>
                        ) : (
                            <>
                                <ul className="sm:hidden -mx-4 divide-y divide-zinc-100 dark:divide-white/5 border-t border-zinc-100 dark:border-white/5">
                                    {ledger.map(t => (
                                        <li key={t.id} className="pl-4 pr-2 py-3 flex items-center justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    {typeChip(t.type)}
                                                    <span className="text-sm font-semibold truncate">{t.symbol}</span>
                                                    {assetBadge(t.assetType)}
                                                </div>
                                                <p className="text-xs text-fg-muted mt-1 truncate">
                                                    <span className="num">{t.date}</span> · <span className="num">{t.quantity.toLocaleString(undefined, { maximumFractionDigits: 6 })}</span> @ <span className="num">{fmt(t.price, t.currency)}</span>
                                                </p>
                                            </div>
                                            <div className="flex items-center shrink-0">
                                                <span className="num text-sm font-semibold mr-1" title={t.type === "BUY" ? "Cost including brokerage" : "Proceeds after brokerage"}>{fmt(tradeTotal(t), t.currency)}</span>
                                                <button type="button" onClick={() => startEdit(t)} className="btn-icon" title="Edit trade" aria-label={`Edit ${t.type === "BUY" ? "buy" : "sell"} of ${t.symbol} on ${t.date}`}><Pencil aria-hidden /></button>
                                                <button type="button" onClick={() => remove(t)} className="btn-icon hover:!text-red-600 hover:!bg-red-500/10" title="Delete trade" aria-label={`Delete ${t.type === "BUY" ? "buy" : "sell"} of ${t.symbol} on ${t.date}`}><Trash2 aria-hidden /></button>
                                            </div>
                                        </li>
                                    ))}
                                </ul>

                                <div className="hidden sm:block table-scroll -mx-6">
                                    <table className="data-table">
                                        <thead>
                                            <tr>
                                                <th>Date</th>
                                                <th>Type</th>
                                                <th>Asset</th>
                                                <th className="num hidden md:table-cell">Qty</th>
                                                <th className="num">Price</th>
                                                <th className="num hidden lg:table-cell">Brokerage</th>
                                                <th className="num">Net total</th>
                                                <th className="pr-8 lg:pr-4"><span className="sr-only">Actions</span></th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {ledger.map(t => (
                                                <tr key={t.id}>
                                                    <td className="num !text-left text-fg-muted whitespace-nowrap">{t.date}</td>
                                                    <td>{typeChip(t.type)}</td>
                                                    <td><span className="inline-flex items-center gap-2"><span className="font-semibold">{t.symbol}</span>{assetBadge(t.assetType)}</span></td>
                                                    <td className="num hidden md:table-cell">{t.quantity.toLocaleString(undefined, { maximumFractionDigits: 6 })}</td>
                                                    <td className="num">{fmt(t.price, t.currency)}</td>
                                                    <td className="num text-fg-muted hidden lg:table-cell">{fmt(brokerageAmount(t), t.currency)}</td>
                                                    <td className="num font-semibold" title={t.type === "BUY" ? "Cost including brokerage" : "Proceeds after brokerage"}>{fmt(tradeTotal(t), t.currency)}</td>
                                                    <td className="text-right whitespace-nowrap pr-8 lg:pr-4">
                                                        <div className="inline-flex items-center gap-0.5">
                                                            <button type="button" onClick={() => startEdit(t)} className="btn-icon" title="Edit trade" aria-label={`Edit ${t.type === "BUY" ? "buy" : "sell"} of ${t.symbol} on ${t.date}`}><Pencil aria-hidden /></button>
                                                            <button type="button" onClick={() => remove(t)} className="btn-icon hover:!text-red-600 hover:!bg-red-500/10" title="Delete trade" aria-label={`Delete ${t.type === "BUY" ? "buy" : "sell"} of ${t.symbol} on ${t.date}`}><Trash2 aria-hidden /></button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )}
                        {ledger.length > 0 && (
                            <dl className="mt-4 pt-3 border-t border-zinc-100 dark:border-white/5 flex flex-wrap items-center justify-end gap-x-6 gap-y-1 text-sm">
                                <div className="flex gap-1.5"><dt className="text-fg-muted">Bought</dt><dd className="num font-semibold">{fmt(ledger.filter(t => t.type === "BUY").reduce((a, t) => a + convert(t.quantity * t.price, t.currency, displayCur), 0))}</dd></div>
                                <div className="flex gap-1.5"><dt className="text-fg-muted">Sold</dt><dd className="num font-semibold">{fmt(ledger.filter(t => t.type === "SELL").reduce((a, t) => a + convert(t.quantity * t.price, t.currency, displayCur), 0))}</dd></div>
                                <div className="flex gap-1.5"><dt className="text-fg-muted">Fees</dt><dd className="num font-semibold">{fmt(ledger.reduce((a, t) => a + convert(brokerageAmount(t), t.currency, displayCur), 0))}</dd></div>
                            </dl>
                        )}
                    </section>
                )}
                </div>
            </main>
        </div>
    );
}
