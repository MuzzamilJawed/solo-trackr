import { useState, useEffect, useCallback, useRef } from "react";
import { Target, Volume2, StickyNote, Plus, X, Check, Loader2, MoreHorizontal, ListPlus, Trash2 } from "lucide-react";
import { computeSignals, dayRangePosition, type SignalTone } from "../lib/stockSignals";
import { getTarget, setTarget, getNote, setNote, type StockNote } from "../lib/stockPrefs";
import { useToast } from "../context/ToastContext";
import FitText from "./FitText";
import ChangeBadge from "./ChangeBadge";

/** Signal chip colours on the design tokens (gain/loss = up/down, never raw green/red). */
const signalTone = (tone: SignalTone): string => {
    switch (tone) {
        case "green": return "bg-up/10 text-up border-up/20";
        case "red": return "bg-down/10 text-down border-down/20";
        case "blue": return "bg-accent/10 text-accent border-accent/20";
        case "amber": return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20";
        default: return "bg-flat/10 text-flat border-flat/20";
    }
};

const fmt2 = (v: number) => v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface StockCardProps {
    symbol: string;
    name: string;
    currentPrice: number;
    change: number;
    changePercent: number;
    open: number;
    high: number;
    low: number;
    volume: string;
    /** Last Day Closing Price — the basis for today's change and the open gap. */
    ldcp?: number | null;
    /** PSX sector, e.g. "CEMENT". Rendered as a badge when supplied. */
    sector?: string;
    targetPrice?: number;
    exchange?: string; // new prop to show exchange label (defaults to PSX)
    currencySymbol?: string;
    onClick?: () => void;
    watchlists?: any[];
    activeWatchlistId?: string | null;
    onAddToWatchlist?: (watchlistId: string, symbol: string) => void;
    onRemoveFromWatchlist?: (watchlistId: string, symbol: string) => void;
    onWatchlistCreated?: (watchlist: any) => void;
    /** Shows a trash icon in the card header (e.g. remove from the open watchlist). */
    onRemove?: () => void;
    // Daily-analysis extras
    isNew?: boolean; // "new since yesterday" leader
    selectable?: boolean; // compare mode
    selected?: boolean;
    onToggleSelect?: (symbol: string) => void;
    /**
     * Long browse lists (the PSX explorer) opt into a phone-only compact row:
     * symbol, name, price, change. The full card still renders from `sm` up, and
     * screens that show a single stock leave this off so their per-symbol actions
     * (target, watchlist, listen) stay one tap away.
     */
    compact?: boolean;
}

