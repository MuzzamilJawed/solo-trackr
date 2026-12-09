import { NextResponse } from "next/server";
import * as cheerio from "cheerio";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

type Commodity = {
  price: number;
  change: number;
  changePercent: number;
  weekly: number;
  monthly: number;
  yearly: number;
  date: string;
};

// ─── Yahoo Finance futures (primary) ──────────────────────────────────────────

const YAHOO_SYMBOLS: Record<string, string> = {
  crudeOil: "CL=F",
  brentOil: "BZ=F",
  naturalGas: "NG=F",
  gasoline: "RB=F",
  heatingOil: "HO=F",
  gold: "GC=F",
  silver: "SI=F",
  platinum: "PL=F",
  palladium: "PA=F",
  copper: "HG=F",
  aluminum: "ALI=F",
};

const pct = (now: number, then: number | undefined) =>
  then ? +(((now - then) / then) * 100).toFixed(2) : 0;

const day = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 10);

async function fetchYahooCommodity(symbol: string): Promise<Commodity | null> {
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1y`,
      { headers: { "User-Agent": UA, Accept: "application/json" }, next: { revalidate: 60 } },
    );
    if (!res.ok) return null;
    const result = (await res.json())?.chart?.result?.[0];
    const price: number | undefined = result?.meta?.regularMarketPrice;
    const times: number[] = result?.timestamp ?? [];
    const rawCloses: (number | null)[] = result?.indicators?.quote?.[0]?.close ?? [];
    if (!price || !times.length) return null;

    // Keep timestamps and closes aligned while dropping empty bars.
    const bars = times
      .map((t, i) => ({ t, c: rawCloses[i] }))
      .filter((b): b is { t: number; c: number } => typeof b.c === "number");
    if (bars.length < 2) return null;

    // Previous close: the last bar before the live session's date.
    const liveDay = day(result.meta.regularMarketTime ?? bars[bars.length - 1].t);
    const prior = bars.filter((b) => day(b.t) < liveDay);
    const prev = (prior.length ? prior[prior.length - 1] : bars[bars.length - 2]).c;

    const closes = bars.map((b) => b.c);
    const n = closes.length;
    return {
      price,
      change: +(price - prev).toFixed(4),
      changePercent: pct(price, prev),
      weekly: pct(price, closes[Math.max(0, n - 6)]),
      monthly: pct(price, closes[Math.max(0, n - 22)]),
      yearly: pct(price, closes[0]),
      date: liveDay,
    };
  } catch {
    return null;
  }
}

async function fetchYahooAll(): Promise<Record<string, Commodity>> {
  const entries = await Promise.all(
    Object.entries(YAHOO_SYMBOLS).map(async ([key, sym]) => [key, await fetchYahooCommodity(sym)] as const),
  );
  const out: Record<string, Commodity> = {};
  for (const [key, val] of entries) if (val) out[key] = val;
  return out;
}

// ─── TradingEconomics (supplement for items Yahoo doesn't list) ───────────────

const TE_NAMES: Record<string, string> = {
  Coal: "coal",
  Ethanol: "ethanol",
  Naphtha: "naphtha",
  Propane: "propane",
  Murban: "murbanOil",
  Steel: "steel",
  Lithium: "lithium",
  "Iron Ore": "ironOre",
  Nickel: "nickel",
  Zinc: "zinc",
  Lead: "lead",
  Tin: "tin",
  Cobalt: "cobalt",
  Uranium: "uranium",
};

async function scrapeTradingEconomics(): Promise<Record<string, Commodity>> {
  try {
    const res = await fetch("https://tradingeconomics.com/commodities", {
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Cache-Control": "no-cache",
      },
      next: { revalidate: 60 },
    });
    if (!res.ok) return {};
    const $ = cheerio.load(await res.text());
    const out: Record<string, Commodity> = {};

    // Columns: Name | Price | Day | % | Weekly | Monthly | YTD | YoY | Date (date last).
    $("table tr").each((_, el) => {
      const tds = $(el).find("td");
      if (tds.length < 4) return;
      const name = tds.eq(0).text().trim().replace(/\s+/g, " ").toLowerCase();
      const label = Object.keys(TE_NAMES).find((k) => name.includes(k.toLowerCase()));
      if (!label) return;

      const num = (i: number) => parseFloat(tds.eq(i).text().trim().replace(/[,%]/g, ""));
      const price = num(1);
      if (isNaN(price)) return;
      const nz = (v: number) => (isNaN(v) ? 0 : v);
      out[TE_NAMES[label]] = {
        price,
        change: nz(num(2)),
        changePercent: nz(num(3)),
        weekly: nz(num(tds.length - 4)),
        monthly: nz(num(tds.length - 3)),
        yearly: nz(num(tds.length - 2)),
        date: tds.last().text().trim(),
      };
    });
    return out;
  } catch {
    return {};
  }
}

// ─── Route ────────────────────────────────────────────────────────────────────

export async function GET() {
  const [yahoo, te] = await Promise.all([fetchYahooAll(), scrapeTradingEconomics()]);
  const commodities = { ...te, ...yahoo }; // Yahoo wins where both have an item

  if (Object.keys(commodities).length === 0) {
    return NextResponse.json({ error: "No commodity data available from any source" }, { status: 502 });
  }
  return NextResponse.json(commodities);
}
