// Client-side price aggregator across every asset class the app tracks.
// Builds a { "TYPE:SYMBOL" -> { usd, pkr, name } } map plus the live USD->PKR
// rate, so the portfolio (and multi-asset watchlist) can price any holding.

import { cleanPsxName } from "./psxName";
import { fetchOilPrices } from "./api";
import { rateOf } from "./currency";
import { fetchTxns, computeHoldings } from "./portfolio";

export type AssetType = "PSX" | "NASDAQ" | "CRYPTO" | "FOREX" | "COMMODITY";

export const ASSET_TYPES: { value: AssetType; label: string; currency: "PKR" | "USD" }[] = [
    { value: "PSX", label: "PSX Stock", currency: "PKR" },
    { value: "NASDAQ", label: "NASDAQ Stock", currency: "USD" },
    { value: "CRYPTO", label: "Crypto", currency: "USD" },
    { value: "FOREX", label: "Forex", currency: "USD" },
    { value: "COMMODITY", label: "Commodity", currency: "USD" },
];

export interface PriceInfo {
    usd: number | null;
    pkr: number | null;
    name: string;
    changePct: number | null; // day (24h) percent change
}

const num = (v: any): number | null => {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
};

export const priceKey = (type: AssetType | string, symbol: string) =>
    `${type}:${(symbol || "").trim().toUpperCase()}`;

export interface PriceBook {
    map: Record<string, PriceInfo>;
    rate: number; // USD -> PKR
    updated: string;
    /** When PSX published the snapshot the PSX prices come from (ISO), if known. */
    psxAsOf?: string | null;
    /** Set when some PSX prices were replaced by live company-page quotes:
     *  how many, and the oldest of their "as of" times (ISO). */
    psxLive?: { count: number; asOf: string | null } | null;
}

/**
 * Replace the snapshot price of each given PSX symbol with its live quote from
 * the company page (/api/psx-quotes). Symbols whose quote fails keep the
 * snapshot price, so this never makes a book worse.
 */
export async function withLivePsxQuotes(book: PriceBook, symbols: string[]): Promise<PriceBook> {
    const list = Array.from(new Set(symbols.map(s => s.toUpperCase()))).slice(0, 40);
    if (list.length === 0) return book;
    try {
        const res = await fetch(`/api/psx-quotes?symbols=${encodeURIComponent(list.join(","))}`, { cache: "no-store" });
        const j = await res.json();
        const quotes: Record<string, { price: number; changePct: number; asOf: string | null }> = j?.data || {};
        const map = { ...book.map };
        let count = 0;
        let oldest: string | null = null;
        for (const [sym, q] of Object.entries(quotes)) {
            if (!(q?.price > 0)) continue;
            const key = priceKey("PSX", sym);
            map[key] = { ...(map[key] || { usd: null, name: sym }), pkr: q.price, usd: null, changePct: Number.isFinite(q.changePct) ? q.changePct : map[key]?.changePct ?? null };
            count++;
            if (q.asOf && (!oldest || q.asOf < oldest)) oldest = q.asOf;
        }
        return count ? { ...book, map, psxLive: { count, asOf: oldest } } : book;
    } catch {
        return book;
    }
}


export interface FetchPricesOptions {
    /** Also overlay live company-page quotes for the user's PSX holdings, and
     *  only fetch the feeds for asset types the user actually holds. */
    liveHoldings?: boolean;
    /** Only fetch these asset types (forex is always fetched for the USD rate). */
    types?: AssetType[];
    /** Called with a usable book as soon as the needed feeds land, and again
     *  when live quotes upgrade it, so totals can render before the slowest feed. */
    onProgress?: (book: PriceBook) => void;
}

// Last full book, so a page opened again renders totals at once and refreshes
// in the background.
let lastBook: PriceBook | null = null;
export const cachedPrices = (): PriceBook | null => lastBook;

/**
 * All prices. Every feed runs in parallel; with `types` only the feeds needed
 * run, so one slow feed (NASDAQ takes ~5 s) doesn't hold up a PSX-only book.
 */
// Concurrent identical feed requests (several cards loading at once) share one.
const feedInFlight = new Map<string, Promise<any>>();
const getJson = (url: string): Promise<any> => {
    let p = feedInFlight.get(url);
    if (!p) {
        p = fetch(url).then(r => r.json()).finally(() => feedInFlight.delete(url));
        feedInFlight.set(url, p);
    }
    return p;
};

