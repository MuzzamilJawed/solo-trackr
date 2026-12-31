import type { ReactNode } from "react";
import AccountMenu from "./AccountMenu";

interface PageHeaderProps {
    /** Page name in title case, e.g. "Technical analysis". */
    title: ReactNode;
    /** Lucide icon element, rendered in the accent colour. */
    icon?: ReactNode;
    /** One plain sentence about what the page is for. */
    subtitle?: ReactNode;
    /** Right-hand controls (currency toggle, freshness badge, refresh). */
    actions?: ReactNode;
    /** Extra row under the title (tabs, filters) that should stay sticky. */
    children?: ReactNode;
    /** Extra classes for the children row, e.g. "lg:hidden" when the row is phone-only. */
    childrenClassName?: string;
}

/**
 * The one sticky header every screen uses. Keeps title size, padding, safe-area
 * handling and the space for the phone menu button identical across pages.
 */
export default function PageHeader({ title, icon, subtitle, actions, children, childrenClassName = "" }: PageHeaderProps) {
    return (
        <header className="safe-top page-header">
            <div className="page-shell mx-auto pl-16 pr-4 sm:pr-8 lg:pl-8 py-3.5 sm:py-5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                    <h1 className="page-title text-fg flex items-center gap-2.5 min-w-0">
                        {icon && <span className="shrink-0 text-accent [&>svg]:w-5 [&>svg]:h-5 sm:[&>svg]:w-6 sm:[&>svg]:h-6" aria-hidden>{icon}</span>}
                        <span className="truncate">{title}</span>
                    </h1>
                    {subtitle && <p className="page-subtitle mt-1 line-clamp-1 sm:line-clamp-2">{subtitle}</p>}
                </div>
                {/* Page controls, then the account menu (identity, theme, sign out). */}
                <div className="shrink-0 flex items-center gap-2">
                    {actions}
                    <AccountMenu />
                </div>
            </div>
            {children && <div className={`page-shell mx-auto px-4 sm:px-8 pb-3 ${childrenClassName}`}>{children}</div>}
        </header>
    );
}
