"use client";

import { useState } from "react";
import MetalsGraphAnalysis from "../../components/MetalsGraphAnalysis";
import PageHeader from "../../components/PageHeader";
import CurrencyToggle from "../../components/CurrencyToggle";

export default function MetalsAnalysisPage() {
    const [metal, setMetal] = useState<"gold" | "silver">("gold");
    return (
        <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))] overflow-x-clip">
            <PageHeader
                title="Price chart"
                subtitle="Gold & silver"
                back={{ href: "/metals", label: "Back to gold & silver" }}
                actions={<CurrencyToggle />}
            />

            <main className="page-shell mx-auto p-4 sm:p-8 w-full space-y-4 sm:space-y-6">
                <div className="segmented" role="group" aria-label="Metal">
                    <button type="button" onClick={() => setMetal("gold")} aria-pressed={metal === "gold"}>Gold 24K</button>
                    <button type="button" onClick={() => setMetal("silver")} aria-pressed={metal === "silver"}>Silver 999</button>
                </div>
                <MetalsGraphAnalysis metal={metal} />
            </main>
        </div>
    );
}
