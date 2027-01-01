"use client";

import HoldingAlertThresholds from "../components/HoldingAlertThresholds";
import {
  Check, Settings, SlidersHorizontal, Coins, Bell, LayoutGrid, ShieldCheck,
  Sun, Moon, BellRing, ChevronRight, TrendingUp, Globe, ArrowRightLeft, Bitcoin, Gem, Fuel, Star, Briefcase, Wallet, RotateCcw, Volume2,
  type LucideIcon,
} from "lucide-react";
import PageHeader from "../components/PageHeader";
import Link from "next/link";

import { useState, useEffect, useCallback, useRef } from "react";
import { useTheme } from "next-themes";
import { useSettings } from "../context/SettingsContext";
import { useToast } from "../context/ToastContext";
import { useConfirm } from "../context/ConfirmContext";
import { MODULES, DEFAULT_MODULES, isModuleEnabled } from "../lib/modules";
import { CURRENCIES, DEFAULT_CURRENCIES, DEFAULT_CURRENCY, normalizeCurrencies } from "../lib/currency";

type TabId = "general" | "currency" | "alerts" | "modules" | "data";
const TABS: { id: TabId; label: string; desc: string; icon: LucideIcon }[] = [
  { id: "general", label: "General", desc: "Theme and refresh", icon: SlidersHorizontal },
  { id: "currency", label: "Currency", desc: "Display currencies", icon: Coins },
  { id: "alerts", label: "Alerts", desc: "Notifications and thresholds", icon: Bell },
  { id: "modules", label: "Modules", desc: "Markets and tools you use", icon: LayoutGrid },
  { id: "data", label: "Data & reset", desc: "Privacy and defaults", icon: ShieldCheck },
];
const isTab = (v: string): v is TabId => TABS.some(t => t.id === v);

const MODULE_ICONS: Record<string, LucideIcon> = {
  stocks: TrendingUp, nasdaq: Globe, forex: ArrowRightLeft, crypto: Bitcoin, metals: Gem,
  oil: Fuel, watchlist: Star, portfolio: Briefcase, expenses: Wallet,
};

