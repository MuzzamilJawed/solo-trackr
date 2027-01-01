"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "../context/AuthContext";
import { BrandGlyph } from "./BrandMark";

// How long the splash stays once it is up, and the longest it may keep waiting for
// the app to be ready (signed-in state known) before it gives up and fades anyway.
const MIN_MS = 2400;
const MAX_MS = 20000;
// The native launch overlay (MainActivity) draws the same artwork at this scale, so the
// hand-off between the two is invisible. Keep it in step with RING_DP there.
const NATIVE_SCALE = 1.25;

/**
 * Branded launch splash. The SoloTrackr "S" orbits a circular ring on its own,
 * and the user can grab and drag it anywhere around the ring (it resumes the
 * auto-orbit on release). Shows once per full page load (a cold app launch on
 * mobile); SPA navigation keeps the persistent layout mounted, so it does not
 * re-appear between routes.
 *
 * It stays until the app is actually ready (the auth check has finished), not for
 * a fixed time — otherwise it fades into a blank screen while the app boots.
 *
 * On the native app the OS shows a static copy of this same artwork from the tap
 * until this page has loaded; once this one is painted the native one is dropped,
 * so the animation you see there IS this one, identical to the web.
 */
export default function Splash() {
    const [mounted, setMounted] = useState(false);
    const [native, setNative] = useState(false);
    const [phoneDark, setPhoneDark] = useState(true);
    const { user, loading: authLoading } = useAuth();
    const pathname = usePathname() || "/";
    // "Ready" = we know who is signed in AND are not mid-redirect to /login (signed out on
    // a protected page shows a bare spinner until the redirect lands — that was the blank).
    const onPublic = ["/login", "/forgot-password", "/reset-password"].includes(pathname);
    // ...and the page behind has actually drawn something (the login form or the app
    // chrome), not just the bare loading spinner — otherwise it fades into a black screen.
    const [painted, setPainted] = useState(false);
    useEffect(() => {
        if (painted) return;
        const t = setInterval(() => {
            if (document.querySelector("main, form, nav")) setPainted(true);
        }, 100);
        return () => clearInterval(t);
    }, [painted]);
    // Offline there is nothing to wait for: leave after the minimum time.
    const [offline, setOffline] = useState(false);
    useEffect(() => {
        const sync = () => setOffline(!navigator.onLine);
        sync();
        window.addEventListener("online", sync);
        window.addEventListener("offline", sync);
        return () => { window.removeEventListener("online", sync); window.removeEventListener("offline", sync); };
    }, []);
    const waiting = !offline && (authLoading || (!user && !onPublic) || !painted);
    const shownAt = useRef(0);
    const [leaving, setLeaving] = useState(false);
    const [angle, setAngle] = useState(-Math.PI / 2); // start at the top of the ring

    const boxRef = useRef<HTMLDivElement>(null);
    const angleRef = useRef(angle);
    const draggingRef = useRef(false);
    const rafRef = useRef(0);
    const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => { angleRef.current = angle; }, [angle]);

    // Show on first client render (i.e. each real launch / full reload).
    useEffect(() => {
        const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setNative(!!cap?.isNativePlatform?.());
        // The native app knows the phone's real light/dark setting; ask it first.
        const nativeDark = (window as unknown as { SoloSplash?: { isDark?: () => boolean } }).SoloSplash?.isDark?.();
        setPhoneDark(typeof nativeDark === "boolean" ? nativeDark : (window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true));
        shownAt.current = Date.now();
        setMounted(true);
    }, []);

    // Native: the launch overlay (MainActivity) has been up since the tap. Once this
    // splash has had a moment to paint over it, drop the overlay (a short fade).
    useEffect(() => {
        if (!native || !mounted) return;
        const t = setTimeout(() => {
            (window as unknown as { SoloSplash?: { hide?: () => void } }).SoloSplash?.hide?.();
        }, 250);
        return () => clearTimeout(t);
    }, [native, mounted]);

    const dismiss = useCallback(() => {
        setLeaving(true);
        setTimeout(() => setMounted(false), 500); // let the fade finish
    }, []);

    // Auto-orbit loop (paused while dragging).
    useEffect(() => {
        if (!mounted) return;
        let last = performance.now();
        const tick = (t: number) => {
            const dt = t - last;
            last = t;
            if (!draggingRef.current) {
                const next = angleRef.current + dt * 0.0021; // ~one lap / 3s
                angleRef.current = next;
                setAngle(next);
            }
            rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(rafRef.current);
    }, [mounted]);

    // Leave once the minimum time has passed AND the app is ready (auth resolved) — or
    // after MAX_MS regardless, so a slow or unreachable server can't trap the user here.
    // Playing with the S (dragging it) holds the splash; it resumes when they let go.
    const scheduleLeave = useCallback(() => {
        if (draggingRef.current) return; // held: endDrag restarts the countdown
        if (idleTimer.current) clearTimeout(idleTimer.current);
        const elapsed = Date.now() - shownAt.current;
        const wait = waiting ? Math.max(0, MAX_MS - elapsed) : Math.max(0, MIN_MS - elapsed);
        idleTimer.current = setTimeout(dismiss, wait);
    }, [waiting, dismiss]);

    useEffect(() => {
        if (!mounted) return;
        scheduleLeave();
        return () => { if (idleTimer.current) clearTimeout(idleTimer.current); };
    }, [mounted, scheduleLeave]);

    const moveDrag = useCallback((e: PointerEvent) => {
        const box = boxRef.current;
        if (!box) return;
        const r = box.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const a = Math.atan2(e.clientY - cy, e.clientX - cx);
        angleRef.current = a;
        setAngle(a);
    }, []);

    const endDragRef = useRef<() => void>(() => { });
    const endDrag = useCallback(() => {
        draggingRef.current = false;
        window.removeEventListener("pointermove", moveDrag);
        window.removeEventListener("pointerup", endDragRef.current);
        // let go: give it a beat, then carry on leaving
        if (idleTimer.current) clearTimeout(idleTimer.current);
        idleTimer.current = setTimeout(dismiss, 1200);
    }, [moveDrag, dismiss]);
    useEffect(() => { endDragRef.current = endDrag; }, [endDrag]);

    const startDrag = useCallback((e: React.PointerEvent) => {
        e.preventDefault();
        e.stopPropagation();
        draggingRef.current = true;
        if (idleTimer.current) { clearTimeout(idleTimer.current); idleTimer.current = null; } // let them play
        window.addEventListener("pointermove", moveDrag);
        window.addEventListener("pointerup", endDrag);
    }, [moveDrag, endDrag]);

    useEffect(() => () => {
        window.removeEventListener("pointermove", moveDrag);
        window.removeEventListener("pointerup", endDrag);
    }, [moveDrag, endDrag]);

    if (!mounted) return null;

    const R = 96; // orbit radius (px)
    const x = Math.cos(angle) * R;
    const y = Math.sin(angle) * R;

    return (
        <div
            // On native the OS launch screen follows the phone's light/dark setting
            // (res/values-night), so match that rather than the app's own theme.
            className={`fixed inset-0 z-[200] overflow-hidden flex flex-col items-center justify-center bg-app-light dark:bg-app-dark transition-opacity duration-500 ${leaving ? "opacity-0 pointer-events-none" : "opacity-100"}`}
            style={{
                paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)",
                ...(native ? (phoneDark
                    ? { background: "#050505", ["--fg" as string]: "#ffffff", ["--fg-muted" as string]: "#71717a" }
                    : { background: "#f8f9fb", ["--fg" as string]: "#18181b", ["--fg-muted" as string]: "#52525b" }) : {}),
            }}
        >
            <div className="relative" style={{ width: 240, height: 240, transform: native ? `scale(${NATIVE_SCALE})` : undefined }}>
            {/* ambient glow — breathes */}
            <div className="splash-glow absolute top-1/2 left-1/2 w-[320px] h-[320px] rounded-full bg-indigo-600/15 blur-[100px] pointer-events-none" />

            {/* orbit stage — pops in on launch (not on native: the OS splash is already up at full size) */}
            <div ref={boxRef} className={`${native ? "" : "splash-stage "}relative`} style={{ width: 240, height: 240 }}>
                {/* dashed ring */}
                <svg viewBox="0 0 240 240" className="absolute inset-0 w-full h-full animate-[spin_18s_linear_infinite]">
                    <defs>
                        <linearGradient id="splashRing" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0%" stopColor="#3b82f6" />
                            <stop offset="100%" stopColor="#6366f1" />
                        </linearGradient>
                    </defs>
                    <circle cx="120" cy="120" r="96" fill="none" stroke="url(#splashRing)" strokeWidth="2" strokeDasharray="3 9" strokeLinecap="round" opacity="0.55" />
                </svg>

                {/* wordmark in the center */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className={`${native ? "" : "splash-word "}text-center select-none`}>
                        <p className="text-2xl font-black italic uppercase tracking-tighter text-fg leading-none">
                            Solo<span className="text-accent">Trackr</span>
                        </p>
                        <p className="text-xs font-black uppercase tracking-[0.3em] text-fg-muted mt-2">All Markets · One Place</p>
                    </div>
                </div>

                {/* draggable orbiting "S" */}
                <button
                    onPointerDown={startDrag}
                    aria-label="Drag SoloTrackr"
                    className="absolute left-1/2 top-1/2 w-12 h-12 -ml-6 -mt-6 rounded-2xl bg-brand flex items-center justify-center shadow-lg shadow-indigo-600/40 cursor-grab active:cursor-grabbing touch-none will-change-transform"
                    style={{ transform: `translate(${x}px, ${y}px)` }}
                >
                    <BrandGlyph className="w-7 h-7 text-white pointer-events-none" />
                </button>
            </div>
            </div>

            {/* hint + enter */}
            {/* <div className="mt-10 flex flex-col items-center gap-4">
                <p className="text-xs font-black uppercase tracking-[0.3em] text-zinc-600">Drag the S around the ring</p>
                <button
                    onClick={dismiss}
                    className="px-8 py-3 rounded-2xl bg-white/5 border border-white/10 text-xs font-black uppercase tracking-[0.25em] text-zinc-200 hover:bg-white/10 hover:border-blue-500/40 active:scale-95 transition-all"
                >
                    Enter →
                </button>
            </div> */}
        </div>
    );
}
