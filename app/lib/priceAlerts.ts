// Price alerts for any asset the app prices (PSX, NASDAQ, crypto, forex,
// gold / silver / energy). Stored in this browser like the other per-device
// preferences; <PriceAlertWatcher> checks them against live prices app-wide.
//
// A target is kept in the currency it was entered in (PKR or USD) and compared
// in that currency, so it means exactly what the user typed.

import type { AssetType } from "./prices";

export const PRICE_ALERTS_KEY = "price-alerts.v1";
export const PRICE_ALERTS_EVENT = "price-alerts";

export type AlertCondition = "above" | "below";

export interface PriceAlert {
    id: string;
    assetType: AssetType;
    symbol: string;
    name: string;
    condition: AlertCondition;
    target: number;
    currency: "PKR" | "USD";
    createdAt: number;
    /** When the price last reached the target (cleared if it moves back). */
    triggeredAt: number | null;
}

const hasWindow = () => typeof window !== "undefined";

export function loadPriceAlerts(): PriceAlert[] {
    if (!hasWindow()) return [];
    try {
        migrateOilAlerts();
        const raw = localStorage.getItem(PRICE_ALERTS_KEY);
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
}

export function savePriceAlerts(list: PriceAlert[]): void {
    if (!hasWindow()) return;
    try {
        localStorage.setItem(PRICE_ALERTS_KEY, JSON.stringify(list));
        window.dispatchEvent(new CustomEvent(PRICE_ALERTS_EVENT));
    } catch { /* storage full / private mode */ }
}

export const makeAlertId = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

export function addPriceAlert(a: Omit<PriceAlert, "id" | "createdAt" | "triggeredAt">): PriceAlert {
    const alert: PriceAlert = { ...a, id: makeAlertId(), createdAt: Date.now(), triggeredAt: null };
    savePriceAlerts([alert, ...loadPriceAlerts()]);
    return alert;
}

export function removePriceAlert(id: string): void {
    savePriceAlerts(loadPriceAlerts().filter(a => a.id !== id));
}

export const isHit = (a: Pick<PriceAlert, "condition" | "target">, price: number) =>
    a.condition === "above" ? price >= a.target : price <= a.target;

/** Symbol used in the price book for an energy contract from the oil feed. */
export const energySymbol = (key: string) =>
    key === "crudeOil" ? "WTI" : key === "brentOil" ? "BRENT" : key.toUpperCase();

// One-time move of the old oil-only alerts (USD targets) into this store.
const OLD_OIL_KEY = "oil-price-alerts";
function migrateOilAlerts() {
    const raw = localStorage.getItem(OLD_OIL_KEY);
    if (!raw) return;
    try {
        const old = JSON.parse(raw) as { id: string; key: string; name: string; condition: AlertCondition; targetUsd: number; createdAt: number }[];
        const cur = JSON.parse(localStorage.getItem(PRICE_ALERTS_KEY) || "[]") as PriceAlert[];
        const moved: PriceAlert[] = (Array.isArray(old) ? old : []).map(o => ({
            id: o.id, assetType: "COMMODITY", symbol: energySymbol(o.key), name: o.name,
            condition: o.condition, target: o.targetUsd, currency: "USD", createdAt: o.createdAt || Date.now(), triggeredAt: null,
        }));
        localStorage.setItem(PRICE_ALERTS_KEY, JSON.stringify([...moved, ...cur]));
    } catch { /* unreadable: drop it */ }
    localStorage.removeItem(OLD_OIL_KEY);
}
