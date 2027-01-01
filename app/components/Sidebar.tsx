"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { useSidebar } from "../context/SidebarContext";
import { useSettings } from "../context/SettingsContext";
import { useAuth } from "../context/AuthContext";
import { isModuleEnabled } from "../lib/modules";
import { useBackHandler } from "../lib/backStack";
import BrandMark from "./BrandMark";
import {
  LayoutDashboard, TrendingUp, Globe, ArrowRightLeft, Bitcoin, Gem, Fuel,
  Briefcase, Star, Wallet, Settings, ChevronsLeft, ChevronsRight, X,
  CandlestickChart, LineChart, ChevronDown, ListFilter,
  UserCircle, Users, ClipboardList, Search, Newspaper, Activity, CalendarClock, Bell,
} from "lucide-react";

const navigationGroups = [
  {
    title: "Overview",
    items: [
      { name: "Dashboard", href: "/", icon: LayoutDashboard },
    ]
  },
  {
    title: "Markets",
    items: [
      {
        name: "PSX stocks", href: "/stocks", icon: TrendingUp, module: "stocks",
        children: [
          { name: "Opportunities", href: "/stocks/opportunities", icon: ListFilter },
          { name: "Trade analytics", href: "/stocks/terminal", icon: CandlestickChart },
          { name: "Technical analysis", href: "/stocks/analysis", icon: Activity },
          { name: "PSX news", href: "/stocks/news", icon: Newspaper },
        ],
      },
      { name: "NASDAQ stocks", href: "/nasdaq", icon: Globe, module: "nasdaq" },
      { name: "Forex", href: "/forex", icon: ArrowRightLeft, module: "forex" },
      { name: "Crypto", href: "/crypto", icon: Bitcoin, module: "crypto" },
    ]
  },
  {
    title: "Commodities",
    items: [
      {
        name: "Gold and silver", href: "/metals", icon: Gem, module: "metals",
        children: [
          { name: "Graph analysis", href: "/metals/analysis", icon: LineChart },
        ],
      },
      {
        name: "Oil and energy", href: "/oil", icon: Fuel, module: "oil",
        children: [
          { name: "Graph analysis", href: "/oil/analysis", icon: LineChart },
        ],
      },
    ]
  },
  {
    title: "Management",
    items: [
      {
        name: "Portfolio", href: "/portfolio", icon: Briefcase, module: "portfolio",
        children: [
          { name: "Reports", href: "/portfolio/reports", icon: ClipboardList },
          { name: "Dividends", href: "/portfolio/dividends", icon: CalendarClock },
        ],
      },
      { name: "Watchlists", href: "/watchlist", icon: Star, module: "watchlist" },
      { name: "Price alerts", href: "/alerts", icon: Bell },
      { name: "Expenses", href: "/expenses", icon: Wallet, module: "expenses" },
    ]
  },
  {
    title: "Account",
    items: [
      { name: "Profile", href: "/profile", icon: UserCircle },
      { name: "Settings", href: "/settings", icon: Settings },
    ]
  },
  // Rendered only for admins — see `visibleGroups` below.
  {
    title: "Administration",
    adminOnly: true,
    items: [
      { name: "Users", href: "/admin/users", icon: Users },
    ]
  },
];

