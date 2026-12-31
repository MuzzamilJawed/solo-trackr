"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Search, Fuel, BarChart3, Gem, ArrowRightLeft, X, CornerDownLeft, Settings, UserCircle, Briefcase, Star, LayoutDashboard, type LucideIcon } from "lucide-react";
import { useBackHandler } from "../lib/backStack";
import { getPsxStocks } from "../lib/psxStocksCache";
import { cleanPsxName } from "../lib/psxName";
import ChangeBadge from "./ChangeBadge";

// Screens the palette can jump to by name, so "settings" or "portfolio" finds
// something even though the stock list doesn't contain it.
const PAGES: { label: string; path: string; icon: LucideIcon; keywords?: string }[] = [
    { label: "Dashboard", path: "/", icon: LayoutDashboard, keywords: "home overview" },
    { label: "Portfolio", path: "/portfolio", icon: Briefcase, keywords: "holdings trades" },
    { label: "Watchlists", path: "/watchlist", icon: Star, keywords: "favourites" },
    { label: "Trade analytics", path: "/stocks/terminal", icon: BarChart3, keywords: "terminal" },
    { label: "Oil and energy", path: "/oil", icon: Fuel, keywords: "brent wti" },
    { label: "Gold and silver", path: "/metals", icon: Gem, keywords: "metals tola" },
    { label: "Forex", path: "/forex", icon: ArrowRightLeft, keywords: "currency usd" },
    { label: "Settings", path: "/settings", icon: Settings, keywords: "theme currency alerts modules" },
    { label: "Profile", path: "/profile", icon: UserCircle, keywords: "account password" },
];
const QUICK = ["/oil", "/stocks/terminal", "/metals", "/forex"];

