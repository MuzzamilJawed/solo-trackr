"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import {
    ComposedChart, Bar, Line, XAxis, YAxis, Tooltip,
    ResponsiveContainer, CartesianGrid,
} from "recharts";
import { BookOpen, X, Check, Lightbulb, BarChart3, AlertTriangle, ArrowLeft, Download, TrendingDown, TrendingUp, Search, HelpCircle, FileText } from "lucide-react";
import PageHeader from "../../../components/PageHeader";
import SectionHeader from "../../../components/SectionHeader";
import ChangeBadge from "../../../components/ChangeBadge";
import { useChartTheme } from "../../../lib/chartTheme";

// ─── Types ────────────────────────────────────────────────────────────────────

interface HistoricalYear {
    year: string;
    revenue: number | null;
    netIncome: number | null;
}

interface ReportData {
    symbol: string;
    exchange: string;
    name: string;
    sector: string;
    industry: string;
    description: string;
    currency: string;
    rating: string;
    currentPrice: number | null;
    targetPrice: number | null;
    targetHigh: number | null;
    targetLow: number | null;
    upsidePotential: number | null;
    change: number | null;
    changePercent: number | null;
    volume: number | null;
    marketCap: number | null;
    financials: {
        revenue: number | null;
        operatingIncome: number | null;
        netIncome: number | null;
        totalAssets: number | null;
        totalEquity: number | null;
        fcf: number | null;
        sharesOutstanding: number | null;
        historicalRevenue: HistoricalYear[];
    };
    metrics: {
        grossMargin: number | null;
        operatingMargin: number | null;
        netMargin: number | null;
        pe: number | null;
        forwardPE: number | null;
        evEbitda: number | null;
        pb: number | null;
        eps: number | null;
        roe: number | null;
        debtToEquity: number | null;
        beta: number | null;
        bookValuePerShare: number | null;
        quickRatio: number | null;
        currentRatio: number | null;
        dividendYield: number | null;
    };
    technical: {
        trend: string;
        signal: string;
        fiftyTwoWeekHigh: number | null;
        fiftyTwoWeekLow: number | null;
        fiftyDayAvg: number | null;
        twoHundredDayAvg: number | null;
        support: number[];
        resistance: number[];
        dayHigh: number | null;
        dayLow: number | null;
        ldcp: number | null;
    };
    analysts: {
        strongBuy: number;
        buy: number;
        hold: number;
        sell: number;
        strongSell: number;
        total: number;
        recMean: number | null;
    };
    pricePlan: {
        entryLow: number | null;
        entryHigh: number | null;
        stopLoss: number | null;
        target1: number | null;
        target2: number | null;
        target3: number | null;
    };
    psxStats: Record<string, string> | null;
    psxFinancials: {
        years: string[];
        rows: { label: string; values: string[] }[];
    } | null;
    dataSources: { yahoo: boolean; psx: boolean };
    generatedAt: string;
}

// ─── Glossary ─────────────────────────────────────────────────────────────────

