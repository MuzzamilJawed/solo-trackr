"use client";

import { Trash2 } from "lucide-react";
import { useCurrency } from "../context/CurrencyContext";
import { currencySymbol as symbolFor, rateOf } from "../lib/currency";
import FitText from "./FitText";
import ChangeBadge from "./ChangeBadge";

interface PriceCardProps {
  title: string;
  usdPrice?: number;
  pkrPrice?: number;
  /** Day change, denominated in USD (converted alongside the price). */
  change?: number;
  changePercent?: number;
  lastUpdated: string;
  isLoading?: boolean;
  error?: string;
  /** Pin the card to one currency (e.g. a NASDAQ holding). Defaults to the
   *  active display currency. */
  currency?: string;
  /** Shows a trash icon in the card header (e.g. remove from a watchlist). */
  onRemove?: () => void;
}

export default function PriceCard({
  title,
  usdPrice,
  pkrPrice,
  change = 0,
  changePercent = 0,
  lastUpdated,
  isLoading = false,
  error,
  currency,
  onRemove,
}: PriceCardProps) {
  const { currency: active, rates } = useCurrency();
  const code = currency ?? active;

  // Prefer the feed's own implied USD→PKR rate so PKR figures match the source.
  const impliedPkr = (pkrPrice && usdPrice) ? pkrPrice / usdPrice : rateOf(rates, 'PKR');
  const factor = code === 'USD' ? 1 : code === 'PKR' ? impliedPkr : rateOf(rates, code);
  const usdBase = usdPrice ?? (pkrPrice != null ? pkrPrice / impliedPkr : undefined);
  const displayPrice = code === 'PKR' ? (pkrPrice ?? (usdBase != null ? usdBase * factor : undefined))
    : (usdBase != null ? usdBase * factor : undefined);
  const displayChange = change * factor;
  const currencySymbol = symbolFor(code);

  // Whole units from 1,000 up (design rule); 4 decimals for sub-10 prices.
  const fractionDigits = (displayPrice || 0) >= 1000 ? 0 : (displayPrice || 0) < 10 ? 4 : 2;

  return (
    <div className="card h-full flex flex-col p-4 sm:p-5">
      <div className="flex justify-between items-start gap-2 mb-3">
        <h3 className="text-sm sm:text-base font-semibold text-fg leading-snug min-w-0">
          {title}
        </h3>
        <div className="flex items-center gap-1 shrink-0">
          {!isLoading && !error && <ChangeBadge value={changePercent} variant="pill" className="shrink-0" />}
          {onRemove && (
            <button
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); onRemove(); }}
              className="-my-2 -mr-2 w-11 h-11 rounded-full flex items-center justify-center text-fg-subtle hover:text-down hover:bg-down/10 transition-colors"
              aria-label={`Remove ${title}`}
              title="Remove"
            >
              <Trash2 className="w-[18px] h-[18px]" aria-hidden />
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-3" aria-busy="true">
          <div className="h-9 bg-zinc-100 dark:bg-zinc-800 animate-pulse rounded-lg w-full"></div>
          <div className="h-4 bg-zinc-100 dark:bg-zinc-800 animate-pulse rounded w-1/2"></div>
        </div>
      ) : error ? (
        <p role="alert" className="text-sm text-down py-4">Price unavailable right now.</p>
      ) : (
        <div className="mt-auto">
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="text-sm sm:text-base text-fg-muted shrink-0">{currencySymbol}</span>
            <FitText className="num flex-1 text-2xl sm:text-[1.75rem] font-bold text-fg leading-tight">
              {(displayPrice || 0).toLocaleString(undefined, { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits })}
            </FitText>
          </div>
          <ChangeBadge value={displayChange} decimals={fractionDigits} suffix="" showArrow={false} className="mt-1.5 text-sm" />
        </div>
      )}
    </div>
  );
}
