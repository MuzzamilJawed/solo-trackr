"use client";

import { useState } from "react";

/** Coin logo from the feed, falling back to its ticker initials. */
export function CoinMark({ symbol, image, always = false }: { symbol?: string; image?: string; always?: boolean }) {
    const [broken, setBroken] = useState(false);
    if (image && !broken) {
        // eslint-disable-next-line @next/next/no-img-element
        return <img src={image} alt="" width={32} height={32} loading="lazy" onError={() => setBroken(true)} className={`${always ? "block" : "hidden sm:block"} w-8 h-8 shrink-0 rounded-full bg-zinc-100 dark:bg-white/10`} />;
    }
    return (
        <span className={`${always ? "flex" : "hidden sm:flex"} w-8 h-8 shrink-0 rounded-full bg-zinc-100 dark:bg-white/10 text-fg-2 items-center justify-center text-xs font-bold`} aria-hidden>
            {symbol?.slice(0, 3)}
        </span>
    );
}

