"use client";

import { useState } from "react";
import { ArrowLeft, LineChart } from "lucide-react";
import { useRouter } from "next/navigation";
import MetalsGraphAnalysis from "../../components/MetalsGraphAnalysis";
import PageHeader from "../../components/PageHeader";
import CurrencyToggle from "../../components/CurrencyToggle";

export default function MetalsAnalysisPage() {
    const router = useRouter();
    const [metal, setMetal] = useState<"gold" | "silver">("gold");
    return (
        <div className="min-h-screen overflow-x-clip">
            <PageHeader
                title="Gold & silver chart"
                icon={<LineChart />}
                subtitle="Price history and pivot levels"
                actions={
                    <>
                        <button onClick={() => router.push("/metals")} className="btn btn-ghost w-11 h-11 p-0 hidden sm:inline-flex" aria-label="Back to gold & silver" title="Back to gold & silver">
                            <ArrowLeft className="w-5 h-5" aria-hidden />
                        </button>
                        <CurrencyToggle />
                    </>
                }
            >
                <div className="flex items-center gap-2">
                    <button onClick={() => router.push("/metals")} className="btn btn-ghost w-11 h-11 p-0 sm:hidden" aria-label="Back to gold & silver">
                        <ArrowLeft className="w-5 h-5" aria-hidden />
                    </button>
                    <div className="segmented" role="group" aria-label="Metal">
                        <button type="button" onClick={() => setMetal("gold")} aria-pressed={metal === "gold"}>Gold</button>
                        <button type="button" onClick={() => setMetal("silver")} aria-pressed={metal === "silver"}>Silver</button>
                    </div>
                </div>
            </PageHeader>

            <main className="page-shell mx-auto p-4 sm:p-8 w-full">
                <MetalsGraphAnalysis metal={metal} />
            </main>
        </div>
    );
}
