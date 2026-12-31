import FitText from "./FitText";
import Link from "next/link";
import ChangeBadge from "./ChangeBadge";

interface StatCardProps {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  change?: number;
  changeLabel?: string;
  href?: string;
  compact?: boolean;
}

export default function StatCard({
  label,
  value,
  icon,
  change,
  changeLabel,
  href,
  compact = false,
}: StatCardProps) {
  const card = (
    <div className={`card group h-full ${compact ? "p-3.5 sm:p-5" : "p-4 sm:p-5"} ${href ? "hover:border-accent/40 transition-colors" : ""}`}>
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span className="text-accent shrink-0 [&>svg]:w-[18px] [&>svg]:h-[18px]" aria-hidden>
          {icon}
        </span>
        {change !== undefined && <ChangeBadge value={change} variant="pill" className="shrink-0" />}
      </div>
      {/* Label on its own row so it never truncates to "US…" on a 390px phone. */}
      <p className="eyebrow mb-1 line-clamp-2">{label}</p>
      <FitText
        className={`num ${compact ? "text-xl sm:text-[1.75rem]" : "kpi-value"} font-bold text-fg leading-tight`}
        title={String(value)}
      >
        {value}
      </FitText>
      {changeLabel && (
        <p className="mt-1.5 text-xs text-fg-muted truncate">{changeLabel}</p>
      )}
    </div>
  );

  return href ? <Link href={href} className="block h-full min-w-0">{card}</Link> : card;
}
