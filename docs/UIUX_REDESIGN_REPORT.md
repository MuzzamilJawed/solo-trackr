# SoloTrackr UI/UX redesign — audit report and implementation prompt

Date: 2026-12-30. Scope: all 26 signed-in screens + login, web (1440px) and Android app (390px), dark and light.
Method: every screen captured with Playwright at 2 widths × 2 themes with computed-style metrics (font sizes, sub-11px text, uppercase-tracked labels, ad-hoc surfaces, button styles, horizontal overflow); four parallel read-only audit agents (shell/overview, PSX, global markets, money) reviewed screenshots + code. Rules the fixes follow: [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md).

## 1. Summary

The app has one card system (from the October pass) but no shared type, colour or component rules on top of it, so every screen re-invents its header, buttons, tabs, change colours and charts. The result reads as "loud" (italic uppercase font-black everywhere, 573 tracked-out micro labels) and inconsistent (5+ greens, 3 chart palettes), and on phones a lot of it is too small or cut off. A few screens also show **fabricated data as real**, which matters more than any styling.

| Measure (before) | Value |
|---|---|
| Hand-built page headers | 25 pages, ~12 different h1 class strings, all `font-black italic uppercase`, mostly two-colour |
| Uppercase tracked labels (`tracking-widest` / `[0.2em]`) | 573 in code; up to 615 per screen (opportunities) |
| Text under 11px | up to 668 per screen (opportunities); 7–8px badges in portfolio, admin, watchlist, StockCard |
| Gain/loss colours | `green-400/500/600`, `emerald-400/500/600`, `red-400/500`, mixed `>= 0 ⇒ green` (0.00% shown green); only 5 files use `lib/change.ts` |
| Chart palettes | 3 hard-coded (portfolio, expenses pastels, TradingChart) + per-page hex; expenses grid light grey in dark mode |
| Buttons | no shared style; 151 `bg-blue-600`, 15 indigo, emerald saves; up to 9 button styles on one screen |
| Horizontal page overflow | none at 390px (good) — but wide tables are clipped inside cards with no cue |

## 2. Highest-priority findings

**Trust (fix first)**
1. NASDAQ index tiles are hard-coded constants and the index chart is `Math.random` (`nasdaq/page.tsx:54-58, 81-106`).
2. Forex chart is random candles; "Volatility" is `Math.random()`, "Spread"/"Liquidity" are constants (`forex/page.tsx:121-154, 319-323`).
3. Oil detail support/resistance is price × 0.94 / 1.07 (`oil/[symbol]/page.tsx:153-154`); metals calculator shows a fixed "Base spread 0.05%".
4. Stock report shows a SELL verdict next to "+20% upside / Undervalued / Analyst fair value" while saying there is no analyst coverage.
5. NASDAQ detail shows "Rs.190.5" for a USD stock (StockCard default `Rs.`).
6. Units: stock page labels "PKR (Millions)" and "Mkt cap (000's)" while the report shows the same figures as M/B — needs a data check (not changed in this pass).

**Phone usability**
7. Dashboard section tabs (Overview/PSX/Markets/Watchlist) sit *under* the bottom tab bar — unreachable.
8. Holding-alert notification covers the page header and first KPI row on phones.
9. Wide tables (portfolio reports 760px, admin users, financial history) are clipped with no scroll cue.
10. Portfolio holding cards ~316px each (6 holdings ≈ 2,950px page); NASDAQ list ≈ 2,400px for 15 rows.
11. Touch targets under 44px: StockCard icon buttons 28px, CompareTray chips, watchlist remove "×" overlapping the card.

**Consistency / visual noise**
12. Headings styled like the logo on every screen; jargon copy ("Satellite velocity terminal", "Reset pipeline", "Strategic roadmap", "Detailed audit", "Configuration hub").
13. Numbers in italic heavy mono, clipped ("Rs.13,401,45"), formatted 4 different ways ("Rs.19.2", "RS.276.8", "Rs 274.94", "PKR 274.94"); sign after currency ("Rs.-67,956").
14. Marketing/promo blocks inside the app (dashboard "Strategic market intelligence" banner, settings "Pro tip", decorative glow blobs, 160px watermark text).
15. Asset-class colours disagree between badges and charts, and used red/green (COMMODITY red, FOREX green).

## 3. Foundation (done before implementation)

