import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";

interface SectionHeaderProps {
    title: ReactNode;
    icon?: ReactNode;
    subtitle?: ReactNode;
    /** Optional "View all" style link. */
    action?: { label: string; href: string };
    /** Or any custom control on the right. */
    right?: ReactNode;
    /** Heading level for the outline (default h2). */
    as?: "h2" | "h3";
}

/** Title row above a group of cards or a panel. */
export default function SectionHeader({ title, icon, subtitle, action, right, as: H = "h2" }: SectionHeaderProps) {
    return (
        <div className="flex items-center justify-between gap-3 mb-3 sm:mb-4">
            <div className="min-w-0">
                <H className="section-title text-fg flex items-center gap-2">
                    {icon && <span className="shrink-0 text-accent [&>svg]:w-[18px] [&>svg]:h-[18px]" aria-hidden>{icon}</span>}
                    <span className="truncate">{title}</span>
                </H>
                {subtitle && <p className="page-subtitle mt-0.5">{subtitle}</p>}
            </div>
            {right}
            {action && (
                <Link href={action.href} className="btn-icon" aria-label={action.label} title={action.label}>
                    <ArrowUpRight aria-hidden />
                </Link>
            )}
        </div>
    );
}