export default function StockCard({
    symbol,
    name,
    currentPrice,
    change,
    changePercent,
    open,
    high,
    low,
    volume,
    ldcp = null,
    sector,
    targetPrice,
    exchange = 'PSX',
    currencySymbol = 'Rs ',
    onClick,
    watchlists = [],
    onAddToWatchlist,
    onRemoveFromWatchlist,
    onWatchlistCreated,
    isNew = false,
    selectable = false,
    selected = false,
    onToggleSelect,
    onRemove,
    compact = false,
}: StockCardProps) {
    const { success, error } = useToast();
    const [showWatchlistMenu, setShowWatchlistMenu] = useState(false);
    const [showMeta, setShowMeta] = useState(false);
    const [newWLName, setNewWLName] = useState("");
    const [isCreating, setIsCreating] = useState(false);
    const [ttsLoading, setTtsLoading] = useState(false);
    const [showMore, setShowMore] = useState(false);
    const moreBtnRef = useRef<HTMLButtonElement>(null);

    // Per-symbol prefs (localStorage) — target + note/tag
    const [target, setTargetState] = useState<number | null>(null);
    const [note, setNoteState] = useState<StockNote | null>(null);
    const [targetInput, setTargetInput] = useState("");
    const [noteText, setNoteText] = useState("");
    const [tagText, setTagText] = useState("");

    const isPSX = (exchange || 'PSX').toUpperCase() === 'PSX';

    const loadPrefs = useCallback(() => {
        const t = getTarget(symbol);
        const n = getNote(symbol);
        setTargetState(t);
        setNoteState(n);
        setTargetInput(t != null ? String(t) : "");
        setNoteText(n?.text || "");
        setTagText(n?.tag || "");
    }, [symbol]);

    useEffect(() => {
        loadPrefs();
        const handler = () => loadPrefs();
        window.addEventListener("stockprefs", handler);
        return () => window.removeEventListener("stockprefs", handler);
    }, [loadPrefs]);

    const effectiveTarget = target ?? (targetPrice ?? null);
    const signals = isPSX ? computeSignals({ changePercent, currentPrice, open, high, low }, effectiveTarget) : [];
    const rangePos = dayRangePosition(low, high, currentPrice);
    // Whether the feed sent a session at all. PSX does; the NASDAQ feed sends no
    // OHLC, so those cards skip the range block entirely — consistently.
    const hasSession = (low ?? 0) > 0 && (high ?? 0) > 0 && high >= low;

    // ── Extra detail derived from the feed ──────────────────────────────────
    // All plain arithmetic on values we already have — nothing inferred.
    const volumeNum = parseFloat(String(volume).replace(/,/g, "")) || 0;
    // Turnover (value traded) — volume alone hides how much money actually moved.
    const turnover = volumeNum > 0 && currentPrice > 0 ? volumeNum * currentPrice : null;
    // Opening gap against the previous close: did it gap up or down at the bell?
    const gap = ldcp != null && ldcp > 0 && open > 0 ? open - ldcp : null;
    const gapPct = gap != null && ldcp ? (gap / ldcp) * 100 : null;
    // How far it has travelled today, as a share of the previous close.
    const rangePct = ldcp != null && ldcp > 0 && high > 0 && low > 0 ? ((high - low) / ldcp) * 100 : null;
    // Move since the open — separates the gap from the actual session trend.
    const sinceOpen = open > 0 && currentPrice > 0 ? currentPrice - open : null;

    // One decimal keeps turnover inside a half-width cell ("Rs.101.5M" not
    // "Rs.101.45M", which clipped on 4-up card grids).
    const compactNum = (v: number) =>
        new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(v);
    // PSX and NASDAQ both quote to 2 decimals — keep the derived figures consistent.
    const dp = (v: number) => v.toFixed(2);

    // Only the figures this feed actually supplies. PSX sends previous close and
    // intraday OHLC; the NASDAQ feed sends neither, so its cards would otherwise
    // render a row of dashes where PSX shows real numbers.
    // const sessionDetail: { label: string; value: string; sub?: string | null; tone: string; title: string }[] = [
    //     ldcp != null && {
    //         label: "Prev",
    //         value: `${currencySymbol}${dp(ldcp)}`,
    //         tone: "text-fg-2",
    //         title: "Last Day Closing Price — today's change is measured from this",
    //     },
    //     gap != null && {
    //         label: "Gap",
    //         value: `${gap >= 0 ? "+" : "-"}${currencySymbol}${dp(Math.abs(gap))}`,
    //         sub: gapPct != null ? `${gapPct >= 0 ? "+" : ""}${gapPct.toFixed(2)}%` : null,
    //         tone: gap >= 0 ? "text-green-500" : "text-red-500",
    //         title: "How it opened against the previous close",
    //     },
    //     sinceOpen != null && {
    //         label: "Vs Open",
    //         value: `${sinceOpen >= 0 ? "+" : "-"}${currencySymbol}${dp(Math.abs(sinceOpen))}`,
    //         tone: sinceOpen >= 0 ? "text-green-500" : "text-red-500",
    //         title: "Move during the session, excluding the opening gap",
    //     },
    //     turnover != null && {
    //         label: "Traded",
    //         value: `${currencySymbol}${compactNum(turnover)}`,
    //         sub: rangePct != null ? `Range ${rangePct.toFixed(1)}%` : null,
    //         tone: "text-fg-2",
    //         title: "Approximate value traded today (volume × last price)",
    //     },
    // ].filter(Boolean) as { label: string; value: string; sub?: string | null; tone: string; title: string }[];

    const saveMeta = (e: React.MouseEvent | React.KeyboardEvent) => {
        e.stopPropagation();
        const parsed = parseFloat(targetInput.replace(/,/g, ""));
        setTarget(symbol, Number.isFinite(parsed) && parsed > 0 ? parsed : null);
        setNote(symbol, { text: noteText, tag: tagText }, Date.now());
        loadPrefs();
        setShowMeta(false);
        success(`Target & note saved for ${symbol.toUpperCase()}`);
    };

    const handleCreateLocal = async (e: React.MouseEvent | React.KeyboardEvent) => {
        e.stopPropagation();
        if (!newWLName.trim()) return;
        setIsCreating(true);
        try {
            const res = await fetch('/api/watchlists', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: newWLName, symbols: [symbol.toUpperCase()] })
            });
            const json = await res.json();
            if (json.success) {
                onWatchlistCreated?.(json.data);
                success(`Watchlist "${newWLName.trim()}" created with ${symbol.toUpperCase()}`);
                setNewWLName("");
                setShowWatchlistMenu(false);
            } else {
                error(json.error || "Couldn't create watchlist");
            }
        } catch (err) {
            console.error(err);
            error("Network error — couldn't create watchlist");
        } finally {
            setIsCreating(false);
        }
    };

    // Display prefix: muted "Rs" (the feed default "Rs." loses its dot) or
    // whatever symbol the caller passes ("$" on NASDAQ).
    const cur = currencySymbol.replace(/\.$/, "");
    const absMove = Number.isFinite(change) ? `${change > 0 ? "+" : change < 0 ? "−" : ""}${Math.abs(change).toFixed(2)}` : "—";

    const playTts = async () => {
        if (ttsLoading) return;
        setTtsLoading(true);
        try {
            const text = `${symbol} ${name} is trading at ${currentPrice} ${currencySymbol === '$' ? 'dollars' : 'rupees'}. Change ${change} (${changePercent} percent).`;
            const res = await fetch('/api/tts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text })
            });
            if (!res.ok) {
                let errMsg = `TTS request failed (${res.status})`;
                try {
                    const j = await res.json();
                    errMsg = j?.detail || j?.error || errMsg;
                } catch {
                    // ignore
                }
                // Surface the error to the user
                error(`Audio unavailable: ${errMsg}`);
                throw new Error(errMsg);
            }
            const ab = await res.arrayBuffer();
            const blob = new Blob([ab], { type: res.headers.get('content-type') || 'audio/mpeg' });
            const url = URL.createObjectURL(blob);
            const audio = new Audio(url);
            audio.play();
            audio.onended = () => { URL.revokeObjectURL(url); };
        } catch (err) {
            console.error('TTS play error', err);
        } finally {
            setTtsLoading(false);
        }
    };

    // Close any open popover on Escape and return focus to the "More" button.
    useEffect(() => {
        if (!showMore && !showMeta && !showWatchlistMenu) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            setShowMore(false); setShowMeta(false); setShowWatchlistMenu(false);
            moreBtnRef.current?.focus();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [showMore, showMeta, showWatchlistMenu]);

    const compareToggle = (cls: string) => selectable && (
        <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onToggleSelect?.(symbol); }}
            className={`shrink-0 w-11 h-11 flex items-center justify-center ${cls}`}
            aria-pressed={selected}
            aria-label={selected ? `Remove ${symbol} from compare` : `Add ${symbol} to compare`}
            title={selected ? 'Remove from compare' : 'Add to compare'}
        >
            <span className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${selected ? 'bg-accent text-white' : 'bg-white dark:bg-zinc-800 text-fg-muted border border-zinc-200 dark:border-zinc-700'}`}>
                {selected ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : <Plus className="w-3.5 h-3.5" strokeWidth={3} />}
            </span>
        </button>
    );

    const rangeBar = (thick: boolean) => (
        <div className={`relative ${thick ? 'h-1.5' : 'h-1'} rounded-full ${rangePos != null ? 'bg-gradient-to-r from-down/30 via-zinc-300 dark:via-zinc-700 to-up/30' : 'bg-zinc-200 dark:bg-zinc-800'}`}>
            <div
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 ${thick ? 'w-2.5 h-2.5' : 'w-2 h-2'} rounded-full border-2 border-white dark:border-zinc-900 shadow ${rangePos != null ? 'bg-accent' : 'bg-zinc-400 dark:bg-zinc-600'}`}
                style={{ left: `${rangePos ?? 50}%` }}
                title={rangePos != null
                    ? `${rangePos.toFixed(0)}% of today's range`
                    : "No range today — it traded at a single price"}
            />
        </div>
    );

    // Phone list row: what a stock *is* and what it did today. Everything else
    // (target, watchlist, listen) lives on the full card / detail screen.
    const compactRow = compact ? (
        <div
            onClick={onClick}
            className={`card sm:hidden flex flex-col gap-2 px-3 py-2.5 cursor-pointer active:bg-zinc-50 dark:active:bg-zinc-800/60 transition-colors ${selected ? 'border-accent ring-2 ring-accent/30' : ''}`}
        >
            <div className="flex items-center gap-3 min-h-[44px]">
                {compareToggle("-m-2")}
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                        <h4 className="text-[15px] font-bold text-fg shrink-0">{symbol}</h4>
                        {isNew && (
                            <span className="text-[11px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-400 px-1.5 rounded shrink-0">New</span>
                        )}
                    </div>
                    <p className="text-xs text-fg-muted line-clamp-1" title={name}>{name}</p>
                    {sector && <p className="eyebrow truncate mt-0.5" title={`Sector · ${sector}`}>{sector}</p>}
                </div>
                <div className="shrink-0 text-right max-w-[45%] flex flex-col items-end gap-1">
                    <FitText className="num text-[15px] font-semibold text-fg leading-none">
                        <span className={`text-xs font-normal text-fg-muted ${cur.length > 1 ? "mr-1" : ""}`}>{cur}</span>
                        {currentPrice != null ? fmt2(currentPrice) : "—"}
                    </FitText>
                    <ChangeBadge value={changePercent} variant="pill" />
                </div>
            </div>

            {/* Session detail: range, liquidity and gap without opening the stock. */}
            <div className="pt-2 border-t border-zinc-100 dark:border-white/5 grid grid-cols-5 gap-2">
                {[
                    { label: "Low", value: low > 0 ? dp(low) : "—", tone: "" },
                    { label: "Open", value: open > 0 ? dp(open) : "—", tone: "" },
                    { label: "High", value: high > 0 ? dp(high) : "—", tone: "" },
                    { label: "Vol", value: volumeNum > 0 ? compactNum(volumeNum) : "—", tone: "" },
                    {
                        label: "Gap",
                        value: gapPct != null ? `${Math.abs(gapPct) < 0.05 ? "" : gapPct > 0 ? "+" : "−"}${Math.abs(gapPct).toFixed(1)}%` : "—",
                        tone: gapPct == null ? "" : Math.abs(gapPct) < 0.05 ? "text-flat" : gapPct > 0 ? "text-up" : "text-down",
                    },
                ].map(d => (
                    <div key={d.label} className="min-w-0">
                        <p className="eyebrow leading-none truncate">{d.label}</p>
                        <FitText className={`num text-[11px] font-semibold leading-tight mt-0.5 text-fg-2 ${d.tone}`}>{d.value}</FitText>
                    </div>
                ))}
            </div>

            {rangePos != null && rangeBar(false)}
        </div>
    ) : null;

    const menuItem = "w-full min-h-[44px] px-3 flex items-center gap-2.5 text-sm text-left text-fg-2 hover:bg-zinc-100 dark:hover:bg-white/5 rounded-lg";

    return (
        <>
            {compactRow}
            <div
                onClick={onClick}
                className={`card relative ${compact ? 'hidden sm:flex' : 'flex'} hover:shadow-md transition-all p-3 sm:p-4 flex-col h-full cursor-pointer group/card ${selected ? 'border-accent ring-2 ring-accent/30' : ''}`}
            >
                {/* Compare selection checkbox */}
                {selectable && <div className="absolute -top-1 -left-1 z-20">{compareToggle("")}</div>}

                {/* One row, never two: the identity block truncates rather than
                    pushing the actions onto their own line. */}
                <div className="flex flex-nowrap justify-between items-start gap-x-2 mb-2 sm:mb-3">
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 mb-0.5 min-w-0">
                            <h4 className="text-base sm:text-lg font-bold text-fg shrink-0">
                                {symbol}
                            </h4>
                            {isNew && (
                                <span className="text-[11px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-400 px-1.5 rounded shrink-0" title="New leader vs previous session">New</span>
                            )}
                        </div>
                        {/* Fixed-height slots so cards in a row line up whether or not
                            the name wraps or a sector is present. */}
                        <p className="text-xs text-fg-muted line-clamp-1 leading-tight min-h-[1.25em]" title={name}>
                            {name}
                        </p>
                        <div className="mt-1 min-h-[1.25rem] w-full">
                            {sector && (
                                <span className="inline-block max-w-full truncate align-top lowercase first-letter:uppercase text-xs font-medium text-fg-muted bg-zinc-100 dark:bg-white/5 px-1.5 py-0.5 rounded" title={`Sector · ${sector}`}>
                                    {sector}
                                </span>
                            )}
                        </div>
                    </div>
                    <div className="flex flex-col items-end relative shrink-0">
                        {/* One ≥44px overflow button instead of three 28px icons. */}
                        <div className="flex items-center -mt-1.5 -mr-1.5">
                        {onRemove && (
                            <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); onRemove(); }}
                                className="w-11 h-11 rounded-full flex items-center justify-center text-fg-subtle hover:text-down hover:bg-down/10 transition-colors"
                                aria-label={`Remove ${symbol} from this watchlist`}
                                title="Remove from watchlist"
                            >
                                <Trash2 className="w-[18px] h-[18px]" aria-hidden />
                            </button>
                        )}
                        <button
                            ref={moreBtnRef}
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setShowMore(v => !v); setShowMeta(false); setShowWatchlistMenu(false); }}
                            className={`relative w-11 h-11 rounded-full flex items-center justify-center transition-colors ${showMore || showMeta || showWatchlistMenu ? 'bg-accent/10 text-accent' : 'text-fg-muted hover:bg-zinc-100 dark:hover:bg-white/5'}`}
                            aria-haspopup="menu"
                            aria-expanded={showMore}
                            aria-label={`More actions for ${symbol}`}
                            title="More actions"
                        >
                            {ttsLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <MoreHorizontal className="w-5 h-5" />}
                            {(target != null || note) && !showMore && (
                                <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-accent" aria-hidden />
                            )}
                        </button>
                        </div>

                        {/* Change: one pill + the absolute move in quiet mono. */}
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                            <ChangeBadge value={changePercent} variant="pill" />
                            <span className="num text-xs text-flat">{absMove}</span>
                        </div>

                        {showMore && (
                            <div
                                role="menu"
                                aria-label={`Actions for ${symbol}`}
                                className="card-float absolute right-0 top-10 w-[min(14rem,85vw)] z-50 p-1.5 animate-in fade-in slide-in-from-top-2"
                                onClick={(e) => e.stopPropagation()}
                            >
                                <button type="button" role="menuitem" autoFocus className={menuItem} onClick={() => { setShowMore(false); setShowMeta(true); }}>
                                    <Target className="w-4 h-4 text-accent" /> {target != null || note ? "Edit target & note" : "Set target & note"}
                                </button>
                                {/* Only offered when the parent can actually save it. */}
                                {onAddToWatchlist && (
                                    <button type="button" role="menuitem" className={menuItem} onClick={() => { setShowMore(false); setShowWatchlistMenu(true); }}>
                                        <ListPlus className="w-4 h-4 text-accent" /> Add to watchlist
                                    </button>
                                )}
                                <button type="button" role="menuitem" className={menuItem} disabled={ttsLoading} onClick={() => { setShowMore(false); playTts(); }}>
                                    <Volume2 className="w-4 h-4 text-accent" /> Listen
                                </button>
                            </div>
                        )}

                        {/* Target / note editor */}
                        {showMeta && (
                            <div
                                className="card-float absolute right-0 top-10 w-[min(15rem,85vw)] z-50 p-3 space-y-2 animate-in fade-in slide-in-from-top-2"
                                onClick={(e) => e.stopPropagation()}
                                role="dialog"
                                aria-label={`Target and note for ${symbol}`}
                            >
                                <label className="block">
                                    <span className="eyebrow">Target price ({cur})</span>
                                    <input
                                        type="number"
                                        inputMode="decimal"
                                        placeholder="e.g. 150"
                                        value={targetInput}
                                        onChange={(e) => setTargetInput(e.target.value)}
                                        onClick={(e) => e.stopPropagation()}
                                        className="field num mt-1"
                                        autoFocus
                                    />
                                </label>
                                <label className="block">
                                    <span className="eyebrow">Tag</span>
                                    <input
                                        type="text"
                                        placeholder="e.g. Breakout, Earnings"
                                        value={tagText}
                                        maxLength={20}
                                        onChange={(e) => setTagText(e.target.value)}
                                        onClick={(e) => e.stopPropagation()}
                                        className="field mt-1"
                                    />
                                </label>
                                <label className="block">
                                    <span className="eyebrow">Note</span>
                                    <textarea
                                        placeholder="Your thesis / reminder…"
                                        value={noteText}
                                        rows={2}
                                        onChange={(e) => setNoteText(e.target.value)}
                                        onClick={(e) => e.stopPropagation()}
                                        className="field mt-1 py-2 resize-none"
                                    />
                                </label>
                                <div className="flex gap-2 pt-1">
                                    <button type="button" onClick={saveMeta} className="btn btn-primary btn-sm flex-1 min-h-[44px]">Save</button>
                                    <button type="button" onClick={(e) => { e.stopPropagation(); setShowMeta(false); }} aria-label="Close stock notes" className="btn btn-ghost btn-sm w-11 min-h-[44px] px-0"><X className="w-4 h-4" /></button>
                                </div>
                            </div>
                        )}

                        {showWatchlistMenu && (
                            <div
                                className="card-float absolute right-0 top-10 w-[min(14rem,85vw)] z-50 p-1.5 animate-in fade-in slide-in-from-top-2"
                                onClick={(e) => e.stopPropagation()}
                                role="dialog"
                                aria-label={`Watchlists for ${symbol}`}
                            >
                                <div className="flex items-center justify-between pl-2">
                                    <p className="eyebrow">Watchlists</p>
                                    <button type="button" onClick={(e) => { e.stopPropagation(); setShowWatchlistMenu(false); }} aria-label="Close watchlists" className="w-11 h-11 flex items-center justify-center text-fg-muted hover:text-zinc-800 dark:hover:text-white"><X className="w-4 h-4" /></button>
                                </div>
                                {watchlists.length > 0 ? watchlists.map(wl => {
                                    const isInList = wl.symbols?.includes(symbol.toUpperCase());
                                    return (
                                        <button
                                            type="button"
                                            key={wl._id}
                                            aria-pressed={!!isInList}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                if (isInList) {
                                                    onRemoveFromWatchlist?.(wl._id, symbol);
                                                } else {
                                                    onAddToWatchlist?.(wl._id, symbol);
                                                }
                                                setShowWatchlistMenu(false);
                                            }}
                                            className={`${menuItem} justify-between`}
                                        >
                                            <span className={`truncate ${isInList ? "text-accent font-semibold" : ""}`}>{wl.name}</span>
                                            {isInList ? <Check className="w-4 h-4 text-accent shrink-0" strokeWidth={2.5} /> : <Plus className="w-4 h-4 text-zinc-400 shrink-0" />}
                                        </button>
                                    );
                                }) : (
                                    <div className="px-2 pb-2 space-y-2">
                                        <p className="text-xs text-fg-muted leading-snug">No watchlists yet. Create one for <b>{symbol}</b>:</p>
                                        <div className="flex gap-1.5">
                                            <input
                                                type="text"
                                                placeholder="List name"
                                                aria-label="New watchlist name"
                                                value={newWLName}
                                                onChange={(e) => setNewWLName(e.target.value)}
                                                onClick={(e) => e.stopPropagation()}
                                                autoFocus
                                                className="field flex-1 min-w-0"
                                                onKeyDown={(e) => e.key === 'Enter' && handleCreateLocal(e)}
                                            />
                                            <button
                                                type="button"
                                                onClick={handleCreateLocal}
                                                disabled={isCreating}
                                                className="btn btn-primary w-11 min-h-[44px] px-0"
                                                aria-label="Create watchlist"
                                            >
                                                {isCreating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                                            </button>
                                        </div>
                                    </div>
                                )}
                                {watchlists.length > 0 && (
                                    <div className="border-t border-zinc-100 dark:border-zinc-800 mt-1 pt-1">
                                        <button
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); setShowWatchlistMenu(false); window.location.href = '/stocks'; }}
                                            className="link-action w-full px-3 min-h-[44px]"
                                        >
                                            <Plus className="w-4 h-4" /> New watchlist
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* Signal badges + user tag, only when there is something to show.
                    The price block below is pinned to the card foot (mt-auto), so
                    cards in one row still line up. */}
                {(note?.tag || signals.length > 0) && (
                <div className="flex flex-wrap items-center gap-1 mb-2">
                    {note?.tag && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded border bg-accent/10 text-accent border-accent/20" title={note.text || note.tag}>
                            <StickyNote className="w-3 h-3" strokeWidth={2} /> {note.tag}
                        </span>
                    )}
                    {signals.slice(0, 2).map(sig => (
                        <span key={sig.key} title={sig.title} className={`inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded border ${signalTone(sig.tone)}`}>
                            <sig.icon className="w-3 h-3" strokeWidth={2.5} /> {sig.label}
                        </span>
                    ))}
                </div>
                )}

                {/* Price, range and volume move as one block at the card's foot. */}
                <div className="mt-auto">
                    <div className="pt-2 sm:pt-3 flex items-end justify-between gap-2 border-t border-zinc-100 dark:border-zinc-800">
                        <div className="min-w-0">
                            <p className="eyebrow mb-0.5">Price</p>
                            <FitText className="num text-lg sm:text-xl font-semibold text-fg leading-none">
                                <span className={`text-xs font-normal text-fg-muted ${cur.length > 1 ? "mr-1" : ""}`}>{cur}</span>
                                {currentPrice != null ? fmt2(currentPrice) : "—"}
                            </FitText>
                            {effectiveTarget != null && (
                                <p className="num text-[11px] text-accent mt-1 truncate inline-flex items-center gap-1" title="Your target">
                                    <Target className="w-3 h-3 shrink-0" strokeWidth={2} /> {fmt2(effectiveTarget)}
                                </p>
                            )}
                        </div>
                        <div className="text-right min-w-0">
                            <p className="eyebrow mb-0.5">Volume</p>
                            <p className="num text-xs text-fg-2 leading-none truncate">{volumeNum > 0 ? compactNum(volumeNum) : "—"}</p>
                        </div>
                    </div>

                    {/* Day range: low / open / high with the last price marked. */}
                    {hasSession && (
                        <div className="mt-2.5">
                            <div className="flex items-center justify-between num text-[11px] text-fg-muted mb-1">
                                <span>L {low?.toFixed(2)}</span>
                                <span>O {open?.toFixed(2)}</span>
                                <span>H {high?.toFixed(2)}</span>
                            </div>
                            {rangeBar(true)}
                        </div>
                    )}
                </div>
            </div>
        </>
    );
}