export default function CommandPalette() {
    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [stocks, setStocks] = useState<any[]>([]);
    const [filteredResults, setFilteredResults] = useState<any[]>([]);
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [loadState, setLoadState] = useState<"idle" | "loading" | "ok" | "failed">("idle");
    const router = useRouter();
    const inputRef = useRef<HTMLInputElement>(null);
    const dialogRef = useRef<HTMLDivElement>(null);
    const returnFocusRef = useRef<HTMLElement | null>(null);

    // Android Back closes it; "open-search" lets touch UI (no Ctrl+K) open it.
    useBackHandler(isOpen, () => setIsOpen(false));
    useEffect(() => {
        const open = () => setIsOpen(true);
        window.addEventListener("open-search", open);
        return () => window.removeEventListener("open-search", open);
    }, []);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "k") {
                e.preventDefault();
                setIsOpen(prev => !prev);
            }
            if (e.key === "Escape") setIsOpen(false);
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, []);

    useEffect(() => {
        if (isOpen) {
            // Remember what had focus so closing the palette hands it back.
            returnFocusRef.current = document.activeElement as HTMLElement | null;
            inputRef.current?.focus();
            fetchStocks();
        } else {
            setQuery("");
            setFilteredResults([]);
            const el = returnFocusRef.current;
            returnFocusRef.current = null;
            if (el && document.contains(el)) el.focus({ preventScroll: true });
        }
    }, [isOpen]);

    const fetchStocks = async () => {
        setLoadState(s => (s === "ok" ? s : "loading"));
        try {
            // (The old code required json.success, which /api/psx-stocks never sends,
            // so the list stayed empty and search never returned anything.)
            setStocks(await getPsxStocks());
            setLoadState("ok");
        } catch (err) {
            console.error('Failed to load stocks for search', err);
            setLoadState("failed");
        }
    };

    useEffect(() => {
        if (query.trim() === "") {
            setFilteredResults([]);
            return;
        }
        const filtered = stocks
            .filter(s => 
                s.symbol.toLowerCase().includes(query.toLowerCase()) || 
                s.name.toLowerCase().includes(query.toLowerCase())
            )
            .slice(0, 8);
        setFilteredResults(filtered);
        setSelectedIndex(0);
    }, [query, stocks]);

    const q = query.trim().toLowerCase();
    const pageMatches = q
        ? PAGES.filter(pg => pg.label.toLowerCase().includes(q) || (pg.keywords ?? "").includes(q)).slice(0, 3)
        : [];
    const go = (path: string) => { setIsOpen(false); router.push(path); };

    const handleSelect = (symbol: string) => {
        setIsOpen(false);
        router.push(`/stocks/${symbol.toLowerCase()}`);
    };

    // Keep Tab inside the dialog while it is open.
    const trapTab = (e: React.KeyboardEvent) => {
        if (e.key !== "Tab" || !dialogRef.current) return;
        const items = dialogRef.current.querySelectorAll<HTMLElement>("input, button");
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };

    const onKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "ArrowDown") {
            if (filteredResults.length === 0) return;
            setSelectedIndex(prev => (prev + 1) % filteredResults.length);
        } else if (e.key === "ArrowUp") {
            if (filteredResults.length === 0) return;
            setSelectedIndex(prev => (prev - 1 + filteredResults.length) % filteredResults.length);
        } else if (e.key === "Enter" && filteredResults[selectedIndex]) {
            handleSelect(filteredResults[selectedIndex].symbol);
        } else if (e.key === "Enter" && filteredResults.length === 0 && pageMatches[0]) {
            go(pageMatches[0].path);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[100] flex items-start justify-center pt-[15vh] px-4">
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setIsOpen(false)}></div>
            
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-label="Search"
                onKeyDown={trapTab}
                className="card-float relative w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200"
            >
                <div className="flex items-center gap-3 px-4 sm:px-6 py-3 sm:py-4 border-b border-zinc-100 dark:border-white/5">
                    <Search className="w-5 h-5 shrink-0 text-fg-subtle" strokeWidth={2} aria-hidden />
                    <input
                        ref={inputRef}
                        type="text"
                        role="combobox"
                        aria-label="Search scrips"
                        aria-expanded={filteredResults.length > 0}
                        aria-controls="palette-list"
                        aria-autocomplete="list"
                        aria-activedescendant={filteredResults.length > 0 ? `palette-opt-${selectedIndex}` : undefined}
                        enterKeyHint="search"
                        placeholder="Search stocks or pages, e.g. HUBC"
                        className="flex-1 min-w-0 min-h-11 bg-transparent border-none outline-none text-base sm:text-lg font-medium text-fg placeholder:text-fg-subtle"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={onKeyDown}
                    />
                    <kbd className="hidden sm:inline px-2 py-1 bg-zinc-100 dark:bg-white/5 rounded-md text-[11px] font-semibold text-fg-muted">Esc</kbd>
                    {/* Phones have no Escape key: a real close button. */}
                    <button type="button" onClick={() => setIsOpen(false)} aria-label="Close search" title="Close search" className="btn-icon sm:hidden -mr-2">
                        <X aria-hidden />
                    </button>
                </div>

                <div className="max-h-[60vh] overflow-y-auto p-2 sm:p-3 scroller-thin">
                    {pageMatches.length > 0 && (
                        <div className={filteredResults.length > 0 ? "mb-2 pb-2 border-b border-[var(--glass-card-border)]" : ""}>
                            <p className="eyebrow px-3 pt-1 pb-1.5">Pages</p>
                            {pageMatches.map(pg => (
                                <button
                                    key={pg.path}
                                    type="button"
                                    onClick={() => go(pg.path)}
                                    className="w-full flex items-center gap-3 px-3 min-h-11 rounded-xl text-left text-sm font-semibold text-fg hover:bg-zinc-50 dark:hover:bg-white/5"
                                >
                                    <pg.icon className="w-4 h-4 shrink-0 text-accent" aria-hidden />
                                    <span className="flex-1 min-w-0 truncate">{pg.label}</span>
                                    <CornerDownLeft className="w-3.5 h-3.5 shrink-0 text-fg-subtle" aria-hidden />
                                </button>
                            ))}
                        </div>
                    )}
                    {filteredResults.length > 0 ? (
                        <div id="palette-list" role="listbox" aria-label="Search results" className="space-y-0.5">
                            {filteredResults.map((stock, i) => {
                                const sel = i === selectedIndex;
                                return (
                                    <button
                                        key={stock.symbol}
                                        id={`palette-opt-${i}`}
                                        role="option"
                                        aria-selected={sel}
                                        tabIndex={-1}
                                        onClick={() => handleSelect(stock.symbol)}
                                        onMouseMove={() => sel || setSelectedIndex(i)}
                                        className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 min-h-14 rounded-xl transition-colors text-left ${
                                            sel ? "bg-accent/10 ring-1 ring-accent/30" : "hover:bg-zinc-50 dark:hover:bg-white/5"
                                        }`}
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="w-9 h-9 rounded-lg flex items-center justify-center text-sm font-bold shrink-0 bg-zinc-100 dark:bg-white/5 text-accent" aria-hidden>
                                                {stock.symbol[0]}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-sm font-semibold truncate text-fg">
                                                    {stock.symbol}
                                                </p>
                                                <p className="text-xs truncate text-fg-muted">
                                                    {cleanPsxName(stock.name)}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex flex-col items-end shrink-0">
                                            <p className="num text-sm font-semibold text-fg">
                                                <span className="text-fg-muted font-normal">Rs </span>{(stock.currentPrice ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                            </p>
                                            <ChangeBadge value={Number(stock.changePercent) || 0} className="text-xs" />
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    ) : query.trim() !== "" && pageMatches.length === 0 ? (
                        <div className="p-10 text-center" role="status">
                            <p className="page-subtitle">
                                {loadState === "loading" ? "Loading stocks…"
                                    : loadState === "failed" ? "Couldn't load the stock list. Check your connection and try again."
                                        : <>Nothing matches &ldquo;{query}&rdquo;. Try a ticker like HUBC or a company name.</>}
                            </p>
                        </div>
                    ) : query.trim() !== "" ? null : (
                        <div className="p-2">
                            <p className="eyebrow px-1 mb-2">Jump to</p>
                            <div className="grid grid-cols-2 gap-2 sm:gap-3">
                                {PAGES.filter(pg => QUICK.includes(pg.path)).map(quick => (
                                    <button
                                        key={quick.path}
                                        type="button"
                                        onClick={() => go(quick.path)}
                                        className="card-inset p-4 sm:p-5 min-h-14 hover:border-accent/50 transition-colors text-left flex items-center gap-3"
                                    >
                                        <quick.icon className="w-5 h-5 shrink-0 text-accent" strokeWidth={2} aria-hidden />
                                        <span className="text-sm font-semibold text-fg">{quick.label}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                <div className="hidden sm:flex px-6 py-3 bg-app-light dark:bg-app-dark/40 border-t border-zinc-100 dark:border-white/5 items-center gap-4">
                    <div className="flex items-center gap-2">
                        <kbd className="px-2 py-0.5 bg-zinc-200 dark:bg-white/10 rounded text-[11px] font-semibold text-fg-muted">Enter</kbd>
                        <span className="eyebrow">Select</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <kbd className="px-2 py-0.5 bg-zinc-200 dark:bg-white/10 rounded text-[11px] font-semibold text-fg-muted">↑↓</kbd>
                        <span className="eyebrow">Navigate</span>
                    </div>
                </div>
            </div>
        </div>
    );
}
