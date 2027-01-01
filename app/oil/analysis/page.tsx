"use client";

import OilGraphAnalysis from "../../components/OilGraphAnalysis";
import PageHeader from "../../components/PageHeader";
import CurrencyToggle from "../../components/CurrencyToggle";

export default function OilAnalysisPage() {
    return (
        <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))] overflow-x-clip">
            <PageHeader
                title="Compare"
                subtitle="Oil & energy"
                back={{ href: "/oil", label: "Back to oil & energy" }}
                actions={<CurrencyToggle />}
            />

            <main className="page-shell mx-auto p-4 sm:p-8 w-full">
                <OilGraphAnalysis />
            </main>
        </div>
    );
}