export async function fetchAllPrices(opts: FetchPricesOptions = {}): Promise<PriceBook> {
    let types = opts.types;
    let livePsx: string[] = [];
    if (opts.liveHoldings) {
        const holdings = computeHoldings(await fetchTxns().catch(() => [])).holdings;
        livePsx = holdings.filter(h => h.assetType === "PSX").map(h => h.symbol);
        types ??= Array.from(new Set(holdings.map(h => h.assetType as AssetType)));
    }
    const want = (t: AssetType) => !types || types.includes(t);

    const map: Record<string, PriceInfo> = {};
    let rate = 278;
    let psxAsOf: string | null = null;
    const snapshot = (): PriceBook => ({ map: { ...map }, rate, updated: new Date().toLocaleTimeString(), psxAsOf });

    const jobs: Promise<any>[] = [
        getJson("/api/forex").then(j => {
            (Array.isArray(j) ? j : []).forEach((f: any) => {
                if (f?.code) {
                    map[priceKey("FOREX", f.code)] = { usd: num(f.usdPrice), pkr: num(f.pkrPrice), name: f.name || f.code, changePct: num(f.changePercent) };
                    if (f.code === "USD" && num(f.pkrPrice)) rate = num(f.pkrPrice) as number;
                }
            });
        }).catch(() => {}),
    ];
    if (want("PSX")) jobs.push(getJson("/api/psx-stocks").then(j => {
        psxAsOf = typeof j?.asOf === "string" ? j.asOf : null;
        (j?.data || []).forEach((s: any) => {
            if (s?.symbol) map[priceKey("PSX", s.symbol)] = { pkr: num(s.currentPrice), usd: null, name: cleanPsxName(s.name) || s.symbol, changePct: num(s.changePercent) };
        });
    }).catch(() => {}));
    if (want("NASDAQ")) jobs.push(getJson("/api/nasdaq-stocks").then(j => {
        (j?.data || []).forEach((s: any) => {
            if (s?.symbol) map[priceKey("NASDAQ", s.symbol)] = { usd: num(s.currentPrice), pkr: null, name: s.name || s.symbol, changePct: num(s.changePercent) };
        });
    }).catch(() => {}));
    if (want("CRYPTO")) jobs.push(getJson("/api/crypto?per_page=50").then(j => {
        (Array.isArray(j) ? j : []).forEach((c: any) => {
            if (c?.symbol) map[priceKey("CRYPTO", c.symbol)] = { usd: num(c.usdPrice), pkr: num(c.pkrPrice), name: c.name || c.symbol, changePct: num(c.changePercent) };
        });
    }).catch(() => {}));
    if (want("COMMODITY")) jobs.push(
        getJson("/api/gold-price").then(j => {
            const g = j?.tola24k;
            if (g) map[priceKey("COMMODITY", "GOLD")] = { usd: num(g.usdPrice), pkr: num(g.pkrPrice), name: "Gold (24K · Tola)", changePct: num(g.changePercent) };
        }).catch(() => {}),
        getJson("/api/silver-price").then(j => {
            const s = j?.ounce;
            if (s) map[priceKey("COMMODITY", "SILVER")] = { usd: num(s.usdPrice), pkr: num(s.pkrPrice), name: "Silver (per Ounce)", changePct: num(s.changePercent) };
        }).catch(() => {}),
        fetchOilPrices().then(oil => {
            if (oil?.crudeOil) map[priceKey("COMMODITY", "WTI")] = { usd: num(oil.crudeOil.price), pkr: num(oil.crudeOil.pkrPrice), name: "Crude Oil (WTI)", changePct: num(oil.crudeOil.changePercent) };
            if (oil?.brentOil) map[priceKey("COMMODITY", "BRENT")] = { usd: num(oil.brentOil.price), pkr: num(oil.brentOil.pkrPrice), name: "Brent Crude", changePct: num(oil.brentOil.changePercent) };
            // Every other energy contract too (natural gas, gasoline, …), for price alerts.
            (oil?.allEnergy || []).forEach((e: any) => {
                if (!e?.key || e.key === "crudeOil" || e.key === "brentOil") return;
                map[priceKey("COMMODITY", e.key.toUpperCase())] = { usd: num(e.price ?? e.usdPrice), pkr: num(e.pkrPrice), name: e.name || e.key, changePct: num(e.changePercent) };
            });
        }).catch(() => {}),
    );

    // Live quotes start now, alongside the feeds, not after them.
    const live = livePsx.length ? withLivePsxQuotes({ map: {}, rate, updated: "" }, livePsx) : null;

    await Promise.allSettled(jobs);
    let book = snapshot();
    let liveBook: PriceBook | null = null;
    let liveDone = !live;
    if (live) {
        // Give the live quotes up to 3 s before showing summary prices: the
        // summary page can be stale or inconsistent (seen: a different previous
        // close for the same stock on the same day), so showing it first makes
        // totals jump. After 3 s, show the summary and upgrade when quotes land.
        await Promise.race([
            live.then(b => { liveBook = b; liveDone = true; }),
            new Promise(r => setTimeout(r, 3000)),
        ]);
    }
    const merge = (b: PriceBook, lb: PriceBook | null): PriceBook =>
        lb?.psxLive ? { ...b, map: { ...b.map, ...lb.map }, psxLive: lb.psxLive } : b;

    if (!liveDone && live) {
        opts.onProgress?.(book);           // snapshot prices now
        liveBook = await live;             // then upgrade to live quotes
    }
    book = merge(book, liveBook);
    if (opts.liveHoldings) lastBook = book;
    return book;
}

// Price of an asset expressed in a target currency (best-effort conversion).
export function priceIn(info: PriceInfo | undefined, cur: "PKR" | "USD", rate: number): number | null {
    if (!info) return null;
    if (cur === "PKR") return info.pkr ?? (info.usd != null ? info.usd * rate : null);
    return info.usd ?? (info.pkr != null ? info.pkr / rate : null);
}

// Price of an asset in any display currency, using a USD-based rate map.
// (`rates.PKR` should carry the price book's own USD→PKR rate so PKR figures
// stay in step with the feeds.)
export function priceInAny(
    info: PriceInfo | undefined,
    code: string,
    rates: Record<string, number>,
): number | null {
    if (!info) return null;
    const pkrRate = rateOf(rates, "PKR");
    if (code === "PKR") return info.pkr ?? (info.usd != null ? info.usd * pkrRate : null);
    const usd = info.usd ?? (info.pkr != null ? info.pkr / pkrRate : null);
    if (code === "USD") return usd;
    return usd == null ? null : usd * rateOf(rates, code);
}

// Convert an amount between PKR and USD.
export const convert = (amt: number, from: "PKR" | "USD", to: "PKR" | "USD", rate: number): number =>
    from === to ? amt : from === "USD" ? amt * rate : amt / rate;

export const curSymbol = (c: "PKR" | "USD") => (c === "PKR" ? "Rs " : "$");

// Suggested symbols per asset type (for the add-holding helper).
export const COMMODITY_SYMBOLS = ["GOLD", "SILVER", "WTI", "BRENT"];
