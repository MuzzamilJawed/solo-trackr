import { NextResponse } from "next/server";
import * as cheerio from "cheerio";

// Live quotes for a short list of PSX symbols (a user's holdings or watchlist),
// read from each company page on dps.psx.com.pk, the same page /api/psx-detail
// already uses. The market-summary page behind /api/psx-stocks is a snapshot
// that can lag by tens of minutes; company pages update through the session.
//
// GET /api/psx-quotes?symbols=MACFL,UNITY
// -> { data: { MACFL: { price, change, changePct, asOf } }, failed: [...] }
// Symbols that fail are listed in `failed`; callers keep the snapshot price.

export interface PsxQuote {
    price: number;
    change: number;
    changePct: number;
    /** When PSX says this quote is from (ISO), if the page states it. */
    asOf: string | null;
}

const MAX_SYMBOLS = 40;
const TTL_MS = 60_000;
const CONCURRENCY = 4;
const cache = new Map<string, { at: number; quote: PsxQuote }>();
const inflight = new Map<string, Promise<PsxQuote | null>>();

const num = (s: string) => {
    const n = parseFloat(s.replace(/,/g, "").replace(/[^0-9.\-]/g, ""));
    return Number.isFinite(n) ? n : NaN;
};

async function fetchQuote(symbol: string): Promise<PsxQuote | null> {
    const hit = cache.get(symbol);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.quote;
    const running = inflight.get(symbol);
    if (running) return running;

    const job = (async () => {
        try {
            const res = await fetch(`https://dps.psx.com.pk/company/${encodeURIComponent(symbol)}`, {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                },
                cache: "no-store",
                signal: AbortSignal.timeout(10_000),
            });
            if (!res.ok) return null;
            const $ = cheerio.load(await res.text());
            // "Rs.40.30": drop the currency prefix first, or its dot reads as a decimal point.
            const price = num($(".quote__close").first().text().replace(/^\s*Rs\.?\s*/i, ""));
            if (!(price > 0)) return null;
            const box = $(".quote__change").first();
            const sign = box.hasClass("change__text--neg") ? -1 : 1;
            const change = sign * Math.abs(num(box.find(".change__value").first().text()) || 0);
            const changePct = sign * Math.abs(num(box.find(".change__percent").first().text()) || 0);
            // "^ As of Thu, Dec 31, 2026 3:09 PM" (Pakistan time, UTC+5)
            const m = $(".quote__date").first().text().match(/([A-Z][a-z]{2} \d{1,2}, \d{4} \d{1,2}:\d{2} [AP]M)/);
            const d = m ? new Date(`${m[1]} GMT+0500`) : null;
            const quote: PsxQuote = { price, change, changePct, asOf: d && !isNaN(d.getTime()) ? d.toISOString() : null };
            cache.set(symbol, { at: Date.now(), quote });
            return quote;
        } catch {
            return null;
        } finally {
            inflight.delete(symbol);
        }
    })();
    inflight.set(symbol, job);
    return job;
}

export async function GET(request: Request) {
    const raw = new URL(request.url).searchParams.get("symbols") || "";
    const symbols = Array.from(new Set(
        raw.split(",").map(s => s.trim().toUpperCase()).filter(s => /^[A-Z0-9.\-]{1,15}$/.test(s)),
    )).slice(0, MAX_SYMBOLS);
    if (symbols.length === 0) {
        return NextResponse.json({ error: "Pass ?symbols=AAA,BBB (up to 40)" }, { status: 400 });
    }

    const data: Record<string, PsxQuote> = {};
    const failed: string[] = [];
    // A few at a time: polite to PSX and still quick for a typical portfolio.
    for (let i = 0; i < symbols.length; i += CONCURRENCY) {
        const batch = symbols.slice(i, i + CONCURRENCY);
        const results = await Promise.all(batch.map(fetchQuote));
        results.forEach((q, j) => { if (q) data[batch[j]] = q; else failed.push(batch[j]); });
    }
    return NextResponse.json({ data, failed });
}
