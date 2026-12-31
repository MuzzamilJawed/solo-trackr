# SoloTrackr design system

The rules every screen follows, on web and in the Android app (same code, WebView). Tokens and classes live in `app/globals.css`; components in `app/components/`; chart colours in `app/lib/chartTheme.ts`.

## Principles

1. **Data first.** The number is the hero; chrome is quiet. One accent colour (blue) for action and selection; green/red only for gains/losses.
2. **One way to do each thing.** One header, one section title, one button set, one change badge, one chart palette. If you are writing `bg-blue-600 ... rounded-2xl ... font-black` by hand, there is a class for it.
3. **Calm type.** Upright headings in title/sentence case. The italic, uppercase, font-black look belongs only to the SoloTrackr wordmark.
4. **Same in both themes.** Every colour must read on white and on `#050505`. No light-only greys (e.g. a `#e4e4e7` chart grid in dark mode).
5. **Phone is first-class.** 390px wide, 44px touch targets, no horizontal page scroll, no text under 11px, nothing hidden behind the bottom tab bar.

## Tokens (`globals.css`)

| Token | Use | Tailwind |
|---|---|---|
| `--up` / `--down` / `--flat` | gains / losses / unchanged | `text-up`, `bg-up/10`, `text-down`, `text-flat` |
| `--accent`, `--accent-strong` | primary buttons, selected state, links, icons in titles | `text-accent`, `bg-accent` |
| `--text-muted` | secondary text, labels | via `.eyebrow`, `.page-subtitle` |
| `--chart-grid`, `--chart-axis` | chart grid and axes | read through `useChartTheme()` |
| `--color-app-dark` | dark page background | `dark:bg-app-dark` |
| `--color-app-light` (#f1f4f9) | light page canvas, behind the cards | `bg-app-light dark:bg-app-dark` on every page root |

Do not use `text-green-*`, `text-emerald-*`, `text-red-*`, `text-rose-*` for market moves. Status colours (warning amber, error red in banners) are fine.

## Typography classes

| Class | What | Size |
|---|---|---|
| `.page-title` | the page's h1 (via `PageHeader`) | 22 → 28px, 800 |
| `.page-subtitle` | one sentence under a title | 13px muted |
| `.section-title` | h2 above a group (via `SectionHeader`) | 17 → 19px, 700 |
| `.eyebrow` | small uppercase label above a value / column header | 11px, 600, 0.06em |
| `.num` | every price, amount, %, count in data | Geist Mono, tabular, upright |
| `.kpi-value` | the big number on a stat tile | 24 → 28px, 700 |

Minimum text size is 11px. `tracking-widest` / `tracking-[0.2em]` + `font-black` on labels is replaced by `.eyebrow`.

## Components

- **`PageHeader`** `({ title, icon, subtitle, actions, children })` — the sticky header on every screen. Title in title case ("Technical analysis", "My watchlists"), no split two-colour words. `actions` holds currency toggle / FreshnessBadge / refresh — the `FreshnessBadge` always goes here, not in the page body. `children` for a sticky tab row.
- **`SectionHeader`** `({ title, icon, subtitle, action: {label, href}, right })` — above every group of cards. Action label in sentence case ("View all"), not "VIEW REFINERY →".
- **`ChangeBadge`** `({ value, decimals, variant: "text" | "pill", suffix })` — every percentage or absolute move. Handles flat (0.00 → grey "–"), arrows ▲▼, sign, screen-reader text.
- **Cards** — `.card` (sections, tiles), `.card-float` (menus, popovers), `.card-inset` (nested), `.card-empty` (empty states). Padding `p-4 sm:p-6`; nested `p-3 sm:p-4`.
- **Buttons** — `.btn` + `.btn-primary | .btn-secondary | .btn-ghost | .btn-danger`, size `.btn-sm | .btn-lg`. Labels in sentence case, not uppercase-tracked.
- **Segmented control** — `<div className="segmented" role="tablist|group">` with buttons carrying `aria-pressed` or `aria-selected`. For timeframes (1H/1D/1W/1M), view toggles, sub-tabs.
- **Inputs** — `.field` (16px text: no iOS zoom).
- **Tables** — `<table className="data-table">`, numeric cells `className="num"` (right-aligned). On phones, prefer a card list below `sm` for tables wider than the screen, or wrap in `overflow-x-auto` with a visible edge fade.
- Existing, keep using: `StatCard`, `PriceCard`, `FreshnessBadge`, `LoadErrorBanner`, `SymbolPicker`, `PageSkeleton`, `ConfirmContext`.

## Charts (`lib/chartTheme.ts`)

- `const ct = useChartTheme()` in any chart component. Use `ct.up` / `ct.down` for candles, bars and P/L; `ct.accent` for a single series; `ct.series[i]` for categories; `ASSET_COLORS[type]` for asset-class splits; `ct.grid`, `ct.tick`, `ct.tooltip` for Recharts axes/grid/tooltip; `ct.ma` for moving-average overlays.
- No hard-coded hex in chart code. No pastel palettes. Same up/down green/red as the rest of the app.
- Axis labels ≥ 11px. Tooltips use `contentStyle={ct.tooltip}`.
- Give every chart a title (SectionHeader or card heading), units in the axis or title (PKR, USD, %), and an empty / loading state the same height as the chart.
- lightweight-charts: background transparent (sits on the card), grid `ct.grid`, text `ct.axis`, up/down `ct.up`/`ct.down`.

## Layout

- Page: `<div className="min-h-screen bg-app-light dark:bg-app-dark">` → `PageHeader` → `<main className="page-shell mx-auto p-4 sm:p-8 space-y-6 sm:space-y-8">`.
- Grids of tiles: 2 columns on phones for small KPIs, 1 for wide cards; `.card-grid` for stock cards.
- Bottom spacing: the shell already pads for the tab bar; fixed bottom UI adds `var(--tabbar-h)`.
- No marketing / promo banners inside the signed-in app.

## Numbers

- **Prices:** PKR is prefixed `"Rs "` (with a space; `currencySymbol("PKR")`, never `"Rs."` or `"PKR "`). On overview tiles show whole units at ≥ 1,000 (`Rs 418,991`), otherwise 2 decimals (`Rs 49.40`).
- **Zero moves are flat:** a value that rounds to zero at the shown precision gets no sign (`0.00`, never `+0.00`).
- **Total P/L %** is only shown when there is no realized P/L — `computePortfolioTotals().totalPct` (`lib/portfolio.ts`) is `null` otherwise, because realized gains have no honest cost base to divide by. Show the amount alone in that case.

## Writing

Sentence case for buttons, labels, subtitles ("Add to watchlist", "Last updated 10:42"). Plain words over jargon ("Market overview", not "Strategic market intelligence"; "Price chart", not "Price action terminal").

## Glass 2.0 surfaces

The app uses a restrained glass style, defined once in `app/globals.css`:

- **Background wash:** `body::before` paints a faint blue / violet / cyan gradient fixed behind everything. Page roots stay transparent (no `bg-app-light`) so it shows through. Keep solid `bg-app-light dark:bg-app-dark` only for full-screen overlays (splash, full-screen heatmap).
- **Cards** (`.card`, `.card-inset`, `.card-empty`): translucent fills (`--glass-card`, `--glass-inset`) with a hairline edge and an inner top highlight. No blur: they only sit over the smooth wash, so blur would cost performance on phones without any visible gain.
- **Floating layers** (`.card-float`, `.page-header`, `.glass-chrome` for sidebar, bottom nav, menu button and drawers): translucent plus `backdrop-filter: var(--glass-blur)`. Browsers without backdrop-filter fall back to near-solid fills.
- **Controls:** `.segmented` uses `--glass-control`; `.field` and `.btn-secondary` are about 75% white with a hairline edge.
- **Rules:** text never sits on a surface below about 70% opacity; don't add `backdrop-blur` to ordinary cards; use the `--glass-*` tokens instead of raw `bg-white` / `dark:bg-zinc-900` on new surfaces.
