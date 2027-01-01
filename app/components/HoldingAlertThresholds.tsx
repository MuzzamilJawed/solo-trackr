"use client";

import { useEffect, useState } from "react";
import { DEFAULT_RULES, loadRules, saveRules, type HoldingAlertRules } from "../lib/holdingAlertRules";

// Settings > Alert Settings: when should a stock you hold notify you? One rule set
// for every holding. Saved as you type.
export default function HoldingAlertThresholds() {
    const [rules, setRules] = useState<HoldingAlertRules>(DEFAULT_RULES);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setRules(loadRules());
        setReady(true);
    }, []);

    const update = (patch: Partial<HoldingAlertRules>) => {
        const next = { ...rules, ...patch };
        setRules(next);
        saveRules(next);
    };
    const num = (v: string) => Math.max(0, Math.min(1000, parseFloat(v) || 0));

    if (!ready) return null;

    return (
        <div>
            <div className="flex items-center justify-between gap-4 min-h-14 py-2 border-b border-zinc-100 dark:border-white/5" title="A pop-up when a stock you hold passes a limit, has news, or a dividend cut-off is near. Set a limit to 0 to turn that rule off.">
                <p className="text-sm font-semibold text-fg">Holding notifications</p>
                <button
                    type="button"
                    role="switch"
                    aria-checked={rules.enabled}
                    aria-label="Holding notifications"
                    onClick={() => update({ enabled: !rules.enabled })}
                    className={`relative w-11 h-6 rounded-full transition-colors duration-200 shrink-0 before:absolute before:-inset-2.5 before:content-[''] ${rules.enabled ? "bg-accent" : "bg-zinc-300 dark:bg-zinc-700"}`}
                >
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200 ${rules.enabled ? "translate-x-5" : ""}`} />
                </button>
            </div>

            <div className={rules.enabled ? "" : "opacity-50 pointer-events-none"} aria-disabled={!rules.enabled}>
                {([
                    ["stopLoss", "Stop-loss", "Down this % from your average cost (0 = off)"],
                    ["target", "Target", "Up this % from your average cost (0 = off)"],
                    ["dayMove", "Big day move", "Moves this % in one day (0 = off)"],
                ] as const).map(([k, label, hint]) => (
                    <label key={k} title={hint} className="flex items-center justify-between gap-4 min-h-14 py-2 border-b last:border-b-0 border-zinc-100 dark:border-white/5">
                        <span className="text-sm font-medium text-fg">{label}</span>
                        <span className="relative w-28 shrink-0">
                            <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="any"
                                value={rules[k]}
                                onChange={e => update({ [k]: num(e.target.value) } as Partial<HoldingAlertRules>)}
                                aria-label={`${label} percent`}
                                className="field num !min-h-11 sm:!min-h-10 text-right !pr-8"
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-medium text-fg-2 pointer-events-none">%</span>
                        </span>
                    </label>
                ))}
            </div>
        </div>
    );
}
