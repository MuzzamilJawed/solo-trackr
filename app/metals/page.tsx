"use client";

import { Gem, Award, Circle, X, Calculator, LineChart } from "lucide-react";
import Link from "next/link";
import PageHeader from "../components/PageHeader";
import SectionHeader from "../components/SectionHeader";
import ChangeBadge from "../components/ChangeBadge";
import LoadErrorBanner from "../components/LoadErrorBanner";

import MetalStatCard from "../components/MetalStatCard";
import PageSkeleton from "../components/PageSkeleton";
import { usePullRefresh } from "../lib/pullRefresh";
import { useState, useEffect, useCallback } from "react";
import { useSettings } from "../context/SettingsContext";
import { useCurrency } from "../context/CurrencyContext";
import CurrencyToggle from "../components/CurrencyToggle";
import FreshnessBadge from "../components/FreshnessBadge";
import { rateOf } from "../lib/currency";
// Use internal API routes to avoid CORS and run scraping/server code server-side

// ── Gold purity ─────────────────────────────────────────────────────────────
// Karat is parts-of-24 pure gold: 24K is ~100%, 18K is 18/24 = 75%. The presets
// are the grades traded most often (Pakistani and Gulf jewellery is usually 21K
// or 22K, Western 18K/14K/9K); the calculator also accepts any other value.
const KARAT_PRESETS = [24, 23, 22, 21, 20, 18, 14, 10, 9];
const CUSTOM_KARAT = 'CUSTOM';

/** Karat as a purity percentage, e.g. 21 → "87.5". */
const purityPct = (karat: number) =>
  Number(((karat / 24) * 100).toFixed(1)).toString();

/** A usable karat from free text — anything outside 1–24 is meaningless. */
const clampKarat = (raw: string) => {
  const n = parseFloat(raw);
  if (!Number.isFinite(n) || n <= 0) return 24;
  return Math.min(24, Math.max(0.1, Math.round(n * 10) / 10));
};

