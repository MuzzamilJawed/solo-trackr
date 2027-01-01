"use client";

// Route-level error screen. Renders inside the app shell (sidebar, top and
// bottom bars stay), so a failed screen never takes the whole app down.

import { useEffect, useState } from "react";
import Link from "next/link";
import { CloudOff, RefreshCw, TriangleAlert } from "lucide-react";
import PageHeader from "./components/PageHeader";

export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
    const [offline, setOffline] = useState(false);

    useEffect(() => {
        console.error(error);
        const sync = () => setOffline(!navigator.onLine);
        sync();
        // Back online: try the screen again without a tap.
        const back = () => { sync(); reset(); };
        window.addEventListener("online", back);
        window.addEventListener("offline", sync);
        return () => { window.removeEventListener("online", back); window.removeEventListener("offline", sync); };
    }, [error, reset]);

    const Icon = offline ? CloudOff : TriangleAlert;
    return (
        <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))]">
            <PageHeader title={offline ? "You're offline" : "Couldn't load"} icon={<Icon />} />
            <main className="page-shell mx-auto p-4 sm:p-8">
                <div className="card p-6 sm:p-10 text-center max-w-md mx-auto">
                    <Icon className="w-9 h-9 mx-auto mb-3 text-accent" aria-hidden />
                    <h2 className="text-lg font-bold text-fg">{offline ? "No connection" : "This screen didn't load"}</h2>
                    <p className="text-sm text-fg-2 mt-1.5">
                        {offline ? "It opens again as soon as you're back online." : "Usually a slow or dropped connection."}
                    </p>
                    <div className="mt-5 flex flex-col sm:flex-row gap-2 justify-center">
                        <button type="button" onClick={reset} className="btn btn-primary min-h-11"><RefreshCw className="w-4 h-4" aria-hidden /> Try again</button>
                        <Link href="/" className="btn btn-secondary min-h-11">Home</Link>
                    </div>
                </div>
            </main>
        </div>
    );
}
