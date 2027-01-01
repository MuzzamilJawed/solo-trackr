"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { LogOut, Moon, Settings, ShieldCheck, Sun, User } from "lucide-react";
import { useAuth } from "../context/AuthContext";

const initials = (name: string) =>
    name.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?";

// Icon-only: the sun and moon say which is which (names stay in aria-label/title).
const THEMES = [
    { value: "light", label: "Light", Icon: Sun },
    { value: "dark", label: "Dark", Icon: Moon },
] as const;

/**
 * Signed-in identity, theme and sign-out, in the header bar of every screen.
 * The avatar opens a small menu; Escape or a click outside closes it.
 */
export default function AccountMenu() {
    const { user, signOut } = useAuth();
    // resolvedTheme: someone who chose "system" before still sees the right icon lit.
    const { resolvedTheme: theme, setTheme } = useTheme();
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [mounted, setMounted] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => setMounted(true), []);

    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent | TouchEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        // Escape closes and returns focus to the avatar; Tab past the last
        // item closes too, so focus never lands behind an open menu.
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") { setOpen(false); triggerRef.current?.focus(); }
        };
        document.addEventListener("mousedown", onDown);
        document.addEventListener("touchstart", onDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onDown);
            document.removeEventListener("touchstart", onDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    // Move focus into the menu when it opens so keyboard users land on the
    // theme switch / links rather than staying on the avatar.
    useEffect(() => {
        if (!open) return;
        const first = menuRef.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"], [role="radio"], [role="menuitem"]');
        first?.focus({ preventScroll: true });
    }, [open]);

    // Up/Down move between the menu's controls; Home/End jump to the ends.
    const onMenuKey = (e: React.KeyboardEvent) => {
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key) || !menuRef.current) return;
        const items = Array.from(menuRef.current.querySelectorAll<HTMLElement>('[role="radio"], [role="menuitem"]'));
        if (!items.length) return;
        e.preventDefault();
        const i = items.indexOf(document.activeElement as HTMLElement);
        const next = e.key === "Home" ? 0
            : e.key === "End" ? items.length - 1
                : e.key === "ArrowDown" ? (i + 1) % items.length
                    : (i - 1 + items.length) % items.length;
        items[next].focus();
    };

    if (!user) return null;

    const handleSignOut = async () => {
        setBusy(true);
        await signOut();
        router.replace("/login");
    };

    const avatar = (size: string, text: string) => user.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={user.image} alt="" referrerPolicy="no-referrer" className={`${size} shrink-0 rounded-full object-cover`} />
    ) : (
        <span className={`${size} shrink-0 rounded-full bg-brand flex items-center justify-center text-white font-bold ${text} leading-none`} aria-hidden>
            {initials(user.name)}
        </span>
    );

    return (
        <div
            ref={ref}
            className="relative shrink-0"
            onBlur={(e) => {
                const next = e.relatedTarget as Node | null;
                if (open && next && !ref.current?.contains(next)) setOpen(false);
            }}
        >
            <button
                ref={triggerRef}
                type="button"
                onClick={() => setOpen(o => !o)}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-label={`Account: ${user.name}`}
                title={user.name}
                className="w-11 h-11 sm:w-10 sm:h-10 flex items-center justify-center rounded-full ring-1 ring-[var(--glass-card-border)] hover:ring-accent/50 focus-visible:outline-2 focus-visible:outline-accent transition-shadow"
            >
                {avatar("w-8 h-8", "text-xs")}
            </button>

            {open && (
                <div ref={menuRef} role="menu" aria-label="Account" onKeyDown={onMenuKey} className="card-float absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl p-2 z-50">
                    <div className="flex items-center gap-3 px-2.5 py-2.5">
                        {avatar("w-10 h-10", "text-sm")}
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-fg truncate flex items-center gap-1">
                                {user.name}
                                {user.role === "admin" && (
                                    <ShieldCheck className="w-3.5 h-3.5 text-accent shrink-0" strokeWidth={2.5} aria-label="Administrator" />
                                )}
                            </p>
                            <p className="text-xs text-fg-muted truncate">{user.email}</p>
                        </div>
                    </div>

                    <div className="px-2.5 pt-1 pb-2.5 flex items-center justify-between gap-3">
                        <p id="account-theme-label" className="eyebrow">Theme</p>
                        <div role="radiogroup" aria-labelledby="account-theme-label" className="segmented flex shrink-0">
                            {THEMES.map(({ value, label, Icon }) => {
                                const active = mounted && theme === value;
                                return (
                                    <button
                                        key={value}
                                        type="button"
                                        role="radio"
                                        aria-checked={active}
                                        onClick={() => setTheme(value)}
                                        aria-label={label}
                                        title={label}
                                        className={`!px-3 inline-flex items-center justify-center ${active ? "is-active" : ""}`}
                                    >
                                        <Icon className="w-4 h-4" aria-hidden />
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="border-t border-[var(--glass-card-border)] pt-1.5 mt-0.5 space-y-0.5">
                        <Link href="/profile" role="menuitem" onClick={() => setOpen(false)} className="flex items-center gap-3 px-2.5 min-h-11 sm:min-h-10 rounded-xl text-sm font-medium text-fg-2 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]">
                            <User className="w-4 h-4 text-fg-muted" aria-hidden /> Profile
                        </Link>
                        <Link href="/settings" role="menuitem" onClick={() => setOpen(false)} className="flex items-center gap-3 px-2.5 min-h-11 sm:min-h-10 rounded-xl text-sm font-medium text-fg-2 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]">
                            <Settings className="w-4 h-4 text-fg-muted" aria-hidden /> Settings
                        </Link>
                        <button type="button" role="menuitem" onClick={handleSignOut} disabled={busy} className="w-full flex items-center gap-3 px-2.5 min-h-11 sm:min-h-10 rounded-xl text-sm font-medium text-down hover:bg-down/10 disabled:opacity-50">
                            <LogOut className="w-4 h-4" aria-hidden /> {busy ? "Signing out…" : "Sign out"}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
