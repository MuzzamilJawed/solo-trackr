"use client";

// App-wide price alert checker. Mounted once in the app shell, so an alert set
// on any screen fires wherever the user is. Fetches only the feeds the active
// alerts need, once a minute, and notifies once each time a target is reached
// (in-app toast, plus a system notification where the device allows it).

import { useEffect, useRef } from "react";
import { useSettings } from "../context/SettingsContext";
import { useToast } from "../context/ToastContext";
import { fetchAllPrices, priceIn, priceKey, type AssetType } from "../lib/prices";
import { loadPriceAlerts, savePriceAlerts, isHit, PRICE_ALERTS_EVENT } from "../lib/priceAlerts";

const CHECK_MS = 60_000;

const fmt = (v: number, cur: "PKR" | "USD") =>
    `${cur === "PKR" ? "Rs " : "$"}${v.toLocaleString(undefined, { maximumFractionDigits: v >= 100 ? 0 : v >= 1 ? 2 : 4 })}`;

export default function PriceAlertWatcher() {
    const { settings } = useSettings();
    const { info } = useToast();
    const enabled = settings.priceAlerts !== false && settings.notifications !== false;
    const running = useRef(false);
    const again = useRef(false);

    useEffect(() => {
        if (!enabled) return;
        let alive = true;

        const check = async () => {
            if (running.current) { again.current = true; return; }   // run once more when this one ends
            const active = loadPriceAlerts();
            if (active.length === 0) return;
            running.current = true;
            try {
                const types = Array.from(new Set(active.map(a => a.assetType))) as AssetType[];
                const book = await fetchAllPrices({ types });
                if (!alive) return;
                let changed = false;
                const fired: string[] = [];
                // Re-read: the list may have changed while prices loaded.
                const next = loadPriceAlerts().map(a => {
                    const price = priceIn(book.map[priceKey(a.assetType, a.symbol)], a.currency, book.rate);
                    if (price == null || !Number.isFinite(price)) return a;
                    const hit = isHit(a, price);
                    if (hit && !a.triggeredAt) {
                        changed = true;
                        fired.push(`${a.symbol} is ${a.condition === "above" ? "at or above" : "at or below"} ${fmt(a.target, a.currency)} — now ${fmt(price, a.currency)}`);
                        return { ...a, triggeredAt: Date.now() };
                    }
                    if (!hit && a.triggeredAt) { changed = true; return { ...a, triggeredAt: null }; }   // re-arms
                    return a;
                });
                if (changed) savePriceAlerts(next);
                fired.forEach(msg => {
                    info(`🔔 ${msg}`, 12_000);
                    try {
                        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
                            new Notification("Price alert", { body: msg, icon: "/icons/icon-192.png", tag: msg });
                        }
                    } catch { /* not supported in this webview */ }
                });
            } catch { /* next tick */ } finally {
                running.current = false;
                if (again.current && alive) { again.current = false; setTimeout(check, 0); }
            }
        };

        const first = setTimeout(check, 4000);
        const every = setInterval(check, CHECK_MS);
        // A new alert is checked straight away.
        const onChange = () => setTimeout(check, 500);
        window.addEventListener(PRICE_ALERTS_EVENT, onChange);
        return () => { alive = false; clearTimeout(first); clearInterval(every); window.removeEventListener(PRICE_ALERTS_EVENT, onChange); };
    }, [enabled, info]);

    return null;
}
