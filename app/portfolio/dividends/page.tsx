"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BellRing, CalendarClock, Info } from "lucide-react";
import PageHeader from "../../components/PageHeader";
import CorporateActionsCard from "../../components/CorporateActionsCard";
import { computeHoldings, fetchTxns, type Txn } from "../../lib/portfolio";
import { assetBadgeStyle } from "../../lib/chartTheme";

export default function DividendsPage() {
    const [txns, setTxns] = useState<Txn[]>([]);
    const [loaded, setLoaded] = useState(false);

    useEffect(() => {
        let alive = true;
        const load = () => fetchTxns().then(t => { if (alive) { setTxns(t); setLoaded(true); } });
        load();
        window.addEventListener("portfolio", load);
        return () => { alive = false; window.removeEventListener("portfolio", load); };
    }, []);

    const heldSymbols = useMemo(() => computeHoldings(txns).holdings.filter(h => h.assetType === "PSX").map(h => h.symbol), [txns]);

    return (
        <div className="min-h-screen text-fg">
            <PageHeader
                title="Dividends"
                icon={<CalendarClock />}
                subtitle="Book closures and expected payouts"
            />
            <main className="page-shell mx-auto p-4 sm:p-8">
                {/* Announcements are the main column; the side column explains the
                    alerts and lists the PSX stocks they're matched against. */}
                <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_20rem] gap-4 sm:gap-6 items-start">
                    <CorporateActionsCard txns={txns} heldSymbols={heldSymbols} />

                    <aside className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-4 sm:gap-6" aria-label="About dividend tracking">
                        <section className="card p-4 sm:p-5">
                            <h2 className="text-sm font-semibold text-fg flex items-center gap-2">
                                <BellRing className="w-4 h-4 text-accent" aria-hidden /> Cut-off reminders
                            </h2>
                            <p className="text-sm text-fg-muted mt-2 leading-relaxed">
                                You&apos;ll get a notification when the last day to own a stock you hold is within 3 days, so you don&apos;t sell before you&apos;re entitled.
                            </p>
                            <p className="text-sm text-fg-muted mt-2 leading-relaxed">
                                <span className="font-semibold text-fg-2">Book closure</span> is when the company freezes its list of shareholders. You must own the shares before the <span className="font-semibold text-fg-2">ex-date</span> to get the payout.
                            </p>
                            <p className="text-xs text-fg-muted mt-3 flex items-start gap-1.5">
                                <Info className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden />
                                Announcements are entered by hand from the company&apos;s PSX notice.
                            </p>
                        </section>

                        <section className="card p-4 sm:p-5">
                            <div className="flex items-baseline justify-between gap-2">
                                <h2 className="text-sm font-semibold text-fg">PSX stocks you hold</h2>
                                {loaded && <span className="num text-xs text-fg-muted">{heldSymbols.length}</span>}
                            </div>
                            {!loaded ? (
                                <div className="mt-3 flex flex-wrap gap-1.5" aria-busy="true">
                                    {[0, 1, 2, 3].map(i => <span key={i} className="h-6 w-14 rounded-md bg-zinc-100 dark:bg-white/5 animate-pulse" />)}
                                </div>
                            ) : heldSymbols.length === 0 ? (
                                <p className="text-sm text-fg-muted mt-2">
                                    None yet. <Link href="/portfolio" className="text-accent font-semibold hover:underline underline-offset-2">Add a trade</Link> to match announcements against your shares.
                                </p>
                            ) : (
                                <ul className="mt-3 flex flex-wrap gap-1.5">
                                    {heldSymbols.map(s => (
                                        <li key={s}>
                                            <Link href={`/stocks/${encodeURIComponent(s)}`} className="inline-flex items-center min-h-11 sm:min-h-8 px-3 sm:px-2 rounded-lg sm:rounded-md text-xs font-semibold hover:opacity-80" style={assetBadgeStyle("PSX")}>
                                                {s}
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    </aside>
                </div>
            </main>
        </div>
    );
}