export default function Sidebar() {
  const pathname = usePathname();
  const { collapsed, toggleCollapsed, mobileOpen: isOpen, setMobileOpen: setIsOpen } = useSidebar();
  const { settings } = useSettings();
  const { user } = useAuth();
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({});

  // Android Back closes the mobile drawer instead of leaving the screen.
  useBackHandler(isOpen, () => setIsOpen(false));

  const toggleMenu = (href: string) =>
    setOpenMenus((prev) => ({ ...prev, [href]: !prev[href] }));

  // Hide admin-only groups from regular users, hide nav items for disabled
  // modules, then drop groups that become empty.
  const visibleGroups = navigationGroups
    .filter((g: any) => !g.adminOnly || user?.role === "admin")
    .map(g => ({ ...g, items: g.items.filter((it: any) => !it.module || isModuleEnabled(settings.modules, it.module)) }))
    .filter(g => g.items.length > 0);

  // Phone drawer: Escape closes it, focus moves into it on open and
  // back to whatever opened it (hamburger or the bottom bar's More) on close.
  const asideRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    asideRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setIsOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, [isOpen, setIsOpen]);

  // Handle closing on navigation for mobile
  useEffect(() => {
    setIsOpen(false);
  }, [pathname]);

  // Auto-expand the submenu that contains the active route.
  useEffect(() => {
    navigationGroups.forEach((group) => {
      group.items.forEach((item: any) => {
        const children = item.children as { href: string }[] | undefined;
        if (children?.some((c) => c.href === pathname)) {
          setOpenMenus((prev) => ({ ...prev, [item.href]: true }));
        }
      });
    });
  }, [pathname]);

  return (
    <>
      {/* Mobile Toggle Button (top-left hamburger). Hidden once the drawer is
          open — the drawer has its own close button, and showing both put two
          duplicate close icons on screen at once. */}
      <button
        onClick={() => setIsOpen(true)}
        aria-label="Open menu"
        title="Open menu"
        aria-expanded={isOpen}
        className={`lg:hidden fixed top-[calc(0.625rem_+_var(--sa-top))] sm:top-[calc(1.75rem_+_var(--sa-top))] left-3 z-[100] w-11 h-11 bg-white/15 text-white border border-white/25 rounded-xl items-center justify-center active:scale-90 transition-transform ${isOpen ? "hidden" : "flex"}`}
      >
        <span className="flex flex-col items-center justify-center gap-[3px]">
          <span className="block w-[18px] h-[2px] bg-current rounded-full"></span>
          <span className="block w-[18px] h-[2px] bg-current rounded-full"></span>
          <span className="block w-[18px] h-[2px] bg-current rounded-full"></span>
        </span>
      </button>

      {/* Backdrop */}
      {isOpen && (
        <div
          onClick={() => setIsOpen(false)}
          className="lg:hidden fixed inset-0 bg-black/60 backdrop-blur-sm z-[90]"
        />
      )}

      {/* The nav scrolls on its own. No footer: the old "Last updated" line only
          showed the wall clock, and it clipped the last nav items on short screens. */}
      <aside
        ref={asideRef}
        tabIndex={-1}
        role={isOpen ? "dialog" : undefined}
        aria-modal={isOpen ? true : undefined}
        aria-label="Navigation menu"
        className={`outline-none fixed left-0 top-0 h-screen h-dvh w-[min(18rem,88vw)] ${collapsed ? "lg:w-20" : "lg:w-64"} bg-brand-deep text-white shadow-[var(--glass-shadow)] overflow-hidden flex flex-col border-r border-white/10 [&_:focus-visible]:!outline-white/90 transition-[transform,width] duration-300 z-[95]
        ${isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}>

        <div className={`pl-5 sm:pl-6 pr-2 py-6 pt-[calc(1.5rem_+_var(--sa-top))] ${collapsed ? "lg:px-0 lg:justify-center" : ""} border-b border-white/10 flex justify-between items-center gap-2`}>
          <Link className="flex items-center gap-3 min-w-0" href="/">
            <BrandMark size="sm" variant="glass" />
            <div className={`min-w-0 ${collapsed ? "lg:hidden" : ""}`}>
              <h1 className="text-base font-black tracking-tighter italic uppercase leading-none whitespace-nowrap">Solo<span className="text-sky-300">Trackr</span></h1>
              <p className="text-xs text-white/60 mt-1 whitespace-nowrap">All markets, one place</p>
            </div>
          </Link>
          <button onClick={() => setIsOpen(false)} aria-label="Close menu" title="Close menu" className="lg:hidden shrink-0 w-10 h-10 -mr-1 flex items-center justify-center rounded-lg text-white/70 hover:text-white hover:bg-white/10 active:scale-90 transition-all"><X className="w-5 h-5" strokeWidth={2.5} /></button>
        </div>

        {/* Search: its own full-width row (it used to be an icon squeezed into the header,
            colliding with the tagline). Opens the same palette as Ctrl/Cmd+K. */}
        <div className={`px-4 pt-3 ${collapsed ? "lg:px-2" : ""}`}>
          <button
            type="button"
            onClick={() => { setIsOpen(false); window.dispatchEvent(new Event("open-search")); }}
            aria-label="Search stocks"
            title="Search stocks (Ctrl+K)"
            className={`w-full min-h-11 flex items-center gap-3 px-3.5 ${collapsed ? "lg:justify-center lg:px-0 lg:gap-0" : ""} rounded-xl bg-white/10 border border-white/15 text-sm text-white/70 hover:text-white hover:bg-white/15 active:scale-[0.98] transition-all ${collapsed ? "lg:justify-center lg:px-0" : ""}`}
          >
            <Search className="w-4 h-4 shrink-0" strokeWidth={2.5} aria-hidden />
            <span className={`flex-1 text-left truncate ${collapsed ? "lg:hidden" : ""}`}>Search stocks…</span>
            <kbd className={`${collapsed ? "hidden" : "hidden lg:inline"} text-xs font-semibold px-1.5 py-0.5 rounded bg-white/10 text-white/70`}>Ctrl K</kbd>
          </button>
        </div>

        {/* The top edge fades, so items scrolled under the search row fade out instead of being sliced. */}
        <nav aria-label="Main" className="p-4 pb-[calc(1rem_+_var(--sa-bottom))] space-y-6 flex-1 min-h-0 overflow-y-auto overflow-x-hidden [mask-image:linear-gradient(to_bottom,transparent_0,#000_1rem)]">
          {visibleGroups.map((group, gi) => (
            <div key={group.title} className="space-y-2">
              <h2 className={`eyebrow !text-white/50 px-4 mb-2 ${collapsed ? "lg:hidden" : ""}`}>
                {group.title}
              </h2>
              {/* Collapsed rail: a hairline stands in for the group heading. */}
              {collapsed && gi > 0 && <div aria-hidden className="hidden lg:block mx-3 -mt-2 border-t border-white/10" />}
              <div className="space-y-1">
                {group.items.map((item: any) => {
                  const isActive = pathname === item.href;
                  const children = item.children as { name: string; href: string; icon?: any }[] | undefined;
                  // On a child page the parent is tinted too, so the collapsed rail
                  // (which hides submenus) still shows where you are.
                  const inSection = !isActive && !!children?.some((c) => c.href === pathname);
                  const hasChildren = !!(children && children.length > 0);
                  const menuOpen = !!openMenus[item.href];
                  return (
                    <div key={item.href}>
                      <div className="flex items-center gap-1">
                        <Link
                          href={item.href}
                          title={item.name}
                          aria-current={isActive ? "page" : undefined}
                          className={`flex-1 flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all duration-300 ${collapsed ? "lg:justify-center lg:px-0" : ""} ${isActive
                            ? "bg-white/15 text-white ring-1 ring-white/15"
                            : inSection
                              ? "text-white hover:bg-white/10"
                              : "text-white/80 hover:bg-white/10 hover:text-white [&>svg]:text-white/70 hover:[&>svg]:text-white"
                            }`}
                        >
                          <item.icon className="w-5 h-5 shrink-0" strokeWidth={2} />
                          <span className={`font-semibold text-sm ${collapsed ? "lg:hidden" : ""}`}>{item.name}</span>
                        </Link>

                        {/* Submenu open/close toggle */}
                        {hasChildren && (
                          <button
                            type="button"
                            onClick={() => toggleMenu(item.href)}
                            aria-label={menuOpen ? `Collapse ${item.name} submenu` : `Expand ${item.name} submenu`}
                            aria-expanded={menuOpen}
                            title={menuOpen ? "Collapse" : "Expand"}
                            className={`shrink-0 w-8 h-8 flex items-center justify-center rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-all ${collapsed ? "lg:hidden" : ""}`}
                          >
                            <ChevronDown className={`w-4 h-4 transition-transform duration-300 ${menuOpen ? "rotate-180" : ""}`} strokeWidth={2.5} />
                          </button>
                        )}
                      </div>

                      {/* Nested submenu (e.g. PSX → Trade Analytics) */}
                      {hasChildren && menuOpen && (
                        <div className={`mt-1 ml-[26px] pl-3 border-l border-white/10 space-y-1 ${collapsed ? "lg:hidden" : ""}`}>
                          {children!.map((child) => {
                            const childActive = pathname === child.href;
                            return (
                              <Link
                                key={child.href}
                                href={child.href}
                                title={child.name}
                                aria-current={childActive ? "page" : undefined}
                                className={`flex items-center gap-2.5 px-3 min-h-10 rounded-lg text-[13px] font-medium transition-all duration-300 ${childActive
                                  ? "bg-white/15 text-white ring-1 ring-white/15"
                                  : "text-white/80 hover:bg-white/10 hover:text-white [&>svg]:text-white/70 hover:[&>svg]:text-white"
                                  }`}
                              >
                                {child.icon && <child.icon className="w-4 h-4 shrink-0" strokeWidth={2} />}
                                <span>{child.name}</span>
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

      </aside>

      {/* Desktop collapse / expand: a round tab on the sidebar's edge, outside the
          sidebar itself so the collapsed logo can sit centred. */}
      <button
        onClick={toggleCollapsed}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        className={`hidden lg:flex fixed z-[96] top-[calc(1.875rem_+_var(--sa-top))] ${collapsed ? "left-[calc(5rem_-_0.75rem)]" : "left-[calc(16rem_-_0.75rem)]"} w-6 h-6 items-center justify-center rounded-full bg-[#1e1b4b] border border-white/15 shadow-[var(--glass-shadow)] text-white/70 hover:text-white hover:bg-[#2e2a6b] transition-[left,color,background-color] duration-300`}
      >
        {collapsed ? <ChevronsRight className="w-3.5 h-3.5" strokeWidth={2.5} /> : <ChevronsLeft className="w-3.5 h-3.5" strokeWidth={2.5} />}
      </button>
    </>
  );
}
