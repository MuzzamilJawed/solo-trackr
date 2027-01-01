"use client";

import { CloudOff } from "lucide-react";

import { useSyncExternalStore } from "react";
import { LOADING_CAPTION } from "../lib/caption";

interface Props {
    /** What is stale, e.g. "headlines". Defaults to "prices". */
    noun?: string;
    /** Epoch ms of the last SUCCESSFUL fetch, or null before the first one. */
    fetchedAt: number | null;
    /** True when the most recent refresh attempt failed. */
    failed?: boolean;
    loading?: boolean;
    onRetry?: () => void;
    prefix?: string;
}

function subscribeOnline(cb: () => void) {
    window.addEventListener("online", cb);
    window.addEventListener("offline", cb);
    return () => {
        window.removeEventListener("online", cb);
        window.removeEventListener("offline", cb);
    };
}

// "Updated 14:32:07" for fresh data; an amber "refresh failed" with Retry when
// what's on screen is older than the last attempt. Also flags offline.
export default function FreshnessBadge({ fetchedAt, failed, loading, onRetry, prefix = "Updated", noun = "prices" }: Props) {
    const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

    if (loading && fetchedAt === null) return <span>{LOADING_CAPTION}</span>;

    const time = fetchedAt ? new Date(fetchedAt).toLocaleTimeString() : null;
    const stale = failed || !online;

    return (
        <span className="inline-flex items-center gap-2 flex-wrap">
            {time && <span>{prefix} {time}</span>}
            {/* Offline is announced app-wide (OfflineSupport); here just a mark. */}
            {!online && <CloudOff className="w-3.5 h-3.5 shrink-0 text-amber-500" aria-label={`Offline — showing last ${noun}`} />}
            {failed && online && (
                <span role="status" className="text-amber-600 dark:text-amber-400" title={`Showing last ${noun}`}>Refresh failed</span>
            )}
            {stale && online && onRetry && (
                <button type="button" onClick={onRetry} className="underline min-h-6 px-1">Retry</button>
            )}
        </span>
    );
}
