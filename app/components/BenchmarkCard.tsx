"use client";

import { useEffect, useMemo, useState } from "react";
import { Scale } from "lucide-react";
import { tradeTotal, type Txn } from "../lib/portfolio";
import SectionHeader from "./SectionHeader";
import ChangeBadge from "./ChangeBadge";

interface Props {
    txns: Txn[];
    /** Current market value of open PSX holdings, in PKR. null if any has no live price. */
    psxValueNow: number | null;
}

interface Close { date: string; close: number }

/** Absolute rupee amount; ChangeBadge puts the sign in front. */
const pkr = (n: number) => `Rs ${Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

// "Me vs KSE100": replays your PSX cash flows into the index. Every BUY puts the
// same rupees into KSE100 on that day, every SELL takes the same rupees out, and
// we compare what that would be worth today with what you actually hold.
export default function BenchmarkCard({ txns, psxValueNow }: Props) {
    const [closes, setCloses] = useState<Close[] | null>(null);
    const [failed, setFailed] = useState(false);

    // Only PKR-denominated PSX trades are comparable to a PKR index.
    const trades = useMemo(
        () => txns.filter(t => t.assetType === "PSX" && t.currency === "PKR").sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
        [txns],
    );

    useEffect(() => {
        if (trades.length === 0) return;
        let cancelled = false;
        fetch("/api/psx-history?symbol=KSE100&timeframe=1M")
            .then(r => r.json())
            .then(json => {
                if (cancelled) return;
                const rows: Close[] = Array.isArray(json?.data)
                    ? json.data.filter((d: { time: unknown; close: unknown }) => typeof d.time === "string" && Number(d.close) > 0).map((d: { time: string; close: number }) => ({ date: d.time, close: Number(d.close) }))
                    : [];
                if (rows.length) setCloses(rows);
                else setFailed(true);
            })
            .catch(() => { if (!cancelled) setFailed(true); });
        return () => { cancelled = true; };
    }, [trades.length]);

    const result = useMemo(() => {
        if (!closes || trades.length === 0 || psxValueNow == null) return null;
        const last = closes[closes.length - 1].close;
        // Index level on or before a date (markets are closed on weekends/holidays).
        const levelOn = (date: string) => {
            let lo = 0, hi = closes.length - 1, ans = -1;
            while (lo <= hi) {
                const mid = (lo + hi) >> 1;
                if (closes[mid].date <= date) { ans = mid; lo = mid + 1; } else hi = mid - 1;
            }
            return ans >= 0 ? closes[ans].close : null;
        };

        let bought = 0, sold = 0, units = 0, skipped = 0;
        for (const t of trades) {
            const amt = tradeTotal(t);
            const lvl = levelOn(t.date);
            if (lvl == null) { skipped++; continue; } // trade predates the index history we have
            if (t.type === "BUY") { bought += amt; units += amt / lvl; }
            else { sold += amt; units -= amt / lvl; }
        }
        if (bought <= 0) return null;

        const benchNow = units * last;
        const mineGain = psxValueNow + sold - bought;
        const benchGain = benchNow + sold - bought;
        return {
            bought, mineGain, benchGain, skipped,
            minePct: (mineGain / bought) * 100,
            benchPct: (benchGain / bought) * 100,
        };
    }, [closes, trades, psxValueNow]);

    if (trades.length === 0) return null;

    const alpha = result ? result.minePct - result.benchPct : 0;

    return (
        <section aria-label="Portfolio versus KSE100" className="card p-4 sm:p-6">
            <SectionHeader
                title="You vs KSE100"
                icon={<Scale />}
                subtitle="Your PSX trades, replayed into the index on the same days"
            />

            {failed && <p role="status" className="text-sm text-amber-700 dark:text-amber-400">Couldn&apos;t load KSE100 history right now.</p>}
            {!failed && !result && psxValueNow == null && closes && (
                <p className="text-sm text-fg-muted">Waiting for live prices on all your PSX holdings…</p>
            )}
            {!failed && !closes && <p className="text-sm text-fg-muted">Loading KSE100 history…</p>}

            {result && (
                <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
                        <Stat label="You" pct={result.minePct} amount={result.mineGain} />
                        <Stat label="KSE100" pct={result.benchPct} amount={result.benchGain} />
                        <div className="card-inset p-3 min-w-0 col-span-2 sm:col-span-1">
                            <p className="eyebrow mb-1">{alpha >= 0 ? "Ahead by" : "Behind by"}</p>
                            <p className={`num text-lg sm:text-xl font-bold ${Math.abs(alpha) < 0.05 ? "text-flat" : alpha > 0 ? "text-up" : "text-down"}`}>{Math.abs(alpha).toFixed(1)} pts</p>
                            <p className="num text-xs text-fg-muted truncate mt-0.5">on {pkr(result.bought)} invested</p>
                        </div>
                    </div>
                    <CompareBars mine={result.minePct} bench={result.benchPct} />
                    <p className="text-xs text-fg-muted mt-4">
                        Includes brokerage and realised profits. Ignores dividends and tax on both sides.
                        {result.skipped > 0 && ` ${result.skipped} older trade${result.skipped === 1 ? "" : "s"} predate the available index history and are left out of the index side only.`}
                    </p>
                </>
            )}
        </section>
    );
}

function Stat({ label, pct, amount }: { label: string; pct: number; amount: number }) {
    return (
        <div className="card-inset p-3 min-w-0">
            <p className="eyebrow mb-1">{label}</p>
            <ChangeBadge value={pct} decimals={1} className="text-lg sm:text-xl" />
            <div className="mt-0.5 text-xs truncate">
                <ChangeBadge value={amount} decimals={0} format={pkr} showArrow={false} />
            </div>
        </div>
    );
}

/** Two return bars on one shared zero line, so "ahead / behind" reads at a glance. */
function CompareBars({ mine, bench }: { mine: number; bench: number }) {
    const max = Math.max(0.1, Math.abs(mine), Math.abs(bench));
    const hasNeg = mine < 0 || bench < 0;
    const hasPos = mine > 0 || bench > 0;
    // Zero sits at the left when everything is a gain, at the right when everything is a loss.
    const zero = hasNeg && hasPos ? 50 : hasNeg ? 100 : 0;
    const span = hasNeg && hasPos ? 50 : 100;
    const bar = (label: string, v: number, strong: boolean) => {
        const w = (Math.abs(v) / max) * span;
        return (
            <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-3">
                <span className={`text-xs ${strong ? "font-semibold text-fg" : "text-fg-muted"}`}>{label}</span>
                <div className="relative h-2.5 rounded-full bg-zinc-100 dark:bg-white/5">
                    {hasNeg && hasPos && <span className="absolute -inset-y-0.5 left-1/2 w-px bg-zinc-300 dark:bg-white/20" />}
                    <span
                        className={`absolute inset-y-0 rounded-full ${v >= 0 ? "bg-up" : "bg-down"} ${strong ? "" : "opacity-45"}`}
                        style={v >= 0 ? { left: `${zero}%`, width: `${w}%` } : { right: `${100 - zero}%`, width: `${w}%` }}
                    />
                </div>
            </div>
        );
    };
    return (
        <div className="mt-4 space-y-2" aria-hidden>
            {bar("You", mine, true)}
            {bar("KSE100", bench, false)}
        </div>
    );
}
