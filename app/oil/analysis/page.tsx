"use client";

import { ArrowLeft, LineChart } from "lucide-react";
import { useRouter } from "next/navigation";
import OilGraphAnalysis from "../../components/OilGraphAnalysis";
import PageHeader from "../../components/PageHeader";
import CurrencyToggle from "../../components/CurrencyToggle";

export default function OilAnalysisPage() {
    const router = useRouter();
    return (
        <div className="min-h-screen overflow-x-clip">
            <PageHeader
                title="Energy chart"
                icon={<LineChart />}
                subtitle="Futures price history and performance across energy contracts"
                actions={
                    <>
                        <button onClick={() => router.push("/oil")} className="btn btn-ghost w-11 h-11 p-0" aria-label="Back to oil & energy" title="Back to oil & energy">
                            <ArrowLeft className="w-5 h-5" aria-hidden />
                        </button>
                        <CurrencyToggle />
                    </>
                }
            />

            <main className="page-shell mx-auto p-4 sm:p-8 w-full">
                <OilGraphAnalysis />
            </main>
        </div>
    );
}
