"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    Users, ShieldCheck, Search, X, Star, Briefcase, Globe, Layers,
    CalendarDays, Clock, Mail, Phone, ChevronRight, Eye,
} from "lucide-react";
import PageSkeleton from "../../components/PageSkeleton";
import PageHeader from "../../components/PageHeader";
import StatStrip from "../../components/StatStrip";
import { useBackHandler } from "../../lib/backStack";
import { useToast } from "../../context/ToastContext";
import { useAuth } from "../../context/AuthContext";
import { useConfirm } from "../../context/ConfirmContext";

interface DirectoryUser {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    image: string | null;
    role: "admin" | "user";
    providers: string[];
    createdAt: string;
    lastLoginAt: string | null;
    watching: number;
    watchlists: number;
    trackedSymbols: number;
    trades: number;
}

interface WatchlistSummary {
    id: string;
    name: string;
    type: string;
    symbols: number;
    createdAt: string;
}

// Not an extension of DirectoryUser: there `watchlists` is a count, here it's
// the actual list.
interface UserDetail {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    image: string | null;
    role: "admin" | "user";
    providers: string[];
    createdAt: string;
    lastLoginAt: string | null;
    watching: number;
    stats: {
        watchlists: number;
        trackedSymbols: number;
        trades: number;
        openPositions: number;
        firstTrade: string | null;
        lastTrade: string | null;
    };
    watchlists: WatchlistSummary[];
}

type SortKey = "createdAt" | "lastLoginAt" | "name" | "trades";

const fmtDate = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";
const fmtDateTime = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Never";

const initials = (name: string) =>
    name.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?";

