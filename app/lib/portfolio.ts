// Portfolio ledger — BUY/SELL transactions for the signed-in user, stored in
// MongoDB via /api/portfolio. Holdings and realized/unrealized P/L are derived
// here (average-cost method) so the maths stays in one place.
//
// Components refresh by listening for the "portfolio" window event, which every
// mutation below dispatches.

import type { AssetType } from "./prices";

export interface Txn {
  id: string;
  date: string; // YYYY-MM-DD
  type: "BUY" | "SELL";
  assetType: AssetType;
  symbol: string; // uppercased
  name?: string;
  quantity: number;
  price: number; // per-unit, in `currency`
  currency: "PKR" | "USD";
  brokerage?: number; // fee value, as a percentage or flat amount
  brokerageMode?: BrokerageMode;
  note?: string;
}

export type BrokerageMode = "PERCENT" | "AMOUNT";

const hasWindow = () => typeof window !== "undefined";
const emit = () => {
  if (hasWindow()) window.dispatchEvent(new CustomEvent("portfolio"));
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw API document
const fromApi = (doc: any): Txn => ({
  id: String(doc._id ?? doc.id),
  date: doc.date,
  type: doc.type,
  assetType: doc.assetType,
  symbol: doc.symbol,
  name: doc.name || undefined,
  quantity: Number(doc.quantity) || 0,
  price: Number(doc.price) || 0,
  currency: doc.currency,
  brokerage: Number(doc.brokerage) || 0,
  brokerageMode: doc.brokerageMode === "AMOUNT" ? "AMOUNT" : "PERCENT",
  note: doc.note || undefined,
});

/** All transactions for the signed-in user; empty when signed out. */
// Calls made while one is already in flight share it (a page load used to
// fire six identical requests). Nothing is cached after it settles, so a
// fetch after an add/edit/delete always sees the new data.
let txnsInFlight: Promise<Txn[]> | null = null;

export function fetchTxns(): Promise<Txn[]> {
  if (!txnsInFlight) {
    txnsInFlight = loadTxns().finally(() => { txnsInFlight = null; });
  }
  return txnsInFlight;
}

async function loadTxns(): Promise<Txn[]> {
  try {
    const res = await fetch("/api/portfolio", { cache: "no-store" });
    const json = await res.json();
    return json?.success && Array.isArray(json.data)
      ? json.data.map(fromApi)
      : [];
  } catch {
    return [];
  }
}

export async function addTxn(
  t: Omit<Txn, "id">,
): Promise<{ txn?: Txn; error?: string }> {
  try {
    const res = await fetch("/api/portfolio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...t, symbol: t.symbol.trim().toUpperCase() }),
    });
    const json = await res.json();
    if (!json?.success)
      return { error: json?.error || "Couldn't record the trade" };
    emit();
    return { txn: fromApi(json.data) };
  } catch {
    return { error: "Network error — couldn't record the trade" };
  }
}

export async function updateTxn(
  id: string,
  t: Omit<Txn, "id">,
): Promise<{ txn?: Txn; error?: string }> {
  try {
    const res = await fetch(`/api/portfolio/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...t, symbol: t.symbol.trim().toUpperCase() }),
    });
    const json = await res.json();
    if (!json?.success)
      return { error: json?.error || "Couldn't update the trade" };
    emit();
    return { txn: fromApi(json.data) };
  } catch {
    return { error: "Network error — couldn't update the trade" };
  }
}

export async function deleteTxn(id: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/portfolio/${id}`, { method: "DELETE" });
    const json = await res.json();
    if (json?.success) emit();
    return !!json?.success;
  } catch {
    return false;
  }
}

export async function clearTxns(): Promise<{
  success: boolean;
  deleted: number;
}> {
  try {
    const res = await fetch("/api/portfolio", { method: "DELETE" });
    const json = await res.json();
    const success = !!json?.success;
    const deleted = Number(json?.data?.deleted) || 0;
    if (success) emit();
    return { success, deleted };
  } catch {
    return { success: false, deleted: 0 };
  }
}

/**
 * Identity of a trade for duplicate detection: every field that makes it a
 * distinct trade. Symbol + quantity alone is not enough: two sells of 5 shares
 * on different days, or a buy and sell of the same size, are separate trades.
 */
export function tradeKey(t: Pick<Txn, "date" | "type" | "assetType" | "symbol" | "currency" | "quantity" | "price"> & { brokerage?: number; brokerageMode?: BrokerageMode }): string {
  const n = (v: unknown) => String(Number(Number(v || 0).toFixed(8)));
  return [
    t.date, t.type, t.assetType, String(t.symbol).toUpperCase(), t.currency,
    n(t.quantity), n(t.price), n(t.brokerage), t.brokerageMode || "PERCENT",
  ].join("|");
}

