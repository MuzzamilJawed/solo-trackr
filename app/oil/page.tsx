"use client";

import { Fuel, Flame, Droplet, Search, SearchX, LineChart } from "lucide-react";
import Link from "next/link";
import PageHeader from "../components/PageHeader";
import SectionHeader from "../components/SectionHeader";
import ChangeBadge from "../components/ChangeBadge";
import LoadErrorBanner from "../components/LoadErrorBanner";

import PageSkeleton from "../components/PageSkeleton";
import { usePullRefresh } from "../lib/pullRefresh";

import StatCard from "../components/StatCard";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useSettings } from "../context/SettingsContext";
import { useCurrency } from "../context/CurrencyContext";
import CurrencyToggle from "../components/CurrencyToggle";
import FreshnessBadge from "../components/FreshnessBadge";
import { fetchOilPrices } from "../lib/api";
import PriceAlertsCard from "../components/PriceAlertsCard";

type SortKey = "name" | "price" | "changePercent" | "weekly" | "monthly" | "yearly";

/** Sortable column header. Module-scope so the button keeps focus across sorts. */
function SortHead({ k, label, className = "", sort, onSort }: {
  k: SortKey;
  label: string;
  className?: string;
  sort: { key: SortKey; dir: 'asc' | 'desc' };
  onSort: (k: SortKey) => void;
}) {
  const active = sort.key === k;
  return (
    <th className={className} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => onSort(k)} className="inline-flex items-center gap-1 min-h-8 uppercase hover:text-accent transition-colors">
        {label}
        <span aria-hidden className={active ? 'text-accent' : 'text-fg-subtle'}>
          {active ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}
        </span>
      </button>
    </th>
  );
}

