"use client";

import { Star, Folder, Trash2, BarChart3, Plus, TrendingUp, TrendingDown } from "lucide-react";
import PageHeader from "../components/PageHeader";
import SectionHeader from "../components/SectionHeader";
import ChangeBadge from "../components/ChangeBadge";

import PageSkeleton from "../components/PageSkeleton";
import { useState, useEffect } from "react";
import StockCard from "../components/StockCard";
import PriceCard from "../components/PriceCard";
import { useToast } from "../context/ToastContext";
import { useConfirm } from "../context/ConfirmContext";
import { useSettings } from "../context/SettingsContext";
import CurrencyToggle from "../components/CurrencyToggle";
import { MARKET_CURRENCY } from "../lib/currency";
import WatchlistAddBar from "../components/WatchlistAddBar";
import { fetchAllPrices, priceKey, type PriceBook, type AssetType } from "../lib/prices";

const TYPE_LABEL: Record<AssetType, string> = {
  PSX: "PSX Stock", NASDAQ: "NASDAQ", CRYPTO: "Crypto", FOREX: "Forex", COMMODITY: "Metals / Commodity",
};
const TYPE_OPTIONS: AssetType[] = ["PSX", "NASDAQ", "CRYPTO", "FOREX", "COMMODITY"];

export default function WatchlistPage() {
  const { success, error, info } = useToast();
  const confirm = useConfirm();
  const { settings } = useSettings();
  const [watchlists, setWatchlists] = useState<any[]>([]);
  const [selectedWlId, setSelectedWlId] = useState<string | null>(null);
  const [stocksData, setStocksData] = useState<any[]>([]);
  const [book, setBook] = useState<PriceBook>({ map: {}, rate: 278, updated: "" });
  const [loading, setLoading] = useState(true);

  // Create-category form
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<AssetType>("PSX");
  const [createError, setCreateError] = useState<string | null>(null);

  const activeWatchlist = watchlists.find(wl => wl._id === selectedWlId) || watchlists[0];

  const fetchAllData = async () => {
    try {
      setLoading(true);
      const [wlRes, stockRes] = await Promise.all([
        fetch('/api/watchlists'),
        fetch('/api/psx-stocks'),
      ]);

      const wlJson = await wlRes.json();
      const stockJson = await stockRes.json();

      if (wlJson.success) {
        setWatchlists(wlJson.data);
        if (wlJson.data.length > 0 && !selectedWlId) {
          setSelectedWlId(wlJson.data[0]._id);
        }
      }

      setStocksData(stockJson.data || []);
    } catch (err) {
      console.error("Failed to load watchlist data", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, []);

  // Multi-asset price book — powers non-PSX cards and the add-bar's per-type search.
  useEffect(() => {
    let active = true;
    const load = async () => { const b = await fetchAllPrices(); if (active) setBook(b); };
    load();
    const iv = settings.refreshInterval && settings.refreshInterval > 0
      ? setInterval(load, Math.max(30, settings.refreshInterval) * 1000)
      : null;
    return () => { active = false; if (iv) clearInterval(iv); };
  }, [settings.refreshInterval]);

  const handleRemoveSymbol = async (watchlistId: string, symbol: string) => {
    const wl = watchlists.find(w => w._id === watchlistId);
    if (!wl || !symbol) return;
    const currentSymbols = wl.symbols || [];
    const newSymbols = currentSymbols.filter((s: string) => s !== symbol.toUpperCase());

    try {
      const res = await fetch(`/api/watchlists/${watchlistId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbols: newSymbols })
      });
      const json = await res.json();
      if (json.success) {
        setWatchlists(watchlists.map(w => w._id === watchlistId ? json.data : w));
        success(`${symbol.toUpperCase()} removed from "${wl.name}"`);
      } else {
        error(json.error || "Couldn't remove symbol");
      }
    } catch (err) {
      console.error("Error removing symbol", err);
      error("Network error — couldn't remove symbol");
    }
  };

  const handleAddToWatchlist = async (watchlistId: string, symbol: string, type?: AssetType) => {
    const watchlist = watchlists.find(wl => wl._id === watchlistId);
    if (!watchlist || !symbol) return;
    const currentSymbols = watchlist.symbols || [];
    if (currentSymbols.includes(symbol.toUpperCase())) { info(`${symbol.toUpperCase()} is already in "${watchlist.name}"`); return; }
    const newSymbols = [...currentSymbols, symbol.toUpperCase()];
    // The first symbol locks the category's market type; later adds keep it.
    const newType: AssetType = currentSymbols.length === 0 && type ? type : (watchlist.type || 'PSX');

    try {
      const res = await fetch(`/api/watchlists/${watchlistId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbols: newSymbols, type: newType }),
      });
      const json = await res.json();
      if (json.success) {
        setWatchlists(watchlists.map(wl => wl._id === watchlistId ? json.data : wl));
        success(`${symbol.toUpperCase()} added to "${watchlist.name}"`);
      } else {
        error(json.error || "Couldn't add symbol");
      }
    } catch (err) {
      console.error('Failed to add symbol to watchlist', err);
      error("Network error — couldn't add symbol");
    }
  };

  const handleCreateWatchlist = async () => {
    const name = newName.trim();
    if (!name) { setCreateError("Give the watchlist a name"); return; }
    if (watchlists.some(w => String(w.name).trim().toLowerCase() === name.toLowerCase())) { setCreateError(`You already have a watchlist called "${name}"`); return; }
    try {
      const res = await fetch('/api/watchlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, type: newType, symbols: [] }),
      });
      const json = await res.json();
      if (json.success) {
        setWatchlists([json.data, ...watchlists]);
        setSelectedWlId(json.data._id);
        setNewName("");
        setNewType("PSX");
        setShowCreate(false);
        setCreateError(null);
        success(`Watchlist "${name}" created. Add ${TYPE_LABEL[newType]} symbols below.`);
      } else {
        setCreateError(json.error || "Couldn't create the watchlist");
      }
    } catch (err) {
      console.error('Failed to create watchlist', err);
      setCreateError("Network error. Couldn't create the watchlist.");
    }
  };

  const handleDeleteWatchlist = async (id: string) => {
    const target = watchlists.find(w => w._id === id);
    if (!(await confirm({
      title: `Delete watchlist${target?.name ? ` "${target.name}"` : ""}?`,
      message: "Its saved symbols will be removed too.",
      destructive: true,
    }))) return;
    try {
      const res = await fetch(`/api/watchlists/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        const remaining = watchlists.filter(w => w._id !== id);
        setWatchlists(remaining);
        if (remaining.length > 0) setSelectedWlId(remaining[0]._id);
        else setSelectedWlId(null);
        success(`Watchlist "${target?.name ?? ''}" deleted`);
      } else {
        error(json.error || "Couldn't delete watchlist");
      }
    } catch (err) {
      console.error("Error deleting watchlist", err);
      error("Network error — couldn't delete watchlist");
    }
  };

  // Each category renders by its market type: PSX as rich StockCards (full OHLC),
  // every other market as a PriceCard priced from the multi-asset book.
  const activeType: AssetType = (activeWatchlist?.type || 'PSX') as AssetType;
  const watchlistItems = (activeWatchlist?.symbols || []).map((sym: string) => {
    if (activeType === 'PSX') {
      const live = stocksData.find((s: any) => s.symbol?.toUpperCase() === sym.toUpperCase());
      if (live) return { kind: 'stock', ...live };
    }
    const info = book.map[priceKey(activeType, sym)];
    return {
      kind: 'price',
      symbol: sym,
      title: info?.name || sym,
      usdPrice: info?.usd ?? undefined,
      pkrPrice: info?.pkr ?? undefined,
      change: info && info.changePct != null ? ((info.usd ?? info.pkr ?? 0) * (info.changePct / 100)) : 0,
      changePercent: info?.changePct ?? 0,
    };
  });

  // Calculations
  const totalItems = watchlistItems.length;
  const avgChange = totalItems > 0
    ? watchlistItems.reduce((acc: number, curr: any) => acc + (curr.changePercent || 0), 0) / totalItems
    : 0;

  const bestPerformer = [...watchlistItems].sort((a, b) => (b.changePercent || 0) - (a.changePercent || 0))[0];
  const worstPerformer = [...watchlistItems].sort((a, b) => (a.changePercent || 0) - (b.changePercent || 0))[0];

  if (loading && stocksData.length === 0) return <PageSkeleton variant="watchlist" />;

  // Sorted best → worst for the change-by-symbol bars.
  const ranked = [...watchlistItems].sort((a: any, b: any) => (b.changePercent || 0) - (a.changePercent || 0));
  const maxAbs = Math.max(0.01, ...ranked.map((it: any) => Math.abs(it.changePercent || 0)));
  // PSX and NASDAQ lists are pinned to PKR / USD, so the currency switch only
  // shows for lists it actually changes (crypto, forex, metals).
  const currencyMatters = !MARKET_CURRENCY[activeType];

  return (
    <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))] text-fg">
      <PageHeader
        title="Watchlists"
        icon={<Star />}
        subtitle=""
        actions={currencyMatters ? <CurrencyToggle /> : undefined}
      >
        <div className="flex items-center gap-2">
          {watchlists.length > 0 && (
            /* Wraps instead of scrolling, so no list name is ever cut off on phones. */
            <div className="min-w-0 flex-1">
              <div className="segmented !flex w-full flex-wrap" role="tablist" aria-label="Watchlists">
                {watchlists.map(wl => (
                  <button
                    key={wl._id}
                    type="button"
                    role="tab"
                    aria-selected={(selectedWlId ?? activeWatchlist?._id) === wl._id}
                    onClick={() => setSelectedWlId(wl._id)}
                    title={wl.name}
                    className="flex-1 sm:flex-none min-w-0 basis-0 sm:basis-auto !inline-flex !flex-row items-center justify-center gap-1.5 min-h-11 sm:min-h-9 max-sm:!px-2"
                  >
                    <Folder className="hidden sm:block w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden />
                    <span className="truncate">{wl.name}</span>
                    <span className="hidden sm:inline text-xs font-medium text-fg-muted">{wl.type || 'PSX'}</span>
                    <span className="num shrink-0 text-xs px-1.5 py-0.5 rounded-md bg-zinc-200/70 dark:bg-white/10">{wl.symbols?.length || 0}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {/* Icon-only on phones so the list tabs keep the width. */}
          <button
            type="button"
            onClick={() => { setCreateError(null); setShowCreate(s => !s); }}
            aria-expanded={showCreate}
            aria-label="New watchlist"
            title="New watchlist"
            className="btn btn-secondary shrink-0 h-[3.375rem] sm:h-[2.875rem] min-w-11 sm:min-w-[2.875rem] px-0 sm:px-3 rounded-xl"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} aria-hidden /> <span className="hidden sm:inline">New list</span>
          </button>
          {watchlists.length > 0 && (
            <button
              type="button"
              onClick={() => handleDeleteWatchlist(selectedWlId ?? activeWatchlist?._id)}
              className="btn btn-secondary shrink-0 h-[3.375rem] sm:h-[2.875rem] w-11 sm:w-[2.875rem] px-0 rounded-xl text-fg-muted hover:!text-red-600 hover:!bg-red-500/10"
              title={`Delete “${activeWatchlist?.name ?? "this watchlist"}”`}
              aria-label={`Delete watchlist ${activeWatchlist?.name ?? ""}`}
            >
              <Trash2 className="w-4 h-4" aria-hidden />
            </button>
          )}
        </div>
      </PageHeader>

      <main className="page-shell mx-auto p-4 sm:p-8 space-y-6 sm:space-y-8">
        {showCreate && (
          <div className="card p-4 sm:p-5">
            <p className="section-title text-fg">New watchlist</p>
            <div className="flex flex-wrap items-start gap-2">
              <div className="flex-1 min-w-[180px]">
                <label htmlFor="wl-new-name" className="sr-only">Name</label>
                <input
                  id="wl-new-name"
                  value={newName}
                  onChange={e => { setNewName(e.target.value); setCreateError(null); }}
                  onKeyDown={e => e.key === 'Enter' && handleCreateWatchlist()}
                  placeholder="Name (e.g. Tech bets, Metals)"
                  autoFocus
                  aria-invalid={!!createError}
                  aria-describedby={createError ? "wl-new-error" : undefined}
                  className={`field ${createError ? "!border-red-500" : ""}`}
                />
                {createError && <p id="wl-new-error" role="alert" className="mt-1.5 text-xs font-semibold text-red-600 dark:text-red-400">{createError}</p>}
              </div>
              <label htmlFor="wl-new-type" className="sr-only">Market</label>
              <select id="wl-new-type" value={newType} onChange={e => setNewType(e.target.value as AssetType)} className="field !w-auto shrink-0" title="Market type for this watchlist">
                {TYPE_OPTIONS.map(t => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </select>
              <button type="button" onClick={handleCreateWatchlist} className="btn btn-primary min-h-11 shrink-0">Create</button>
              <button type="button" onClick={() => { setShowCreate(false); setNewName(""); setCreateError(null); }} className="btn btn-ghost min-h-11 shrink-0">Cancel</button>
            </div>
          </div>
        )}

        {/* Add symbols to a chosen watchlist — they render as cards below */}
        {watchlists.length > 0 && (
          <WatchlistAddBar
            watchlists={watchlists}
            activeId={selectedWlId ?? activeWatchlist?._id ?? null}
            book={book}
            onAdd={handleAddToWatchlist}
            onSelectCategory={setSelectedWlId}
          />
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent"></div>
          </div>
        ) : watchlists.length === 0 ? (
          <div className="card-empty p-8 sm:p-14 text-center">
            <Star className="w-10 h-10 mx-auto mb-4 text-fg-subtle" strokeWidth={1.5} aria-hidden />
            <h2 className="section-title text-fg mb-2">No watchlists yet</h2>
            <p className="page-subtitle mb-6 max-w-md mx-auto">
              Create a watchlist, pick a market (PSX, metals, forex, crypto or NASDAQ) and add symbols to it. Each watchlist tracks one market.
            </p>
            <button type="button" onClick={() => setShowCreate(true)} className="btn btn-primary">
              <Plus className="w-4 h-4" strokeWidth={2.5} aria-hidden /> Create watchlist
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
            {watchlistItems.map((item: any) => (
              <div key={item.symbol || item.id} className="min-w-0">
                {item.kind === 'stock' ? (
                  <StockCard
                    {...item}
                    watchlists={watchlists}
                    onAddToWatchlist={handleAddToWatchlist}
                    onRemoveFromWatchlist={handleRemoveSymbol}
                    onWatchlistCreated={(newList) => setWatchlists([newList, ...watchlists])}
                    onRemove={() => handleRemoveSymbol(selectedWlId!, item.symbol)}
                  />
                ) : (
                  // NASDAQ categories stay in USD; everything else follows the display currency.
                  <PriceCard {...item} currency={MARKET_CURRENCY[activeType]} lastUpdated={book.updated || "Live"} onRemove={() => handleRemoveSymbol(selectedWlId!, item.symbol)} />
                )}
              </div>
            ))}
            {watchlistItems.length === 0 && (
              <div className="col-span-full card-empty py-14 px-6 text-center">
                <p className="text-sm font-semibold text-fg-2">This {TYPE_LABEL[activeType]} watchlist is empty</p>
                <p className="page-subtitle mt-1">Search above to add {TYPE_LABEL[activeType]} symbols.</p>
              </div>
            )}
          </div>
        )}

        {watchlistItems.length > 0 && (
          /* One summary card: three headline figures in a divided strip, then the
             change-by-symbol bars (was four separate tiles plus a card). */
          <section className="card overflow-hidden" aria-label="Today's summary">
            <div className="px-4 pt-4 sm:px-6 sm:pt-6">
              <SectionHeader title="Today's summary" icon={<BarChart3 />} subtitle={`${activeWatchlist?.name ?? "This list"} · ${totalItems} symbol${totalItems === 1 ? "" : "s"}`} />
            </div>
            <dl className={`grid ${totalItems > 1 ? "grid-cols-3" : "grid-cols-1"} border-y border-zinc-100 dark:border-white/5 bg-zinc-50/60 dark:bg-white/[0.02] divide-x divide-zinc-100 dark:divide-white/5`}>
              <div className="min-w-0 px-4 py-3 sm:px-6 sm:py-4">
                <dt className="eyebrow mb-1">Average</dt>
                <dd className="text-base sm:text-lg"><ChangeBadge value={avgChange} /></dd>
              </div>
              {totalItems > 1 && bestPerformer && (
                <div className="min-w-0 px-4 py-3 sm:px-6 sm:py-4">
                  <dt className="eyebrow mb-1 flex items-center gap-1"><TrendingUp className="w-3.5 h-3.5 text-up" aria-hidden /> Best</dt>
                  <dd className="text-sm sm:text-base font-semibold text-fg truncate">{bestPerformer.symbol}</dd>
                  <dd className="text-xs"><ChangeBadge value={bestPerformer.changePercent || 0} /></dd>
                </div>
              )}
              {totalItems > 1 && worstPerformer && (
                <div className="min-w-0 px-4 py-3 sm:px-6 sm:py-4">
                  <dt className="eyebrow mb-1 flex items-center gap-1"><TrendingDown className="w-3.5 h-3.5 text-down" aria-hidden /> Worst</dt>
                  <dd className="text-sm sm:text-base font-semibold text-fg truncate">{worstPerformer.symbol}</dd>
                  <dd className="text-xs"><ChangeBadge value={worstPerformer.changePercent || 0} /></dd>
                </div>
              )}
            </dl>

            {ranked.length > 1 && (
              <div className="p-4 sm:p-6">
                <div className="flex items-baseline justify-between gap-3 mb-3">
                  <p className="eyebrow">Change by symbol (%)</p>
                  <p className="text-xs text-fg-muted">Today, best to worst</p>
                </div>
                {/* Phones: symbol + value on one line, a full-width diverging bar under it.
                    From sm: one row each — symbol | bar | value. */}
                <ul className="space-y-3 sm:space-y-2">
                  {ranked.map((it: any) => {
                    const v = it.changePercent || 0;
                    const w = `${(Math.abs(v) / maxAbs) * 50}%`;
                    return (
                      <li key={it.symbol} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[6rem_minmax(0,1fr)_5.5rem] items-center gap-x-3 gap-y-1.5 sm:min-h-8">
                        <span className="truncate text-sm font-semibold text-fg">{it.symbol}</span>
                        <div className="relative col-span-2 sm:col-span-1 row-start-2 sm:row-start-auto h-2 sm:h-2.5 rounded-full bg-zinc-100 dark:bg-white/5" aria-hidden>
                          <span className="absolute -inset-y-0.5 left-1/2 w-px bg-zinc-300 dark:bg-white/20" />
                          {v !== 0 && (
                            <span
                              className={`absolute inset-y-0 ${v > 0 ? "bg-up left-1/2 rounded-r-full" : "bg-down right-1/2 rounded-l-full"}`}
                              style={{ width: w }}
                            />
                          )}
                        </div>
                        <ChangeBadge value={v} className="justify-end text-xs sm:text-sm" />
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