const GLOSSARY: Record<string, { term: string; definition: string; howToUse: string }> = {
    "P/E (TTM)": {
        term: "Price-to-Earnings Ratio (Trailing Twelve Months)",
        definition: "How much investors pay for every 1 unit of earnings. Calculated as: Share Price ÷ Earnings Per Share (last 12 months).",
        howToUse: "Lower P/E generally means cheaper. A P/E of 8–12 is often considered undervalued; 20–30+ may indicate premium or growth pricing. Compare within the same sector.",
    },
    "Forward P/E": {
        term: "Forward Price-to-Earnings",
        definition: "Same as P/E but uses next year's estimated earnings instead of past earnings. Forward P/E reflects expected future profitability.",
        howToUse: "If Forward P/E < trailing P/E, earnings are expected to grow. A lower Forward P/E than peers suggests a more attractive entry point.",
    },
    "EV / EBITDA": {
        term: "Enterprise Value to EBITDA",
        definition: "Compares total company value (market cap + debt - cash) to operating cash earnings (EBITDA). More reliable than P/E for capital-heavy companies.",
        howToUse: "Under 10x is generally cheap; 15–20x+ can indicate premium. Use to compare companies with different debt structures.",
    },
    "Price / Book": {
        term: "Price-to-Book Ratio",
        definition: "Compares market value per share to book value (net assets) per share. A P/B of 1 means you're paying exactly what the company's assets are worth.",
        howToUse: "P/B below 1 may indicate undervaluation or asset-heavy business trading at discount. High P/B signals investor confidence in future growth.",
    },
    "Gross Margin": {
        term: "Gross Profit Margin",
        definition: "Percentage of revenue remaining after subtracting cost of goods sold (COGS). Formula: (Revenue - COGS) ÷ Revenue × 100.",
        howToUse: "Higher is better. Above 40% is excellent for most sectors. Falling gross margin signals pricing pressure or rising input costs.",
    },
    "Operating Margin": {
        term: "Operating Profit Margin",
        definition: "Percentage of revenue remaining after all operating expenses (salaries, rent, depreciation) but before interest and taxes.",
        howToUse: "Above 15% is strong. Consistent or rising operating margin signals good cost control and scalable business model.",
    },
    "Net Profit Margin": {
        term: "Net Profit Margin",
        definition: "Bottom-line profitability: percentage of revenue that becomes net income after ALL expenses, taxes, and interest.",
        howToUse: "Higher is better. Compare to industry peers. Negative margin means the company is losing money on each sale.",
    },
    "Return on Equity": {
        term: "Return on Equity (ROE)",
        definition: "Measures how efficiently management generates profit from shareholders' equity. Formula: Net Income ÷ Shareholders' Equity × 100.",
        howToUse: "Above 15% is considered good; above 20% is excellent. A consistently high ROE indicates a competitive moat and efficient management.",
    },
    "EPS (TTM)": {
        term: "Earnings Per Share (Trailing Twelve Months)",
        definition: "Total net profit divided by total shares outstanding. Represents the company's profit on a per-share basis.",
        howToUse: "Rising EPS over time signals profitable growth. Compare against peers and the stock's historical EPS trend.",
    },
    "Beta (vs Market)": {
        term: "Beta",
        definition: "Measures a stock's price volatility relative to the broader market. Beta of 1 = moves with market; Beta > 1 = more volatile; Beta < 1 = less volatile.",
        howToUse: "High beta (>1.5) stocks offer higher potential returns but greater risk. Low beta (<0.8) stocks are safer but may underperform in bull markets.",
    },
    "Debt / Equity": {
        term: "Debt-to-Equity Ratio",
        definition: "Total debt divided by shareholders' equity. Shows how much debt the company uses to finance its assets relative to equity.",
        howToUse: "Below 50% is generally safe; above 150% signals high leverage risk. Rising D/E in a rising rate environment is dangerous.",
    },
    "Book Value / Share": {
        term: "Book Value Per Share",
        definition: "Net asset value of the company divided by shares outstanding. Represents what shareholders would theoretically receive if the company was liquidated.",
        howToUse: "If current price is close to or below book value, the stock may be undervalued. Compare P/B ratio with this figure.",
    },
    "Quick Ratio": {
        term: "Quick Ratio (Acid Test)",
        definition: "Measures ability to pay short-term obligations using liquid assets only (cash + receivables). Excludes inventory. Formula: (Cash + Receivables) ÷ Current Liabilities.",
        howToUse: "Above 1 is healthy (can cover short-term debt). Below 0.5 may signal liquidity stress. Better than current ratio for volatile inventory businesses.",
    },
    "Current Ratio": {
        term: "Current Ratio",
        definition: "Measures short-term liquidity: Current Assets ÷ Current Liabilities. Shows ability to pay bills due within 12 months.",
        howToUse: "Above 1.5 is comfortable; below 1 means more short-term debt than assets — potential cash crunch signal.",
    },
    "Dividend Yield": {
        term: "Dividend Yield",
        definition: "Annual dividends paid per share as a percentage of the stock price. Formula: Annual Dividend ÷ Share Price × 100.",
        howToUse: "Higher yield = more income. But very high yields (above 8–10%) may signal a dividend cut risk. Check payout ratio and earnings stability.",
    },
    "Market Cap": {
        term: "Market Capitalization",
        definition: "Total market value of all outstanding shares. Formula: Share Price × Total Shares Outstanding.",
        howToUse: "Large cap (>10B): stable, lower risk. Mid cap (2–10B): growth potential. Small cap (<2B): higher growth potential but higher risk.",
    },
    "52-Week High": {
        term: "52-Week High Price",
        definition: "The highest price the stock has traded at in the past 52 weeks (one year).",
        howToUse: "If current price is near the 52-week high, the stock may be overbought or showing strong momentum. If far below, it may be cheap or in downtrend.",
    },
    "52-Week Low": {
        term: "52-Week Low Price",
        definition: "The lowest price the stock has traded at in the past 52 weeks.",
        howToUse: "A price near the 52-week low can signal a bargain — or a fundamentally troubled company. Always investigate the reason behind the drop.",
    },
    "50-Day Moving Avg": {
        term: "50-Day Moving Average",
        definition: "Average of the last 50 trading days' closing prices. A widely watched short-to-medium term trend indicator.",
        howToUse: "Price above 50-DMA = short-term uptrend. Price crossing above 50-DMA from below = bullish signal. Crossing below = bearish signal.",
    },
    "200-Day Moving Avg": {
        term: "200-Day Moving Average",
        definition: "Average of the last 200 trading days' closing prices. The most important long-term trend indicator.",
        howToUse: "'Golden Cross' (50-DMA crossing above 200-DMA) = strong buy signal. 'Death Cross' (50-DMA below 200-DMA) = bearish long-term signal.",
    },
    "LDCP": {
        term: "Last Day Closing Price",
        definition: "The official closing price of the stock from the previous trading day.",
        howToUse: "Compare to today's price to see intraday movement. Used to calculate the daily change percentage.",
    },
    "Day Range": {
        term: "Today's Trading Range",
        definition: "The lowest and highest price at which the stock traded during the current trading day.",
        howToUse: "A narrow day range suggests low volatility. A wide range signals high activity. Current price near day high shows bullish momentum; near day low shows selling pressure.",
    },
    "Volume": {
        term: "Trading Volume",
        definition: "Number of shares traded during a given period (usually the current day or average daily).",
        howToUse: "High volume on price increase = strong conviction buy signal. High volume on price drop = strong sell signal. Low volume moves are less reliable.",
    },
    "Upside Potential": {
        term: "Upside Potential (Expected Return)",
        definition: "Percentage gain expected from current price to the analyst target price. Formula: (Target Price - Current Price) ÷ Current Price × 100.",
        howToUse: "Positive upside = BUY signal. Negative = overvalued vs analyst consensus. Higher upside with high analyst conviction is a strong signal.",
    },
    "Entry Zone": {
        term: "Recommended Entry Price Zone",
        definition: "The price range at which it is considered a good risk/reward to initiate a position in this stock.",
        howToUse: "Buy within this zone to ensure you enter at a favorable price relative to the target and stop loss.",
    },
    "Stop Loss": {
        term: "Stop Loss Price",
        definition: "A pre-defined price level at which to sell the stock to limit losses if the trade goes against you.",
        howToUse: "Sell if the stock falls to or below this level. This protects your capital. Typically set 10–15% below entry price.",
    },
    "Support Level": {
        term: "Price Support Level",
        definition: "A price level where buying interest is historically strong enough to prevent the price from falling further.",
        howToUse: "Strong support near current price = lower downside risk. If support breaks, the next lower support becomes the new floor.",
    },
    "Resistance Level": {
        term: "Price Resistance Level",
        definition: "A price level where selling pressure historically prevents the price from rising further.",
        howToUse: "If current price is approaching resistance, the stock may stall or pull back. A breakout above resistance is a strong bullish signal.",
    },
    "Revenue": {
        term: "Total Revenue / Net Sales",
        definition: "The total amount of money generated from the company's core business activities before any expenses are deducted.",
        howToUse: "Consistently growing revenue is a healthy sign. Compare year-over-year (YoY) growth rates. Flat or declining revenue may signal market saturation.",
    },
    "Operating Income": {
        term: "Operating Income (EBIT)",
        definition: "Profit from core operations after operating expenses but before interest and taxes. Also called EBIT.",
        howToUse: "Rising operating income alongside revenue growth signals strong business efficiency. A lower operating income despite revenue growth signals rising costs.",
    },
    "Net Income (PAT)": {
        term: "Net Income / Profit After Tax",
        definition: "The final bottom-line profit after ALL expenses, interest, taxes are deducted. This is what belongs to shareholders.",
        howToUse: "Positive and growing net income = profitable company. Negative = loss-making. Compare net income margin (net income ÷ revenue) across years.",
    },
    "Free Cash Flow": {
        term: "Free Cash Flow (FCF)",
        definition: "Cash generated from operations minus capital expenditures. The actual cash left over after maintaining/expanding assets.",
        howToUse: "Positive FCF = company can fund dividends, buybacks, or acquisitions without external financing. Negative FCF can still be OK if the company is in high-growth phase.",
    },
    "Total Assets": {
        term: "Total Assets",
        definition: "Everything the company owns — cash, investments, property, equipment, receivables, intangibles.",
        howToUse: "Growing total assets generally signals business expansion. Compare to total liabilities to assess solvency. Assets must exceed liabilities for a healthy balance sheet.",
    },
    "Total Equity": {
        term: "Shareholders' Equity / Book Value",
        definition: "Total assets minus total liabilities. What shareholders theoretically own. Also called net worth or book value.",
        howToUse: "Positive and growing equity = financial health. Negative equity (more liabilities than assets) can signal financial distress.",
    },
    "Business Quality": {
        term: "Business Quality Score",
        definition: "A 1–5 score reflecting the quality of the company's core business, driven primarily by operating profit margin.",
        howToUse: "5/5 = exceptional (>25% operating margin). 3/5 = average. 1/5 = poor or loss-making. Higher scores indicate more durable competitive advantage.",
    },
    "Financial Health": {
        term: "Financial Health Score",
        definition: "A 1–5 score reflecting the company's balance sheet strength, driven by debt-to-equity ratio.",
        howToUse: "5/5 = very low leverage (<30% D/E). 1/5 = dangerously leveraged (>200% D/E). High score = more resilient in economic downturns.",
    },
    "Valuation": {
        term: "Valuation Score",
        definition: "A 1–5 score reflecting how cheap or expensive the stock appears based on P/E ratio.",
        howToUse: "5/5 = very cheap (P/E < 8). 1/5 = very expensive (P/E > 30). Higher score = better margin of safety for value investors.",
    },
    "Growth Potential": {
        term: "Growth Potential Score",
        definition: "A 1–5 score reflecting the company's historical revenue growth trajectory (CAGR over available years).",
        howToUse: "5/5 = >20% annual growth. 3/5 = moderate growth. 2/5 = flat/declining. Higher score = stronger earnings compounding potential.",
    },
    "Technical Picture": {
        term: "Technical Picture Score",
        definition: "A 1–5 score reflecting the current technical trend of the stock (uptrend vs. downtrend vs. neutral).",
        howToUse: "5/5 = strong uptrend (price > 50-DMA > 200-DMA). 1/5 = strong downtrend. Combine with fundamental scores for best results.",
    },
};

// ─── Glossary Modal ───────────────────────────────────────────────────────────