export default function OilPage() {
  const [loading, setLoading] = useState(true);
  const [fetchedAt, setFetchedAt] = useState<number | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [error, setError] = useState("");
  const [oilPrices, setOilPrices] = useState<any[]>([]);
  const [allEnergy, setAllEnergy] = useState<any[]>([]);
  const { settings } = useSettings();
  const { currency: tableCurrency, sym, conv } = useCurrency();
  const router = useRouter();

  // Table controls
  const [tableSearch, setTableSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'changePercent', dir: 'desc' });


  const loadPrices = useCallback(async (isManual = true) => {
    try {
      if (isManual) setLoading(true);
      setError("");

      const data = await fetchOilPrices();

      if (!data) {
        setRefreshFailed(true);
        if (isManual) setError("Could not fetch energy market data.");
        return;
      }

      const now = Date.now();
      const featuredKeys = ['crudeOil', 'brentOil', 'naturalGas', 'heatingOil'];
      const updatedPrices = featuredKeys.map(key => {
        const item = data[key];
        return {
          key,
          title: item?.name || key,
          usdPrice: item?.price,
          pkrPrice: item?.pkrPrice,
          change: item?.change ?? 0,
          changePercent: item?.changePercent ?? 0,
          lastUpdated: new Date(now).toLocaleString(),
          isLoading: !item,
        };
      });

      setOilPrices(updatedPrices);
      setAllEnergy(data.allEnergy || []);
      setFetchedAt(now);
      setRefreshFailed(false);

    } catch (err) {
      console.error("Failed to fetch oil prices:", err);
      setRefreshFailed(true);
      if (isManual) setError("An error occurred while fetching energy data.");
    } finally {
      if (isManual) setLoading(false);
    }
  }, [tableCurrency]);

  usePullRefresh(() => loadPrices(false));

  const openDetail = (item: any) => {
    router.push(`/oil/${item.key}`);
  };

  // Whole units from 1,000 up (house style), 2 dp above 10, 4 dp for pennies.
  const formatPrice = (val: number) => {
    const d = val >= 1000 ? 0 : val < 10 ? 4 : 2;
    return val.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
  };

  useEffect(() => {
    loadPrices(true);
  }, [tableCurrency]);

  useEffect(() => {
    if (!settings.refreshInterval || settings.refreshInterval <= 0) return;
    const interval = setInterval(() => loadPrices(false), settings.refreshInterval * 1000);
    return () => clearInterval(interval);
  }, [settings.refreshInterval, loadPrices]);

  // ─── Real market intelligence, derived from live feeds ──────────────────────
  const intel = useMemo(() => {
    const list = allEnergy.filter((i) => typeof i.changePercent === 'number');
    const total = list.length;
    const advancers = list.filter((i) => (i.changePercent || 0) > 0).length;
    const decliners = list.filter((i) => (i.changePercent || 0) < 0).length;
    const unchanged = total - advancers - decliners;
    const avg = total ? list.reduce((s, i) => s + (i.changePercent || 0), 0) / total : 0;
    const byChange = [...list].sort((a, b) => (b.changePercent || 0) - (a.changePercent || 0));
    const top = byChange[0];
    const bottom = byChange[byChange.length - 1];
    const volatile = [...list].sort((a, b) => Math.abs(b.changePercent || 0) - Math.abs(a.changePercent || 0))[0];
    return { total, advancers, decliners, unchanged, avg, top, bottom, volatile };
  }, [allEnergy]);


  const toggleSort = (key: SortKey) => {
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' ? 'asc' : 'desc' }));
  };

  // ─── Filtered + sorted table rows ───────────────────────────────────────────
  const visibleEnergy = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    let list = allEnergy.filter((i) => !q || (i.name || '').toLowerCase().includes(q) || (i.key || '').toLowerCase().includes(q));
    const dir = sort.dir === 'asc' ? 1 : -1;
    list = [...list].sort((a, b) => {
      if (sort.key === 'name') return (a.name || '').localeCompare(b.name || '') * dir;
      const av = sort.key === 'price' ? (a.price || 0) : (a[sort.key] || 0);
      const bv = sort.key === 'price' ? (b.price || 0) : (b[sort.key] || 0);
      return (av - bv) * dir;
    });
    return list;
  }, [allEnergy, tableSearch, sort]);

  if (loading && oilPrices.length === 0) return <PageSkeleton variant="list" />;

  const pctCell = (v: unknown) => (typeof v === 'number' && Number.isFinite(v)
    ? <ChangeBadge value={v} />
    : <span className="text-flat">—</span>);

  return (
    <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))] overflow-x-clip">
      <PageHeader
        title="Oil & energy"
        icon={<Fuel />}
        subtitle={<FreshnessBadge fetchedAt={fetchedAt} failed={refreshFailed} loading={loading} onRetry={() => loadPrices(true)} />}
        actions={<CurrencyToggle />}
      />

      <main className="page-shell mx-auto p-4 sm:p-8 space-y-6 sm:space-y-8">
        {error && (
          <LoadErrorBanner hasData={allEnergy.length > 0} what="energy prices" onRetry={() => loadPrices(true)} />
        )}

        {/* Benchmarks — same tappable stat cards as the other market screens */}
        <section aria-labelledby="bench-title">
          <SectionHeader
            title={<span id="bench-title">Benchmarks</span>}
            right={
              <Link href="/oil/analysis" className="btn btn-secondary btn-sm min-h-11 sm:min-h-9 shrink-0">
                <LineChart className="w-4 h-4 text-accent" strokeWidth={2} aria-hidden />
                <span>Compare</span>
              </Link>
            }
          />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {oilPrices.map((oil) => {
              const display = conv(oil.usdPrice, oil.pkrPrice);
              const factor = oil.usdPrice ? (display ?? 0) / oil.usdPrice : 0;
              const chg = (oil.change ?? 0) * factor;
              const icon = oil.key === 'naturalGas' ? <Flame /> : oil.key === 'heatingOil' ? <Droplet /> : <Fuel />;
              return (
                <StatCard
                  key={oil.key}
                  label={oil.title}
                  value={oil.isLoading || display == null ? '—' : `${sym}${formatPrice(display)}`}
                  icon={icon}
                  change={oil.isLoading ? undefined : oil.changePercent}
                  changeLabel={oil.isLoading ? 'Price unavailable' : `${chg > 0 ? '+' : chg < 0 ? '−' : ''}${sym}${Math.abs(chg).toLocaleString(undefined, Math.abs(chg) >= 1000 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })} today`}
                  href={`/oil/${oil.key}`}
                />
              );
            })}
          </div>
        </section>

        {/* All energy prices */}
        <section className="card overflow-hidden">
          <div className="p-4 sm:p-6 flex flex-col lg:flex-row justify-between items-start lg:items-end gap-3">
            <SectionHeader
              title="All energy"
              subtitle={`${tableSearch ? `${visibleEnergy.length} of ${allEnergy.length} · ` : ""}▲ ${intel.advancers} ▼ ${intel.decliners} today · ${tableCurrency}`}
            />
            <div className="relative w-full lg:w-64 lg:mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle w-4 h-4" strokeWidth={2} aria-hidden />
              <input
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                type="search"
                placeholder="Search oil, gas…"
                aria-label="Search energy"
                className="field pl-9"
              />
            </div>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <SortHead sort={sort} onSort={toggleSort} k="name" label="Name" />
                  <SortHead sort={sort} onSort={toggleSort} k="price" label="Price" className="num" />
                  <SortHead sort={sort} onSort={toggleSort} k="changePercent" label="24h" className="num" />
                  <SortHead sort={sort} onSort={toggleSort} k="weekly" label="7d" className="num hidden sm:table-cell" />
                  <SortHead sort={sort} onSort={toggleSort} k="monthly" label="30d" className="num hidden sm:table-cell" />
                  <SortHead sort={sort} onSort={toggleSort} k="yearly" label="1y" className="num hidden md:table-cell" />
                </tr>
              </thead>
              <tbody>
                {visibleEnergy.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center">
                      <SearchX className="w-7 h-7 mx-auto mb-2 text-fg-subtle" strokeWidth={1.5} aria-hidden />
                      <p className="page-subtitle">Nothing matches &ldquo;{tableSearch}&rdquo;</p>
                    </td>
                  </tr>
                ) : visibleEnergy.map((item) => (
                  <tr
                    key={item.key}
                    className="cursor-pointer"
                    onClick={() => openDetail(item)}
                    onKeyDown={(e) => { if (e.key === 'Enter') openDetail(item); }}
                    tabIndex={0}
                  >
                    <td className="font-medium text-fg">{item.name}</td>
                    <td className="num text-fg whitespace-nowrap">
                      <span className="text-fg-muted">{sym}</span>{formatPrice(conv(item.price, item.pkrPrice) ?? 0)}
                    </td>
                    <td className="num">{pctCell(item.changePercent)}</td>
                    <td className="num hidden sm:table-cell">{pctCell(item.weekly)}</td>
                    <td className="num hidden sm:table-cell">{pctCell(item.monthly)}</td>
                    <td className="num hidden md:table-cell">{pctCell(item.yearly)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Price alerts — the same app-wide alerts as every other market */}
        <PriceAlertsCard defaultType="COMMODITY" onlyType="COMMODITY" showAllLink />
      </main>
    </div>
  );
}
