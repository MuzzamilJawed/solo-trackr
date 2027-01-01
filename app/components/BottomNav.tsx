"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Home, LayoutDashboard, TrendingUp, Star, Briefcase, Menu } from "lucide-react";
import { useSidebar } from "../context/SidebarContext";
import { useSettings } from "../context/SettingsContext";
import { isModuleEnabled } from "../lib/modules";

const TABS = [
    { name: "Home", href: "/", icon: LayoutDashboard },
    { name: "Stocks", href: "/stocks", icon: TrendingUp, module: "stocks" },
    { name: "Watchlist", href: "/watchlist", icon: Star, module: "watchlist" },
    { name: "Portfolio", href: "/portfolio", icon: Briefcase, module: "portfolio" },
];

// Phone-only primary navigation (the drawer stays for everything else, reached
// via "More"). Hidden from lg up where the sidebar rail is always visible.
export default function BottomNav() {
    const pathname = usePathname() || "/";
    const { mobileOpen, setMobileOpen } = useSidebar();
    const { settings } = useSettings();

    // Tells fixed bottom UI (toasts, compare tray, page padding) how much room
    // the bar takes — see --tabbar-h in globals.css.
    useEffect(() => {
        document.documentElement.classList.add("has-tabbar");
        return () => document.documentElement.classList.remove("has-tabbar");
    }, []);

    const tabs = TABS.filter(t => !t.module || isModuleEnabled(settings.modules, t.module));
    const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));

    const base = "flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 min-h-14 text-xs font-semibold active:scale-95 transition-transform";
    const tone = (on: boolean) => (on ? "text-white" : "text-white/65 hover:text-white");
    const tab = ({ name, href, icon: Icon }: (typeof TABS)[number]) => {
        const active = isActive(href) && !mobileOpen;
        return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined} className={`${base} ${tone(active)}`}>
                <span className={`flex items-center justify-center h-7 w-12 rounded-full transition-colors ${active ? "bg-white/15" : ""}`}>
                    <Icon className="w-5 h-5" strokeWidth={active ? 2.5 : 2} aria-hidden />
                </span>
                <span className="truncate max-w-full px-1">{name}</span>
            </Link>
        );
    };
    // Home sits in the middle as a raised round button (icon only).
    const side = tabs.filter(t => t.href !== "/");
    const left = side.slice(0, 2);
    const right = side.slice(2);
    const homeActive = isActive("/") && !mobileOpen;

    return (
        <nav
            aria-label="Primary"
            className="lg:hidden fixed bottom-0 inset-x-0 z-[85] bg-brand-deep text-white border-t border-white/10 pb-[var(--sa-bottom)] shadow-[0_-8px_24px_-12px_rgb(30_27_75/0.6)]"
        >
            <div className="flex items-stretch">
                {left.map(tab)}
                <div className="flex-1 min-w-0 flex items-start justify-center">
                    <Link
                        href="/"
                        aria-label="Home"
                        title="Home"
                        aria-current={homeActive ? "page" : undefined}
                        className={`-mt-3 w-14 h-14 rounded-full flex items-center justify-center bg-white text-[#3730a3] shadow-[0_6px_16px_-6px_rgb(30_27_75/0.7)] ring-[3px] ring-[#1e1b4b] active:scale-95 transition-transform ${homeActive ? "" : "opacity-95"}`}
                    >
                        <Home className="w-6 h-6" strokeWidth={homeActive ? 2.5 : 2.1} aria-hidden />
                    </Link>
                </div>
                {right.map(tab)}
                <button
                    type="button"
                    onClick={() => setMobileOpen(true)}
                    aria-haspopup="dialog"
                    aria-expanded={mobileOpen}
                    className={`${base} ${tone(mobileOpen)}`}
                >
                    <span className={`flex items-center justify-center h-7 w-12 rounded-full ${mobileOpen ? "bg-white/15" : ""}`}>
                        <Menu className="w-5 h-5" strokeWidth={2} aria-hidden />
                    </span>
                    <span>More</span>
                </button>
            </div>
        </nav>
    );
}
