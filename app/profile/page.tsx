"use client";

import { useCallback, useEffect, useState } from "react";
import {
    UserCircle, ShieldCheck, Mail, Phone, CalendarDays, Clock, KeyRound,
    Star, Briefcase, Layers, Check, BarChart3, Eye, UserRound, Loader2,
} from "lucide-react";
import { phoneProblem } from "../lib/phone";
import PageSkeleton from "../components/PageSkeleton";
import PageHeader from "../components/PageHeader";
import SectionHeader from "../components/SectionHeader";
import StatStrip from "../components/StatStrip";
import PasswordField from "../components/PasswordField";
import GoogleSignInButton from "../components/GoogleSignInButton";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";

interface ProfileData {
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
    hasPassword: boolean;
    stats: {
        watchlists: number;
        trackedSymbols: number;
        trades: number;
        openPositions: number;
        firstTrade: string | null;
        lastTrade: string | null;
    };
}

const fmtDate = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";
const fmtDateTime = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

const initials = (name: string) =>
    name.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?";

export default function ProfilePage() {
    const { success, error } = useToast();
    const { refresh, googleClientId } = useAuth();

    const [profile, setProfile] = useState<ProfileData | null>(null);
    const [loading, setLoading] = useState(true);

    const [name, setName] = useState("");
    const [phone, setPhone] = useState("");
    const [savingName, setSavingName] = useState(false);

    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [savingPassword, setSavingPassword] = useState(false);
    // Inline, per-field problems — shown under the field instead of a toast
    // that disappears before you can fix the input.
    const [detailErrors, setDetailErrors] = useState<{ name?: string; phone?: string; form?: string }>({});
    const [passwordError, setPasswordError] = useState<string | null>(null);
    const [linkingGoogle, setLinkingGoogle] = useState(false);

    const load = useCallback(async () => {
        try {
            const res = await fetch("/api/profile", { cache: "no-store" });
            const json = await res.json();
            if (json?.success) {
                setProfile(json.data);
                setName(json.data.name);
                setPhone(json.data.phone || "");
            }
        } catch {
            error("Couldn't load your profile");
        } finally {
            setLoading(false);
        }
    }, [error]);

    useEffect(() => { load(); }, [load]);

    const detailsDirty = !!profile && (name.trim() !== profile.name || phone.trim() !== (profile.phone || ""));

    const saveDetails = async (e?: React.FormEvent) => {
        e?.preventDefault();
        const trimmed = name.trim();
        const errs: typeof detailErrors = {};
        if (!trimmed) errs.name = "Enter your name";
        if (phone.trim()) {
            const problem = phoneProblem(phone);
            if (problem) errs.phone = problem;
        }
        setDetailErrors(errs);
        if (errs.name || errs.phone) {
            document.getElementById(errs.name ? "pf-name" : "pf-phone")?.focus();
            return;
        }
        if (!detailsDirty) return;
        setSavingName(true);
        try {
            const res = await fetch("/api/profile", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: trimmed, phone: phone.trim() }),
            });
            const json = await res.json();
            if (json?.success) {
                setProfile(p => (p ? { ...p, name: json.data.name, phone: json.data.phone } : p));
                setPhone(json.data.phone || "");
                await refresh();          // update the sidebar chip too
                success("Profile updated");
            } else {
                setDetailErrors({ form: json?.error || "Couldn't update your profile" });
            }
        } catch {
            setDetailErrors({ form: "Network error — couldn't update your profile. Check your connection and try again." });
        } finally {
            setSavingName(false);
        }
    };

    // Attaching Google to an existing account — the profile equivalent of the
    // Google button on the sign-in screen.
    const linkGoogle = useCallback(async (credential: string) => {
        setLinkingGoogle(true);
        try {
            const res = await fetch("/api/profile/link-google", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ credential }),
            });
            const json = await res.json();
            if (json?.success) {
                setProfile(p => (p ? { ...p, providers: json.data.providers, image: json.data.image } : p));
                await refresh();
                success("Google account connected — you can now sign in with it");
            } else {
                error(json?.error || "Couldn't connect your Google account");
            }
        } catch {
            error("Network error — couldn't connect your Google account");
        } finally {
            setLinkingGoogle(false);
        }
    }, [refresh, success, error]);

    const unlinkGoogle = async () => {
        setLinkingGoogle(true);
        try {
            const res = await fetch("/api/profile/link-google", { method: "DELETE" });
            const json = await res.json();
            if (json?.success) {
                setProfile(p => (p ? { ...p, providers: json.data.providers } : p));
                await refresh();
                success("Google account disconnected");
            } else {
                error(json?.error || "Couldn't disconnect your Google account");
            }
        } catch {
            error("Network error — couldn't disconnect your Google account");
        } finally {
            setLinkingGoogle(false);
        }
    };

    const savePassword = async (e?: React.FormEvent) => {
        e?.preventDefault();
        if (profile?.hasPassword && !currentPassword) { setPasswordError("Enter your current password"); document.getElementById("pf-cur-pw")?.focus(); return; }
        if (newPassword.length < 8) { setPasswordError("New password must be at least 8 characters"); document.getElementById("pf-new-pw")?.focus(); return; }
        if (newPassword !== confirmPassword) { setPasswordError("The two passwords don't match"); document.getElementById("pf-conf-pw")?.focus(); return; }
        setPasswordError(null);
        setSavingPassword(true);
        try {
            const res = await fetch("/api/profile/password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ currentPassword, newPassword }),
            });
            const json = await res.json();
            if (json?.success) {
                setProfile(p => (p ? { ...p, hasPassword: true, providers: Array.from(new Set([...p.providers, "credentials"])) } : p));
                setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
                success(profile?.hasPassword ? "Password changed" : "Password set — you can now sign in with email");
            } else {
                setPasswordError(json?.error || "Couldn't change your password");
            }
        } catch {
            setPasswordError("Network error — couldn't change your password. Check your connection and try again.");
        } finally {
            setSavingPassword(false);
        }
    };

    if (loading) return <PageSkeleton variant="form" />;
    if (!profile) {
        return (
            <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))] flex items-center justify-center px-6">
                <div className="card-empty p-8 text-center max-w-sm">
                    <p className="text-sm font-semibold text-fg-2">Couldn&apos;t load your profile</p>
                    <p className="page-subtitle mt-1">Check your connection and try again.</p>
                </div>
            </div>
        );
    }

    // Every input uses .field (same height) and every label/field pair the same
    // `space-y-1.5`, so the two form columns stay row-aligned.
    const inputCls = "field";
    // Extra right padding so the text never runs under the show/hide button.
    const passwordCls = "field !pr-11";
    const labelCls = "text-sm font-medium text-fg-2";
    const fieldCls = "space-y-1.5";
    const cardCls = "card p-4 sm:p-6 flex flex-col";
    const cardTitleCls = "section-title text-fg mb-1";
    // Two lines reserved so the two cards' fields stay row-aligned when one
    // subtitle wraps in the narrower tablet columns.
    const cardSubCls = "page-subtitle mb-4 md:min-h-[2.25rem] lg:min-h-[1.25rem]";
    const buttonCls = "btn btn-primary w-full min-h-11";
    const invalidCls = "aria-invalid:!border-down aria-invalid:focus:!shadow-[0_0_0_3px_color-mix(in_srgb,var(--down)_25%,transparent)]";
    const errCls = "text-xs font-medium text-down";
    const alertCls = "text-sm text-down bg-down/10 border border-down/20 rounded-xl px-3 py-2";

    const googleLinked = profile.providers.includes("google");

    const stats = [
        { label: "Watchlists", val: profile.stats.watchlists, icon: Star },
        { label: "Symbols tracked", val: profile.stats.trackedSymbols, icon: Layers },
        { label: "Trades recorded", val: profile.stats.trades, icon: Briefcase },
        { label: "Instruments traded", val: profile.stats.openPositions, icon: BarChart3 },
        { label: "Assets watched", val: profile.watching, icon: Eye },
    ];

    return (
        <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))] text-fg">
            <PageHeader title="Profile" icon={<UserCircle />} subtitle="" />

            <main className="page-shell mx-auto p-4 sm:p-8 space-y-6 sm:space-y-8">
                {/* Identity */}
                <section className="card p-4 sm:p-6">
                    <div className="flex flex-col md:flex-row md:items-center gap-4 md:gap-6">
                        {/* Avatar beside the name at every size — stacked, it pushed
                            the details a full row down on phones. */}
                        <div className="flex items-start sm:items-center gap-4 sm:gap-5 min-w-0 flex-1">
                        {profile.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={profile.image} alt="" referrerPolicy="no-referrer" className="w-14 h-14 sm:w-20 sm:h-20 shrink-0 rounded-2xl object-cover border border-zinc-200 dark:border-zinc-700" />
                        ) : (
                            <div className="w-14 h-14 sm:w-20 sm:h-20 shrink-0 rounded-2xl bg-accent flex items-center justify-center" aria-hidden>
                                <span className="text-white font-bold text-lg sm:text-2xl leading-none">{initials(profile.name)}</span>
                            </div>
                        )}

                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h2 className="section-title text-fg break-words min-w-0">{profile.name}</h2>
                                <span className={`inline-flex items-center gap-1 text-xs font-semibold capitalize px-2 py-0.5 rounded-full ${profile.role === "admin" ? "bg-accent/10 text-accent" : "bg-zinc-500/10 text-fg-muted"}`}>
                                    {profile.role === "admin" && <ShieldCheck className="w-3 h-3" strokeWidth={2.5} aria-hidden />}
                                    {profile.role}
                                </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5">
                                <p className="text-sm text-fg-muted flex items-center gap-1.5 min-w-0 break-all"><Mail className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden /> {profile.email}</p>
                                {profile.phone && (
                                    <p className="text-sm text-fg-muted flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden /> {profile.phone}</p>
                                )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 mt-3 page-subtitle">
                                <span className="flex items-center gap-1.5"><CalendarDays className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden /> Joined <span className="text-fg-2">{fmtDate(profile.createdAt)}</span></span>
                                <span className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden /> Last sign-in <span className="text-fg-2">{fmtDateTime(profile.lastLoginAt)}</span></span>
                            </div>
                        </div>
                        </div>

                        {/* Phones/tablets: its own band under a hairline; desktop: right column. */}
                        <div className="shrink-0 md:min-w-[220px] pt-4 md:pt-0 md:pl-6 border-t md:border-t-0 md:border-l border-zinc-100 dark:border-white/5">
                            <p className="eyebrow mb-1.5">Sign-in methods</p>
                            <div className="flex gap-1.5">
                                {["credentials", "google"].map(p => {
                                    const on = profile.providers.includes(p);
                                    return (
                                        <span key={p} className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border ${on ? "bg-accent/10 text-accent border-accent/20" : "border-dashed border-zinc-300 dark:border-white/15 text-fg-muted"}`}>
                                            {on && <Check className="w-3 h-3" strokeWidth={3} aria-hidden />}
                                            {p === "credentials" ? "Password" : "Google"}
                                            <span className="sr-only">{on ? " (connected)" : " (not connected)"}</span>
                                        </span>
                                    );
                                })}
                            </div>

                            {/* Connect / disconnect Google. When Google sign-in isn't
                                configured on the server there's nothing to offer — no row. */}
                            {(googleLinked || googleClientId) && (
                                <div className="mt-3">
                                    {googleLinked ? (
                                        <button
                                            type="button"
                                            onClick={unlinkGoogle}
                                            disabled={linkingGoogle || !profile.hasPassword}
                                            title={profile.hasPassword ? "Disconnect Google" : "Set a password first"}
                                            className="btn btn-ghost btn-sm min-h-11 -ml-3 hover:text-red-600 dark:hover:text-red-400"
                                        >
                                            {linkingGoogle ? "Working…" : "Disconnect Google"}
                                        </button>
                                    ) : googleClientId ? (
                                        <GoogleSignInButton
                                            clientId={googleClientId}
                                            disabled={linkingGoogle}
                                            onCredential={linkGoogle}
                                        />
                                    ) : null}
                                </div>
                            )}
                        </div>
                    </div>
                </section>

                {/* Activity — five small counts in one strip rather than five
                    tiles, which left an orphan tile on phones and tablets. */}
                <section>
                    <SectionHeader title="Your activity" />
                    <StatStrip
                        cols="sm:grid-cols-5"
                        items={stats.map(s => ({ label: s.label, value: s.val, icon: s.icon }))}
                        footer={profile.stats.trades > 0
                            ? <>Trading between <span className="text-fg-2">{fmtDate(profile.stats.firstTrade)}</span> and <span className="text-fg-2">{fmtDate(profile.stats.lastTrade)}</span></>
                            : undefined}
                    />
                </section>

                {/* Both cards share one field-row rhythm (`fieldCls` + `space-y-3`)
                    and push their button down with `mt-auto`, so the two columns
                    line up row-for-row and end at the same height. */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 items-stretch">
                    {/* Account details */}
                    <form className={cardCls} onSubmit={saveDetails} noValidate>
                        <h2 className={`${cardTitleCls} flex items-center gap-2`}>
                            <UserRound className="w-[18px] h-[18px] shrink-0 text-accent" strokeWidth={2} aria-hidden /> Account details
                        </h2>
                        <p className={cardSubCls}>Your name is shown in the menu and on your account.</p>

                        <div className="space-y-3">
                            <div className={fieldCls}>
                                <label htmlFor="pf-name" className={labelCls}>Name</label>
                                <input
                                    id="pf-name"
                                    autoComplete="name"
                                    value={name}
                                    onChange={e => { setName(e.target.value); setDetailErrors(er => ({ ...er, name: undefined, form: undefined })); }}
                                    aria-invalid={!!detailErrors.name || undefined}
                                    aria-describedby={detailErrors.name ? "pf-name-err" : undefined}
                                    className={`${inputCls} ${invalidCls}`}
                                />
                                {detailErrors.name && <p id="pf-name-err" className={errCls}>{detailErrors.name}</p>}
                            </div>
                            <div className={fieldCls}>
                                <label htmlFor="pf-phone" className={labelCls}>Phone <span className="text-fg-muted font-normal">· optional</span></label>
                                <input
                                    id="pf-phone"
                                    type="tel"
                                    inputMode="tel"
                                    autoComplete="tel"
                                    value={phone}
                                    onChange={e => { setPhone(e.target.value); setDetailErrors(er => ({ ...er, phone: undefined, form: undefined })); }}
                                    onBlur={() => phone.trim() && setDetailErrors(er => ({ ...er, phone: phoneProblem(phone) ?? undefined }))}
                                    aria-invalid={!!detailErrors.phone || undefined}
                                    aria-describedby={detailErrors.phone ? "pf-phone-err" : undefined}
                                    placeholder="+92 300 1234567"
                                    className={`${inputCls} ${invalidCls}`}
                                />
                                {detailErrors.phone && <p id="pf-phone-err" className={errCls}>{detailErrors.phone}</p>}
                            </div>
                            <div className={fieldCls}>
                                <label htmlFor="pf-email" className={labelCls}>Email <span className="text-fg-muted font-normal">· can&apos;t be changed</span></label>
                                <input id="pf-email" value={profile.email} readOnly aria-readonly className={`${inputCls} text-fg-muted cursor-default`} />
                            </div>
                        </div>

                        <div className="mt-auto pt-4 space-y-3">
                            {detailErrors.form && <p role="alert" className={alertCls}>{detailErrors.form}</p>}
                            <div className="flex gap-2">
                                {detailsDirty && (
                                    <button
                                        type="button"
                                        onClick={() => { setName(profile.name); setPhone(profile.phone || ""); setDetailErrors({}); }}
                                        className="btn btn-secondary min-h-11"
                                    >
                                        Discard
                                    </button>
                                )}
                                <button
                                    type="submit"
                                    disabled={savingName || !detailsDirty}
                                    className={`${buttonCls} flex-1`}
                                >
                                    {savingName && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
                                    {savingName ? "Saving…" : detailsDirty ? "Save changes" : "No changes to save"}
                                </button>
                            </div>
                        </div>
                    </form>

                    {/* Password */}
                    <form className={cardCls} onSubmit={savePassword} noValidate>
                        {/* Lets password managers pair the new password with this account. */}
                        <input type="text" name="username" autoComplete="username" value={profile.email} readOnly hidden />
                        <h2 className={`${cardTitleCls} flex items-center gap-2`}>
                            <KeyRound className="w-[18px] h-[18px] shrink-0 text-accent" strokeWidth={2} aria-hidden /> {profile.hasPassword ? "Change password" : "Set a password"}
                        </h2>
                        <p className={cardSubCls}>
                            {profile.hasPassword
                                ? "You'll stay signed in on this device."
                                : "You signed up with Google — set a password to also sign in with your email."}
                        </p>

                        <div className="space-y-3">
                            {profile.hasPassword && (
                                <div className={fieldCls}>
                                    <label htmlFor="pf-cur-pw" className={labelCls}>Current password</label>
                                    <PasswordField id="pf-cur-pw" value={currentPassword} onChange={v => { setCurrentPassword(v); setPasswordError(null); }} autoComplete="current-password" className={passwordCls} />
                                </div>
                            )}
                            <div className={fieldCls}>
                                <label htmlFor="pf-new-pw" className={labelCls}>New password</label>
                                <PasswordField id="pf-new-pw" value={newPassword} onChange={v => { setNewPassword(v); setPasswordError(null); }} autoComplete="new-password" placeholder="At least 8 characters" className={passwordCls} />
                                {newPassword.length > 0 && newPassword.length < 8 && (
                                    <p className="text-xs font-medium text-fg-muted"><span className="num">{newPassword.length}</span> of 8 characters</p>
                                )}
                            </div>
                            <div className={fieldCls}>
                                <label htmlFor="pf-conf-pw" className={labelCls}>Confirm new password</label>
                                <PasswordField id="pf-conf-pw" value={confirmPassword} onChange={v => { setConfirmPassword(v); setPasswordError(null); }} autoComplete="new-password" className={passwordCls} />
                                {/* Live, so a mismatch isn't only found on submit. */}
                                {confirmPassword.length > 0 && (
                                    <p role="status" className={`text-xs font-medium flex items-center gap-1 ${newPassword === confirmPassword ? "text-up" : "text-amber-600 dark:text-amber-400"}`}>
                                        {newPassword === confirmPassword
                                            ? <><Check className="w-3 h-3" strokeWidth={3} aria-hidden /> Passwords match</>
                                            : <>Passwords don&apos;t match yet</>}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="mt-auto pt-4 space-y-3">
                            {passwordError && <p role="alert" className={alertCls}>{passwordError}</p>}
                            <button
                                type="submit"
                                disabled={savingPassword || !newPassword || !confirmPassword}
                                className={buttonCls}
                            >
                                {savingPassword && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
                                {savingPassword ? "Saving…" : profile.hasPassword ? "Change password" : "Set password"}
                            </button>
                        </div>
                    </form>
                </div>
            </main>
        </div>
    );
}