export default function AdminUsersPage() {
    const { success, error } = useToast();
    const { user: me } = useAuth();
    const confirm = useConfirm();

    const [users, setUsers] = useState<DirectoryUser[]>([]);
    const [summary, setSummary] = useState({ total: 0, admins: 0, withGoogle: 0 });
    const [loading, setLoading] = useState(true);
    const [query, setQuery] = useState("");
    const [sortKey, setSortKey] = useState<SortKey>("createdAt");

    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [detail, setDetail] = useState<UserDetail | null>(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [detailError, setDetailError] = useState(false);
    const [detailNonce, setDetailNonce] = useState(0);   // bump to retry
    const drawerRef = useRef<HTMLElement>(null);
    const openerRef = useRef<HTMLElement | null>(null);
    const [savingRole, setSavingRole] = useState(false);

    const load = useCallback(async () => {
        try {
            const res = await fetch("/api/admin/users", { cache: "no-store" });
            const json = await res.json();
            if (json?.success) {
                setUsers(json.data);
                setSummary(json.summary);
            } else {
                error(json?.error || "Couldn't load users");
            }
        } catch {
            error("Network error — couldn't load users");
        } finally {
            setLoading(false);
        }
    }, [error]);

    useEffect(() => { load(); }, [load]);

    // Android Back closes the detail drawer.
    useBackHandler(!!selectedId, () => setSelectedId(null));

    // Escape closes the detail drawer. Focus moves into the drawer on open
    // and back to the row that opened it on close. (The confirm dialog handles
    // its own Escape, so ignore it while one is up.)
    const drawerOpen = !!selectedId;
    useEffect(() => {
        if (!drawerOpen) return;
        openerRef.current = document.activeElement as HTMLElement | null;
        drawerRef.current?.focus({ preventScroll: true });
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !document.querySelector('[role="alertdialog"]')) setSelectedId(null);
        };
        window.addEventListener("keydown", onKey);
        return () => {
            window.removeEventListener("keydown", onKey);
            const el = openerRef.current;
            if (el && document.contains(el)) el.focus({ preventScroll: true });
        };
    }, [drawerOpen]);

    // Fetch the full record whenever a row is opened.
    useEffect(() => {
        if (!selectedId) { setDetail(null); setDetailError(false); return; }
        let active = true;
        setDetailLoading(true);
        setDetailError(false);
        (async () => {
            try {
                const res = await fetch(`/api/admin/users/${selectedId}`, { cache: "no-store" });
                const json = await res.json();
                if (!active) return;
                if (json?.success) setDetail(json.data);
                else setDetailError(true);
            } catch {
                if (active) setDetailError(true);
            } finally {
                if (active) setDetailLoading(false);
            }
        })();
        return () => { active = false; };
    }, [selectedId, detailNonce]);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        const filtered = q
            ? users.filter(u => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
            : users;
        return [...filtered].sort((a, b) => {
            if (sortKey === "name") return a.name.localeCompare(b.name);
            if (sortKey === "trades") return b.trades - a.trades;
            const av = a[sortKey] ? new Date(a[sortKey] as string).getTime() : 0;
            const bv = b[sortKey] ? new Date(b[sortKey] as string).getTime() : 0;
            return bv - av;
        });
    }, [users, query, sortKey]);

    const changeRole = async (id: string, role: "admin" | "user", name: string) => {
        const ok = await confirm(role === "admin"
            ? {
                title: `Make ${name} an administrator?`,
                message: "Administrators can see this user directory and change anyone's role. Their watchlists and portfolio stay private.",
                confirmLabel: "Make administrator",
            }
            : {
                title: `Remove ${name}'s administrator access?`,
                message: "They keep their account and data, but lose access to this directory.",
                confirmLabel: "Remove access",
                destructive: true,
            });
        if (!ok) return;
        setSavingRole(true);
        try {
            const res = await fetch(`/api/admin/users/${id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ role }),
            });
            const json = await res.json();
            if (json?.success) {
                setUsers(us => us.map(u => (u.id === id ? { ...u, role } : u)));
                setDetail(d => (d && d.id === id ? { ...d, role } : d));
                setSummary(s => ({ ...s, admins: s.admins + (role === "admin" ? 1 : -1) }));
                success(`Role updated to ${role}`);
            } else {
                error(json?.error || "Couldn't update the role");
            }
        } catch {
            error("Network error — couldn't update the role");
        } finally {
            setSavingRole(false);
        }
    };

    if (loading) return <PageSkeleton variant="table" />;

    const avatar = (u: { image: string | null; name: string }, size: string) =>
        u.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={u.image} alt="" referrerPolicy="no-referrer" className={`${size} shrink-0 rounded-xl object-cover border border-zinc-200 dark:border-zinc-700`} />
        ) : (
            <div className={`${size} shrink-0 rounded-xl bg-accent flex items-center justify-center`} aria-hidden>
                <span className="text-white font-bold text-[11px] leading-none">{initials(u.name)}</span>
            </div>
        );
    const pill = "inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap";
    const roleBadge = (role: "admin" | "user") => (
        <span className={`${pill} capitalize ${role === "admin" ? "bg-accent/10 text-accent" : "bg-zinc-500/10 text-fg-muted"}`}>
            {role === "admin" && <ShieldCheck className="w-3 h-3" strokeWidth={2.5} aria-hidden />} {role}
        </span>
    );
    const youBadge = <span className={`${pill} bg-accent/10 text-accent`}>You</span>;

    return (
        <div className="min-h-screen text-fg">
            <PageHeader title="Users" icon={<Users />} subtitle="Registered accounts, roles and activity">
                <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0 sm:max-w-sm">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle pointer-events-none" strokeWidth={2} aria-hidden />
                        <input
                            value={query}
                            onChange={e => setQuery(e.target.value)}
                            placeholder="Search users"
                            type="search"
                            aria-label="Search users by name or email"
                            className="field !pl-9"
                        />
                    </div>
                    <select
                        value={sortKey}
                        onChange={e => setSortKey(e.target.value as SortKey)}
                        title="Sort by"
                        aria-label="Sort by"
                        className="field !w-auto shrink-0"
                    >
                        <option value="createdAt">Newest</option>
                        <option value="lastLoginAt">Recently active</option>
                        <option value="name">Name</option>
                        <option value="trades">Most trades</option>
                    </select>
                </div>
            </PageHeader>

            <main className="page-shell mx-auto p-4 sm:p-8 space-y-4 sm:space-y-6">
                {/* Summary */}
                <StatStrip
                    cols="sm:grid-cols-3"
                    items={[
                        { label: "Users", value: summary.total, icon: Users },
                        { label: "Admins", value: summary.admins, icon: ShieldCheck },
                        { label: "Google linked", value: summary.withGoogle, icon: Globe },
                    ]}
                />

                {/* Directory */}
                <section className="card overflow-hidden">
                    <div className="px-4 sm:px-6 py-4 border-b border-zinc-100 dark:border-white/5">
                        <h2 className="section-title text-fg">All users <span className="num text-fg-muted font-medium">· {visible.length}</span></h2>
                    </div>

                    {visible.length === 0 ? (
                        <div className="m-4 card-empty py-12 px-6 text-center">
                            {query.trim() ? (
                                <>
                                    <p className="text-sm font-semibold text-fg-2">No users match &ldquo;{query.trim()}&rdquo;</p>
                                    <p className="page-subtitle mt-1 mb-4">Search looks at names and email addresses.</p>
                                    <button type="button" onClick={() => setQuery("")} className="btn btn-secondary btn-sm">Clear search</button>
                                </>
                            ) : (
                                <p className="page-subtitle">No registered users yet.</p>
                            )}
                        </div>
                    ) : (
                        <>
                            {/* Phones: one tappable card per user */}
                            <ul className="sm:hidden divide-y divide-zinc-100 dark:divide-white/5">
                                {visible.map(u => (
                                    <li key={u.id}>
                                        <button
                                            type="button"
                                            onClick={() => setSelectedId(u.id)}
                                            className="w-full text-left px-4 py-3 flex items-center gap-3 min-h-14 hover:bg-zinc-50 dark:hover:bg-white/[0.03]"
                                        >
                                            {avatar(u, "w-10 h-10")}
                                            <span className="min-w-0 flex-1">
                                                <span className="flex items-center gap-1.5 min-w-0">
                                                    <span className="text-sm font-semibold truncate">{u.name}</span>
                                                    {me?.id === u.id && youBadge}
                                                </span>
                                                <span className="block text-xs text-fg-muted truncate">{u.email}</span>
                                                <span className="mt-1.5 flex items-center gap-1.5 text-xs text-fg-muted min-w-0">
                                                    {roleBadge(u.role)}
                                                    <span className="whitespace-nowrap"><span className="num">{u.trades}</span> trades</span>
                                                    <span aria-hidden>·</span>
                                                    <span className="truncate">Joined {fmtDate(u.createdAt)}</span>
                                                </span>
                                            </span>
                                            <ChevronRight className="w-4 h-4 text-fg-subtle shrink-0" aria-hidden />
                                        </button>
                                    </li>
                                ))}
                            </ul>

                            {/* sm and up: table */}
                            <div className="hidden sm:block table-scroll">
                                <table className="data-table">
                                    <thead>
                                        <tr>
                                            <th scope="col">User</th>
                                            <th scope="col">Role</th>
                                            <th scope="col" className="hidden lg:table-cell">Sign-in</th>
                                            <th scope="col" className="num hidden md:table-cell">Watchlists</th>
                                            <th scope="col" className="num hidden md:table-cell">Symbols</th>
                                            <th scope="col" className="num">Trades</th>
                                            <th scope="col">Joined</th>
                                            <th scope="col" className="hidden lg:table-cell">Last active</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {visible.map(u => (
                                            <tr
                                                key={u.id}
                                                onClick={() => setSelectedId(u.id)}
                                                className="cursor-pointer"
                                            >
                                                <td>
                                                    <div className="flex items-center gap-2.5">
                                                        {avatar(u, "w-8 h-8")}
                                                        <div className="min-w-0">
                                                            <button
                                                                type="button"
                                                                onClick={e => { e.stopPropagation(); setSelectedId(u.id); }}
                                                                className="text-sm font-semibold truncate flex items-center gap-1.5 text-left hover:underline underline-offset-2"
                                                            >
                                                                {u.name}
                                                                {me?.id === u.id && youBadge}
                                                            </button>
                                                            <div className="text-xs text-fg-muted truncate max-w-[220px]">{u.email}</div>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td>{roleBadge(u.role)}</td>
                                                <td className="hidden lg:table-cell">
                                                    <div className="flex gap-1">
                                                        {u.providers.map(p => (
                                                            <span key={p} className={`${pill} bg-zinc-500/10 text-fg-2`}>
                                                                {p === "credentials" ? "Password" : "Google"}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </td>
                                                <td className="num hidden md:table-cell">{u.watchlists}</td>
                                                <td className="num hidden md:table-cell">{u.trackedSymbols}</td>
                                                <td className="num">{u.trades}</td>
                                                <td className="whitespace-nowrap text-fg-muted">{fmtDate(u.createdAt)}</td>
                                                <td className="whitespace-nowrap text-fg-muted hidden lg:table-cell">{fmtDateTime(u.lastLoginAt)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}
                </section>
            </main>

            {/* Detail drawer */}
            {selectedId && (
                <>
                    <div onClick={() => setSelectedId(null)} className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[110]" />
                    <aside ref={drawerRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="User details" className="outline-none fixed right-0 top-0 h-screen h-dvh w-[min(30rem,100vw)] glass-chrome !bg-[var(--glass-float)] border-l border-[var(--glass-card-border)] shadow-2xl z-[115] overflow-y-auto">
                        <div className="sticky top-0 glass-chrome border-b border-[var(--glass-card-border)] px-5 py-3 pt-[calc(0.75rem_+_var(--sa-top))] flex items-center justify-between gap-2">
                            <h2 className="section-title">User details</h2>
                            <button type="button" onClick={() => setSelectedId(null)} aria-label="Close user details" title="Close" className="btn-icon">
                                <X strokeWidth={2} aria-hidden />
                            </button>
                        </div>

                        {detailError && !detailLoading ? (
                            <div className="m-5 card-empty p-8 text-center" role="alert">
                                <p className="text-sm font-semibold text-fg-2">Couldn&apos;t load this user</p>
                                <p className="page-subtitle mt-1 mb-4">Check your connection and try again.</p>
                                <button type="button" onClick={() => setDetailNonce(n => n + 1)} className="btn btn-secondary">Try again</button>
                            </div>
                        ) : detailLoading || !detail ? (
                            <div className="py-20 flex flex-col items-center justify-center gap-3" role="status">
                                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent" aria-hidden />
                                <p className="page-subtitle">Loading user…</p>
                            </div>
                        ) : (
                            <div className="p-5 space-y-6">
                                <div className="flex items-center gap-4">
                                    {avatar(detail, "w-16 h-16 !rounded-2xl")}
                                    <div className="min-w-0">
                                        <p className="section-title break-words">{detail.name}</p>
                                        <p className="text-sm text-fg-muted flex items-center gap-1.5 truncate"><Mail className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden /> {detail.email}</p>
                                        <p className="text-sm text-fg-muted flex items-center gap-1.5 truncate"><Phone className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden /> {detail.phone || "No phone number"}</p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="card-inset px-3 py-2.5">
                                        <p className="eyebrow flex items-center gap-1 mb-1"><CalendarDays className="w-3 h-3" strokeWidth={2.5} aria-hidden /> Joined</p>
                                        <p className="text-sm font-semibold">{fmtDate(detail.createdAt)}</p>
                                    </div>
                                    <div className="card-inset px-3 py-2.5">
                                        <p className="eyebrow flex items-center gap-1 mb-1"><Clock className="w-3 h-3" strokeWidth={2.5} aria-hidden /> Last sign-in</p>
                                        <p className="text-sm font-semibold">{fmtDateTime(detail.lastLoginAt)}</p>
                                    </div>
                                </div>

                                <div>
                                    <p className="eyebrow mb-2">Activity</p>
                                    <div className="grid grid-cols-2 gap-3">
                                        {[
                                            { label: "Watchlists", val: detail.stats.watchlists, icon: Star },
                                            { label: "Symbols tracked", val: detail.stats.trackedSymbols, icon: Layers },
                                            { label: "Trades recorded", val: detail.stats.trades, icon: Briefcase },
                                            { label: "Assets watched", val: detail.watching, icon: Eye },
                                        ].map(s => (
                                            <div key={s.label} className="card-inset px-3 py-2.5">
                                                <s.icon className="w-4 h-4 text-accent mb-1.5" strokeWidth={2} aria-hidden />
                                                <p className="num text-lg font-bold leading-none">{s.val}</p>
                                                <p className="eyebrow mt-1">{s.label}</p>
                                            </div>
                                        ))}
                                    </div>
                                    {detail.stats.trades > 0 && (
                                        <p className="page-subtitle mt-2">Trading {fmtDate(detail.stats.firstTrade)} → {fmtDate(detail.stats.lastTrade)}</p>
                                    )}
                                </div>

                                <div>
                                    <p className="eyebrow mb-2">Watchlists</p>
                                    {detail.watchlists.length === 0 ? (
                                        <p className="page-subtitle">No watchlists yet.</p>
                                    ) : (
                                        <div className="space-y-1.5">
                                            {detail.watchlists.map(l => (
                                                <div key={l.id} className="card-inset flex items-center justify-between gap-2 px-3 py-2">
                                                    <span className="text-sm font-semibold truncate">{l.name}</span>
                                                    <span className="flex items-center gap-2 shrink-0">
                                                        <span className={`${pill} bg-accent/10 text-accent`}>{l.type}</span>
                                                        <span className="num text-xs text-fg-muted">{l.symbols}</span>
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                {/* Role management */}
                                <div className="border-t border-zinc-200 dark:border-zinc-800 pt-5">
                                    <p id="role-label" className="eyebrow mb-2">Role</p>
                                    <div className="segmented w-full" role="group" aria-labelledby="role-label">
                                        {(["user", "admin"] as const).map(r => (
                                            <button
                                                key={r}
                                                type="button"
                                                aria-pressed={detail.role === r}
                                                onClick={() => detail.role !== r && changeRole(detail.id, r, detail.name)}
                                                disabled={savingRole || detail.role === r || (me?.id === detail.id && r === "user")}
                                                className="flex-1 capitalize disabled:cursor-default [&:disabled:not([aria-pressed=true])]:opacity-40"
                                            >
                                                {r}
                                            </button>
                                        ))}
                                    </div>
                                    <p className="page-subtitle mt-2">
                                        {me?.id === detail.id
                                            ? "This is your own account — you can't remove your administrator access."
                                            : "Administrators can view this directory and manage roles. A user's watchlists and portfolio stay private either way."}
                                    </p>
                                </div>
                            </div>
                        )}
                    </aside>
                </>
            )}
        </div>
    );
}
