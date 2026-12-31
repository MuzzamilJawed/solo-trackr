"use client";

import { Fuel, Award, TrendingDown, Search, Bell, LineChart, X } from "lucide-react";
import PageHeader from "../components/PageHeader";
import SectionHeader from "../components/SectionHeader";
import ChangeBadge from "../components/ChangeBadge";
import LoadErrorBanner from "../components/LoadErrorBanner";

import PageSkeleton from "../components/PageSkeleton";
import { usePullRefresh } from "../lib/pullRefresh";

import PriceCard from "../components/PriceCard";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useSettings } from "../context/SettingsContext";
import { useCurrency } from "../context/CurrencyContext";
import CurrencyToggle from "../components/CurrencyToggle";
import FreshnessBadge from "../components/FreshnessBadge";
import { rateOf } from "../lib/currency";
import { useToast } from "../context/ToastContext";
import { fetchOilPrices } from "../lib/api";
import { type OilAlert, type AlertCondition, loadAlerts, persistAlerts, makeAlertId } from "../lib/oilAlerts";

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
  const { success, info, error: toastError } = useToast();
  const { currency: tableCurrency, sym, conv, rates } = useCurrency();
  const router = useRouter();

  // Table controls
  const [tableSearch, setTableSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'changePercent', dir: 'desc' });

  // Alerts
  const [alerts, setAlerts] = useState<OilAlert[]>([]);
  const [showAlertForm, setShowAlertForm] = useState(false);
  const [alertKey, setAlertKey] = useState("");
  const [alertCondition, setAlertCondition] = useState<AlertCondition>("above");
  const [alertPrice, setAlertPrice] = useState("");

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

  const formatPrice = (val: number) => {
    return val.toLocaleString(undefined, {
      minimumFractionDigits: val < 10 ? 4 : 2,
      maximumFractionDigits: val < 10 ? 4 : 2
    });
  };

  useEffect(() => {
    loadPrices(true);
  }, [tableCurrency]);

  useEffect(() => {
    if (!settings.refreshInterval || settings.refreshInterval <= 0) return;
    const interval = setInterval(() => loadPrices(false), settings.refreshInterval * 1000);
    return () => clearInterval(interval);
  }, [settings.refreshInterval, loadPrices]);

  // Load persisted alerts once on mount
  useEffect(() => {
    setAlerts(loadAlerts());
  }, []);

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

  // ─── Evaluate alerts against live prices; toast on newly triggered ──────────
  useEffect(() => {
    if (allEnergy.length === 0 || alerts.length === 0) return;
    const fired: string[] = [];
    let changed = false;
    const next = alerts.map((al) => {
      const item = allEnergy.find((i) => i.key === al.key);
      if (!item || typeof item.price !== 'number') return al;
      const hit = al.condition === 'above' ? item.price >= al.targetUsd : item.price <= al.targetUsd;
      if (hit !== al.triggered) {
        changed = true;
        if (hit) fired.push(`${al.name} moved ${al.condition} your target`);
        return { ...al, triggered: hit };
      }
      return al;
    });
    if (changed) {
      setAlerts(next);
      persistAlerts(next);
      fired.forEach((m) => success(`${m}`));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allEnergy]);

  const rateFor = (key: string) => {
    const item = allEnergy.find((i) => i.key === key);
    if (item?.pkrPrice && item?.price) return item.pkrPrice / item.price;
    return rateOf(rates, 'PKR');
  };

  // Alerts are stored in USD; show and accept them in the active currency.
  const displayTarget = (al: OilAlert) => {
    const val = conv(al.targetUsd, al.targetUsd * rateFor(al.key)) ?? 0;
    return `${sym}${formatPrice(val)}`;
  };

  const handleAddAlert = () => {
    const key = alertKey || allEnergy[0]?.key;
    const item = allEnergy.find((i) => i.key === key);
    const parsed = parseFloat(alertPrice.replace(/,/g, ""));
    if (!item || !Number.isFinite(parsed) || parsed <= 0) {
      toastError("Enter a valid target price");
      return;
    }
    const rate = item.pkrPrice && item.price ? item.pkrPrice / item.price : rateOf(rates, 'PKR');
    const targetUsd = tableCurrency === 'USD' ? parsed
      : tableCurrency === 'PKR' ? parsed / rate
        : parsed / rateOf(rates, tableCurrency);
    const triggered = alertCondition === 'above' ? item.price >= targetUsd : item.price <= targetUsd;
    const newAlert: OilAlert = {
      id: makeAlertId(),
      key,
      name: item.name,
      condition: alertCondition,
      targetUsd,
      createdAt: Date.now(),
      triggered,
    };
    const next = [newAlert, ...alerts];
    setAlerts(next);
    persistAlerts(next);
    success(`Alert set — ${item.name} ${alertCondition} ${sym}${formatPrice(parsed)}`);
    setAlertPrice("");
    setShowAlertForm(false);
  };

  const handleRemoveAlert = (id: string) => {
    const removed = alerts.find((a) => a.id === id);
    const next = alerts.filter((a) => a.id !== id);
    setAlerts(next);
    persistAlerts(next);
    info(`Alert removed${removed ? ` — ${removed.name}` : ''}`);
  };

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

  if (loading && oilPrices.length === 0) return <PageSkeleton variant="cards" />;

  const pctCell = (v: unknown) => (typeof v === 'number' && Number.isFinite(v)
    ? <ChangeBadge value={v} />
    : <span className="text-flat">—</span>);

  return (
    <div className="min-h-screen overflow-x-clip">
      <PageHeader
        title="Oil & energy"
        icon={<Fuel />}
        subtitle={<FreshnessBadge fetchedAt={fetchedAt} failed={refreshFailed} loading={loading} onRetry={() => loadPrices(true)} />}
        actions={
          <>
            <button
              onClick={() => router.push('/oil/analysis')}
              aria-label="Open energy chart"
              title="Energy chart"
              className="btn btn-secondary w-11 h-11 p-0 sm:w-auto sm:px-4"
            >
              <LineChart className="w-[18px] h-[18px]" strokeWidth={2} aria-hidden />
              <span className="hidden sm:inline">Energy chart</span>
            </button>
            <CurrencyToggle />
          </>
        }
      />

      <main className="page-shell mx-auto p-4 sm:p-8 space-y-6 sm:space-y-8">
        {error && (
          <LoadErrorBanner hasData={allEnergy.length > 0} what="energy prices" onRetry={() => loadPrices(true)} />
        )}

        {/* KPI row — computed from the live feed */}
        {intel.total > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="card p-4 sm:p-5">
              <p className="eyebrow mb-1">Average 24h move</p>
              <ChangeBadge value={intel.avg} className="kpi-value" />
              <p className="mt-1.5 text-xs text-fg-muted">Across {intel.total} contracts</p>
            </div>
            <div className="card p-4 sm:p-5">
              <p className="eyebrow mb-1">Advancing / declining</p>
              <p className="kpi-value num text-fg">
                <span className="text-up">{intel.advancers}</span>
                <span className="text-fg-subtle mx-1">/</span>
                <span className="text-down">{intel.decliners}</span>
              </p>
              <div className="mt-2.5 h-1.5 w-full rounded-full overflow-hidden bg-zinc-100 dark:bg-white/10 flex" aria-hidden>
                <div className="h-full bg-up" style={{ width: `${(intel.advancers / intel.total) * 100}%` }} />
                <div className="h-full bg-flat/50" style={{ width: `${(intel.unchanged / intel.total) * 100}%` }} />
                <div className="h-full bg-down" style={{ width: `${(intel.decliners / intel.total) * 100}%` }} />
              </div>
            </div>
            {intel.top && (
              <button onClick={() => openDetail(intel.top)} className="card p-4 sm:p-5 text-left hover:border-accent/40 transition-colors min-w-0">
                <p className="eyebrow mb-1 inline-flex items-center gap-1.5"><Award className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden /> Top gainer</p>
                <p className="text-base sm:text-lg font-semibold text-fg truncate">{intel.top.name}</p>
                <ChangeBadge value={intel.top.changePercent} variant="pill" className="mt-1.5" />
              </button>
            )}
            {intel.bottom && (
              <button onClick={() => openDetail(intel.bottom)} className="card p-4 sm:p-5 text-left hover:border-accent/40 transition-colors min-w-0">
                <p className="eyebrow mb-1 inline-flex items-center gap-1.5"><TrendingDown className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden /> Top loser</p>
                <p className="text-base sm:text-lg font-semibold text-fg truncate">{intel.bottom.name}</p>
                <ChangeBadge value={intel.bottom.changePercent} variant="pill" className="mt-1.5" />
              </button>
            )}
          </div>
        )}

        {/* Featured contracts */}
        <section>
          <SectionHeader title="Benchmarks" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {oilPrices.map((oil) => {
              const fullItem = allEnergy.find(i => i.name === oil.title);
              return (
                <button
                  key={oil.title}
                  type="button"
                  className="text-left min-w-0 rounded-2xl focus-visible:outline-2 focus-visible:outline-accent"
                  onClick={() => { if (fullItem) openDetail(fullItem); }}
                  aria-label={`Open ${oil.title}`}
                >
                  <PriceCard
                    title={oil.title}
                    usdPrice={oil.usdPrice}
                    pkrPrice={oil.pkrPrice}
                    change={oil.change}
                    changePercent={oil.changePercent}
                    lastUpdated={oil.lastUpdated}
                    isLoading={oil.isLoading}
                    error={oil.error}
                  />
                </button>
              );
            })}
          </div>
        </section>

        {/* All contracts */}
        <section className="card overflow-hidden">
          <div className="p-4 sm:p-6 flex flex-col lg:flex-row justify-between items-start lg:items-end gap-3">
            <SectionHeader title="All energy contracts" subtitle={`${visibleEnergy.length} of ${allEnergy.length} contracts · prices in ${tableCurrency}`} />
            <div className="relative w-full lg:w-64 lg:mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle w-4 h-4" strokeWidth={2} aria-hidden />
              <input
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Search contracts"
                aria-label="Search contracts"
                className="field pl-9"
              />
            </div>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <SortHead sort={sort} onSort={toggleSort} k="name" label="Contract" />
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
                    <td colSpan={6} className="py-12 text-center page-subtitle">No contracts match &ldquo;{tableSearch}&rdquo;</td>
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

        {/* Price alerts */}
        <section className="card p-4 sm:p-6">
          <SectionHeader
            title="Price alerts"
            icon={<Bell />}
            subtitle={alerts.length > 0 ? `${alerts.filter(a => a.triggered).length} triggered · ${alerts.length} total` : 'Track your entry levels'}
            right={
              <button
                onClick={() => { setShowAlertForm((v) => !v); setAlertKey(allEnergy[0]?.key || ''); }}
                className={`btn btn-sm shrink-0 ${showAlertForm ? 'btn-secondary' : 'btn-primary'}`}
                aria-expanded={showAlertForm}
              >
                {showAlertForm ? 'Close' : 'New alert'}
              </button>
            }
          />

          {showAlertForm && (
            <div className="card-inset mb-4 p-3 sm:p-4 space-y-3">
              <select
                value={alertKey || allEnergy[0]?.key || ''}
                onChange={(e) => setAlertKey(e.target.value)}
                aria-label="Contract"
                className="field"
              >
                {allEnergy.map((i) => (<option key={i.key} value={i.key}>{i.name}</option>))}
              </select>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="segmented shrink-0" role="group" aria-label="Alert condition">
                  {(['above', 'below'] as AlertCondition[]).map((c) => (
                    <button key={c} onClick={() => setAlertCondition(c)} aria-pressed={alertCondition === c} className="flex-1">
                      {c === 'above' ? '≥ Above' : '≤ Below'}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  inputMode="decimal"
                  value={alertPrice}
                  onChange={(e) => setAlertPrice(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddAlert()}
                  placeholder={`Target (${tableCurrency})`}
                  aria-label={`Target price in ${tableCurrency}`}
                  className="field num flex-1 min-w-0"
                />
              </div>
              <button onClick={handleAddAlert} className="btn btn-primary btn-lg w-full">Set alert</button>
            </div>
          )}

          {alerts.length === 0 ? (
            <div className="card-empty py-8 px-4 text-center">
              <Bell className="w-7 h-7 mx-auto mb-2 text-fg-subtle" strokeWidth={2} aria-hidden />
              <p className="text-sm font-medium text-fg-2">No alerts yet</p>
              <p className="page-subtitle mt-1">Get notified when a contract reaches your price.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {alerts.map((al) => (
                <div key={al.id} className={`card-inset flex items-center justify-between gap-2 p-3 ${al.triggered ? 'border-amber-500/40' : ''}`}>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-fg truncate">{al.name}</p>
                    <p className="num text-xs text-fg-muted mt-0.5">
                      {al.condition === 'above' ? '≥' : '≤'} {displayTarget(al)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${al.triggered ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-accent/10 text-accent'}`}>
                      {al.triggered ? 'Triggered' : 'Active'}
                    </span>
                    <button onClick={() => handleRemoveAlert(al.id)} className="btn-icon" title="Remove alert" aria-label={`Remove alert on ${al.name}`}><X strokeWidth={2.5} aria-hidden /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