/**
 * Rows of `incoming` that aren't already in `existing`, matched as a multiset:
 * re-uploading the same file adds nothing, but two genuinely identical trades
 * in one file are both kept (each existing row cancels out one incoming row).
 */
export function newTradesOnly<T extends Parameters<typeof tradeKey>[0]>(incoming: T[], existing: Parameters<typeof tradeKey>[0][]): T[] {
  const have = new Map<string, number>();
  for (const e of existing) { const k = tradeKey(e); have.set(k, (have.get(k) || 0) + 1); }
  return incoming.filter((t) => {
    const k = tradeKey(t);
    const left = have.get(k) || 0;
    if (left > 0) { have.set(k, left - 1); return false; }
    return true;
  });
}

export async function importTxns(txns: Omit<Txn, "id">[]): Promise<number> {
  try {
    const res = await fetch("/api/portfolio/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ txns }),
    });
    const json = await res.json();
    if (json?.success) emit();
    return json?.data?.imported ?? 0;
  } catch {
    return 0;
  }
}

// ── Legacy localStorage ledger (pre-accounts) ───────────────────────────────
// Read once on first sign-in so an existing browser's trades follow the user
// into their account, then dropped.

const LEGACY_KEY = "portfolio.txns.v1";

export function readLegacyTxns(): Txn[] {
  if (!hasWindow()) return [];
  try {
    const raw = window.localStorage.getItem(LEGACY_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function clearLegacyTxns() {
  if (!hasWindow()) return;
  try {
    window.localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* ignore */
  }
}

// ── Derivation (pure) ───────────────────────────────────────────────────────

export interface Holding {
  assetType: AssetType;
  symbol: string;
  name?: string;
  quantity: number;
  avgCost: number; // per-unit in `currency`
  currency: "PKR" | "USD";
}

export interface Derived {
  holdings: Holding[];
  realized: { PKR: number; USD: number };
}

export function brokerageAmount(
  t: Pick<Txn, "quantity" | "price" | "brokerage" | "brokerageMode">,
  quantity = t.quantity,
): number {
  const feeValue = Math.max(0, Number(t.brokerage) || 0);
  const tradeQuantity = Math.max(0, Number(t.quantity) || 0);
  const appliedQuantity = Math.max(0, Number(quantity) || 0);
  if (t.brokerageMode === "AMOUNT") {
    return tradeQuantity > 0
      ? feeValue * Math.min(1, appliedQuantity / tradeQuantity)
      : 0;
  }
  return (appliedQuantity * (Number(t.price) || 0) * feeValue) / 100;
}

/**
 * What the trade actually cost or returned, brokerage included: a BUY costs
 * gross + fee, a SELL returns gross - fee. (Gross is quantity x price.)
 */
export function tradeTotal(
  t: Pick<Txn, "type" | "quantity" | "price" | "brokerage" | "brokerageMode">,
): number {
  const gross = (Number(t.quantity) || 0) * (Number(t.price) || 0);
  const fee = brokerageAmount(t);
  return t.type === "BUY" ? gross + fee : gross - fee;
}

// Average-cost accounting, processed in chronological order.
export function computeHoldings(txns: Txn[]): Derived {
  const sorted = [...txns].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
  );
  const book = new Map<string, Holding>();
  const realized = { PKR: 0, USD: 0 };

  for (const t of sorted) {
    const key = `${t.assetType}:${t.symbol.toUpperCase()}:${t.currency}`;
    const h = book.get(key) || {
      assetType: t.assetType,
      symbol: t.symbol.toUpperCase(),
      name: t.name,
      quantity: 0,
      avgCost: 0,
      currency: t.currency,
    };
    const qty = Math.abs(Number(t.quantity) || 0);
    const price = Number(t.price) || 0;
    if (t.name) h.name = t.name;

    if (t.type === "BUY") {
      const newQty = h.quantity + qty;
      h.avgCost =
        newQty > 0
          ? (h.avgCost * h.quantity + price * qty + brokerageAmount(t)) / newQty
          : 0;
      h.quantity = newQty;
    } else {
      const sellQty = Math.min(qty, h.quantity); // can't sell more than held
      realized[t.currency] +=
        (price - h.avgCost) * sellQty - brokerageAmount(t, sellQty);
      h.quantity -= sellQty;
    }
    book.set(key, h);
  }

  const holdings = Array.from(book.values()).filter((h) => h.quantity > 1e-9);
  return { holdings, realized };
}

// ── Valuation + totals (pure, shared) ───────────────────────────────────────
// ONE definition of the headline numbers, used by /portfolio, PortfolioSummary
// and the dashboard so "Total P/L" means the same thing everywhere.

/** Live quote for one holding, in the holding's own currency. */
export interface HoldingQuote {
  price: number | null;
  changePct: number | null;
  name?: string;
}

export interface ValuedHolding extends Holding {
  current: number | null;
  invested: number;
  value: number | null;
  /** Unrealized P/L on the open position. */
  pnl: number | null;
  pnlPct: number | null;
  dayPct: number | null;
  dayPnl: number | null;
  /** Today's move on one unit (backed out of the % move). */
  dayPerShare: number | null;
}

/** Enrich holdings with live prices + P/L, each in its own currency. */
export function valueHoldings(
  holdings: Holding[],
  quote: (h: Holding) => HoldingQuote,
): ValuedHolding[] {
  return holdings.map((h) => {
    const q = quote(h);
    const current = q.price;
    const invested = h.quantity * h.avgCost;
    const value = current != null ? h.quantity * current : null;
    const pnl = value != null ? value - invested : null;
    const pnlPct = pnl != null && invested > 0 ? (pnl / invested) * 100 : null;
    const dayPct = q.changePct ?? null;
    const dayPnl =
      current != null && dayPct != null
        ? h.quantity * current * (dayPct / 100)
        : null;
    // prevClose = current ÷ (1 + pct/100), so the per-unit move is the difference.
    const dayPerShare =
      current != null && dayPct != null && dayPct > -100
        ? current - current / (1 + dayPct / 100)
        : null;
    return {
      ...h,
      name: h.name || q.name,
      current,
      invested,
      value,
      pnl,
      pnlPct,
      dayPct,
      dayPnl,
      dayPerShare,
    };
  });
}

export interface PortfolioTotals {
  /** Cost of every open holding. */
  invested: number;
  /** Cost of the open holdings that have a live price. */
  investedPriced: number;
  /** Current value of the priced holdings. */
  value: number;
  /** value − investedPriced. */
  unrealized: number;
  /** unrealized as % of investedPriced. */
  unrealizedPct: number | null;
  /** Booked P/L from sells (all time). */
  realized: number;
  /** Total P/L = unrealized + realized. */
  total: number;
  /** total as % of investedPriced — null when realized P/L exists (no honest base). */
  totalPct: number | null;
  /** Today's P/L across priced holdings. */
  day: number;
  /** day as % of yesterday's value (value − day). */
  dayPct: number | null;
  count: number;
}

/**
 * Headline totals in the display currency. `toDisplay(amount, fromCurrency)`
 * converts a holding-currency amount. Total P/L always includes realized P/L.
 */
export function computePortfolioTotals(
  rows: ValuedHolding[],
  realized: { PKR: number; USD: number },
  toDisplay: (amount: number, from: "PKR" | "USD") => number,
): PortfolioTotals {
  let invested = 0,
    value = 0,
    investedPriced = 0,
    day = 0;
  for (const r of rows) {
    const inv = toDisplay(r.invested, r.currency);
    invested += inv;
    if (r.value != null) {
      value += toDisplay(r.value, r.currency);
      investedPriced += inv;
    }
    if (r.dayPnl != null) day += toDisplay(r.dayPnl, r.currency);
  }
  const unrealized = value - investedPriced;
  const realizedTotal =
    toDisplay(realized.PKR, "PKR") + toDisplay(realized.USD, "USD");
  const total = unrealized + realizedTotal;
  const prev = value - day;
  return {
    invested,
    investedPriced,
    value,
    unrealized,
    unrealizedPct: investedPriced > 0 ? (unrealized / investedPriced) * 100 : null,
    realized: realizedTotal,
    total,
    // Realized P/L comes from positions already closed, so dividing it by the
    // cost of what is *still held* gives a meaningless (often huge) %. Only show
    // a total % when there is nothing realized to distort it.
    totalPct: investedPriced > 0 && Math.abs(realizedTotal) < 0.005 ? (total / investedPriced) * 100 : null,
    day,
    dayPct: prev > 0 ? (day / prev) * 100 : null,
    count: rows.length,
  };
}

// CSV export of a set of transactions.
export function txnsToCsv(txns: Txn[]): string {
  // Derived amounts to 2 decimals: avoids float noise like 1194.8000000000002.
  // Inputs (quantity, price, brokerage) are written as entered.
  const money = (v: number) => String(Math.round((Number(v) || 0) * 100) / 100);
  const head = [
    "Date",
    "Type",
    "Asset",
    "Symbol",
    "Name",
    "Quantity",
    "Price",
    "Currency",
    "Brokerage",
    "Brokerage Mode",
    "Brokerage Fee",
    "Value",
    "Net Total",
  ];
  const rows = txns.map((t) => [
    t.date,
    t.type,
    t.assetType,
    t.symbol,
    (t.name || "").replace(/,/g, " "),
    String(t.quantity),
    String(t.price),
    t.currency,
    String(t.brokerage || 0),
    t.brokerageMode || "PERCENT",
    money(brokerageAmount(t)),
    money((Number(t.quantity) || 0) * (Number(t.price) || 0)),
    money(tradeTotal(t)),
  ]);
  return [head, ...rows].map((r) => r.join(",")).join("\n");
}
