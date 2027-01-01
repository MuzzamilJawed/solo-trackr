"use client";

// Registers the offline service worker (public/sw.js) and shows a small pill
// above the tab bar while there is no connection and the app runs on saved
// data. The layout itself never changes.

import { useEffect, useState } from "react";
import { CloudOff } from "lucide-react";

type Mode = "online" | "offline";

export default function OfflineSupport() {
    const [mode, setMode] = useState<Mode>("online");

    useEffect(() => {
        // Production only: in dev a worker would serve stale bundles.
        if ("serviceWorker" in navigator && (process.env.NODE_ENV === "production" || localStorage.getItem("sw.dev") === "1")) {
            navigator.serviceWorker.register("/sw.js").catch(() => { /* unsupported webview */ });
            // Hand the worker every script/style this page already loaded, so the
            // very first visit is enough to open the app offline later.
            navigator.serviceWorker.ready.then(reg => {
                const urls = performance.getEntriesByType("resource").map(e => e.name).filter(u => u.includes("/_next/static/"));
                reg.active?.postMessage({ type: "cache-urls", urls, page: location.pathname });
            }).catch(() => { });
        }

        const sync = () => setMode(navigator.onLine ? "online" : "offline");
        sync();
        window.addEventListener("online", sync);
        window.addEventListener("offline", sync);
        return () => {
            window.removeEventListener("online", sync);
            window.removeEventListener("offline", sync);
        };
    }, []);

    if (mode === "online") return null;
    return (
        <div
            role="status"
            className="fixed left-1/2 -translate-x-1/2 z-[60] bottom-[calc(var(--tabbar-h,0px)+0.75rem)] lg:bottom-4 flex items-center gap-2 whitespace-nowrap rounded-full bg-zinc-900/90 dark:bg-zinc-800/95 text-white text-sm font-medium pl-3 pr-4 py-2 shadow-lg backdrop-blur"
        >
            <CloudOff className="w-4 h-4 shrink-0" aria-hidden /> Offline · showing saved data
        </div>
    );
}