- Tokens `--up/--down/--flat/--accent/--text-muted/--chart-*` (light + dark) → Tailwind `text-up`, `bg-down/10`, `text-accent`…
- Classes: `.page-title .page-subtitle .section-title .eyebrow .num .kpi-value`, `.btn(-primary|-secondary|-ghost|-danger|-sm|-lg)`, `.link-action`, `.segmented`, `.chg(-up|-down|-flat|-pill)`, `.field`, `.data-table`, `.table-scroll`, `.page-header`.
- Components: `PageHeader`, `SectionHeader`, `ChangeBadge` (percent and money modes), `lib/chartTheme.ts` (`useChartTheme`, `SERIES`, `ASSET_COLORS` without red/green, `assetBadgeStyle`).
- Restyled shared pieces: `StatCard`, `PriceCard`, `LoadErrorBanner`, `TradingChart` (theme colours, transparent canvas on its card, segmented timeframe, safe-area full screen, plain legend).
- `lib/change.ts` TEXT/PILL now point at the tokens. Dev fix: `next.config.ts` pins `turbopack.root` (a `package.json` at `D:\` broke Tailwind resolution).

## 4. Screen-by-screen changes

### A. Shell & overview — Dashboard, Watchlist, Settings, Profile, Admin, Login + shell components
- **Dashboard:** `PageHeader "Market overview"` (date subtitle, currency + freshness actions); section tabs as `.segmented` in the sticky header (fixes the hidden tabs); delete the promo banner; PSX + metals tiles → `StatCard` (gold/silver `.segmented`); every section → `SectionHeader` with "View all"; forex → `.data-table` + `ChangeBadge`; crypto majors → compact `StatCard`, minors → compact list; PSX breadth as a stacked up/flat/down bar.
- **Watchlist:** `PageHeader "Watchlists"` with list tabs (`.segmented`, pinned "New" button); remove button out of the card corner (≥44px); "Portfolio intelligence" jargon tiles → "Today's summary" (StatCards or a sorted diverging % bar).
- **Settings:** `PageHeader "Settings"`; currency chips → toggle group with `aria-pressed`; remove "Pro tip"; fix the incorrect privacy claim; resolve "Save" vs "auto-saved".
- **Profile / Admin:** `PageHeader`; page-shell width; activity tiles 2-col grid; admin table → card list below `sm`; 7px badges → 11px pills; hide the developer "set GOOGLE_CLIENT_ID" message.
- **Login:** upright title, `.segmented` sign-in/up tabs, sentence-case links.
- **Shell:** HoldingNotifier bottom-anchored above the tab bar on phones; Sidebar `.eyebrow` section labels; CommandPalette, MoversDigest, WatchlistAlerts on `ChangeBadge`/`.num`; CurrencyToggle `.segmented`; PageSkeleton on `.card`; delete unused `UniversalWatchlist.tsx`.

### B. PSX stocks — list, detail, terminal, opportunities, analysis, news, report + StockCard, SectorHeatmap, CompareTray
- All pages: `PageHeader`/`SectionHeader`, plain titles ("PSX stocks", "Trade analytics", "Opportunities", "Technical analysis", "PSX news"), `ChangeBadge`, `.num` with one price format (2 decimals, muted "Rs").
- **List:** filters as `.field` + `.segmented` (Card/Table/Heatmap); table → `.data-table`; breadth bar replaces 4 tinted tiles.
- **StockCard:** 8px labels → 11px; 3× 28px icon buttons → one ≥44px overflow menu; `ChangeBadge`; currency symbol passed through (fixes NASDAQ "Rs.").
- **Detail:** price hero + `StatCard` row ("Day high", "Day low", "Volume", "Open"); one chart title; pivot ladder that fits phones; financial table in `.table-scroll`.
- **Terminal:** default index range that has enough candles, empty state when < 5 candles; `.segmented` tabs.
- **Opportunities:** compact phone rows with a 0–100 score bar; "Watch" buttons `.btn-secondary.btn-sm`.
- **Analysis:** one timeframe control; fewer price-line labels on phones; RSI/MACD/gauge on `useChartTheme`.
- **Report:** `SectionHeader` sections; one honest verdict (no fake upside); revenue chart oldest→newest with units; collapse the ~20 "Not available" rows.
- **SectorHeatmap:** theme-aware header band and legend from `ct`.

### C. Global markets — NASDAQ (+detail), Forex, Crypto, Metals (+analysis), Oil (+detail, analysis)
- One template for all five: `PageHeader` (currency + freshness) → KPI row (`StatCard`, 2 columns on phone) → main chart card → `.data-table` / phone list.
- Remove or replace the fabricated data (items 1–3 above) with real history from `/api/market-history` where a symbol exists, otherwise hide the panel.
- Metals: gradient `MetalStatCard` → `.card`; weekly/monthly/yearly with `ChangeBadge`; hide empty rows.
- Oil: delete the always-dark "Market intelligence" panel; % columns right-aligned `.num`, 2 decimals.
- Crypto: one title + price per chart; vertical pivot ladder; neutral avatars.
- Mount the unused `CurrencyConverter` on Forex.
- Charts (`OilGraphAnalysis`, `MetalsGraphAnalysis`): `useChartTheme`, compact axis labels, empty states.

### D. Money — Portfolio, Reports, Dividends, Expenses + summary/budget/benchmark components
- **Portfolio:** one hero card (current value + day and total P/L `ChangeBadge` money pills) + small tiles; tabs `.segmented role=tablist` in the sticky header; header actions = "Add trade" + overflow (Upload/Download/Reset); compact expandable holding rows on phones; charts on `useChartTheme` with titles + units; P/L-by-holding as a sorted horizontal diverging bar; tap (not hover) on the allocation donut.
- One definition of total P/L (`usePortfolioTotals`) shared by Portfolio, PortfolioSummary and PortfolioStatCard.
- BUY/SELL and bought/sold are neutral or accent, never gain/loss green/red.
- **Reports:** card list below `sm`, `.data-table` above; `.segmented` report picker; money `ChangeBadge` for net flow/P&L.
- **Dividends:** single title, `SectionHeader "Upcoming"`, `.btn-primary`.
- **Expenses:** `ct.series` donut with legend + total; theme-aware grid; list and charts first, "Add expense" as a button; period `.segmented`; `.field` inputs with labels.

## 5. Implementation prompt (given to each implementation agent)

> You are implementing part of a UI/UX redesign of SoloTrackr (Next.js 16 + Tailwind v4, `D:\Projects\solo-trackr`). Read `docs/DESIGN_SYSTEM.md` and section 4 of `docs/UIUX_REDESIGN_REPORT.md` for your group, then the foundation: `app/globals.css` (design-system classes), `components/PageHeader.tsx`, `SectionHeader.tsx`, `ChangeBadge.tsx`, `StatCard.tsx`, `PriceCard.tsx`, `lib/chartTheme.ts`, `lib/change.ts`.
>
> Change ONLY the files listed for your group. Do not edit globals.css, the foundation components or files owned by another group; if you need a foundation change, describe it in your report instead.
>
> For every screen in your group: replace the hand-built header with `PageHeader` (title case, one colour, plain subtitle); section titles with `SectionHeader`; every gain/loss/percentage with `ChangeBadge` (money mode for P/L amounts) or `text-up/text-down/text-flat`; every price/amount with `.num` (upright, 2 decimals for prices); labels with `.eyebrow`; buttons with `.btn` variants; tabs/timeframes/toggles with `.segmented` + `aria-pressed`/`aria-selected`; inputs with `.field`; tables with `.data-table` (+ `.table-scroll`, or a card list below `sm`); charts with `useChartTheme()` (no hex in chart code, ticks ≥ 11px, tooltip `ct.tooltip`, title + units, same-height empty state). Remove italic/uppercase/font-black headings, `tracking-widest` labels, text under 11px, decorative blobs/watermarks, promo copy and jargon. Keep behaviour, data flow and accessibility attributes intact; don't change API routes. Keep touch targets ≥ 44px on phones and nothing under the bottom tab bar.
>
> Verify with `npx tsc --noEmit -p .` (must be clean) and look at your pages in the running dev server (http://localhost:3005, already running — do not start another or touch `.next`). Report: files changed, what changed per screen, anything you could not do and why, and any foundation change you need.

## 6. Out of scope / follow-ups

- Units on PSX financials (item 6) — needs checking against the source.
- Splitting the 1,000+ line pages (portfolio, stocks, report, metals) into components.
- Sparklines on KPI tiles need a light history endpoint per symbol; not built here.