function GlossaryModal({ terms, onClose }: { terms: string[]; onClose: () => void }) {
    const validTerms = terms.filter((t) => GLOSSARY[t]);
    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" onClick={onClose}>
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
            <div
                className="card relative w-full max-w-lg max-h-[80vh] overflow-y-auto p-6"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between mb-4">
                    <h3 className="section-title text-fg inline-flex items-center gap-2"><BookOpen className="w-[18px] h-[18px] text-accent" strokeWidth={2} aria-hidden /> Glossary</h3>
                    <button
                        onClick={onClose}
                        aria-label="Close glossary"
                        className="btn btn-ghost w-11 h-11 !p-0 rounded-full"
                    >
                        <X className="w-4 h-4" strokeWidth={2} />
                    </button>
                </div>
                <div className="space-y-4">
                    {validTerms.length === 0 ? (
                        <p className="text-sm text-fg-muted">No glossary entries found for these terms.</p>
                    ) : (
                        validTerms.map((key) => {
                            const g = GLOSSARY[key];
                            return (
                                <div key={key} className="border border-zinc-100 dark:border-zinc-800 rounded-xl p-4">
                                    <p className="eyebrow !text-accent mb-0.5">{key}</p>
                                    <p className="text-sm font-semibold text-fg mb-1">{g.term}</p>
                                    <p className="text-xs text-fg-muted leading-relaxed mb-2">{g.definition}</p>
                                    <div className="card-inset p-3">
                                        <p className="text-xs font-semibold text-fg-2 mb-0.5 inline-flex items-center gap-1"><Lightbulb className="w-3.5 h-3.5 text-amber-500" strokeWidth={2} aria-hidden /> How to use</p>
                                        <p className="text-xs text-fg-muted leading-relaxed">{g.howToUse}</p>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            </div>
        </div>
    );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(val: number | null | undefined, decimals = 2): string {
    if (val === null || val === undefined || isNaN(val as number)) return "—";
    return (val as number).toFixed(decimals);
}

function fmtPct(val: number | null | undefined): string {
    if (val === null || val === undefined || isNaN(val as number)) return "—";
    return ((val as number) * 100).toFixed(1) + "%";
}

function fmtLarge(val: number | null | undefined, ccy = ""): string {
    if (val === null || val === undefined || isNaN(val as number)) return "—";
    const pre = ccy ? ccy + " " : "";
    const v = val as number;
    const abs = Math.abs(v);
    if (abs >= 1e12) return pre + (v / 1e12).toFixed(2) + "T";
    if (abs >= 1e9)  return pre + (v / 1e9).toFixed(2)  + "B";
    if (abs >= 1e6)  return pre + (v / 1e6).toFixed(2)  + "M";
    if (abs >= 1e3)  return pre + (v / 1e3).toFixed(1)  + "K";
    return pre + v.toFixed(2);
}

// Determine what percentage of 52w range the current price is at
function rangePct(cur: number | null, low: number | null, high: number | null): number | null {
    if (cur === null || low === null || high === null || high === low) return null;
    return Math.min(100, Math.max(0, ((cur - low) / (high - low)) * 100));
}

function computeScores(r: ReportData) {
    const { metrics, technical, financials } = r;

    let bq = 3;
    if (metrics.operatingMargin !== null) {
        if (metrics.operatingMargin > 0.25) bq = 5;
        else if (metrics.operatingMargin > 0.15) bq = 4;
        else if (metrics.operatingMargin > 0.05) bq = 3;
        else bq = 2;
    }

    let fh = 3;
    if (metrics.debtToEquity !== null) {
        if (metrics.debtToEquity < 30) fh = 5;
        else if (metrics.debtToEquity < 60) fh = 4;
        else if (metrics.debtToEquity < 100) fh = 3;
        else if (metrics.debtToEquity < 200) fh = 2;
        else fh = 1;
    }

    let val = 3;
    if (metrics.pe !== null) {
        if (metrics.pe < 8) val = 5;
        else if (metrics.pe < 12) val = 4;
        else if (metrics.pe < 20) val = 3;
        else if (metrics.pe < 30) val = 2;
        else val = 1;
    }

    let gp = 3;
    const hist = financials.historicalRevenue;
    if (hist.length >= 2) {
        const last = hist[hist.length - 1]?.revenue;
        const first = hist[0]?.revenue;
        if (last && first && first > 0) {
            const cagr = Math.pow(last / first, 1 / (hist.length - 1)) - 1;
            if (cagr > 0.2) gp = 5;
            else if (cagr > 0.1) gp = 4;
            else if (cagr > 0) gp = 3;
            else gp = 2;
        }
    }

    let tp = 3;
    if (technical.signal === "BUY") tp = 4;
    else if (technical.signal === "STRONG BUY") tp = 5;
    else if (technical.signal === "SELL") tp = 2;
    else if (technical.signal === "STRONG SELL") tp = 1;

    return { businessQuality: bq, financialHealth: fh, valuation: val, growthPotential: gp, technicalPicture: tp };
}

function generateRisks(r: ReportData): { title: string; detail: string }[] {
    const risks: { title: string; detail: string }[] = [];
    if (r.metrics.beta !== null && r.metrics.beta > 1.3)
        risks.push({ title: "High Market Volatility", detail: `Beta ${fmt(r.metrics.beta)} — above-average price swings vs market` });
    if (r.metrics.debtToEquity !== null && r.metrics.debtToEquity > 100)
        risks.push({ title: "High Leverage", detail: `D/E of ${fmt(r.metrics.debtToEquity)}% — debt burden could strain in rising rate environment` });
    if (r.metrics.pe !== null && r.metrics.pe > 25)
        risks.push({ title: "Valuation Premium", detail: `P/E of ${fmt(r.metrics.pe)}x — limited room for earnings disappointment` });
    if (r.metrics.currentRatio !== null && r.metrics.currentRatio < 1)
        risks.push({ title: "Liquidity Concern", detail: `Current ratio of ${fmt(r.metrics.currentRatio)} — short-term liabilities exceed current assets` });
    risks.push({ title: "Macro & Interest Rate Risk", detail: "Economic slowdown and rate hikes can compress valuations and earnings" });
    risks.push({ title: "Currency & Inflation Risk", detail: `${r.currency} fluctuations affect real returns and import costs` });
    risks.push({ title: "Regulatory & Tax Risk", detail: "Policy changes, new taxes or sector-specific regulation" });
    return risks.slice(0, 7);
}

function generateMoat(r: ReportData): string[] {
    const moat: string[] = [];
    if (r.metrics.grossMargin !== null && r.metrics.grossMargin > 0.2)
        moat.push(`Strong gross margins of ${fmtPct(r.metrics.grossMargin)} signal meaningful pricing power`);
    if (r.metrics.roe !== null && r.metrics.roe > 0.15)
        moat.push(`High ROE of ${fmtPct(r.metrics.roe)} reflects efficient capital deployment`);
    if (r.metrics.operatingMargin !== null && r.metrics.operatingMargin > 0.12)
        moat.push(`Operating margin of ${fmtPct(r.metrics.operatingMargin)} above industry norms`);
    if (r.metrics.currentRatio !== null && r.metrics.currentRatio > 1.5)
        moat.push(`Current ratio of ${fmt(r.metrics.currentRatio)} indicates strong short-term financial safety`);
    if (r.metrics.dividendYield !== null && r.metrics.dividendYield > 0.03)
        moat.push(`Dividend yield of ${fmtPct(r.metrics.dividendYield)} rewards long-term shareholders`);
    moat.push("Established brand and long-standing market presence");
    moat.push("Diversified revenue streams reduce single-point-of-failure risk");
    return moat.slice(0, 5);
}

// ─── Sub-components ───────────────────────────────────────────────────────────

/** "Rs" for PKR, "$" for USD, otherwise the ISO code. */
function ccyLabel(ccy: string): string {
    if (!ccy || ccy === "PKR") return "Rs";
    if (ccy === "USD") return "$";
    return ccy;
}

/** "STRONG BUY" → "Strong buy". */
function sentence(s: string): string {
    if (!s) return s;
    const lower = s.toLowerCase();
    return lower.charAt(0).toUpperCase() + lower.slice(1);
}

type Tone = "up" | "down" | "flat";
/** Data-derived bullets only; canned fallbacks were dropped. */
function BulletList({ items }: { items: (string | null)[] }) {
    const shown = items.filter((b): b is string => !!b);
    if (shown.length === 0) return <p className="text-xs text-fg-muted">Not enough data</p>;
    return (
        <ul className="space-y-1">
            {shown.map((b) => (
                <li key={b} className="text-xs text-fg-2 leading-snug">{b}</li>
            ))}
        </ul>
    );
}

const toneOf = (s: string): Tone => (s.includes("BUY") ? "up" : s.includes("SELL") ? "down" : "flat");
const TONE_BOX: Record<Tone, string> = {
    up: "text-up bg-up/10 border-up/30",
    down: "text-down bg-down/10 border-down/30",
    flat: "text-fg-2 bg-flat/10 border-flat/30",
};

/** One price format everywhere: muted currency prefix + tabular value, 2 decimals. */
function Price({ value, ccy, className = "", hero = false }: { value: number | null | undefined; ccy: string; className?: string; hero?: boolean }) {
    if (value === null || value === undefined || isNaN(value)) return <span className={`num text-fg-subtle ${className}`}>—</span>;
    return (
        <span className={`num whitespace-nowrap ${className}`}>
            {/* On a hero figure the prefix steps down so the number leads. */}
            <span className={`text-fg-muted font-medium mr-1 ${hero ? "text-[0.6em]" : ""}`}>{ccyLabel(ccy)}</span>
            {value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
    );
}

/** The labels a card couldn't fill, listed once instead of a column of "Not available". */
function MissingNote({ labels }: { labels: string[] }) {
    if (labels.length === 0) return null;
    return (
        <p className="mt-3 text-xs text-fg-muted leading-relaxed">
            Not reported for this ticker: {labels.join(", ")}.
        </p>
    );
}

function ScoreBlocks({ score, max = 5 }: { score: number; max?: number }) {
    return (
        <div className="flex gap-1" aria-hidden>
            {Array.from({ length: max }).map((_, i) => (
                <div key={i} className={`h-2.5 w-5 rounded-sm ${i < score ? "bg-accent" : "bg-zinc-200 dark:bg-zinc-700"}`} />
            ))}
        </div>
    );
}

function GlossaryButton({ onClick }: { onClick: () => void }) {
    return (
        <button
            onClick={onClick}
            className="no-print btn btn-ghost w-11 h-11 !p-0 shrink-0 rounded-full"
            title="What do these terms mean?"
            aria-label="What do these terms mean?"
        >
            <HelpCircle className="w-5 h-5" strokeWidth={2} />
        </button>
    );
}

// Score item component (extracted to avoid hooks-in-map violation)
function ScoreItem({ label, score, glossaryKey }: { label: string; score: number; glossaryKey: string }) {
    const [open, setOpen] = useState(false);
    return (
        <div>
            <button onClick={() => setOpen(true)} className="no-print eyebrow mb-2 min-h-[44px] hover:text-accent transition-colors flex items-center gap-1 text-left">
                {label} <HelpCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden />
            </button>
            <p className="eyebrow mb-2 hidden print:block">{label}</p>
            <ScoreBlocks score={score} />
            <p className="num text-xs text-fg-muted mt-1">{score}/5</p>
            {open && <GlossaryModal terms={[glossaryKey]} onClose={() => setOpen(false)} />}
        </div>
    );
}

// Card with a section title and optional glossary button
function Card({
    title, subtitle, children, className = "", glossaryTerms,
}: {
    title?: React.ReactNode; subtitle?: React.ReactNode; children: React.ReactNode; className?: string; glossaryTerms?: string[];
}) {
    const [open, setOpen] = useState(false);
    const glossary = glossaryTerms && glossaryTerms.length > 0 ? <GlossaryButton onClick={() => setOpen(true)} /> : null;
    return (
        <section className={`card p-4 sm:p-6 ${className}`}>
            {title ? (
                <SectionHeader title={title} subtitle={subtitle} right={glossary} />
            ) : glossary ? (
                <div className="flex justify-end -mt-2 -mr-2">{glossary}</div>
            ) : null}
            {children}
            {open && glossaryTerms && <GlossaryModal terms={glossaryTerms} onClose={() => setOpen(false)} />}
        </section>
    );
}

/** Label / value row used by the metric lists. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="flex justify-between items-center gap-3 py-2 border-b border-zinc-100 dark:border-zinc-800/60 last:border-b-0">
            <span className="text-sm text-fg-muted min-w-0">{label}</span>
            <span className="num text-sm font-semibold text-fg shrink-0 text-right">{children}</span>
        </div>
    );
}

// ─── Main report inner component ──────────────────────────────────────────────

function ReportContent({ symbol }: { symbol: string }) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const exchange = searchParams.get("exchange") || "PSX";
    const [report, setReport] = useState<ReportData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const printRef = useRef<HTMLDivElement>(null);
    const ct = useChartTheme();

    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        async function load() {
            setLoading(true);
            setError(null);
            try {
                const res = await fetch(`/api/stock-report/${symbol}?exchange=${exchange}`);
                const json = await res.json();
                if (json.success) setReport(json.data);
                else setError(json.error || "Failed to load report");
            } catch (e: unknown) {
                setError(e instanceof Error ? e.message : String(e));
            } finally {
                setLoading(false);
            }
        }
        load();
    }, [symbol, exchange, attempt]);

    if (loading) {
        return (
            <div className="min-h-screen flex flex-col">
                <PageHeader title={symbol} icon={<FileText />} subtitle="Research report" />
                <div className="flex-1 flex items-center justify-center p-4">
                <div className="text-center space-y-3" role="status">
                    <div className="mx-auto w-10 h-10 border-4 border-accent/20 border-t-accent rounded-full animate-spin" aria-hidden />
                    <p className="text-sm font-medium text-fg-2">Building the {symbol} report…</p>
                    <p className="page-subtitle max-w-xs mx-auto">Gathering prices, financials and price history. This can take up to 20 seconds.</p>
                </div>
                </div>
            </div>
        );
    }

    if (error || !report) {
        return (
            <div className="min-h-screen flex flex-col">
                <PageHeader title={symbol} icon={<FileText />} subtitle="Research report" />
                <div className="flex-1 flex items-center justify-center p-4">
                <div className="card-empty w-full max-w-md p-6 text-center space-y-3">
                    <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" strokeWidth={2} aria-hidden />
                    <p className="text-sm font-semibold text-fg">We couldn&apos;t build the {symbol} report</p>
                    <p className="text-xs text-fg-muted">
                        {error && /fetch|network|timeout/i.test(error) ? "The connection dropped or the data source took too long. Try again in a moment." : (error || "The data source didn't return enough data for this stock.")}
                    </p>
                    <div className="flex flex-wrap justify-center gap-2 pt-1">
                        <button type="button" onClick={() => setAttempt(a => a + 1)} className="btn btn-primary min-h-11 sm:min-h-10">Try again</button>
                        <button type="button" onClick={() => router.back()} className="btn btn-secondary min-h-11 sm:min-h-10">
                            <ArrowLeft className="w-4 h-4" strokeWidth={2} aria-hidden /> Go back
                        </button>
                    </div>
                </div>
                </div>
            </div>
        );
    }

    const scores = computeScores(report);
    const risks = generateRisks(report);
    const moat = generateMoat(report);
    const { currency } = report;
    const cl = ccyLabel(currency);

    // Price targets and upside come from analysts only when analysts cover the
    // stock. Otherwise the API derives them as fixed +10/+20/+35% steps from the
    // current price, so they are labelled "Illustrative" and never called upside.
    const hasAnalysts = report.analysts.total > 0;
    const ratingTone = toneOf(report.rating);
    const ratingLabel = hasAnalysts ? "Analyst rating" : "Technical signal";
    const sigTone = toneOf(report.technical.signal);

    // Chart data — revenue in billions, oldest year first
    const chartData = [...report.financials.historicalRevenue]
        .sort((a, b) => String(a.year).localeCompare(String(b.year), undefined, { numeric: true }))
        .map((h) => ({
            year: h.year,
            Revenue: h.revenue ? +(h.revenue / 1e9).toFixed(2) : null,
            "Net income": h.netIncome ? +(h.netIncome / 1e9).toFixed(2) : null,
        }));

    const psxRows = report.psxFinancials?.rows ?? [];
    const psxYears = report.psxFinancials?.years ?? [];

    // 52-week range position
    const rangePosition = rangePct(report.currentPrice, report.technical.fiftyTwoWeekLow, report.technical.fiftyTwoWeekHigh);

    // Dynamic "back" target — reflects the screen the user arrived from (?from=…).
    const from = searchParams.get("from") || "";
    const backTargets: Record<string, { label: string; href: string }> = {
        terminal: { label: "Trade analytics", href: "/stocks/terminal" },
        stock: { label: report.symbol, href: `/stocks/${(report.symbol || "").toLowerCase()}` },
        stocks: { label: "PSX stocks", href: "/stocks" },
        watchlist: { label: "Watchlist", href: "/watchlist" },
    };
    const back = backTargets[from] || null;
    const goBack = () => { if (back) router.push(back.href); else router.back(); };

    // ── Rows, split into reported values and a single "not reported" list ──
    const snapshotItems: { label: string; node: React.ReactNode; raw: unknown }[] = [
        { label: "Sector", node: report.sector, raw: report.sector },
        { label: "Industry", node: report.industry, raw: report.industry },
        { label: "Exchange", node: report.exchange, raw: report.exchange },
        { label: "Currency", node: currency, raw: currency },
        { label: "Market cap", node: fmtLarge(report.marketCap, cl), raw: report.marketCap },
        { label: "Volume", node: fmtLarge(report.volume), raw: report.volume },
        { label: "52-week high", node: <Price value={report.technical.fiftyTwoWeekHigh} ccy={currency} />, raw: report.technical.fiftyTwoWeekHigh },
        { label: "52-week low", node: <Price value={report.technical.fiftyTwoWeekLow} ccy={currency} />, raw: report.technical.fiftyTwoWeekLow },
        { label: "Day high", node: <Price value={report.technical.dayHigh} ccy={currency} />, raw: report.technical.dayHigh },
        { label: "Day low", node: <Price value={report.technical.dayLow} ccy={currency} />, raw: report.technical.dayLow },
        { label: "Previous close", node: <Price value={report.technical.ldcp} ccy={currency} />, raw: report.technical.ldcp },
        { label: "Shares outstanding", node: fmtLarge(report.financials.sharesOutstanding), raw: report.financials.sharesOutstanding },
    ];
    const isMissing = (raw: unknown) => raw === null || raw === undefined || raw === "";
    const snapshotShown = snapshotItems.filter((i) => !isMissing(i.raw));
    const snapshotMissing = snapshotItems.filter((i) => isMissing(i.raw)).map((i) => i.label);

    const finRows = [
        { label: "Revenue", raw: report.financials.revenue },
        { label: "Operating income", raw: report.financials.operatingIncome },
        { label: "Net income (PAT)", raw: report.financials.netIncome },
        { label: "Total assets", raw: report.financials.totalAssets },
        { label: "Total equity", raw: report.financials.totalEquity },
        { label: "Free cash flow", raw: report.financials.fcf },
        { label: "Shares outstanding", raw: report.financials.sharesOutstanding },
    ];
    const finShown = finRows.filter((r) => r.raw !== null);
    const finMissing = finRows.filter((r) => r.raw === null).map((r) => r.label);

    const m = report.metrics;
    const metricRows: { label: string; val: React.ReactNode; raw: number | null }[] = [
        { label: "Gross margin", val: fmtPct(m.grossMargin), raw: m.grossMargin },
        { label: "Operating margin", val: fmtPct(m.operatingMargin), raw: m.operatingMargin },
        { label: "Net profit margin", val: fmtPct(m.netMargin), raw: m.netMargin },
        { label: "Return on equity", val: fmtPct(m.roe), raw: m.roe },
        { label: "P/E (TTM)", val: fmt(m.pe) + "x", raw: m.pe },
        { label: "Forward P/E", val: fmt(m.forwardPE) + "x", raw: m.forwardPE },
        { label: "EV / EBITDA", val: fmt(m.evEbitda) + "x", raw: m.evEbitda },
        { label: "Price / book", val: fmt(m.pb) + "x", raw: m.pb },
        { label: "EPS (TTM)", val: <Price value={m.eps} ccy={currency} />, raw: m.eps },
        { label: "Beta (vs market)", val: fmt(m.beta), raw: m.beta },
        { label: "Debt / equity", val: fmt(m.debtToEquity) + "%", raw: m.debtToEquity },
        { label: "Book value / share", val: <Price value={m.bookValuePerShare} ccy={currency} />, raw: m.bookValuePerShare },
        { label: "Quick ratio", val: fmt(m.quickRatio), raw: m.quickRatio },
        { label: "Current ratio", val: fmt(m.currentRatio), raw: m.currentRatio },
        { label: "Dividend yield", val: fmtPct(m.dividendYield), raw: m.dividendYield },
    ];
    const metricShown = metricRows.filter((r) => r.raw !== null);
    const metricMissing = metricRows.filter((r) => r.raw === null).map((r) => r.label);

    const valRows = [
        { label: "P/E (TTM)", val: m.pe !== null ? fmt(m.pe) + "x" : null },
        { label: "Forward P/E", val: m.forwardPE !== null ? fmt(m.forwardPE) + "x" : null },
        { label: "EV / EBITDA", val: m.evEbitda !== null ? fmt(m.evEbitda) + "x" : null },
        { label: "Price / book", val: m.pb !== null ? fmt(m.pb) + "x" : null },
        { label: "Dividend yield", val: m.dividendYield !== null ? fmtPct(m.dividendYield) : null },
    ];
    const valShown = valRows.filter((r) => r.val !== null);
    const valMissing = valRows.filter((r) => r.val === null).map((r) => r.label);
    const valuationStance = m.pe === null
        ? null
        : m.pe < 12 ? "Low P/E — cheap relative to earnings"
        : m.pe > 25 ? "High P/E — priced at a premium"
        : "P/E in a typical range";

    const t = report.technical;
    const techRows = [
        { label: "Day high", raw: t.dayHigh },
        { label: "Day low", raw: t.dayLow },
        { label: "Previous close", raw: t.ldcp },
        { label: "52-week high", raw: t.fiftyTwoWeekHigh },
        { label: "52-week low", raw: t.fiftyTwoWeekLow },
        { label: "50-day MA", raw: t.fiftyDayAvg },
        { label: "200-day MA", raw: t.twoHundredDayAvg },
    ];
    const techShown = techRows.filter((r) => r.raw !== null);
    const techMissing = techRows.filter((r) => r.raw === null).map((r) => r.label);

    const targets = [
        { label: hasAnalysts ? "Analyst low target" : "Conservative (+10%)", val: report.pricePlan.target1 },
        { label: hasAnalysts ? "Analyst mean target" : "Base case (+20%)", val: report.pricePlan.target2 },
        { label: hasAnalysts ? "Analyst high target" : "Bull case (+35%)", val: report.pricePlan.target3 },
    ].filter((x) => x.val !== null);

    const composite = (scores.businessQuality + scores.financialHealth + scores.valuation + scores.growthPotential + scores.technicalPicture) / 5;

    return (
        <>
            <style>{`
                @media print {
                    .no-print { display: none !important; }
                    body { background: white !important; color: black !important; font-size: 11px; }
                    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
                    .print-break { page-break-before: always; }
                    .report-grid-2 { grid-template-columns: 1fr 1fr !important; }
                    .report-grid-3 { grid-template-columns: 1fr 1fr 1fr !important; }
                }
            `}</style>

            <div className="min-h-screen text-fg">

                {/* `contents` keeps the header sticky to the page while print hides it. */}
                <div className="no-print contents">
                    <PageHeader
                        title={<>{report.symbol}<span className="hidden sm:inline"> report</span></>}
                        icon={<FileText />}
                        subtitle={`Research report · ${report.name}${report.sector ? ` · ${report.sector}` : ""} · ${new Date(report.generatedAt).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })}`}
                        actions={
                            <>
                                <button
                                    type="button"
                                    onClick={goBack}
                                    title={back ? `Back to ${back.label}` : "Go back"}
                                    aria-label={back ? `Back to ${back.label}` : "Go back"}
                                    className="btn-icon"
                                >
                                    <ArrowLeft aria-hidden />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => window.print()}
                                    aria-label="Download PDF"
                                    title="Download PDF"
                                    className="btn btn-primary btn-sm min-h-11 min-w-11 sm:min-h-9 px-3"
                                >
                                    <Download className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden />
                                    <span className="hidden sm:inline">Download PDF</span>
                                </button>
                            </>
                        }
                    />
                </div>

                <main ref={printRef} className="page-shell mx-auto p-4 sm:p-8 space-y-4 sm:space-y-6">

                    {/* ══ Summary ══ */}
                    <section className="card p-4 sm:p-6">
                        <div className="flex flex-wrap items-start justify-between gap-4 sm:gap-6">
                            <div className="min-w-0 w-full sm:w-auto">
                                <p className="eyebrow">{report.exchange} · {report.symbol}</p>
                                <h2 className="section-title text-fg mt-1 break-words">{report.name}</h2>
                                <p className="page-subtitle mt-0.5">
                                    {report.sector}{report.industry ? ` · ${report.industry}` : ""}
                                </p>
                            </div>

                            {/* Phones get a 2-up grid so the figures line up in columns. */}
                            <div className="w-full sm:w-auto grid grid-cols-2 gap-4 sm:flex sm:items-start sm:gap-8 sm:flex-wrap">
                                <div className="min-w-0">
                                    <p className="eyebrow mb-1">Price</p>
                                    <Price value={report.currentPrice} ccy={currency} hero className="kpi-value block" />
                                    {report.changePercent !== null && (
                                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                            <ChangeBadge value={report.changePercent} variant="pill" />
                                            {report.change !== null && (
                                                <ChangeBadge
                                                    value={report.change}
                                                    showArrow={false}
                                                    className="text-xs"
                                                    format={(a) => `${cl} ${a.toFixed(2)}`}
                                                />
                                            )}
                                        </div>
                                    )}
                                </div>
                                {hasAnalysts && report.targetPrice !== null && (
                                    <div className="min-w-0">
                                        <p className="eyebrow mb-1">Analyst target</p>
                                        <Price value={report.targetPrice} ccy={currency} hero className="kpi-value block" />
                                        {report.upsidePotential !== null && (
                                            <div className="mt-1 flex items-center gap-1.5 text-xs text-fg-muted">
                                                <ChangeBadge value={report.upsidePotential} decimals={1} variant="pill" /> to target
                                            </div>
                                        )}
                                    </div>
                                )}
                                {report.marketCap !== null && (
                                    <div className="min-w-0">
                                        <p className="eyebrow mb-1">Market cap</p>
                                        <p className="num text-lg font-semibold">{fmtLarge(report.marketCap, cl)}</p>
                                    </div>
                                )}
                                <div className={`col-span-2 sm:col-auto px-4 py-2.5 rounded-xl border text-center ${TONE_BOX[ratingTone]}`}>
                                    <p className="eyebrow !text-current opacity-80">{ratingLabel}</p>
                                    <p className="text-xl font-bold mt-0.5">{sentence(report.rating)}</p>
                                </div>
                            </div>
                        </div>

                        {/* 52-week range bar */}
                        {rangePosition !== null && (
                            <div className="mt-5 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                                <div className="flex justify-between gap-2 mb-2">
                                    <span className="min-w-0 text-xs text-fg-muted">52-week low <Price value={report.technical.fiftyTwoWeekLow} ccy={currency} className="text-fg" /></span>
                                    <span className="min-w-0 text-right text-xs text-fg-muted">52-week high <Price value={report.technical.fiftyTwoWeekHigh} ccy={currency} className="text-fg" /></span>
                                </div>
                                <div className="relative h-2 bg-zinc-200 dark:bg-zinc-700 rounded-full" role="img" aria-label={`Price is at ${fmt(rangePosition, 0)}% of its 52-week range`}>
                                    <div className="h-2 bg-accent/70 rounded-full" style={{ width: `${rangePosition}%` }} />
                                    <div
                                        className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white border-2 border-accent shadow"
                                        style={{ left: `calc(${rangePosition}% - 6px)` }}
                                    />
                                </div>
                                <p className="text-center text-xs text-fg-muted mt-1.5"><span className="num">{fmt(rangePosition, 0)}%</span> of the 52-week range</p>
                            </div>
                        )}
                    </section>

                    {/* ══ Company snapshot + financial snapshot ══ */}
                    <div className="grid grid-cols-1 md:grid-cols-2 report-grid-2 gap-4 sm:gap-6">

                        <Card title="Company snapshot" glossaryTerms={["52-Week High", "52-Week Low", "Market Cap", "Volume"]}>
                            <p className="text-sm text-fg-muted leading-relaxed mb-4">
                                {report.description
                                    ? report.description.substring(0, 480) + (report.description.length > 480 ? "…" : "")
                                    : `${report.name} (${report.exchange}: ${report.symbol}) is a publicly listed company${report.sector ? ` in the ${report.sector} sector` : ""}. No company description is available from the data source.`}
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                                {snapshotShown.map((item) => (
                                    <div key={item.label} className="card-inset p-3 min-w-0">
                                        <p className="eyebrow mb-0.5">{item.label}</p>
                                        <p className="num text-sm font-semibold text-fg truncate">{item.node}</p>
                                    </div>
                                ))}
                            </div>
                            <MissingNote labels={snapshotMissing} />
                        </Card>

                        <Card
                            title="Financial snapshot"
                            subtitle={`Latest fiscal year, ${currency}`}
                            glossaryTerms={["Revenue", "Operating Income", "Net Income (PAT)", "Free Cash Flow", "Total Assets", "Total Equity"]}
                        >
                            {finShown.length > 0 ? (
                                <div className="table-scroll">
                                    <table className="data-table">
                                        <thead>
                                            <tr>
                                                <th>Metric</th>
                                                <th className="num">Amount ({currency})</th>
                                                <th className="num">Source</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {finShown.map((row) => (
                                                <tr key={row.label}>
                                                    <td>{row.label}</td>
                                                    <td className="num font-semibold">{fmtLarge(row.raw)}</td>
                                                    <td className="num text-fg-muted">{report.dataSources.yahoo ? "Yahoo" : "PSX"}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : (
                                <p className="text-sm text-fg-muted">No financial statement figures were returned for this ticker.</p>
                            )}
                            {finShown.length > 0 && <MissingNote labels={finMissing} />}
                        </Card>
                    </div>

                    {/* ══ Trend + key metrics ══ */}
                    <div className="grid grid-cols-1 md:grid-cols-2 report-grid-2 gap-4 sm:gap-6">

                        <Card title="Revenue and net income" subtitle={`By fiscal year, ${cl} billions`}>
                            {chartData.filter(d => d.Revenue !== null).length > 1 ? (
                                <>
                                    <ResponsiveContainer width="100%" height={220}>
                                        <ComposedChart data={chartData} margin={{ top: 5, right: 8, bottom: 0, left: 0 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                                            <XAxis dataKey="year" tick={ct.tick} tickLine={false} axisLine={{ stroke: ct.grid }} />
                                            <YAxis
                                                tick={ct.tick}
                                                tickLine={false}
                                                axisLine={false}
                                                width={52}
                                                tickFormatter={(v) => `${v}`}
                                                label={{ value: `${cl} bn`, angle: -90, position: "insideLeft", style: { ...ct.tick, textAnchor: "middle" } }}
                                            />
                                            <Tooltip
                                                formatter={(v, name) => [v === null || v === undefined ? "—" : `${cl} ${v} bn`, name]}
                                                contentStyle={ct.tooltip}
                                                cursor={{ fill: ct.grid }}
                                            />
                                            <Bar dataKey="Revenue" fill={ct.accent} radius={[4, 4, 0, 0]} maxBarSize={40} />
                                            <Line dataKey="Net income" stroke={ct.series[2]} strokeWidth={2.5} dot={{ r: 3, fill: ct.series[2] }} activeDot={{ r: 5 }} connectNulls />
                                        </ComposedChart>
                                    </ResponsiveContainer>
                                    <div className="flex gap-4 mt-2">
                                        <div className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm" style={{ backgroundColor: ct.accent }} /><span className="text-xs text-fg-muted">Revenue</span></div>
                                        <div className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={{ backgroundColor: ct.series[2] }} /><span className="text-xs text-fg-muted">Net income</span></div>
                                    </div>
                                </>
                            ) : (
                                <div className="card-empty h-[220px] flex flex-col items-center justify-center text-center gap-2 p-4">
                                    <BarChart3 className="w-7 h-7 text-fg-subtle" strokeWidth={2} />
                                    <p className="text-sm text-fg-muted">No yearly revenue history from the data sources.</p>
                                    <p className="text-xs text-fg-muted">PSX financials appear in the table below when available.</p>
                                </div>
                            )}
                        </Card>

                        <Card
                            title="Key financial metrics"
                            subtitle="Last twelve months"
                            glossaryTerms={["Gross Margin", "Operating Margin", "Net Profit Margin", "Return on Equity", "P/E (TTM)", "Forward P/E", "EV / EBITDA", "Price / Book", "EPS (TTM)", "Beta (vs Market)", "Debt / Equity", "Book Value / Share", "Quick Ratio", "Current Ratio", "Dividend Yield"]}
                        >
                            {metricShown.length > 0 ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                                    {metricShown.map((item) => <Row key={item.label} label={item.label}>{item.val}</Row>)}
                                </div>
                            ) : (
                                <p className="text-sm text-fg-muted">No ratios were returned by Yahoo Finance or PSX for this ticker.</p>
                            )}
                            {metricShown.length > 0 && <MissingNote labels={metricMissing} />}
                        </Card>
                    </div>

                    {/* ══ Valuation + risks + moat ══ */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 report-grid-3 gap-4 sm:gap-6">

                        <Card title="Valuation" glossaryTerms={["P/E (TTM)", "Forward P/E", "EV / EBITDA", "Price / Book", "Upside Potential"]}>
                            {valShown.length > 0 && (
                                <div>
                                    {valShown.map((row) => <Row key={row.label} label={row.label}>{row.val}</Row>)}
                                </div>
                            )}
                            <MissingNote labels={valMissing} />

                            {hasAnalysts && report.targetLow !== null && report.targetHigh !== null && (
                                <div className="card-inset mt-3 p-3">
                                    <p className="eyebrow mb-1">Analyst fair-value range</p>
                                    <p className="text-sm font-semibold">
                                        <Price value={report.targetLow} ccy={currency} /> – <Price value={report.targetHigh} ccy={currency} />
                                    </p>
                                </div>
                            )}

                            {valuationStance && (
                                <div className="card-inset mt-3 p-3">
                                    <p className="eyebrow mb-1">Valuation read</p>
                                    <p className="text-sm font-semibold text-fg">{valuationStance}</p>
                                </div>
                            )}
                        </Card>

                        <Card title="Risks">
                            <ul className="space-y-2">
                                {risks.map((risk, i) => (
                                    <li key={i} className="card-inset flex items-start gap-2.5 p-3">
                                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" strokeWidth={2} aria-hidden />
                                        <div className="min-w-0">
                                            <p className="text-sm font-semibold text-fg leading-tight">{risk.title}</p>
                                            <p className="text-xs text-fg-muted leading-snug mt-0.5">{risk.detail}</p>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </Card>

                        <Card title="Competitive moat">
                            <ul className="space-y-2 mb-5">
                                {moat.map((point, i) => (
                                    <li key={i} className="card-inset flex items-start gap-2.5 p-3">
                                        <Check className="w-4 h-4 text-accent shrink-0 mt-0.5" strokeWidth={2.5} aria-hidden />
                                        <p className="text-sm text-fg-2 leading-snug">{point}</p>
                                    </li>
                                ))}
                            </ul>
                            <SectionHeader as="h3" title="Industry trends" />
                            <ul className="space-y-1.5 list-disc pl-5 marker:text-fg-subtle">
                                {[
                                    "Digital transformation driving sector-wide efficiency gains",
                                    "Consolidation trends creating scale advantages for leaders",
                                    "ESG and sustainability requirements reshaping capital allocation",
                                    "Interest rate cycle impact on sector multiples",
                                ].map((tr, i) => (
                                    <li key={i} className="text-sm text-fg-muted leading-snug">{tr}</li>
                                ))}
                            </ul>
                        </Card>
                    </div>

                    {/* ══ Price plan + technical + analysts ══ */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 report-grid-3 gap-4 sm:gap-6">

                        <Card
                            title="Price levels"
                            subtitle={hasAnalysts ? undefined : "Illustrative levels from fixed steps around the current price — not forecasts"}
                            glossaryTerms={["Entry Zone", "Stop Loss", "Support Level", "Resistance Level", "Upside Potential"]}
                        >
                            <div>
                                {report.pricePlan.entryLow !== null && (
                                    <Row label="Entry zone (−5% to current)">
                                        <Price value={report.pricePlan.entryLow} ccy={currency} /> – <Price value={report.pricePlan.entryHigh} ccy={currency} />
                                    </Row>
                                )}
                                {report.pricePlan.stopLoss !== null && (
                                    <Row label="Stop loss (−12%)"><Price value={report.pricePlan.stopLoss} ccy={currency} /></Row>
                                )}
                                {targets.map((tg) => (
                                    <Row key={tg.label} label={tg.label}><Price value={tg.val} ccy={currency} /></Row>
                                ))}
                            </div>
                            {(report.technical.support.length > 0 || report.technical.resistance.length > 0) && (
                                <div className="grid grid-cols-2 gap-2 mt-3">
                                    {report.technical.support.length > 0 && (
                                        <div className="card-inset p-3 min-w-0">
                                            <p className="eyebrow mb-1">Support</p>
                                            <div className="space-y-0.5 text-sm">
                                                {report.technical.support.map((v, i) => <div key={i}><Price value={v} ccy={currency} /></div>)}
                                            </div>
                                        </div>
                                    )}
                                    {report.technical.resistance.length > 0 && (
                                        <div className="card-inset p-3 min-w-0">
                                            <p className="eyebrow mb-1">Resistance</p>
                                            <div className="space-y-0.5 text-sm">
                                                {report.technical.resistance.map((v, i) => <div key={i}><Price value={v} ccy={currency} /></div>)}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                            {report.currentPrice === null && (
                                <p className="text-xs text-fg-muted mt-3">No current price, so price levels can’t be calculated.</p>
                            )}
                        </Card>

                        <Card
                            title="Technical outlook"
                            glossaryTerms={["50-Day Moving Avg", "200-Day Moving Avg", "52-Week High", "52-Week Low", "Day Range", "LDCP", "Support Level", "Resistance Level"]}
                        >
                            <div className={`p-4 rounded-xl mb-4 text-center border ${TONE_BOX[sigTone]}`}>
                                <p className="eyebrow !text-current opacity-80">Overall signal</p>
                                <p className="text-2xl font-bold mt-0.5">{sentence(report.technical.signal)}</p>
                                <p className="text-xs opacity-80 mt-0.5">{sentence(report.technical.trend)}</p>
                            </div>
                            <div>
                                {techShown.map((item) => (
                                    <Row key={item.label} label={item.label}><Price value={item.raw} ccy={currency} /></Row>
                                ))}
                            </div>
                            <MissingNote labels={techMissing} />
                            {(t.fiftyDayAvg === null && t.twoHundredDayAvg === null) && (
                                <p className="text-xs text-fg-muted mt-1">Signal is based on the previous close because moving averages aren’t available.</p>
                            )}
                        </Card>

                        <Card title="Analyst consensus" glossaryTerms={["Upside Potential"]}>
                            {hasAnalysts ? (
                                <>
                                    <div className="space-y-2 mb-4">
                                        {[
                                            { label: "Strong buy", val: report.analysts.strongBuy, color: "bg-up" },
                                            { label: "Buy", val: report.analysts.buy, color: "bg-up/60" },
                                            { label: "Hold", val: report.analysts.hold, color: "bg-flat" },
                                            { label: "Sell", val: report.analysts.sell, color: "bg-down/60" },
                                            { label: "Strong sell", val: report.analysts.strongSell, color: "bg-down" },
                                        ].map((item) => (
                                            <div key={item.label} className="flex items-center gap-2">
                                                <span className="text-xs w-20 text-fg-muted shrink-0">{item.label}</span>
                                                <div className="flex-1 bg-zinc-100 dark:bg-zinc-800 rounded-full h-2 overflow-hidden">
                                                    <div className={`${item.color} h-2 rounded-full`} style={{ width: `${(item.val / report.analysts.total) * 100}%` }} />
                                                </div>
                                                <span className="num text-xs font-semibold w-5 text-right">{item.val}</span>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="card-inset p-3 text-center">
                                        <p className="eyebrow mb-1">Consensus · {report.analysts.total} analysts</p>
                                        <p className={`text-lg font-bold ${TONE_BOX[ratingTone].split(" ")[0]}`}>{sentence(report.rating)}</p>
                                        {report.analysts.recMean !== null && (
                                            <p className="text-xs text-fg-muted mt-0.5">Mean score <span className="num">{fmt(report.analysts.recMean)}</span> / 5.0</p>
                                        )}
                                    </div>
                                </>
                            ) : (
                                <div className="card-empty flex flex-col items-center justify-center text-center gap-2 p-4 mb-2">
                                    <Search className="w-6 h-6 text-fg-subtle" strokeWidth={2} />
                                    <p className="text-sm text-fg-muted">No analyst coverage — PSX stocks are usually not covered by Yahoo analyst ratings.</p>
                                    <p className="text-xs text-fg-muted">The rating above is the technical signal.</p>
                                </div>
                            )}

                            {/* Bull vs bear — from the actual data */}
                            <div className="mt-5">
                                <SectionHeader as="h3" title="Bull vs bear" />
                                <div className="grid grid-cols-2 gap-2">
                                    <div className="card-inset p-3 min-w-0">
                                        <p className="text-xs font-semibold text-up mb-1.5 inline-flex items-center gap-1"><TrendingUp className="w-3.5 h-3.5" strokeWidth={2} aria-hidden /> Bull case</p>
                                        <BulletList items={[
                                            m.operatingMargin !== null && m.operatingMargin > 0.1 ? `Strong ${fmtPct(m.operatingMargin)} op. margin` : null,
                                            hasAnalysts && report.upsidePotential !== null && report.upsidePotential > 0 ? `+${fmt(report.upsidePotential, 0)}% to analyst target` : null,
                                            m.roe !== null && m.roe > 0.12 ? `${fmtPct(m.roe)} ROE efficiency` : null,
                                        ]} />
                                    </div>
                                    <div className="card-inset p-3 min-w-0">
                                        <p className="text-xs font-semibold text-down mb-1.5 inline-flex items-center gap-1"><TrendingDown className="w-3.5 h-3.5" strokeWidth={2} aria-hidden /> Bear case</p>
                                        <BulletList items={[
                                            m.debtToEquity !== null && m.debtToEquity > 100 ? `High D/E ${fmt(m.debtToEquity, 0)}%` : null,
                                            m.beta !== null && m.beta > 1.2 ? `High beta ${fmt(m.beta)} volatility` : null,
                                            m.pe !== null && m.pe > 20 ? `Rich P/E of ${fmt(m.pe)}x` : null,
                                        ]} />
                                    </div>
                                </div>
                            </div>
                        </Card>
                    </div>

                    {/* ══ PSX historical financials ══ */}
                    {psxRows.length > 0 && psxYears.length > 0 && (
                        <Card title="PSX historical financials" subtitle={`${exchange}: ${report.symbol}, as published by PSX: rupees in thousands (000s), except EPS`}>
                            <div className="table-scroll">
                                <table className="data-table">
                                    <thead>
                                        <tr>
                                            <th className="min-w-[160px]">Metric</th>
                                            {psxYears.map((y) => (
                                                <th key={y} className="num">{y}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {psxRows.map((row, i) => (
                                            <tr key={i}>
                                                <td>{row.label}</td>
                                                {row.values.map((v, j) => (
                                                    <td key={j} className={`num ${v ? "" : "text-fg-subtle"}`}>{v || "—"}</td>
                                                ))}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </Card>
                    )}

                    {/* ══ Verdict ══ */}
                    <section className="card p-4 sm:p-6">
                        <SectionHeader title="Verdict" subtitle="Composite scorecard from margins, debt, P/E, revenue growth and price trend" />
                        {/* Stacked on phones so the rating block doesn't squeeze the scorecard. */}
                        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-start justify-between gap-4 sm:gap-6">
                            <div className="w-full sm:w-auto sm:flex-1 sm:min-w-[280px] order-2 sm:order-none">
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                                    {[
                                        { label: "Business quality", score: scores.businessQuality, key: "Business Quality" },
                                        { label: "Financial health", score: scores.financialHealth, key: "Financial Health" },
                                        { label: "Valuation", score: scores.valuation, key: "Valuation" },
                                        { label: "Growth potential", score: scores.growthPotential, key: "Growth Potential" },
                                        { label: "Technical picture", score: scores.technicalPicture, key: "Technical Picture" },
                                    ].map((item) => (
                                        <ScoreItem key={item.label} label={item.label} score={item.score} glossaryKey={item.key} />
                                    ))}
                                </div>
                                <p className="mt-4 text-sm text-fg-muted">
                                    Overall composite <span className="num font-semibold text-fg">{composite.toFixed(1)}</span> / 5.0
                                </p>
                            </div>
                            <div className={`w-full sm:w-auto px-6 py-4 rounded-xl border text-center shrink-0 order-1 sm:order-none ${TONE_BOX[ratingTone]}`}>
                                <p className="eyebrow !text-current opacity-80">{ratingLabel}</p>
                                <p className="text-3xl font-bold mt-0.5">{sentence(report.rating)}</p>
                                <p className="text-xs opacity-80 mt-1">{ratingTone === "up" ? "For patient investors (2–3 years)" : ratingTone === "down" ? "Weak setup on current data" : "Wait for a clearer signal"}</p>
                                {hasAnalysts && report.upsidePotential !== null && (
                                    <div className="mt-2 flex items-center justify-center gap-1.5 text-xs">
                                        <ChangeBadge value={report.upsidePotential} decimals={1} /> to analyst target
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="card-inset mt-5 p-3">
                            <p className="text-xs text-fg-muted leading-relaxed">
                                <AlertTriangle className="inline w-3.5 h-3.5 mr-1 -mt-0.5 text-amber-500" strokeWidth={2} aria-hidden />
                                <strong className="font-semibold text-fg-2">Disclaimer:</strong> This report is generated automatically from public data (Yahoo Finance, PSX) and is for education only.
                                {!hasAnalysts && " Without analyst coverage, price levels are illustrative steps from the current price, not forecasts."}
                                {" "}It is not financial advice. Consult a licensed advisor before investing. Past performance does not guarantee future results.
                            </p>
                        </div>
                    </section>

                    {/* Footer */}
                    <p className="no-print text-center text-xs text-fg-muted py-2">
                        {report.exchange}: {report.symbol} · {new Date(report.generatedAt).toLocaleString()} ·
                        Data: {[report.dataSources.psx && "PSX", report.dataSources.yahoo && "Yahoo Finance"].filter(Boolean).join(" + ") || "No sources"}
                    </p>
                </main>
            </div>
        </>
    );
}

// ─── Page entry point (wraps with Suspense for useSearchParams) ───────────────

export default async function StockReportPage({ params }: { params: Promise<{ symbol: string }> }) {
    const { symbol } = await params;
    const sym = symbol.toUpperCase();
    return (
        <Suspense fallback={
            <div className="min-h-screen flex items-center justify-center">
                <div className="w-10 h-10 border-4 border-accent/20 border-t-accent rounded-full animate-spin" role="status" aria-label="Loading report…" />
            </div>
        }>
            <ReportContent symbol={sym} />
        </Suspense>
    );
}