/** Accessible on/off switch used by every toggle row. */
function Switch({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      className={`relative w-11 h-6 rounded-full transition-colors duration-200 shrink-0 before:absolute before:-inset-2.5 before:content-[''] ${on ? "bg-accent" : "bg-zinc-300 dark:bg-zinc-700"}`}
    >
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200 ${on ? "translate-x-5" : ""}`} />
    </button>
  );
}

/** One setting row: icon + label on the left, control on the right (phones too). */
function Row({ label, help, htmlFor, icon: Icon, children }: { label: string; help?: string; htmlFor?: string; icon?: LucideIcon; children: React.ReactNode }) {
  const Label = htmlFor ? "label" : "p";
  return (
    <div className="flex items-center justify-between gap-4 min-h-14 py-2 border-b last:border-b-0 border-zinc-100 dark:border-white/5">
      <div className="flex items-center gap-3 min-w-0">
        {Icon && <span className="w-9 h-9 rounded-xl bg-accent/10 text-accent flex items-center justify-center shrink-0" aria-hidden><Icon className="w-[18px] h-[18px]" /></span>}
        <Label {...(htmlFor ? { htmlFor } : {})} title={help} className="block text-sm font-semibold text-fg truncate">{label}</Label>
      </div>
      <div className="shrink-0 flex items-center">{children}</div>
    </div>
  );
}

export default function SettingsPage() {
  // resolvedTheme: an earlier "system" choice still lights the matching icon.
  const { resolvedTheme: theme, setTheme } = useTheme();
  const { settings, updateSettings: saveSettings } = useSettings();
  // "Changes save automatically" needs proof: every change flashes a small
  // "Saved" tick in the header for a moment.
  const [savedAt, setSavedAt] = useState(0);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashSaved = useCallback(() => {
    setSavedAt(Date.now());
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSavedAt(0), 2200);
  }, []);
  const updateSettings = useCallback((patch: Parameters<typeof saveSettings>[0]) => {
    saveSettings(patch);
    flashSaved();
  }, [saveSettings, flashSaved]);
  useEffect(() => () => { if (savedTimer.current) clearTimeout(savedTimer.current); }, []);
  const { info } = useToast();
  const confirm = useConfirm();
  const [mounted, setMounted] = useState(false);
  const [tab, setTabState] = useState<TabId>("general");

  // The open tab lives in the URL hash (#alerts) so it survives reloads and
  // can be linked to; Back returns to the previous tab.
  useEffect(() => {
    setMounted(true);
    const read = () => {
      const h = window.location.hash.slice(1);
      setTabState(isTab(h) ? h : "general");
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const setTab = useCallback((id: TabId) => {
    setTabState(id);
    if (window.location.hash.slice(1) !== id) window.history.pushState(null, "", `#${id}`);
  }, []);

  const handleReset = async () => {
    const ok = await confirm({
      title: "Reset all settings?",
      message: "Currencies, theme, refresh rate, alerts and modules go back to their defaults. Your portfolio and watchlists are not affected.",
      confirmLabel: "Reset",
      destructive: true,
    });
    if (!ok) return;
    updateSettings({
      currency: DEFAULT_CURRENCY,
      currencies: [...DEFAULT_CURRENCIES],
      refreshInterval: 30,
      notifications: true,
      soundAlerts: false,
      priceAlerts: true,
      modules: { ...DEFAULT_MODULES },
    });
    setTheme("dark");
    info("Settings restored to defaults");
  };

  // Enabled display currencies. Turning one off can't leave the list empty, and
  // the default currency always follows the list.
  const enabledCurrencies = normalizeCurrencies(settings.currencies, settings.currency);
  const toggleCurrency = (code: string) => {
    const on = enabledCurrencies.includes(code);
    if (on && enabledCurrencies.length === 1) {
      info("Keep at least one display currency");
      return;
    }
    const next = normalizeCurrencies(on ? enabledCurrencies.filter(c => c !== code) : [...enabledCurrencies, code], "");
    updateSettings({ currencies: next, currency: next.includes(settings.currency) ? settings.currency : next[0] });
  };

  const toggleModule = (key: string) => {
    const current = settings.modules || {};
    updateSettings({ modules: { ...current, [key]: !isModuleEnabled(current, key) } });
  };
  const enabledCount = MODULES.filter(m => isModuleEnabled(settings.modules, m.key)).length;
  const current = TABS.find(t => t.id === tab)!;
  const themeValue = mounted ? (theme ?? "dark") : "dark";

  return (
    <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))] text-fg">
      <PageHeader
        title="Settings"
        icon={<Settings />}
        subtitle="Changes save automatically"
        childrenClassName="lg:hidden"
        actions={
          <span role="status" aria-live="polite" className={`inline-flex items-center gap-1 text-xs font-semibold text-up transition-opacity duration-300 ${savedAt ? "opacity-100" : "opacity-0"}`}>
            {savedAt ? <><Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden /> Saved</> : null}
          </span>
        }
      >
        {/* Phone / tablet: icon tabs in the sticky header. */}
        <div className="segmented !flex w-full !p-1 gap-0.5" role="tablist" aria-label="Settings sections">
          {TABS.map(t => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}-m`}
              aria-selected={tab === t.id}
              aria-controls="settings-panel"
              aria-label={t.label}
              title={t.label}
              onClick={() => setTab(t.id)}
              className="flex-1 min-w-0 !px-0.5 sm:!px-3 !h-auto !py-1.5 sm:!py-0 sm:!h-9 inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5"
            >
              <t.icon className="w-[18px] h-[18px] sm:w-4 sm:h-4 shrink-0" aria-hidden />
              {/* Phones: icon over a short label on every tab. */}
              <span className="text-[11px] sm:text-sm leading-tight whitespace-nowrap">{t.label.replace(" & reset", "")}</span>
            </button>
          ))}
        </div>
      </PageHeader>

      <main className="page-shell mx-auto p-4 sm:p-6 lg:p-8">
        <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-6 xl:max-w-5xl">
          {/* Desktop: vertical tab list. */}
          <nav className="hidden lg:block" aria-label="Settings sections">
            <div className="card p-2 sticky top-28" role="tablist" aria-orientation="vertical">
              {TABS.map(t => {
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    id={`tab-${t.id}`}
                    aria-selected={active}
                    aria-controls="settings-panel"
                    onClick={() => setTab(t.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${active ? "bg-accent/10 dark:bg-accent/15 text-accent" : "text-fg-2 hover:bg-zinc-100 dark:hover:bg-white/5 hover:text-fg"}`}
                  >
                    <t.icon className="w-[18px] h-[18px] shrink-0" aria-hidden />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{t.label}</span>
                      <span className={`block text-xs truncate ${active ? "text-accent/80" : "text-fg-muted"}`}>{t.desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>

          <section id="settings-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="card px-4 py-2 sm:px-6 sm:py-3 lg:p-6 min-w-0">
            <div className="hidden lg:flex items-center gap-3 pb-5 mb-5 border-b border-zinc-100 dark:border-white/5">
              <span className="w-10 h-10 rounded-xl bg-accent/10 text-accent flex items-center justify-center shrink-0" aria-hidden>
                <current.icon className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h2 className="section-title text-fg">{current.label}</h2>
                <p className="page-subtitle">{current.desc}</p>
              </div>
            </div>

            {tab === "general" && (
              <div>
                <Row label="Theme" help="Light or dark" icon={Sun}>
                  <div className="segmented" role="radiogroup" aria-label="Theme">
                    {([["light", "Light", Sun], ["dark", "Dark", Moon]] as const).map(([v, l, Icon]) => (
                      <button key={v} type="button" role="radio" aria-checked={themeValue === v} aria-pressed={themeValue === v} onClick={() => { setTheme(v); flashSaved(); }} title={l} aria-label={l} className="!px-4 inline-flex items-center justify-center">
                        <Icon className="w-4 h-4" aria-hidden />
                      </button>
                    ))}
                  </div>
                </Row>
                <Row label="Auto-refresh" help="How often live prices update. 30 seconds or more keeps long sessions light." htmlFor="set-refresh" icon={RotateCcw}>
                  <select id="set-refresh" value={settings.refreshInterval} onChange={(e) => updateSettings({ refreshInterval: parseInt(e.target.value) })} className="field !w-auto !min-h-11 sm:!min-h-10 !text-sm !pl-3 !pr-8 max-w-[10.5rem] sm:max-w-none sm:min-w-[12rem]">
                    <option value="1">1 second</option>
                    <option value="5">5 seconds</option>
                    <option value="10">10 seconds</option>
                    <option value="30">30 seconds</option>
                    <option value="60">1 minute</option>
                    <option value="120">2 minutes</option>
                    <option value="300">5 minutes</option>
                  </select>
                </Row>
              </div>
            )}

            {tab === "currency" && (
              <div>
                <div className="pt-3 lg:pt-0 pb-4 border-b border-zinc-100 dark:border-white/5">
                  <p id="set-currencies" className="text-sm font-semibold text-fg mb-3">Display currencies</p>
                  {/* A grid of check chips: a wrapping segmented bar read as one
                      ragged control and hid which currencies were on. */}
                  <div role="group" aria-labelledby="set-currencies" className="grid grid-cols-2 min-[420px]:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2">
                    {CURRENCIES.map(({ code, name, symbol }) => {
                      const on = enabledCurrencies.includes(code);
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => toggleCurrency(code)}
                          aria-pressed={on}
                          title={name}
                          className={`flex items-center gap-2.5 min-h-12 px-3 py-2 rounded-xl border text-left transition-colors ${on
                            ? "border-accent/40 bg-accent/[0.06] dark:bg-accent/10"
                            : "border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/20"}`}
                        >
                          <span className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 border ${on ? "bg-accent border-accent text-white" : "border-zinc-300 dark:border-white/20"}`} aria-hidden>
                            {on && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                          </span>
                          <span className="min-w-0">
                            <span className="flex items-baseline gap-1.5 text-sm font-semibold text-fg">
                              {code}
                              {symbol.trim() !== code && <span className="num text-xs font-medium text-fg-muted">{symbol.trim()}</span>}
                            </span>
                            <span className="block text-xs text-fg-muted truncate">{name}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <Row label="Opens in" help="Screens open in this currency" htmlFor="set-default-currency" icon={Coins}>
                  <select id="set-default-currency" value={settings.currency} onChange={(e) => updateSettings({ currency: e.target.value })} className="field !w-auto !min-h-11 sm:!min-h-10 !text-sm !pl-3 !pr-8 max-w-[10.5rem] sm:max-w-none sm:min-w-[12rem]">
                    {enabledCurrencies.map(code => (
                      <option key={code} value={code}>{code}</option>
                    ))}
                  </select>
                </Row>
              </div>
            )}

            {tab === "alerts" && (
              <div>
                <div className="border-b border-zinc-100 dark:border-white/5">
                {([
                  { key: "notifications", label: "Notifications", desc: "In-app alerts while SoloTrackr is open", icon: Bell },
                  { key: "soundAlerts", label: "Sound", desc: "Play a sound on price events", icon: Volume2 },
                  { key: "priceAlerts", label: "Price alerts", desc: "Notify when a threshold is crossed", icon: TrendingUp },
                ] as const).map(({ key, label, desc, icon }) => {
                  const on = !!(settings as any)[key];
                  return (
                    <Row key={key} label={label} help={desc} icon={icon}>
                      <Switch on={on} label={label} onToggle={() => updateSettings({ [key]: !on })} />
                    </Row>
                  );
                })}
                </div>
                <Link href="/alerts" className="flex items-center justify-between gap-4 min-h-14 py-2 border-b border-zinc-100 dark:border-white/5 group">
                  <span className="flex items-center gap-3">
                    <span className="w-9 h-9 rounded-xl bg-accent/10 text-accent flex items-center justify-center shrink-0" aria-hidden><BellRing className="w-[18px] h-[18px]" /></span>
                    <span className="text-sm font-semibold text-fg">Manage price alerts</span>
                  </span>
                  <ChevronRight className="w-5 h-5 text-fg-muted group-hover:text-accent" aria-hidden />
                </Link>
                <p className="eyebrow mt-6 mb-1">Your holdings</p>
                <HoldingAlertThresholds />
              </div>
            )}

            {tab === "modules" && (
              <div>
                <p className="page-subtitle my-3 lg:mt-0" title="Hidden modules leave the menu and the dashboard"><span className="num font-semibold text-fg">{enabledCount}</span> of {MODULES.length} on</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3 pb-3 lg:pb-0">
                  {MODULES.map(({ key, label, desc }) => {
                    const on = isModuleEnabled(settings.modules, key);
                    const Icon = MODULE_ICONS[key] ?? LayoutGrid;
                    return (
                      <div key={key} className={`card-inset flex items-center gap-3 px-3.5 py-3 transition-opacity ${on ? "" : "opacity-60"}`}>
                        <Icon className={`w-5 h-5 shrink-0 ${on ? "text-accent" : "text-fg-subtle"}`} aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-fg truncate">{label}</p>
                          <p className="text-xs text-fg-muted line-clamp-2">{desc}</p>
                        </div>
                        <Switch on={on} label={label} onToggle={() => toggleModule(key)} />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === "data" && (
              <div>
                <ul className="space-y-3 py-3 lg:pt-0 pb-4 border-b border-zinc-100 dark:border-white/5">
                  {[
                    "Settings are saved to your account and cached on this device.",
                    "Your profile, watchlists and portfolio are stored with your SoloTrackr account.",
                    "Market data comes from public sources and may be delayed.",
                  ].map((item, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-sm text-fg-2">
                      <ShieldCheck className="w-4 h-4 mt-0.5 text-fg-muted shrink-0" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
                <div className="pt-4 flex items-center justify-between gap-4">
                  <p className="text-sm font-semibold text-fg" title="Currencies, theme, refresh, alerts and modules. Portfolio and watchlists stay.">Reset to defaults</p>
                  <button type="button" onClick={handleReset} className="btn btn-secondary shrink-0">
                    <RotateCcw className="w-4 h-4" aria-hidden /> Reset
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
