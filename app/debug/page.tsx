"use client";

import { useState } from "react";
import { Circle, Gem, Info, Wrench } from "lucide-react";
import PageHeader from "../components/PageHeader";

const IS_DEV = process.env.NODE_ENV !== "production";

interface PriceData {
  gold?: number;
  silver?: number;
}

export default function DebugPage() {
  const [goldData, setGoldData] = useState<PriceData | null>(null);
  const [silverData, setSilverData] = useState<PriceData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const testApi = async () => {
    try {
      setLoading(true);
      setError("");

      // Test direct API calls
      console.log("Testing Gold API...");
      const goldRes = await fetch("https://api.metals.live/v1/spot/gold");
      const goldJson = await goldRes.json() as PriceData;
      console.log("Gold response:", goldJson);
      setGoldData(goldJson);

      console.log("Testing Silver API...");
      const silverRes = await fetch("https://api.metals.live/v1/spot/silver");
      const silverJson = await silverRes.json() as PriceData;
      console.log("Silver response:", silverJson);
      setSilverData(silverJson);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.error("API Error:", err);
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const priceCard = (title: string, icon: React.ReactNode, data: PriceData, lines: [string, string][] | null) => (
    <section className="card p-4 sm:p-6">
      <h2 className="section-title text-fg flex items-center gap-2 mb-3">{icon} {title}</h2>
      <pre className="card-inset p-3 sm:p-4 overflow-auto text-sm text-fg-2 num">{JSON.stringify(data, null, 2)}</pre>
      {lines && (
        <dl className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {lines.map(([label, value]) => (
            <div key={label} className="card-inset px-3 py-2.5">
              <dt className="eyebrow">{label}</dt>
              <dd className="num text-base font-semibold text-fg mt-1">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
  const rs = (n: number) => `Rs ${Math.round(n).toLocaleString()}`;

  return (
    <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))] text-fg">
      <PageHeader
        title="API debug"
        icon={<Wrench />}
        subtitle="Development-only checks for the metal price feeds"
        actions={IS_DEV ? (
          <button type="button" onClick={testApi} disabled={loading} className="btn btn-primary">
            {loading ? "Testing…" : "Run test"}
          </button>
        ) : undefined}
      />

      <main className="page-shell mx-auto p-4 sm:p-8 space-y-4 sm:space-y-6 max-w-3xl">
        {!IS_DEV ? (
          <div className="card-empty p-8 text-center">
            <p className="text-sm font-semibold text-fg">Not available</p>
            <p className="page-subtitle mt-1">This page only works on a development build.</p>
          </div>
        ) : (<>
          {error && (
            <div role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              <p className="font-semibold">Request failed</p>
              <p className="mt-0.5">{error}</p>
            </div>
          )}

          {goldData && priceCard("Gold", <Gem className="w-5 h-5 text-amber-500" strokeWidth={2} aria-hidden />, goldData,
            goldData.gold ? [
              ["Spot (USD/oz)", `$${goldData.gold}`],
              ["PKR per troy oz", rs(goldData.gold * 280)],
              ["PKR per tola (24K)", rs((goldData.gold * 280) / 0.375)],
            ] : null)}

          {silverData && priceCard("Silver", <Circle className="w-5 h-5 text-fg-muted" strokeWidth={2} aria-hidden />, silverData,
            silverData.silver ? [
              ["Spot (USD/oz)", `$${silverData.silver}`],
              ["PKR per oz", rs(silverData.silver * 280)],
              ["PKR per kg", rs(silverData.silver * 280 * 31.1035)],
            ] : null)}

          <section className="card p-4 sm:p-6">
            <h2 className="section-title text-fg flex items-center gap-2 mb-3">
              <Info className="w-5 h-5 text-accent" strokeWidth={2} aria-hidden /> How to use
            </h2>
            <ol className="list-decimal pl-5 space-y-1.5 text-sm text-fg-2 marker:text-fg-muted">
              <li>Press <span className="font-semibold text-fg">Run test</span> in the header.</li>
              <li>The raw JSON for gold and silver appears above.</li>
              <li>If values show, the feed is working; if not, check your connection.</li>
              <li>Open the browser console (F12) for request logs.</li>
            </ol>
          </section>
        </>)}
      </main>
    </div>
  );
}
