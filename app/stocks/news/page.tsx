"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, Newspaper, RefreshCw, Search } from "lucide-react";
import FreshnessBadge from "../../components/FreshnessBadge";
import PageHeader from "../../components/PageHeader";
import LoadErrorBanner from "../../components/LoadErrorBanner";
import { usePullRefresh } from "../../lib/pullRefresh";
import { fetchNews, matchSymbols, timeAgo, type NewsItem, type StockRef } from "../../lib/news";
import { computeHoldings, fetchTxns } from "../../lib/portfolio";

type Filter = "all" | "stocks" | "holdings" | "announcements";
const RANGES = [
    { days: 1, label: "Today", short: "Today" },
    { days: 3, label: "3 days", short: "3d" },
    { days: 7, label: "7 days", short: "7d" },
];

export default function PsxNewsPage() {
    const [days, setDays] = useState(1);
    const [filter, setFilter] = useState<Filter>("all");
    const [query, setQuery] = useState("");
    const [items, setItems] = useState<NewsItem[]>([]);
    const [stocks, setStocks] = useState<StockRef[]>([]);
    const [held, setHeld] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [fetchedAt, setFetchedAt] = useState<number | null>(null);

    const load = useCallback(async () => {
        const res = await fetchNews(days);
        setFailed(res.failed);
        if (!res.failed) {
            setItems(res.items);
            setFetchedAt(res.fetchedAt);
        }
        setLoading(false);
    }, [days]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setLoading(true);
        load();
    }, [load]);
    usePullRefresh(load);

    // Stock names (to tag headlines) and your holdings (to filter by them).
    useEffect(() => {
        let cancelled = false;
        fetch("/api/psx-stocks")
            .then(r => r.json())
            .then(j => { if (!cancelled && Array.isArray(j?.data)) setStocks(j.data.map((s: StockRef) => ({ symbol: s.symbol, name: s.name }))); })
            .catch(() => { /* headlines still show, just untagged */ });
        fetchTxns().then(t => {
            if (!cancelled) setHeld(computeHoldings(t).holdings.filter(h => h.assetType === "PSX").map(h => h.symbol.toUpperCase()));
        });
        return () => { cancelled = true; };
    }, []);

    const tagged = useMemo(() => items.map(i => ({ ...i, symbols: matchSymbols(i, stocks) })), [items, stocks]);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return tagged.filter(i => {
            if (filter === "announcements" && !i.announcement) return false;
            if (filter === "stocks" && i.symbols.length === 0) return false;
            if (filter === "holdings" && !i.symbols.some(s => held.includes(s))) return false;
            return !q || i.title.toLowerCase().includes(q) || i.symbols.some(s => s.toLowerCase() === q);
        });
    }, [tagged, filter, query, held]);

    const counts = useMemo(() => ({
        holdings: tagged.filter(i => i.symbols.some(s => held.includes(s))).length,
        announcements: tagged.filter(i => i.announcement).length,
        stocks: tagged.filter(i => i.symbols.length > 0).length,
    }), [tagged, held]);


    return (
        <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))] text-fg">
            <PageHeader
                title="PSX news"
                icon={<Newspaper />}
                subtitle={<FreshnessBadge fetchedAt={fetchedAt} failed={failed} loading={loading} onRetry={load} noun="headlines" />}
                actions={
                    <button type="button" onClick={() => { setLoading(true); load(); }} aria-label="Refresh news" title="Refresh" className="btn btn-secondary w-11 min-h-[44px] px-0">
                        <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} aria-hidden />
                    </button>
                }
            />

            <main className="page-shell mx-auto p-4 sm:p-8 space-y-6">
                {failed && <LoadErrorBanner hasData={items.length > 0} what="the news" onRetry={load} />}

                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="overflow-x-auto no-scrollbar scroll-fade-x -mx-4 px-4 sm:mx-0 sm:px-0"><div className="segmented" role="group" aria-label="Filter news">
                        <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")} className="min-h-[44px] sm:min-h-0">All {!loading && <span className="num">{tagged.length}</span>}</button>
                        <button type="button" aria-pressed={filter === "stocks"} onClick={() => setFilter("stocks")} className="min-h-[44px] sm:min-h-0" title="Stories that name a PSX-listed company">Mentions a stock {!loading && <span className="num">{counts.stocks}</span>}</button>
                        <button type="button" aria-pressed={filter === "holdings"} onClick={() => setFilter("holdings")} className="min-h-[44px] sm:min-h-0">My holdings {!loading && <span className="num">{counts.holdings}</span>}</button>
                        <button type="button" aria-pressed={filter === "announcements"} onClick={() => setFilter("announcements")} className="min-h-[44px] sm:min-h-0">Dividends &amp; results {!loading && <span className="num">{counts.announcements}</span>}</button>
                    </div></div>
                    <div className="flex gap-2 items-center">
                        <div className="relative flex-1 min-w-0 lg:w-64">
                            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle" aria-hidden />
                            <input
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                                aria-label="Search headlines or a symbol"
                                placeholder="Search or symbol"
                                className="field pl-9"
                            />
                        </div>
                        <div className="segmented" role="group" aria-label="Time range">
                            {RANGES.map(r => (
                                <button key={r.days} type="button" aria-pressed={days === r.days} onClick={() => setDays(r.days)} className="min-h-[44px] sm:min-h-0" aria-label={r.label}><span className="sm:hidden">{r.short}</span><span className="hidden sm:inline">{r.label}</span></button>
                            ))}
                        </div>
                    </div>
                </div>

                {loading && items.length === 0 ? (
                    <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4" aria-busy="true">
                        {[0, 1, 2, 3, 4, 5].map(i => (
                            <li key={i} className="card p-4 sm:p-5 space-y-2.5 animate-pulse">
                                <div className="h-3 w-32 rounded bg-zinc-100 dark:bg-white/5" />
                                <div className="h-4 w-11/12 rounded bg-zinc-100 dark:bg-white/5" />
                                <div className="h-4 w-2/3 rounded bg-zinc-100 dark:bg-white/5" />
                                <div className="h-3 w-full rounded bg-zinc-100 dark:bg-white/5" />
                            </li>
                        ))}
                    </ul>
                ) : visible.length === 0 ? (
                    // The error banner above already explains a failed load.
                    failed ? null :
                    <div className="card-empty py-16 px-6 text-center text-sm text-fg-muted">
                        {filter === "holdings" && held.length === 0
                            ? "You don't hold any PSX stocks yet, so there's nothing to match."
                            : filter === "holdings" ? "No stories mention your holdings in this range. Try 7 days."
                            : days === 1 ? "No matching stories yet today. Try 3 days." : "No matching stories in this range."}
                    </div>
                ) : (
                    /* Two columns from lg: a 1,100px-wide headline is hard to scan. */
                    <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
                        {visible.map(i => (
                            <li key={i.id} className="card p-4 sm:p-5 flex flex-col h-full">
                                <div className="flex items-center gap-2 text-xs text-fg-muted mb-1.5 flex-wrap">
                                    <span className="font-semibold text-fg-2">{i.source}</span>
                                    <span aria-hidden>·</span>
                                    <time dateTime={new Date(i.publishedAt).toISOString()}>{timeAgo(i.publishedAt)}</time>
                                    {i.announcement && <span className="px-2 py-0.5 rounded-md bg-accent/10 text-accent font-semibold">Dividend / results</span>}
                                </div>
                                <a href={i.url} target="_blank" rel="noopener noreferrer" className="group inline-flex items-start gap-2 text-base sm:text-lg font-semibold leading-snug text-fg hover:text-accent">
                                    <span>{i.title}</span>
                                    <ExternalLink className="w-4 h-4 mt-1 shrink-0 opacity-50 group-hover:opacity-100" aria-label="Opens the publisher's site" />
                                </a>
                                {i.summary && <p className="text-sm text-fg-muted mt-1.5 line-clamp-2">{i.summary}</p>}
                                {i.symbols.length > 0 && (
                                    <div className="flex gap-1.5 flex-wrap mt-auto pt-3">
                                        {i.symbols.slice(0, 6).map(s => (
                                            <Link key={s} href={`/stocks/${s.toLowerCase()}`} className={`min-h-[44px] sm:min-h-8 px-3 inline-flex items-center rounded-lg text-xs font-semibold ${held.includes(s) ? "bg-accent/10 text-accent" : "bg-zinc-100 dark:bg-white/10 text-fg-2"}`}>
                                                {s}{held.includes(s) ? " · held" : ""}
                                            </Link>
                                        ))}
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                )}

                <p className="text-xs text-fg-muted text-center pt-2 max-w-2xl mx-auto">
                    Headlines from Business Recorder, Dawn, The Express Tribune and Google News. Stock tags are matched automatically from the text and can be wrong — always read the story.
                </p>
            </main>
        </div>
    );
}
