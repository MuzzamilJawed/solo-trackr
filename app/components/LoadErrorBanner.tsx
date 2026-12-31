"use client";

import { AlertTriangle, RotateCw } from "lucide-react";

interface Props {
    /** True when data is on screen but a refresh failed (shows "last data"). */
    hasData: boolean;
    what: string;
    onRetry: () => void;
}

// Inline, persistent counterpart to the error toast: a failed load must not
// look like "no results".
export default function LoadErrorBanner({ hasData, what, onRetry }: Props) {
    return (
        <div role="alert" className="flex items-center gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] pl-4 pr-1.5 py-1.5 min-h-12 text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-5 h-5 shrink-0" strokeWidth={2} aria-hidden />
            <p className="flex-1 min-w-0 text-sm font-medium">
                {hasData ? `Couldn't refresh ${what} — showing the last data.` : `Couldn't load ${what}.`}
            </p>
            <button
                type="button"
                onClick={onRetry}
                className="btn-icon shrink-0 !text-amber-700 dark:!text-amber-300 hover:!bg-amber-500/15"
                aria-label={`Retry loading ${what}`}
                title="Retry"
            >
                <RotateCw aria-hidden />
            </button>
        </div>
    );
}