export default function MetalsPage() {
  const [showMore, setShowMore] = useState(false);
  const [showPurity, setShowPurity] = useState(false);
  const [calcMetal, setCalcMetal] = useState('gold');
  const [calcPurity, setCalcPurity] = useState('24K');
  const [customKarat, setCustomKarat] = useState('20');
  const [calcUnit, setCalcUnit] = useState('Tola');
  const [calcQuantity, setCalcQuantity] = useState(1);
  const [timeframe, setTimeframe] = useState("1d");
  const [loading, setLoading] = useState(true);
  const [fetchedAt, setFetchedAt] = useState<number | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [error, setError] = useState("");
  const [caratPrices, setCaratPrices] = useState<any[]>([]);
  const [goldCandles, setGoldCandles] = useState<any[]>([]);
  const [silverCandles, setSilverCandles] = useState<any[]>([]);
  const [goldRaw, setGoldRaw] = useState<any>(null);     // raw USD/oz history from Yahoo
  const [silverRaw, setSilverRaw] = useState<any>(null);
  const [gold52w, setGold52w] = useState<{ low: number | null; high: number | null }>({ low: null, high: null });   // PKR / tola
  const [silver52w, setSilver52w] = useState<{ low: number | null; high: number | null }>({ low: null, high: null }); // PKR / oz
  const [goldChartTF, setGoldChartTF] = useState("1D");
  const [silverChartTF, setSilverChartTF] = useState("1D");

  const { settings } = useSettings();
  const { currency: tableCurrency, sym, rates: fxRates, conv, convertFrom } = useCurrency();
  const [detailedRates, setDetailedRates] = useState<any[]>([]);
  const [rawMarketData, setRawMarketData] = useState<any>(null);
  const [purityUnit, setPurityUnit] = useState('Tola'); // 'Tola' | 'Gram' | 'Ounce' | 'Kg'

  const loadPrices = useCallback(async (isManual = true) => {
    try {
      if (isManual) setLoading(true);
      setError("");
      const [goldRes, silverRes, platinumRes, palladiumRes, commoditiesRes] = await Promise.all([
        fetch('/api/gold-price'),
        fetch('/api/silver-price'),
        fetch('/api/platinum-price'),
        fetch('/api/palladium-price'),
        fetch('/api/commodities'),
      ]);

      const gold = goldRes.ok ? await goldRes.json() : null;
      const silver = silverRes.ok ? await silverRes.json() : null;
      const platinum = platinumRes.ok ? await platinumRes.json() : null;
      const palladium = palladiumRes.ok ? await palladiumRes.json() : null;
      const commodities = commoditiesRes.ok ? await commoditiesRes.json() : null;

      // Check if we got valid data
      const hasValidData =
        (gold?.tola24k?.pkrPrice && gold.tola24k.pkrPrice > 0) ||
        (silver?.ounce?.pkrPrice && silver.ounce.pkrPrice > 0);

      if (!hasValidData) {
        setRefreshFailed(true);
        if (isManual) setError("Could not fetch price data from all sources");
      }

      // Update Carat Prices
      if (gold?.tola24k?.pkrPrice) {
        const basePrice24k = gold.tola24k.pkrPrice;
        const baseUsd24k = gold.tola24k.usdPrice;
        const change24k = gold.tola24k.change;
        const changePercent24k = gold.tola24k.changePercent;

        setCaratPrices([
          { carat: "24K", purity: 99.9, pkr: basePrice24k, usd: baseUsd24k, change: change24k, percent: changePercent24k },
          { carat: "22K", purity: 91.7, pkr: Math.round(basePrice24k * 0.916), usd: Math.round(baseUsd24k * 0.916 * 100) / 100, change: Math.round(change24k * 0.916), percent: changePercent24k },
          { carat: "21K", purity: 87.5, pkr: Math.round(basePrice24k * 0.875), usd: Math.round(baseUsd24k * 0.875 * 100) / 100, change: Math.round(change24k * 0.875), percent: changePercent24k },
          { carat: "18K", purity: 75.0, pkr: Math.round(basePrice24k * 0.75), usd: Math.round(baseUsd24k * 0.75 * 100) / 100, change: Math.round(change24k * 0.75), percent: changePercent24k },
          { carat: "12K", purity: 50, pkr: Math.round(basePrice24k * 0.5), usd: Math.round(baseUsd24k * 0.5 * 100) / 100, change: Math.round(change24k * 0.5), percent: changePercent24k },
        ]);
      }

      if (gold && silver) {
        console.log('[Metals] Fetched Gold Price:', gold?.tola24k?.pkrPrice, 'PKR / Tola');
        console.log('[Metals] Fetched Silver Price:', silver?.ounce?.pkrPrice, 'PKR / Oz');
        setRawMarketData({ gold, silver, platinum, palladium, commodities });
        if (hasValidData) {
          setFetchedAt(Date.now());
          setRefreshFailed(false);
        }
      }

    } catch (err) {
      console.error("Failed to fetch prices:", err);
      setRefreshFailed(true);
      if (isManual) setError("An error occurred while fetching data.");
    } finally {
      if (isManual) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPrices(true);
  }, [loadPrices]);

  usePullRefresh(() => loadPrices(false));

  useEffect(() => {
    if (!settings.refreshInterval || settings.refreshInterval <= 0) return;

    const intervalRef = setInterval(() => {
      loadPrices(false);
    }, settings.refreshInterval * 1000);

    return () => clearInterval(intervalRef);
  }, [settings.refreshInterval, loadPrices]);

  // Derive detailed rates from raw data whenever it or currency changes
  useEffect(() => {
    if (!rawMarketData) return;

    const { gold, silver, platinum, palladium, commodities } = rawMarketData;

    if (gold?.ounce24k && silver?.ounce) {
      const gOunce = gold.ounce24k;
      const sOunce = silver.ounce;

      // Implied USD→PKR rate from the feed; other currencies use live FX.
      const exchangeRate = (gOunce.pkrPrice && gOunce.usdPrice)
        ? gOunce.pkrPrice / gOunce.usdPrice
        : rateOf(fxRates, 'PKR');
      const factor = tableCurrency === 'USD' ? 1
        : tableCurrency === 'PKR' ? exchangeRate
          : rateOf(fxRates, tableCurrency);

      const getPrice = (usdPrice: number) => {
        if (!usdPrice) return undefined;
        return usdPrice * factor;
      };

      const getChange = (usdChange: number) => {
        if (!usdChange) return 0;
        return usdChange * factor;
      };

      const rates = [
        {
          name: 'Gold',
          priceOunce: conv(gOunce.usdPrice, gOunce.pkrPrice),
          priceTola: (conv(gOunce.usdPrice, gOunce.pkrPrice) ?? 0) * 0.375,
          change: getChange(gOunce.change),
          changePercent: gOunce.changePercent || 0,
          weeklyPercent: commodities?.gold?.weekly,
          monthPercent: commodities?.gold?.monthly,
          yearPercent: commodities?.gold?.yearly,
          type: 'Gold'
        },
        {
          name: 'Silver',
          priceOunce: conv(sOunce.usdPrice, sOunce.pkrPrice),
          priceTola: (conv(sOunce.usdPrice, sOunce.pkrPrice) ?? 0) * 0.375,
          change: getChange(sOunce.change),
          changePercent: sOunce.changePercent || 0,
          weeklyPercent: commodities?.silver?.weekly,
          monthPercent: commodities?.silver?.monthly,
          yearPercent: commodities?.silver?.yearly,
          type: 'Silver'
        },
        {
          name: 'Platinum',
          priceOunce: conv(platinum?.ounce?.usdPrice, platinum?.ounce?.pkrPrice),
          priceTola: (conv(platinum?.ounce?.usdPrice, platinum?.ounce?.pkrPrice) ?? 0) * 0.375,
          change: getChange(platinum?.ounce?.change),
          changePercent: platinum?.ounce?.changePercent || 0,
          weeklyPercent: commodities?.platinum?.weekly,
          monthPercent: commodities?.platinum?.monthly,
          yearPercent: commodities?.platinum?.yearly,
          type: 'Platinum'
        },
        {
          name: 'Palladium',
          priceOunce: conv(palladium?.ounce?.usdPrice, palladium?.ounce?.pkrPrice),
          priceTola: (conv(palladium?.ounce?.usdPrice, palladium?.ounce?.pkrPrice) ?? 0) * 0.375,
          change: getChange(palladium?.ounce?.change),
          changePercent: palladium?.ounce?.changePercent || 0,
          weeklyPercent: commodities?.palladium?.weekly,
          monthPercent: commodities?.palladium?.monthly,
          yearPercent: commodities?.palladium?.yearly,
          type: 'Palladium'
        },
        {
          name: 'Copper',
          priceOunce: getPrice(commodities?.copper?.price),
          change: getChange(commodities?.copper?.change),
          changePercent: commodities?.copper?.changePercent,
          weeklyPercent: commodities?.copper?.weekly,
          monthPercent: commodities?.copper?.monthly,
          yearPercent: commodities?.copper?.yearly,
          type: 'Industrial'
        },
        {
          name: 'Steel',
          priceOunce: getPrice(commodities?.steel?.price),
          change: getChange(commodities?.steel?.change),
          changePercent: commodities?.steel?.changePercent,
          weeklyPercent: commodities?.steel?.weekly,
          monthPercent: commodities?.steel?.monthly,
          yearPercent: commodities?.steel?.yearly,
          type: 'Industrial'
        },
        {
          name: 'Lithium',
          priceOunce: getPrice(commodities?.lithium?.price),
          change: getChange(commodities?.lithium?.change),
          changePercent: commodities?.lithium?.changePercent,
          weeklyPercent: commodities?.lithium?.weekly,
          monthPercent: commodities?.lithium?.monthly,
          yearPercent: commodities?.lithium?.yearly,
          type: 'Industrial'
        },
        {
          name: 'Iron Ore',
          priceOunce: getPrice(commodities?.ironOre?.price),
          change: getChange(commodities?.ironOre?.change),
          changePercent: commodities?.ironOre?.changePercent,
          weeklyPercent: commodities?.ironOre?.weekly,
          monthPercent: commodities?.ironOre?.monthly,
          yearPercent: commodities?.ironOre?.yearly,
          type: 'Industrial'
        },
        {
          name: 'Aluminum',
          priceOunce: getPrice(commodities?.aluminum?.price),
          change: getChange(commodities?.aluminum?.change),
          changePercent: commodities?.aluminum?.changePercent,
          weeklyPercent: commodities?.aluminum?.weekly,
          monthPercent: commodities?.aluminum?.monthly,
          yearPercent: commodities?.aluminum?.yearly,
          type: 'Industrial'
        },
        {
          name: 'Nickel',
          priceOunce: getPrice(commodities?.nickel?.price),
          change: getChange(commodities?.nickel?.change),
          changePercent: commodities?.nickel?.changePercent,
          weeklyPercent: commodities?.nickel?.weekly,
          monthPercent: commodities?.nickel?.monthly,
          yearPercent: commodities?.nickel?.yearly,
          type: 'Industrial'
        },
        {
          name: 'Zinc',
          priceOunce: getPrice(commodities?.zinc?.price),
          change: getChange(commodities?.zinc?.change),
          changePercent: commodities?.zinc?.changePercent,
          weeklyPercent: commodities?.zinc?.weekly,
          monthPercent: commodities?.zinc?.monthly,
          yearPercent: commodities?.zinc?.yearly,
          type: 'Industrial'
        },
        {
          name: 'Lead',
          priceOunce: getPrice(commodities?.lead?.price),
          change: getChange(commodities?.lead?.change),
          changePercent: commodities?.lead?.changePercent,
          weeklyPercent: commodities?.lead?.weekly,
          monthPercent: commodities?.lead?.monthly,
          yearPercent: commodities?.lead?.yearly,
          type: 'Industrial'
        },
        {
          name: 'Tin',
          priceOunce: getPrice(commodities?.tin?.price),
          change: getChange(commodities?.tin?.change),
          changePercent: commodities?.tin?.changePercent,
          weeklyPercent: commodities?.tin?.weekly,
          monthPercent: commodities?.tin?.monthly,
          yearPercent: commodities?.tin?.yearly,
          type: 'Industrial'
        },
        {
          name: 'Cobalt',
          priceOunce: getPrice(commodities?.cobalt?.price),
          change: getChange(commodities?.cobalt?.change),
          changePercent: commodities?.cobalt?.changePercent,
          weeklyPercent: commodities?.cobalt?.weekly,
          monthPercent: commodities?.cobalt?.monthly,
          yearPercent: commodities?.cobalt?.yearly,
          type: 'Industrial'
        },
        {
          name: 'Uranium',
          priceOunce: getPrice(commodities?.uranium?.price),
          change: getChange(commodities?.uranium?.change),
          changePercent: commodities?.uranium?.changePercent,
          weeklyPercent: commodities?.uranium?.weekly,
          monthPercent: commodities?.uranium?.monthly,
          yearPercent: commodities?.uranium?.yearly,
          type: 'Industrial'
        },
      ];
      setDetailedRates(rates);
    }
  }, [rawMarketData, tableCurrency]);

  // Fetch REAL history from Yahoo (USD/oz) whenever a chart timeframe changes.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/metals-history?metal=gold&timeframe=${goldChartTF}`);
        const json = await res.json();
        if (!cancelled && json?.success && Array.isArray(json.data) && json.data.length) setGoldRaw(json);
      } catch { /* keep previous */ }
    })();
    return () => { cancelled = true; };
  }, [goldChartTF]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/metals-history?metal=silver&timeframe=${silverChartTF}`);
        const json = await res.json();
        if (!cancelled && json?.success && Array.isArray(json.data) && json.data.length) setSilverRaw(json);
      } catch { /* keep previous */ }
    })();
    return () => { cancelled = true; };
  }, [silverChartTF]);

  // Scale the real USD/oz candles to the displayed currency+unit, anchoring the
  // last close to the live spot price. Also derive the 52-week range in PKR.
  useEffect(() => {
    const gold = rawMarketData?.gold;
    const silver = rawMarketData?.silver;

    // Implied USD→PKR rate from the live gold ounce quote (falls back to live FX).
    const fx = (gold?.ounce24k?.pkrPrice && gold?.ounce24k?.usdPrice)
      ? gold.ounce24k.pkrPrice / gold.ounce24k.usdPrice
      : rateOf(fxRates, 'PKR');

    const scaleCandles = (raw: any, anchorDisplay?: number) => {
      if (!raw?.data?.length) return [];
      const lastClose = raw.data[raw.data.length - 1].close;
      if (!lastClose) return [];
      const scale = (anchorDisplay && anchorDisplay > 0) ? anchorDisplay / lastClose : 1;
      return raw.data.map((c: any) => ({
        time: c.time,
        open: c.open * scale,
        high: c.high * scale,
        low: c.low * scale,
        close: c.close * scale,
        volume: c.volume,
      }));
    };

    // Gold chart is quoted per tola; silver per ounce (matches the spot cards).
    const goldAnchor = conv(gold?.tola24k?.usdPrice, gold?.tola24k?.pkrPrice) ?? undefined;
    const silverAnchor = conv(silver?.ounce?.usdPrice, silver?.ounce?.pkrPrice) ?? undefined;
    setGoldCandles(scaleCandles(goldRaw, goldAnchor));
    setSilverCandles(scaleCandles(silverRaw, silverAnchor));

    // 52-week range in PKR (gold per tola = USD/oz × fx × 0.375; silver per oz = USD/oz × fx).
    if (goldRaw?.fiftyTwoWeekHigh && goldRaw?.fiftyTwoWeekLow) {
      setGold52w({ low: goldRaw.fiftyTwoWeekLow * fx * 0.375, high: goldRaw.fiftyTwoWeekHigh * fx * 0.375 });
    }
    if (silverRaw?.fiftyTwoWeekHigh && silverRaw?.fiftyTwoWeekLow) {
      setSilver52w({ low: silverRaw.fiftyTwoWeekLow * fx, high: silverRaw.fiftyTwoWeekHigh * fx });
    }
  }, [goldRaw, silverRaw, rawMarketData, tableCurrency]);

  // --- Weight calculator helpers (support Gold, Silver, Platinum, Palladium) ---
  const OZ_TO_GRAM = 31.1035;   // 1 troy ounce in grams
  const OZ_TO_TOLA = 0.375;     // 11.6638g / 31.1035g ≈ 0.375

  // Live per-ounce spot for a metal in the active currency.
  const getMetalOunce = (metal: string) => {
    const src =
      metal === 'gold' ? rawMarketData?.gold?.ounce24k :
        metal === 'silver' ? rawMarketData?.silver?.ounce :
          metal === 'platinum' ? rawMarketData?.platinum?.ounce :
            metal === 'palladium' ? rawMarketData?.palladium?.ounce : null;
    if (!src) return 0;
    return conv(src.usdPrice, src.pkrPrice) || 0;
  };

  // ── Gold purity ─────────────────────────────────────────────────────────
  // Karat is a 24ths fraction of pure gold, so any value works arithmetically —
  // the presets are just the grades traded most often. Anything else (20K, 16K,
  // a half-karat assay result) goes through the custom field.
  const activeKarat = calcPurity === CUSTOM_KARAT
    ? clampKarat(customKarat)
    : (parseFloat(calcPurity) || 24);

  // Base price per selected weight unit (before purity/quantity).
  const getMetalBasePrice = (metal: string, unit: string) => {
    const oz = getMetalOunce(metal);
    if (!oz) return 0;
    if (unit === 'Ounce') return oz;
    if (unit === 'Tola') return oz * OZ_TO_TOLA;
    if (unit === 'Gram') return oz / OZ_TO_GRAM;
    if (unit === 'Kg') return (oz / OZ_TO_GRAM) * 1000;
    return oz;
  };

  // Calculator output: spot × purity × quantity, in the active currency.
  const calcTotal = () => {
    const basePrice = getMetalBasePrice(calcMetal, calcUnit);
    // Purity grade only reduces value for gold; other metals are quoted at spot.
    const purityRatio = calcMetal === 'gold' ? activeKarat / 24 : 1;
    return basePrice * purityRatio * calcQuantity;
  };

  // The headline can run to millions (PKR, high quantities) — step the type down
  // as it grows so it never overflows the card and gets clipped.
  const headlineSize = (text: string) =>
    text.length <= 10 ? 'text-3xl sm:text-4xl'
      : text.length <= 13 ? 'text-2xl sm:text-3xl'
        : 'text-xl sm:text-2xl';

  const CALC_METALS = [
    { key: 'gold', label: 'Gold (24K)', icon: Award },
    { key: 'silver', label: 'Silver (999)', icon: Circle },
    { key: 'platinum', label: 'Platinum', icon: Gem },
    { key: 'palladium', label: 'Palladium', icon: Circle },
  ];

  // Only rows the feeds actually priced — Steel, Lithium etc. are often empty.
  const pricedRates = detailedRates.filter((r) => typeof r.priceOunce === 'number' && r.priceOunce > 0);
  const pctCell = (v: unknown) => (typeof v === 'number' && Number.isFinite(v)
    ? <ChangeBadge value={v} />
    : <span className="text-flat">—</span>);
  const money = (v: number, digits = 2) => v.toLocaleString(undefined, { maximumFractionDigits: digits });
  // Overview prices: whole units from 1,000 up, otherwise 2 decimals.
  const price = (v: number) => v.toLocaleString(undefined, v >= 1000
    ? { maximumFractionDigits: 0 }
    : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // Each feed quotes in its own exchange unit: precious metals per troy ounce,
  // COMEX copper per pound, LME aluminium (and most base metals) per tonne.
  const UNIT_OF: Record<string, string> = { Copper: 'lb', Uranium: 'lb' };
  const unitOf = (item: any) => item.type === 'Industrial' ? (UNIT_OF[item.name] ?? 't') : 'oz';

  if (loading && !rawMarketData) return <PageSkeleton variant="metals" />;

  return (
    <div className="min-h-screen overflow-x-clip">
      <PageHeader
        title="Gold & silver"
        icon={<Gem />}
        subtitle={<FreshnessBadge fetchedAt={fetchedAt} failed={refreshFailed} loading={loading} onRetry={() => loadPrices(true)} />}
        actions={
          <>
            <Link href="/metals/analysis" className="btn btn-secondary w-11 h-11 p-0 sm:w-auto sm:px-4" aria-label="Open gold & silver chart" title="Gold & silver chart">
              <LineChart className="w-[18px] h-[18px]" strokeWidth={2} aria-hidden />
              <span className="hidden sm:inline">Chart</span>
            </Link>
            <CurrencyToggle />
          </>
        }
      />

      <main className="page-shell mx-auto p-4 sm:p-8 space-y-6 sm:space-y-8">
        {error && (
          <LoadErrorBanner hasData={!!rawMarketData} what="metal prices" onRetry={() => loadPrices(true)} />
        )}

        {/* Spot price + 52-week range + price-target alerts (sourced in PKR, shown in the active currency) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
          <MetalStatCard
            metal="GOLD"
            label="Gold 24K"
            icon="gold"
            baseUnit="Tola"
            currentPrice={rawMarketData?.gold?.tola24k?.pkrPrice}
            change={rawMarketData?.gold?.tola24k?.change}
            changePercent={rawMarketData?.gold?.tola24k?.changePercent}
            low52={gold52w.low}
            high52={gold52w.high}
            accent="bg-amber-500"
            pkrPerUsd={rawMarketData?.gold?.ounce24k?.usdPrice ? rawMarketData.gold.ounce24k.pkrPrice / rawMarketData.gold.ounce24k.usdPrice : undefined}
          />
          <MetalStatCard
            metal="SILVER"
            label="Silver 999"
            icon="silver"
            baseUnit="Ounce"
            currentPrice={rawMarketData?.silver?.ounce?.pkrPrice}
            change={rawMarketData?.silver?.ounce?.change}
            changePercent={rawMarketData?.silver?.ounce?.changePercent}
            low52={silver52w.low}
            high52={silver52w.high}
            accent="bg-zinc-400"
            pkrPerUsd={rawMarketData?.gold?.ounce24k?.usdPrice ? rawMarketData.gold.ounce24k.pkrPrice / rawMarketData.gold.ounce24k.usdPrice : undefined}
          />
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-3">
          <button onClick={() => setShowMore(true)} className="btn btn-secondary btn-lg w-full sm:w-auto">
            <Calculator className="w-4 h-4 text-accent" strokeWidth={2} aria-hidden />
            Weight calculator
          </button>
          <button onClick={() => setShowPurity(true)} className="btn btn-secondary btn-lg w-full sm:w-auto">
            <Gem className="w-4 h-4 text-accent" strokeWidth={2} aria-hidden />
            Purity table
          </button>
        </div>

        {showMore && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="calc-title">
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowMore(false)}></div>
            <div className="card-float relative p-4 sm:p-6 w-full max-w-3xl max-h-[90vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3 mb-5">
                <div>
                  <h2 id="calc-title" className="section-title text-fg">Weight calculator</h2>
                  <p className="page-subtitle mt-0.5">Value of a quantity of metal at the live spot price.</p>
                </div>
                <button onClick={() => setShowMore(false)} aria-label="Close weight calculator" className="btn btn-ghost w-11 h-11 p-0 shrink-0"><X className="w-5 h-5" strokeWidth={2} aria-hidden /></button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="space-y-5">
                  <div>
                    <p className="eyebrow mb-2">Metal</p>
                    <div className="grid grid-cols-2 gap-2" role="group" aria-label="Metal">
                      {CALC_METALS.map((m) => {
                        const Icon = m.icon;
                        const selected = calcMetal === m.key;
                        return (
                          <button
                            key={m.key}
                            onClick={() => setCalcMetal(m.key)}
                            aria-pressed={selected}
                            className={`btn btn-lg w-full border ${selected ? 'border-accent bg-accent/10 text-accent' : 'btn-secondary'}`}
                          >
                            <Icon className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden /> {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {calcMetal === 'gold' && (
                      <div className="space-y-2">
                        <label htmlFor="calc-purity" className="eyebrow block">Purity</label>
                        <select id="calc-purity" value={calcPurity} onChange={(e) => setCalcPurity(e.target.value)} className="field">
                          {KARAT_PRESETS.map(k => (
                            <option key={k} value={`${k}K`}>{k}K ({purityPct(k)}%)</option>
                          ))}
                          <option value={CUSTOM_KARAT}>Custom karat…</option>
                        </select>

                        {/* Any karat the presets don't cover — 20K, 16K, 12K, or a
                            half-karat assay figure. */}
                        {calcPurity === CUSTOM_KARAT && (
                          <div className="flex items-center gap-3">
                            <input
                              type="number"
                              inputMode="decimal"
                              min={1}
                              max={24}
                              step={0.1}
                              value={customKarat}
                              onChange={(e) => setCustomKarat(e.target.value)}
                              placeholder="20"
                              aria-label="Custom karat"
                              className="field num !w-28 text-center"
                            />
                            <div className="min-w-0">
                              <p className="num text-base font-semibold text-fg">{activeKarat}K</p>
                              <p className="text-xs text-fg-muted">{purityPct(activeKarat)}% pure</p>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                    <div className="space-y-2">
                      <label htmlFor="calc-unit" className="eyebrow block">Unit</label>
                      <select id="calc-unit" value={calcUnit} onChange={(e) => setCalcUnit(e.target.value)} className="field">
                        <option value="Tola">Tola</option>
                        <option value="Gram">Gram</option>
                        <option value="Ounce">Ounce (oz)</option>
                        <option value="Kg">Kilogram (kg)</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label htmlFor="calc-qty" className="eyebrow block">Quantity</label>
                    <div className="relative">
                      <input
                        id="calc-qty"
                        type="number"
                        inputMode="decimal"
                        value={calcQuantity}
                        onChange={(e) => setCalcQuantity(parseFloat(e.target.value) || 0)}
                        className="field num pr-20"
                        placeholder="0.00"
                      />
                      <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-fg-muted pointer-events-none">{calcUnit}</span>
                    </div>
                  </div>
                </div>

                <div className="card-inset p-4 sm:p-6 flex flex-col justify-center text-center gap-4 min-w-0">
                  <p className="eyebrow">Estimated value</p>
                  {(() => {
                    const text = calcTotal().toLocaleString(undefined, { maximumFractionDigits: 0 });
                    return (
                      <div className="flex flex-wrap items-baseline justify-center gap-x-1.5 min-w-0 w-full" title={`${sym}${text}`}>
                        <span className="text-lg sm:text-xl text-fg-muted shrink-0">{sym}</span>
                        <span className={`${headlineSize(text)} num font-bold text-fg leading-none min-w-0`}>{text}</span>
                      </div>
                    );
                  })()}
                  {/* Name the purity the figure was struck at — with a free
                      karat field, the number alone is ambiguous. */}
                  <p className="text-sm text-fg-muted">
                    {calcMetal === 'gold' && `${activeKarat}K · ${purityPct(activeKarat)}% pure · `}
                    <span className="num">{calcQuantity}</span> {calcUnit}
                  </p>
                  <div className="pt-4 border-t border-zinc-200 dark:border-white/10">
                    <p className="eyebrow mb-1">Spot per tola (24K / pure)</p>
                    <p className="num text-sm sm:text-base font-semibold text-fg break-all">
                      {sym}{money(getMetalBasePrice(calcMetal, 'Tola'))}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        <section className="card overflow-hidden">
          <div className="p-4 sm:p-6 pb-0 sm:pb-0">
            <SectionHeader title="Spot prices" subtitle={`Live benchmarks in ${tableCurrency} · per troy ounce (oz), pound (lb) or tonne (t)`} />
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Metal</th>
                  <th className="num">Price</th>
                  <th className="num hidden sm:table-cell">Per tola</th>
                  <th className="num">1 day</th>
                  <th className="num hidden sm:table-cell">7 days</th>
                  <th className="num hidden lg:table-cell">30 days</th>
                  <th className="num hidden lg:table-cell">1 year</th>
                </tr>
              </thead>
              <tbody>
                {pricedRates.map((item) => (
                  <tr key={item.name}>
                    <td className="whitespace-nowrap">
                      <p className="font-medium text-fg">{item.name}</p>
                      <p className="text-xs text-fg-muted">{item.type === 'Industrial' ? 'Industrial' : 'Precious'}</p>
                    </td>
                    {/* Phones get one price column: per tola where it applies
                        (how gold and silver are bought in Pakistan), else the
                        exchange unit. */}
                    <td className="num whitespace-nowrap">
                      {item.priceTola ? (
                        <>
                          <span className="sm:hidden"><span className="text-fg-muted">{sym}</span>{price(item.priceTola)}<span className="text-fg-muted text-xs"> /tola</span></span>
                          <span className="hidden sm:inline"><span className="text-fg-muted">{sym}</span>{price(item.priceOunce)}<span className="text-fg-muted text-xs"> /{unitOf(item)}</span></span>
                        </>
                      ) : (
                        <><span className="text-fg-muted">{sym}</span>{price(item.priceOunce)}<span className="text-fg-muted text-xs"> /{unitOf(item)}</span></>
                      )}
                    </td>
                    <td className="num whitespace-nowrap hidden sm:table-cell">{item.priceTola ? <><span className="text-fg-muted">{sym}</span>{price(item.priceTola)}</> : <span className="text-flat">—</span>}</td>
                    <td className="num">{pctCell(item.changePercent)}</td>
                    <td className="num hidden sm:table-cell">{pctCell(item.weeklyPercent)}</td>
                    <td className="num hidden lg:table-cell">{pctCell(item.monthPercent)}</td>
                    <td className="num hidden lg:table-cell">{pctCell(item.yearPercent)}</td>
                  </tr>
                ))}
                {pricedRates.length === 0 && (
                  <tr><td colSpan={7} className="py-10 text-center page-subtitle">No spot prices available right now.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Purity table modal */}
        {showPurity && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="purity-title">
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowPurity(false)}></div>

            <div className="card-float relative p-4 sm:p-6 w-full max-w-2xl max-h-[85vh] overflow-hidden flex flex-col">
              <div className="flex justify-between items-start gap-3 mb-4 shrink-0">
                <div className="min-w-0">
                  <h2 id="purity-title" className="section-title text-fg">Gold purity table</h2>
                  <p className="page-subtitle mt-0.5">Price of each karat from the live 24K rate.</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={purityUnit}
                    onChange={(e) => setPurityUnit(e.target.value)}
                    aria-label="Price unit"
                    className="field !w-auto !min-h-11 !text-sm"
                  >
                    <option value="Tola">Per tola</option>
                    <option value="Gram">Per gram</option>
                    <option value="Ounce">Per ounce</option>
                    <option value="Kg">Per kg</option>
                  </select>
                  <button onClick={() => setShowPurity(false)} aria-label="Close purity table" className="btn btn-ghost w-11 h-11 p-0">
                    <X className="w-5 h-5" strokeWidth={2} aria-hidden />
                  </button>
                </div>
              </div>

              <div className="overflow-y-auto -mx-4 sm:-mx-6">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Karat</th>
                      <th className="hidden sm:table-cell">Purity</th>
                      <th className="num">Price ({tableCurrency})</th>
                      <th className="num">Day change</th>
                    </tr>
                  </thead>
                  <tbody>
                    {caratPrices.map((item) => {
                      let factor = 1;
                      if (purityUnit === "Gram") factor = 1 / 11.6638;
                      if (purityUnit === "Ounce") factor = 1 / 0.375;
                      if (purityUnit === "Kg") factor = 1000 / 11.6638;
                      const displayPrice = (conv(item.usd, item.pkr) ?? 0) * factor;
                      // The gold feed quotes `change` in PKR.
                      const displayChange = (convertFrom(item.change, 'PKR') ?? 0) * factor;
                      const digits = purityUnit === 'Tola' || purityUnit === 'Kg' ? 0 : 2;
                      return (
                        <tr key={item.carat}>
                          <td className="font-semibold text-fg">
                            {item.carat}
                            <span className="sm:hidden block text-xs font-normal text-fg-muted mt-0.5">{item.purity}% pure</span>
                          </td>
                          <td className="hidden sm:table-cell text-fg-muted">{item.purity}% pure</td>
                          <td className="num font-semibold text-fg whitespace-nowrap">
                            <span className="text-fg-muted font-normal">{sym}</span>{money(displayPrice, digits)}
                          </td>
                          <td className="num">
                            <ChangeBadge value={displayChange} decimals={digits} showArrow={false} format={(a) => money(a, digits)} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="card-inset mt-4 p-3 shrink-0">
                <p className="text-xs text-fg-muted text-center">
                  Based on 24K gold at <span className="num text-fg-2">{sym}{conv(caratPrices[0]?.usd, caratPrices[0]?.pkr)?.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span> per tola
                </p>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
