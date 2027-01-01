"use client";

// Every price alert, for any market. Alerts are checked app-wide by
// <PriceAlertWatcher>, so they fire on whatever screen is open.
import { Bell } from "lucide-react";
import PageHeader from "../components/PageHeader";
import PriceAlertsCard from "../components/PriceAlertsCard";

export default function AlertsPage() {
    return (
        <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))]">
            <PageHeader title="Price alerts" icon={<Bell />} />
            <main className="page-shell mx-auto p-4 sm:p-8 max-w-3xl">
                <PriceAlertsCard defaultType="PSX" />
            </main>
        </div>
    );
}
