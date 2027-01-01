"use client";

import { Bitcoin, Gem, BarChart3, ArrowRightLeft, Terminal, ArrowUpRight } from "lucide-react";
import MoversDigest from "./components/MoversDigest";
import WatchlistAlerts from "./components/WatchlistAlerts";
import PortfolioSummary from "./components/PortfolioSummary";
import PageSkeleton from "./components/PageSkeleton";
import { usePullRefresh } from "./lib/pullRefresh";
import LoadErrorBanner from "./components/LoadErrorBanner";
import FreshnessBadge from "./components/FreshnessBadge";
import { cleanPsxName } from "./lib/psxName";
import ChangeBadge from "./components/ChangeBadge";
import PageHeader from "./components/PageHeader";
import { currencySymbol } from "./lib/currency";
import FitText from "./components/FitText";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { fetchGoldPrice, fetchSilverPrice, fetchForexRates, fetchCryptoPrices, fetchOilPrices } from "./lib/api";
import { useSettings } from "./context/SettingsContext";
import { useCurrency } from "./context/CurrencyContext";
import CurrencyToggle from "./components/CurrencyToggle";
import { isModuleEnabled } from "./lib/modules";
import BreadthCounts from "./components/BreadthCounts";

export default function Home() {
  const [goldData, setGoldData] = useState<any>({ tola: { isLoading: true } });
  const [silverData, setSilverData] = useState<any>({ ounce: { isLoading: true } });
  const [oilData, setOilData] = useState<any>(null);
  const [forexData, setForexData] = useState<any[]>([]);
  const [cryptoData, setCryptoData] = useState<any[]>([]);
  const [watchlists, setWatchlists] = useState<any[]>([]);
  const [psxStocks, setPsxStocks] = useState<any[]>([]);
  const [psxIndices, setPsxIndices] = useState<any[]>([]);
  const [marketStats, setMarketStats] = useState<any>(null);
  const [nasdaqIdx, setNasdaqIdx] = useState<{ value: number | null; changePercent: number | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [fetchedAt, setFetchedAt] = useState<number | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  usePullRefresh(() => setReloadTick(t => t + 1));
  const router = useRouter();
  const { settings } = useSettings();
  const mod = (k: string) => isModuleEnabled(settings.modules, k);
  // Dashboard tiles follow the display currency — except the PSX and NASDAQ
  // cards, which stay in their market's own currency.
  const { currency, sym, conv } = useCurrency();
  // One rule for every price on this screen: whole units from 1,000 up,
  // otherwise exactly 2 decimals (no "275.8" next to "275.91").
  const money = (usd?: number | null, pkr?: number | null, decimals?: number) => {
    const v = conv(usd, pkr);
    if (v == null) return "—";
    const d = decimals ?? (Math.abs(v) >= 1000 ? 0 : 2);
    return `${sym}${v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d })}`;
  };

  // Phone: tabbed dashboard so each section ≈ one screen. Tablet and up (md+)
  // shows everything in one scroll (the tab bar is hidden, every group md:block).
  type DashTab = "overview" | "psx" | "markets" | "watchlist";
  const [dashTab, setDashTab] = useState<DashTab>("overview");
  const dashTabs: { id: DashTab; label: string }[] = [
    { id: "overview", label: "Overview" },
    ...(mod("stocks") ? [{ id: "psx" as DashTab, label: "PSX" }] : []),
    ...(mod("metals") || mod("forex") || mod("oil") || mod("crypto") ? [{ id: "markets" as DashTab, label: "Markets" }] : []),
    ...(mod("watchlist") || mod("portfolio") ? [{ id: "watchlist" as DashTab, label: "Watchlist" }] : []),
  ];
  const tabCls = (id: DashTab) => `${dashTab === id ? "" : "hidden"} md:block`;
  /** Same as tabCls for elements that must stay flex containers. */
  const tabFlex = (id: DashTab) => `${dashTab === id ? "flex" : "hidden"} md:flex`;

  useEffect(() => {
    const loadAllData = async () => {
      try {
        setLoading(true);
        const [gold, silver, forex, crypto, wlRes, psxRes, oil] = await Promise.all([
          fetchGoldPrice(),
          fetchSilverPrice(),
          fetchForexRates(),
          fetchCryptoPrices(),
          fetch('/api/watchlists').then(res => res.json()).catch(() => ({ success: false, data: [] })),
          fetch('/api/psx-stocks').then(res => res.json()).catch(err => {
            console.error('PSX API Error:', err);
            return { data: [] };
          }),
          fetchOilPrices()
        ]);

        fetch('/api/nasdaq-index').then(r => r.json()).then(j => { if (j?.success) setNasdaqIdx({ value: j.value, changePercent: j.changePercent }); }).catch(() => { });

        // Every source failing at once means we're offline / the server is down,
        // not that the markets are empty.
        const psxOk = Array.isArray(psxRes?.data) && psxRes.data.length > 0;
        const allFailed = !gold && !silver && !forex?.length && !crypto && !oil && !psxOk;
        setLoadFailed(allFailed);
        if (!allFailed) setFetchedAt(Date.now());

        if (gold) setGoldData(gold);
        if (silver) setSilverData(silver);
        if (forex) setForexData(forex);
        if (crypto) setCryptoData(crypto);
        if (oil) setOilData(oil);
        if (wlRes.success) setWatchlists(wlRes.data);

        // PSX API returns { data: stocks[], indices, stats, timestamp }
        if (psxRes && psxRes.data && Array.isArray(psxRes.data) && psxRes.data.length > 0) {
          // Keep the full universe; MoversDigest derives gainers/losers/active/watchlist
          const allStocks = psxRes.data.filter((stock: any) => stock && stock.symbol).map((stock: any) => ({ ...stock, name: cleanPsxName(stock.name) ?? stock.name }));
          setPsxStocks(allStocks);
        } else {
          console.warn('No PSX data available or invalid format', psxRes);
          setPsxStocks([]);
        }
        setPsxIndices(Array.isArray(psxRes?.indices) ? psxRes.indices : []);
        setMarketStats(psxRes?.stats && Object.keys(psxRes.stats).length > 0 ? psxRes.stats : null);
      } catch (error) {
        console.error("Error loading dashboard data:", error);
        setLoadFailed(true);
        setPsxStocks([]);
      } finally {
        setLoading(false);
      }
    };

    loadAllData();
    const interval = setInterval(loadAllData, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [reloadTick]);

  if (loading && psxStocks.length === 0 && forexData.length === 0) return <PageSkeleton variant="dashboard" />;

  const kse = psxIndices.find((i: any) => /100/.test(i.name)) || psxIndices[0];
  const breadth = marketStats
    ? { up: Number(marketStats.advanced) || 0, down: Number(marketStats.declined) || 0, flat: Number(marketStats.unchanged) || 0 }
    : null;
  const pkrSym = currencySymbol("PKR");
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const whole = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "—" : n.toLocaleString(undefined, { maximumFractionDigits: 0 }));

  // USD quoted against the display currency (PKR when USD itself is active).
  const fxQuote = currency === "USD" ? "PKR" : currency;
  const usdRow = forexData.find(r => r.code === "USD") ?? forexData[0];
  const usdValue = fxQuote === "PKR"
    ? (usdRow?.pkrPrice != null ? `${pkrSym}${usdRow.pkrPrice.toFixed(2)}` : "—")
    : money(1);

  // Today's move in the same units as the price: price − price ÷ (1 + pct/100),
  // i.e. price × pct / (100 + pct). Shown as an unsigned amount; the badge adds ▲/▼.
  // No move (0.00%) shows just the %, not "Rs 0.00 (0.00%)".
  const frac = (pct: number | null | undefined) => (pct == null || !Number.isFinite(pct) || pct <= -100 || Math.abs(pct) < 0.005 ? null : Math.abs(pct) / (100 + pct));
  const moveMoney = (usd: number | null | undefined, pkr: number | null | undefined, pct: number | null | undefined) => {
    const f = frac(pct);
    return f == null ? null : money(usd != null ? usd * f : usd, pkr != null ? pkr * f : pkr);
  };
  const moveWhole = (v: number | null | undefined, pct: number | null | undefined, direct?: number | null) => {
    if (direct != null && Number.isFinite(direct)) return Math.abs(direct).toLocaleString(undefined, { maximumFractionDigits: Math.abs(direct) >= 100 ? 0 : 2 });
    const f = frac(pct);
    if (f == null || v == null) return null;
    const a = v * f;
    return a.toLocaleString(undefined, { maximumFractionDigits: a >= 100 ? 0 : 2 });
  };
  const usdMove = (() => { const f = frac(usdRow?.changePercent); return fxQuote === "PKR" && f != null && usdRow?.pkrPrice != null ? `${pkrSym}${(usdRow.pkrPrice * f).toFixed(2)}` : null; })();

  const tickers: TickerItem[] = [
    mod("stocks") && { key: "kse", label: kse?.name ? kse.name.replace(/^KSE/, "KSE-") : "KSE-100", value: whole(kse?.value), change: kse?.changePercent ?? null, amount: moveWhole(kse?.value, kse?.changePercent, kse?.change), href: "/stocks" },
    mod("nasdaq") && { key: "ixic", label: "NASDAQ", value: whole(nasdaqIdx?.value), change: nasdaqIdx?.changePercent ?? null, amount: moveWhole(nasdaqIdx?.value, nasdaqIdx?.changePercent), href: "/nasdaq" },
    mod("forex") && { key: "usd", label: `USD / ${fxQuote}`, value: usdValue, change: usdRow?.changePercent ?? null, amount: usdMove, href: "/forex" },
    mod("metals") && { key: "gold", label: "Gold · tola", value: money(goldData.tola24k?.usdPrice, goldData.tola24k?.pkrPrice), change: goldData.tola24k?.changePercent ?? null, amount: moveMoney(goldData.tola24k?.usdPrice, goldData.tola24k?.pkrPrice, goldData.tola24k?.changePercent), href: "/metals" },
    mod("metals") && { key: "silver", label: "Silver · oz", value: money(silverData.ounce?.usdPrice, silverData.ounce?.pkrPrice), change: silverData.ounce?.changePercent ?? null, amount: moveMoney(silverData.ounce?.usdPrice, silverData.ounce?.pkrPrice, silverData.ounce?.changePercent), href: "/metals" },
    mod("oil") && { key: "brent", label: "Brent crude", value: money(oilData?.brentOil?.usdPrice ?? oilData?.brentOil?.price, oilData?.brentOil?.pkrPrice), change: oilData?.brentOil?.changePercent ?? null, amount: moveMoney(oilData?.brentOil?.usdPrice ?? oilData?.brentOil?.price, oilData?.brentOil?.pkrPrice, oilData?.brentOil?.changePercent), href: "/oil/brentOil" },
    mod("crypto") && cryptoData[0] && { key: "btc", label: `${String(cryptoData[0].symbol || "BTC").toUpperCase()}`, value: money(cryptoData[0].usdPrice, cryptoData[0].pkrPrice), change: cryptoData[0].changePercent ?? null, amount: moveMoney(cryptoData[0].usdPrice, cryptoData[0].pkrPrice, cryptoData[0].changePercent), href: "/crypto" },
  ].filter(Boolean) as TickerItem[];

  const fxRows: ListRow[] = ["USD", "EUR", "GBP", "SAR", "AED"]
    .map(code => forexData.find(r => r.code === code))
    .filter(Boolean)
    .map(r => ({ key: r.code, label: r.code, sub: r.name, value: money(r.usdPrice, r.pkrPrice, 2), change: r.changePercent ?? null, href: "/forex" }));
  const commodityRows: ListRow[] = [
    ...(mod("metals") ? [
      { key: "gold24", label: "Gold 24K", sub: "Per tola", value: money(goldData.tola24k?.usdPrice, goldData.tola24k?.pkrPrice), change: goldData.tola24k?.changePercent ?? null, href: "/metals" },
      { key: "silveroz", label: "Silver", sub: "Per ounce", value: money(silverData.ounce?.usdPrice, silverData.ounce?.pkrPrice), change: silverData.ounce?.changePercent ?? null, href: "/metals" },
    ] : []),
    ...(mod("oil") ? [
      { key: "wti", label: "WTI", sub: "Crude · barrel", value: money(oilData?.crudeOil?.usdPrice ?? oilData?.crudeOil?.price, oilData?.crudeOil?.pkrPrice), change: oilData?.crudeOil?.changePercent ?? null, href: "/oil/crudeOil" },
      { key: "brent", label: "Brent", sub: "Crude · barrel", value: money(oilData?.brentOil?.usdPrice ?? oilData?.brentOil?.price, oilData?.brentOil?.pkrPrice), change: oilData?.brentOil?.changePercent ?? null, href: "/oil/brentOil" },
    ] : []),
  ];
  const cryptoRows: ListRow[] = cryptoData.slice(0, 5).map(c => ({
    key: c.id, label: String(c.symbol || "").toUpperCase(), sub: c.name, value: money(c.usdPrice, c.pkrPrice), change: c.changePercent ?? null, href: "/crypto",
  }));

  const hasPsx = mod("stocks");
  const hasPortfolio = mod("portfolio");
  const marketLists = [
    mod("forex") && fxRows.length > 0 && <MarketList key="fx" title="Currencies" icon={<ArrowRightLeft />} href="/forex" rows={fxRows} />,
    (mod("metals") || mod("oil")) && <MarketList key="cmd" title="Commodities" icon={<Gem />} href="/metals" rows={commodityRows} />,
    mod("crypto") && cryptoRows.length > 0 && <MarketList key="crypto" title="Crypto" icon={<Bitcoin />} href="/crypto" rows={cryptoRows} />,
  ].filter(Boolean);

  return (
    // Column filling the screen (less the phone tab bar the shell pads for), so
    // the footer sits at the very bottom even when the content is short.
    <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))] flex flex-col text-fg">
      <PageHeader
        title="Market overview"
        subtitle={<span suppressHydrationWarning>{today}</span>}
        actions={
          <>
            <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-fg-muted">
              <span className={`w-2 h-2 rounded-full shrink-0 ${loadFailed ? "bg-amber-500" : "bg-up"}`} aria-hidden></span>
              <FreshnessBadge fetchedAt={fetchedAt} failed={loadFailed} loading={loading} onRetry={() => setReloadTick(t => t + 1)} />
            </div>
            {hasPsx && (
              <Link href="/stocks/terminal" className="btn-icon hidden sm:inline-flex" aria-label="Open trade analytics" title="Trade analytics">
                <Terminal aria-hidden />
              </Link>
            )}
            <CurrencyToggle />
          </>
        }
        childrenClassName="md:hidden"
      >
        {/* Phone: one section per screen. From md up every section shows at once. */}
        {dashTabs.length > 1 && (
          <div className="md:hidden segmented w-full" role="tablist" aria-label="Dashboard sections">
            {dashTabs.map(t => (
              <button key={t.id} type="button" role="tab" aria-selected={dashTab === t.id} onClick={() => setDashTab(t.id)} className="flex-1">
                {t.label}
              </button>
            ))}
          </div>
        )}
      </PageHeader>

      <main className="page-shell w-full mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-5">
        {loadFailed && (
          <LoadErrorBanner hasData={psxStocks.length > 0 || forexData.length > 0} what="market data" onRetry={() => setReloadTick(t => t + 1)} />
        )}

        {/* Market tape: every headline price in one compact strip. */}
        {tickers.length > 0 && (
          <section className={tabCls("overview")} aria-label="Key prices">
            <TickerStrip items={tickers} />
          </section>
        )}

        {(hasPsx || hasPortfolio || mod("watchlist")) && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 lg:items-stretch">
            {hasPsx && (
              <section className={`card p-4 sm:p-5 flex-col ${hasPortfolio || mod("watchlist") ? "lg:col-span-8" : "lg:col-span-12"} ${tabFlex("psx")}`} aria-labelledby="psx-title">
                {/* Index headline + session stats on one row */}
                <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
                  <div className="min-w-0">
                    <p id="psx-title" className="eyebrow flex items-center gap-1.5">
                      <BarChart3 className="w-3.5 h-3.5 text-accent" aria-hidden /> PSX · {kse?.name ? kse.name.replace(/^KSE/, "KSE-") : "KSE-100"}
                      {marketStats?.status && (
                        // Live-session chip: a pulsing green dot while the market is open.
                        <span className={`ml-1 inline-flex items-center gap-1.5 normal-case tracking-normal font-semibold px-2 py-0.5 rounded-full ${/^open$/i.test(String(marketStats.status).trim()) ? "bg-up/10 text-up" : "bg-zinc-500/10 text-fg-muted"}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${/^open$/i.test(String(marketStats.status).trim()) ? "bg-up animate-pulse" : "bg-fg-subtle"}`} aria-hidden />
                          {marketStats.status}
                        </span>
                      )}
                    </p>
                    {/* Index level with ONE change chip: "▲ 590.87 (0.35%)". */}
                    <div className="mt-2 flex items-center gap-x-3 gap-y-1.5 flex-wrap">
                      <span className="num text-3xl sm:text-[2.25rem] font-bold leading-none tracking-tight text-fg">{whole(kse?.value)}</span>
                      <ChangeBadge
                        value={kse?.changePercent}
                        variant="pill"
                        className="!text-sm !px-2.5 !py-1 font-semibold"
                        format={typeof kse?.change === "number"
                          ? (abs) => `${Math.abs(kse.change as number).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${abs.toFixed(2)}%)`
                          : undefined}
                      />
                    </div>
                  </div>
                  {marketStats && (
                    <dl className="flex items-stretch divide-x divide-zinc-200 dark:divide-white/10 -mx-3 sm:mx-0">
                      {[
                        ["Volume", compact(marketStats.volume)],
                        ["Value", `${pkrSym}${compact(marketStats.value)}`],
                        ["Trades", compact(marketStats.trades)],
                      ].map(([k, v]) => (
                        <div key={k} className="px-3 sm:px-4 last:pr-0 first:pl-3 sm:first:pl-0 min-w-0">
                          <dt className="eyebrow">{k}</dt>
                          <dd className="num mt-0.5 text-sm sm:text-base font-semibold text-fg whitespace-nowrap">{v}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>

                {breadth && <BreadthBar {...breadth} />}

                <div className="mt-4 pt-4 border-t border-zinc-100 dark:border-white/5 flex-1">
                  <MoversDigest
                    variant="tabs"
                    stocks={psxStocks}
                    watchlists={watchlists}
                    loading={loading && psxStocks.length === 0}
                    onSelect={(symbol) => router.push(`/stocks/${symbol.toLowerCase()}`)}
                    action={<Link href="/stocks" className="btn-icon" aria-label="All PSX stocks" title="All PSX stocks"><ArrowUpRight aria-hidden /></Link>}
                    viewAllHref="/stocks"
                  />
                </div>
              </section>
            )}

            {(hasPortfolio || mod("watchlist")) && (
              /* Tablet: portfolio + watchlist side by side under the PSX card.
                 Desktop: a column beside it. */
              <div className={`flex flex-col gap-4 sm:gap-5 min-w-0 ${hasPortfolio && mod("watchlist") ? "md:grid md:grid-cols-2 md:items-stretch" : ""} lg:flex ${hasPsx ? "lg:col-span-4" : "lg:col-span-12"}`}>
                {hasPortfolio && (
                  <div className={`min-w-0 flex-col [&>*]:flex-1 ${tabFlex("overview")}`}>
                    <PortfolioSummary />
                  </div>
                )}
                {mod("watchlist") && (
                  /* Grows to the PSX card's height so both columns end level. */
                  <div className={`min-w-0 lg:flex-1 flex-col [&>*]:flex-1 ${tabFlex("watchlist")}`}>
                    <WatchlistAlerts
                      stocks={psxStocks}
                      watchlists={watchlists}
                      onSelect={(symbol) => router.push(`/stocks/${symbol.toLowerCase()}`)}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {marketLists.length > 0 && (
          <div className={`grid grid-cols-1 ${marketLists.length >= 3 ? "md:grid-cols-3" : marketLists.length === 2 ? "md:grid-cols-2" : ""} gap-4 sm:gap-5`}>
            {marketLists.map(el => <div key={(el as any).key} className={`flex-col [&>*]:flex-1 ${tabFlex("markets")}`}>{el}</div>)}
          </div>
        )}
      </main>

      <footer className="border-t border-zinc-200 dark:border-white/5 mt-auto py-5 px-4 sm:px-8">
        <div className="page-shell mx-auto flex flex-col md:flex-row items-center justify-between gap-2 text-center md:text-left">
          <p className="page-subtitle">© 2026 SoloTrackr</p>
          <p className="page-subtitle max-w-xl md:text-right">Market data is delayed and for information only. Nothing here is financial advice.</p>
        </div>
      </footer>
    </div>
  );
}

/** "241,734,685" → "241.7M"; "6,593,840,395" → "6.59B". */
function compact(v: string | number | null | undefined): string {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/,/g, ""));
  if (!Number.isFinite(n)) return "—";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return n.toLocaleString();
}

interface TickerItem { key: string; label: string; value: string; change: number | null; amount?: string | null; href: string }

/** One card split into cells, one per market. */
function TickerStrip({ items }: { items: TickerItem[] }) {
  return (
    <div className="card overflow-hidden">
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-none xl:grid-flow-col xl:auto-cols-fr -mr-px -mb-px">
        {items.map((t, i) => {
          // The last tile fills the row's leftover cells, so an odd count never
          // leaves an empty box (2 columns on phones, 4 on tablets).
          const last = i === items.length - 1;
          const span2 = last && items.length % 2 === 1 ? "col-span-2" : "";
          const rem4 = items.length % 4;
          const spanSm = last && rem4 !== 0 ? (rem4 === 1 ? "sm:col-span-4" : rem4 === 2 ? "sm:col-span-3" : "sm:col-span-2") : "sm:col-span-1";
          return (
            <Link
              key={t.key}
              href={t.href}
              className={`@container group relative min-w-0 px-3.5 sm:px-4 py-3 border-r border-b border-zinc-100 dark:border-white/5 hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors ${span2} ${spanSm} xl:col-span-1`}
            >
              <p className="eyebrow truncate group-hover:text-accent transition-colors">{t.label}</p>
              <FitText className="num mt-1 text-lg sm:text-xl font-bold leading-tight text-fg" title={`${t.label}: ${t.value}`} min={0.7}>
                {t.value}
              </FitText>
              {/* "▲ Rs 1,181 (3.71%)" when the tile has room; just the % when it doesn't. */}
              {t.amount && t.change != null ? (
                <>
                  <ChangeBadge value={t.change} className="mt-0.5 text-xs hidden @[7.5rem]:inline-flex whitespace-nowrap" format={abs => `${t.amount} (${abs.toFixed(2)}%)`} />
                  <ChangeBadge value={t.change} className="mt-0.5 text-xs @[7.5rem]:hidden" />
                </>
              ) : (
                <ChangeBadge value={t.change} className="mt-0.5 text-xs" />
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

interface ListRow { key: string; label: string; sub?: string; value: string; change: number | null; href: string }

/** Compact price list card, used for currencies, commodities and crypto. */
function MarketList({ title, icon, href, rows }: { title: string; icon: React.ReactNode; href: string; rows: ListRow[] }) {
  return (
    <section className="card overflow-hidden flex flex-col" aria-label={title}>
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-100 dark:border-white/5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-fg min-w-0">
          <span className="text-accent shrink-0 [&>svg]:w-4 [&>svg]:h-4" aria-hidden>{icon}</span>
          <span className="truncate">{title}</span>
        </h2>
        <Link href={href} className="btn-icon -my-1.5 -mr-2" aria-label={`View all ${title.toLowerCase()}`} title="View all"><ArrowUpRight aria-hidden /></Link>
      </div>
      {rows.length === 0 ? (
        <p className="page-subtitle py-8 text-center">No data yet</p>
      ) : (
        <ul className="p-1.5">
          {rows.map(r => (
            <li key={r.key}>
              <Link href={r.href} className="flex items-center gap-3 px-2.5 min-h-12 rounded-xl hover:bg-zinc-50 dark:hover:bg-white/[0.04] transition-colors">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-fg truncate">{r.label}</p>
                  {r.sub && <p className="text-xs text-fg-muted truncate">{r.sub}</p>}
                </div>
                <div className="text-right shrink-0">
                  <p className="num text-sm font-semibold text-fg leading-tight">{r.value}</p>
                  <ChangeBadge value={r.change} className="text-xs leading-tight" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** PSX advances / unchanged / declines as one stacked bar. */
function BreadthBar({ up, down, flat }: { up: number; down: number; flat: number }) {
  const total = up + down + flat;
  if (total <= 0) return null;
  const pct = (n: number) => `${(n / total) * 100}%`;
  return (
    <div className="mt-4">
      <div className="flex items-center justify-between gap-3 mb-2">
        <p className="eyebrow">Market breadth</p>
        <p className="text-xs text-fg-muted"><span className="num">{total}</span> traded</p>
      </div>
      <div className="flex h-2 gap-0.5 rounded-full overflow-hidden" role="img" aria-label={`${up} advancing, ${flat} unchanged, ${down} declining`}>
        <div className="bg-up rounded-l-full" style={{ width: pct(up) }} />
        <div className="bg-zinc-300 dark:bg-zinc-600" style={{ width: pct(flat) }} />
        <div className="bg-down rounded-r-full" style={{ width: pct(down) }} />
      </div>
      <BreadthCounts up={up} flat={flat} down={down} className="mt-2" />
    </div>
  );
}
