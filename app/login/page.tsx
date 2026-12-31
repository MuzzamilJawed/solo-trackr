"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Loader2, Lock, Mail, Phone, ShieldCheck, User as UserIcon } from "lucide-react";
import { phoneProblem } from "../lib/phone";
import { useAuth } from "../context/AuthContext";
import GoogleSignInButton from "../components/GoogleSignInButton";
import PasswordField from "../components/PasswordField";
import AuthArtwork from "../components/AuthArtwork";
import DevQuickLogin from "../components/DevQuickLogin";

type Mode = "signin" | "signup";

/** Shape check only — the server has the final say. */
const looksLikeEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

function LoginScreen() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { user, loading, googleClientId, signIn, signUp, signInWithGoogle } = useAuth();

    const [mode, setMode] = useState<Mode>("signin");
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [phone, setPhone] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    // Which field the current error belongs to, so it can be marked invalid and
    // focused instead of leaving the user to hunt for it.
    const [errorField, setErrorField] = useState<"name" | "email" | "phone" | "password" | "confirm" | null>(null);
    const [busy, setBusy] = useState(false);
    const [noticeDismissed, setNoticeDismissed] = useState(false);

    // `?reset=1` — the hand-off from /reset-password.
    const notice = searchParams.has("reset") && !noticeDismissed
        ? "Password updated — sign in with your new password."
        : null;

    // Already signed in (or just finished) — the app is behind this page.
    useEffect(() => {
        if (!loading && user) router.replace("/");
    }, [loading, user, router]);

    const run = async (fn: () => Promise<string | null>) => {
        setBusy(true);
        setError(null);
        const err = await fn();
        if (err) {
            setError(err);
            setBusy(false);
        }
        // On success the effect above navigates; keep the button busy until then.
    };

    const fail = (field: NonNullable<typeof errorField>, message: string) => {
        setError(message);
        setErrorField(field);
        document.getElementById(`login-${field}`)?.focus();
    };

    const onSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (busy) return;
        setErrorField(null);

        if (mode === "signup") {
            if (!name.trim()) return fail("name", "Enter your name");
            if (!email.trim()) return fail("email", "Enter your email");
            if (!looksLikeEmail(email)) return fail("email", "That email address doesn't look right");
            const phoneErr = phoneProblem(phone);
            if (phoneErr) return fail("phone", phoneErr);
            if (!password) return fail("password", "Enter a password");
            if (password.length < 8) return fail("password", "Password must be at least 8 characters");
            if (password !== confirmPassword) return fail("confirm", "The two passwords don't match");
            run(() => signUp(name.trim(), email.trim(), phone, password));
            return;
        }

        if (!email.trim()) return fail("email", "Enter your email");
        if (!looksLikeEmail(email)) return fail("email", "That email address doesn't look right");
        if (!password) return fail("password", "Enter your password");
        run(() => signIn(email.trim(), password));
    };

    const switchMode = (next: Mode) => {
        setMode(next);
        setError(null);
        setErrorField(null);
        setNoticeDismissed(true);
        setPassword("");
        setConfirmPassword("");
    };

    const inputCls = "field !pl-10 !pr-3 placeholder:text-fg-subtle aria-invalid:!border-down";
    // Extra right padding so the text never runs under the show/hide button.
    const passwordCls = inputCls.replace("!pr-3", "!pr-11");
    const iconCls = "absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle pointer-events-none";

    return (
        <div className="min-h-screen h-dvh text-fg overflow-y-auto">
            {/* Backdrop: masked grid + two slowly drifting glows + a floor fade, so
                the card sits in a scene instead of on a flat slab. */}
            <div className="fixed inset-0 overflow-hidden pointer-events-none">
                <div className="absolute inset-0 auth-grid-edges" />
                <div className="auth-blob-a absolute top-[-22%] left-[-15%] w-[58%] h-[58%] bg-accent/15 blur-[130px] rounded-full" />
                <div className="auth-blob-b absolute bottom-[-22%] right-[-15%] w-[58%] h-[58%] bg-indigo-600/15 blur-[130px] rounded-full" />
                {/* Fade to the page canvas itself, so there's no lighter band at the foot. */}
                <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-app-light dark:from-app-dark to-transparent" />
            </div>

            {/* Full screen from tablet up: brand panel on the left, form on the
                right. The form itself stays capped at a comfortable typing width.
                Phones get a single centred card. */}
            <div className="relative z-10 min-h-full flex items-center justify-center px-4 py-6 md:p-0 md:items-stretch [@media(max-height:760px)]:py-4 md:[@media(max-height:760px)]:py-0">
                {/* No min-height: the card sizes to its content, and the spacing below
                    tightens on short viewports so a 720p laptop never has to scroll. */}
                <div className="w-full max-w-[430px] md:max-w-none md:min-h-dvh md:grid md:grid-cols-2 md:bg-[var(--glass-float)] md:backdrop-blur-xl">
                    {/* Showcase panel — tablet and desktop; a phone needs the form, not the art. */}
                    <aside className="hidden md:flex flex-col items-center justify-center gap-10 xl:gap-12 p-8 lg:p-12 xl:p-16 2xl:p-20 [@media(max-height:800px)]:p-8 [@media(max-height:800px)]:gap-6 bg-brand-deep text-white relative overflow-hidden">
                        <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-sky-400/15 blur-3xl pointer-events-none" />

                        <div className="relative w-full max-w-[480px]">
                            <div className="flex items-center gap-3 mb-6 2xl:mb-9">
                                <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center">
                                    <span className="text-white font-black text-xl italic leading-none">S</span>
                                </div>
                                <div>
                                    <p className="text-base font-black tracking-tighter italic uppercase leading-none">
                                        Solo<span className="text-blue-200">Trackr</span>
                                    </p>
                                    <p className="text-blue-100/85 text-xs font-medium mt-1">
                                        All markets, one place
                                    </p>
                                </div>
                            </div>

                            <h2 className="text-3xl xl:text-[2.5rem] font-bold tracking-tight leading-[1.1]">
                                Every market,<br />one dashboard
                            </h2>
                            <p className="text-blue-100/90 text-sm font-medium leading-relaxed mt-4 max-w-[36ch]">
                                PSX and NASDAQ equities, forex, crypto, gold and energy — tracked live, with your own watchlists, targets and portfolio.
                            </p>
                        </div>

                        <div className="relative w-full max-w-[480px] pl-2 pr-6">
                            <AuthArtwork />
                        </div>

                        <div className="relative w-full grid grid-cols-2 gap-x-5 gap-y-2.5 max-w-[480px]">
                            {["Live prices", "Price targets", "Portfolio P&L", "Research reports"].map(f => (
                                <span key={f} className="flex items-center gap-2 text-sm font-medium text-blue-50">
                                    <Check className="w-3.5 h-3.5 shrink-0 text-white" strokeWidth={3} /> {f}
                                </span>
                            ))}
                        </div>
                    </aside>

                    {/* Form panel */}
                    <main className="relative flex flex-col justify-center p-0 md:p-8 xl:p-10 2xl:p-14 [@media(max-height:800px)]:md:p-7">
                        {/* Card grows with the viewport, the form does not — inputs stay
                            at a width that is comfortable to type into. */}
                        <div aria-hidden className="hidden md:block absolute inset-0 auth-grid-edges pointer-events-none" />
                        <div className="relative w-full md:max-w-[420px] md:mx-auto">
                        {/* Brand — the aside carries this on desktop */}
                        <div className="flex flex-col items-center mb-7 md:hidden">
                            <div className="w-14 h-14 rounded-2xl bg-brand flex items-center justify-center shadow-lg shadow-accent/25 mb-4">
                                <span className="text-white font-black text-3xl italic leading-none">S</span>
                            </div>
                            <h1 className="text-2xl font-black tracking-tighter italic uppercase leading-none">
                                Solo<span className="text-blue-500">Trackr</span>
                            </h1>
                            <p className="page-subtitle mt-2">
                                All markets, one place
                            </p>
                        </div>

                        <div className="hidden md:block mb-6">
                            <h1 className="page-title text-fg">
                                {mode === "signin" ? "Welcome back" : "Create your account"}
                            </h1>
                            <p className="page-subtitle mt-1.5">
                                {mode === "signin" ? "Sign in to pick up where you left off" : "Free — takes less than a minute"}
                            </p>
                        </div>

                        {/* Its own card on a phone; inside the split card on desktop it
                            drops the chrome so the two don't nest. */}
                        <div className="card backdrop-blur-sm p-6 sm:p-7 md:bg-transparent md:dark:bg-transparent md:border-0 md:shadow-none md:p-0 md:backdrop-blur-none">
                    {/* Sign in / Sign up switch */}
                    <div role="tablist" aria-label="Sign in or create an account" className="segmented w-full mb-6">
                        {([["signin", "Sign in"], ["signup", "Create account"]] as const).map(([value, label]) => (
                            <button
                                key={value}
                                type="button"
                                role="tab"
                                aria-selected={mode === value}
                                onClick={() => switchMode(value)}
                                className="flex-1"
                            >
                                {label}
                            </button>
                        ))}
                    </div>

                    {/* method="post": a submit before hydration must never put the email in the URL. */}
                    <form onSubmit={onSubmit} method="post" noValidate className="space-y-3">
                        {mode === "signup" && (
                            <div className="relative">
                                <UserIcon className={iconCls} strokeWidth={2.5} />
                                <input
                                    value={name}
                                    onChange={e => { setName(e.target.value); if (errorField === "name") { setError(null); setErrorField(null); } }}
                                    id="login-name"
                                    aria-invalid={errorField === "name" || undefined}
                                    aria-label="Your name"
                                    name="name"
                                    placeholder="Your name"
                                    autoComplete="name"
                                    className={inputCls}
                                />
                            </div>
                        )}

                        <div className="relative">
                            <Mail className={iconCls} strokeWidth={2.5} />
                            <input
                                type="email"
                                value={email}
                                onChange={e => { setEmail(e.target.value); if (errorField === "email") { setError(null); setErrorField(null); } }}
                                id="login-email"
                                aria-label="Email address"
                                name="email"
                                aria-invalid={errorField === "email" || undefined}
                                placeholder="you@example.com"
                                autoComplete="email"
                                inputMode="email"
                                className={inputCls}
                            />
                        </div>

                        {mode === "signup" && (
                            <div className="relative">
                                <Phone className={iconCls} strokeWidth={2.5} />
                                <input
                                    type="tel"
                                    value={phone}
                                    onChange={e => { setPhone(e.target.value); if (errorField === "phone") { setError(null); setErrorField(null); } }}
                                    id="login-phone"
                                    aria-invalid={errorField === "phone" || undefined}
                                    aria-label="Phone number"
                                    name="phone"
                                    placeholder="+92 300 1234567"
                                    autoComplete="tel"
                                    inputMode="tel"
                                    className={inputCls}
                                />
                            </div>
                        )}

                        <PasswordField
                            id="login-password"
                            value={password}
                            onChange={v => { setPassword(v); if (errorField === "password") { setError(null); setErrorField(null); } }}
                            ariaLabel={mode === "signup" ? "Password, at least 8 characters" : "Password"}
                            placeholder={mode === "signup" ? "At least 8 characters" : "Password"}
                            autoComplete={mode === "signup" ? "new-password" : "current-password"}
                            className={passwordCls}
                            leading={<Lock className={iconCls} strokeWidth={2.5} />}
                        />

                        {mode === "signin" && (
                            <div className="flex justify-end">
                                <Link
                                    href="/forgot-password"
                                    className="inline-flex items-center min-h-11 -my-1 text-sm font-medium text-fg-muted hover:text-accent transition-colors"
                                >
                                    Forgot password?
                                </Link>
                            </div>
                        )}

                        {mode === "signup" && (
                            <>
                                <PasswordField
                                    id="login-confirm"
                                    value={confirmPassword}
                                    onChange={v => { setConfirmPassword(v); if (errorField === "confirm") { setError(null); setErrorField(null); } }}
                                    ariaLabel="Confirm password"
                                    placeholder="Verify password"
                                    autoComplete="new-password"
                                    className={passwordCls}
                                    leading={<ShieldCheck className={iconCls} strokeWidth={2.5} />}
                                />
                                {/* Live feedback, so a mismatch isn't only found on submit. */}
                                {confirmPassword.length > 0 && (
                                    <p role="status" className={`text-xs font-medium flex items-center gap-1 ${password === confirmPassword ? "text-up" : "text-amber-600 dark:text-amber-400"}`}>
                                        {password === confirmPassword
                                            ? <><Check className="w-3 h-3" strokeWidth={3} /> Passwords match</>
                                            : <>Passwords don&apos;t match yet</>}
                                    </p>
                                )}
                            </>
                        )}

                        {notice && !error && (
                            <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-2">
                                {notice}
                            </p>
                        )}

                        {error && (
                            <p role="alert" className="text-sm text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
                                {error}
                            </p>
                        )}

                        <button
                            type="submit"
                            disabled={busy}
                            className="btn btn-primary btn-lg w-full"
                        >
                            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={3} />}
                            {mode === "signin" ? "Sign in" : "Create account"}
                        </button>
                    </form>

                    {googleClientId && (
                        <>
                            <div className="flex items-center gap-3 my-5">
                                <span className="flex-1 h-px bg-zinc-200 dark:bg-white/10" />
                                <span className="text-xs font-medium text-fg-muted">or continue with</span>
                                <span className="flex-1 h-px bg-zinc-200 dark:bg-white/10" />
                            </div>
                            <GoogleSignInButton
                                clientId={googleClientId}
                                disabled={busy}
                                onCredential={(credential) => run(() => signInWithGoogle(credential))}
                            />
                        </>
                    )}

                    {/* Renders nothing outside a local dev build */}
                    <DevQuickLogin
                        onPick={(devEmail, devPassword) => {
                            switchMode("signin");
                            setEmail(devEmail);
                            setPassword(devPassword);
                            setError(null);
                        }}
                    />
                        </div>
                    </div>
                </main>
                </div>
            </div>
        </div>
    );
}

export default function LoginPage() {
    // useSearchParams (the `?reset=1` banner) needs a Suspense boundary to
    // prerender — same wrapper the stock report screen uses.
    return (
        <Suspense
            fallback={
                <div className="min-h-screen h-dvh flex items-center justify-center">
                    <div className="animate-spin rounded-full h-9 w-9 border-b-2 border-accent" />
                </div>
            }
        >
            <LoginScreen />
        </Suspense>
    );
}
