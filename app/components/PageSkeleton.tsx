// Shared skeleton screens shown as Next.js route `loading.tsx` fallbacks and
// while a page's first data load runs. Each variant mirrors the real screen's
// layout (header, tab row, cards, lists) so nothing jumps when data arrives.
// Pure markup (Tailwind `animate-pulse`) — safe as a server component.

type Variant =
    | "dashboard"  // tab row, market grid, portfolio card, movers list
    | "explorer"   // index card, screener bar, stock cards (PSX)
    | "nasdaq"     // 3 index tiles, search + filter toggle, stock list
    | "list"       // 2x2 top cards + searchable list (crypto, forex, oil)
    | "watchlist"  // list tabs, add bar, stock cards
    | "metals"     // metal tabs, price card, rate table
    | "detail"     // symbol screens: price card, chart, extra panel
    | "terminal"
    | "report"
    | "portfolio"  // tab row, summary card, holdings list
    | "table"      // search + stats + list (admin users)
    | "form"       // settings, profile, expenses
    | "cards";     // legacy alias of "list"

const Box = ({ className = "" }: { className?: string }) => (
    <div className={`animate-pulse rounded-lg bg-zinc-300/60 dark:bg-white/[0.11] ${className}`} />
);

// Placeholder on the blue phone top bar (white tint), grey from lg up.
const HBox = ({ className = "" }: { className?: string }) => (
    <div className={`animate-pulse rounded-lg bg-white/25 lg:bg-zinc-300/60 lg:dark:bg-white/[0.11] ${className}`} />
);

const Card = ({ className = "", children }: { className?: string; children?: React.ReactNode }) => (
    <div className={`card ${className}`}>{children}</div>
);

// Mirrors PageHeader: fixed-height title row (brand on phones) + optional tab row.
const Header = ({ tabs = 0, action = true }: { tabs?: number; action?: boolean }) => (
    <div className="safe-top page-header">
        <div className="page-shell mx-auto pl-16 pr-4 sm:pr-8 lg:pl-8 py-3.5 sm:py-5 flex justify-between items-center gap-4">
            <div className="space-y-2 min-w-0">
                <HBox className="h-6 sm:h-7 w-36 sm:w-56" />
                <HBox className="h-3 w-24" />
            </div>
            <div className="flex items-center gap-2 shrink-0">
                {action && <HBox className="h-11 w-20 rounded-xl" />}
                <HBox className="h-10 w-10 rounded-full" />
            </div>
        </div>
        {tabs > 0 && (
            <div className="page-shell mx-auto px-4 sm:px-8 pb-3">
                <div className="segmented !flex w-full sm:w-auto sm:!inline-flex">
                    {Array.from({ length: tabs }).map((_, i) => <Box key={i} className={`h-11 sm:h-9 flex-1 sm:w-24 ${i === 0 ? "!bg-white dark:!bg-white/15" : "!bg-transparent"}`} />)}
                </div>
            </div>
        )}
    </div>
);

/** Small price tiles: label + change pill, then the value. */
const Tiles = ({ n = 4 }: { n?: number }) => (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
        {Array.from({ length: n }).map((_, i) => (
            <Card key={i} className="p-3 sm:p-5 space-y-2.5">
                <div className="flex justify-between items-center"><Box className="h-3 w-10" /><Box className="h-5 w-14 rounded-full" /></div>
                <Box className="h-6 w-28" />
            </Card>
        ))}
    </div>
);

/** A card holding a title, optional search field and list rows. */
const ListCard = ({ rows = 6, search = true, title = true }: { rows?: number; search?: boolean; title?: boolean }) => (
    <Card className="overflow-hidden">
        {(title || search) && (
            <div className="p-4 sm:p-6 pb-3 space-y-3">
                {title && <div className="space-y-1.5"><Box className="h-5 w-32" /><Box className="h-3 w-24" /></div>}
                {search && <Box className="h-11 w-full rounded-xl" />}
            </div>
        )}
        <div className="divide-y divide-zinc-100 dark:divide-white/5">
            {Array.from({ length: rows }).map((_, r) => (
                <div key={r} className="px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
                    <div className="space-y-1.5"><Box className="h-4 w-16" /><Box className="h-3 w-24" /></div>
                    <div className="space-y-1.5 flex flex-col items-end"><Box className="h-4 w-20" /><Box className="h-3 w-12" /></div>
                </div>
            ))}
        </div>
    </Card>
);

/** Stock card as on the PSX / NASDAQ / watchlist screens. */
const StockCards = ({ n = 6 }: { n?: number }) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5">
        {Array.from({ length: n }).map((_, i) => (
            <Card key={i} className="p-4 space-y-3">
                <div className="flex justify-between items-start">
                    <div className="space-y-1.5"><Box className="h-4 w-14" /><Box className="h-3 w-28" /></div>
                    <Box className="h-5 w-14 rounded-full" />
                </div>
                <div className="flex justify-between items-end"><Box className="h-6 w-20" /><Box className="h-3 w-12" /></div>
                <Box className="h-1.5 w-full rounded-full" />
            </Card>
        ))}
    </div>
);

const Chart = ({ h = "h-[420px] sm:h-[560px]" }: { h?: string }) => (
    <Card className={`p-4 sm:p-6 flex flex-col gap-4 ${h}`}>
        <div className="space-y-1.5"><Box className="h-3 w-24" /><Box className="h-5 w-40" /></div>
        <Box className="h-11 w-48 rounded-xl" />
        <Box className="flex-1 w-full rounded-xl" />
    </Card>
);

/** Big price card: name row, value, a few stats. */
const PriceCard = ({ stats = 3 }: { stats?: number }) => (
    <Card className="p-4 sm:p-6 space-y-4">
        <div className="flex justify-between items-start">
            <div className="flex items-center gap-3"><Box className="h-8 w-8 rounded-full" /><div className="space-y-1.5"><Box className="h-3 w-14" /><Box className="h-4 w-28" /></div></div>
            <Box className="h-6 w-16 rounded-full" />
        </div>
        <Box className="h-8 w-44" />
        <div className="grid grid-cols-2 gap-3 pt-3 border-t border-zinc-100 dark:border-white/5">
            {Array.from({ length: stats }).map((_, i) => <div key={i} className="space-y-1.5"><Box className="h-3 w-14" /><Box className="h-4 w-24" /></div>)}
        </div>
    </Card>
);

function Body({ variant }: { variant: Variant }) {
    switch (variant) {
        case "dashboard":
            return (
                <div className="space-y-4 sm:space-y-5">
                    <Card className="p-0 overflow-hidden">
                        <div className="grid grid-cols-2 lg:grid-cols-7 divide-x divide-y divide-zinc-100 dark:divide-white/5">
                            {Array.from({ length: 7 }).map((_, i) => (
                                <div key={i} className={`p-3 space-y-2 ${i === 6 ? "col-span-2 lg:col-span-1" : ""}`}><Box className="h-3 w-16" /><Box className="h-5 w-24" /><Box className="h-3 w-20" /></div>
                            ))}
                        </div>
                    </Card>
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
                        <Card className="lg:col-span-8 p-4 sm:p-6 space-y-4">
                            <Box className="h-5 w-28" />
                            <Box className="h-8 w-40" />
                            <div className="grid grid-cols-2 gap-3"><Box className="h-20 rounded-xl" /><Box className="h-20 rounded-xl" /></div>
                        </Card>
                        <div className="lg:col-span-4"><ListCard rows={5} search={false} /></div>
                    </div>
                </div>
            );
        case "explorer":
            return (
                <div className="space-y-4 sm:space-y-6">
                    <Card className="p-4 sm:p-5 space-y-3">
                        <div className="flex justify-between items-center"><Box className="h-6 w-32" /><Box className="h-6 w-16 rounded-full" /></div>
                        <div className="grid grid-cols-3 gap-3">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="space-y-1.5"><Box className="h-3 w-14" /><Box className="h-4 w-16" /></div>)}</div>
                        <Box className="h-2 w-full rounded-full" />
                    </Card>
                    <Card className="p-4 sm:p-5 flex gap-2"><Box className="h-11 flex-1 rounded-xl" /><Box className="h-11 w-20 rounded-xl" /></Card>
                    <StockCards n={6} />
                </div>
            );
        case "nasdaq":
            return (
                <div className="space-y-3 sm:space-y-6">
                    <div className="space-y-1.5"><Box className="h-5 w-28" /><Box className="h-3 w-24" /></div>
                    <div className="grid grid-cols-3 gap-2 sm:gap-4">
                        {Array.from({ length: 3 }).map((_, i) => <Card key={i} className="p-3 sm:p-5 space-y-2"><Box className="h-3 w-14" /><Box className="h-5 w-20" /><Box className="h-3 w-12" /></Card>)}
                    </div>
                    <Card className="p-3 sm:p-5 flex gap-2"><Box className="h-11 flex-1 rounded-xl" /><Box className="h-11 w-16 rounded-xl" /></Card>
                    <ListCard rows={6} search={false} title={false} />
                </div>
            );
        case "cards":
        case "list":
            return (
                <div className="space-y-3 sm:space-y-6">
                    <Tiles n={4} />
                    <ListCard rows={7} />
                </div>
            );
        case "watchlist":
            return (
                <div className="space-y-4 sm:space-y-6">
                    <Card className="p-4 space-y-3"><Box className="h-5 w-40" /><div className="flex gap-2"><Box className="h-11 flex-1 rounded-xl" /><Box className="h-11 w-20 rounded-xl" /></div></Card>
                    <StockCards n={4} />
                </div>
            );
        case "metals":
            return (
                <div className="space-y-3 sm:space-y-6">
                    <div className="flex gap-2">
                        <div className="segmented !flex flex-1 sm:flex-none sm:w-96">{Array.from({ length: 3 }).map((_, i) => <Box key={i} className={`h-11 sm:h-9 flex-1 ${i === 0 ? "!bg-white dark:!bg-white/15" : "!bg-transparent"}`} />)}</div>
                        <Box className="h-11 w-11 rounded-xl" /><Box className="h-11 w-11 rounded-xl" />
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 items-start">
                        <Card className="p-4 sm:p-6 space-y-3">
                            <div className="flex justify-between items-center"><Box className="h-4 w-24" /><Box className="h-11 w-28 rounded-xl" /></div>
                            <Box className="h-3 w-24" /><Box className="h-8 w-40" /><Box className="h-3 w-28" />
                            <Box className="h-1.5 w-full rounded-full" />
                        </Card>
                        <ListCard rows={5} search={false} title={false} />
                    </div>
                </div>
            );
        case "detail":
            return (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 items-start">
                    <div className="lg:col-start-3"><PriceCard /></div>
                    <div className="lg:col-span-2 lg:row-span-2 lg:row-start-1"><Chart /></div>
                    <div className="lg:col-start-3"><ListCard rows={4} search={false} /></div>
                </div>
            );
        case "terminal":
            return (
                <div className="space-y-4 sm:space-y-6">
                    <Card className="p-4 flex justify-between items-center"><div className="space-y-1.5"><Box className="h-5 w-20" /><Box className="h-3 w-12" /></div><Box className="h-7 w-32" /></Card>
                    <Chart h="h-[460px] sm:h-[620px]" />
                </div>
            );
        case "report":
            return (
                <div className="space-y-4 sm:space-y-6">
                    <Tiles n={4} />
                    {Array.from({ length: 3 }).map((_, i) => (
                        <Card key={i} className="p-4 sm:p-6 space-y-4">
                            <Box className="h-5 w-40" />
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{Array.from({ length: 4 }).map((_, j) => <Box key={j} className="h-14 rounded-xl" />)}</div>
                        </Card>
                    ))}
                </div>
            );
        case "portfolio":
            return (
                <div className="space-y-4 sm:space-y-6">
                    <Card className="overflow-hidden">
                        <div className="p-4 sm:p-6 space-y-3"><Box className="h-3 w-24" /><Box className="h-8 w-40" /><Box className="h-3 w-52" /><Box className="h-3 w-14" /><Box className="h-6 w-36" /></div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-zinc-100 dark:border-white/5 divide-x divide-zinc-100 dark:divide-white/5">
                            {Array.from({ length: 4 }).map((_, i) => <div key={i} className="px-4 py-3 space-y-1.5"><Box className="h-3 w-16" /><Box className="h-5 w-24" /></div>)}
                        </div>
                    </Card>
                    <ListCard rows={5} search={false} />
                </div>
            );
        case "table":
            return (
                <div className="space-y-4 sm:space-y-6">
                    <div className="flex gap-2"><Box className="h-11 flex-1 rounded-xl" /><Box className="h-11 w-32 rounded-xl" /></div>
                    <ListCard rows={3} search={false} title={false} />
                    <ListCard rows={4} search={false} />
                </div>
            );
        case "form":
            return (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
                    {Array.from({ length: 2 }).map((_, i) => (
                        <Card key={i} className={`p-4 sm:p-6 space-y-4 ${i === 0 ? "lg:col-span-2" : ""}`}>
                            <div className="flex items-center gap-3"><Box className="h-10 w-10 rounded-xl" /><div className="space-y-1.5"><Box className="h-4 w-28" /><Box className="h-3 w-36" /></div></div>
                            {Array.from({ length: 3 }).map((_, j) => <div key={j} className="space-y-2"><Box className="h-3 w-20" /><Box className="h-11 rounded-xl" /></div>)}
                        </Card>
                    ))}
                </div>
            );
    }
}

// Pages with a tab row under the title, and pages without a right-hand action.
const TABS: Partial<Record<Variant, number>> = { dashboard: 4, portfolio: 4, form: 0, watchlist: 2 };
const NO_ACTION: Variant[] = ["watchlist", "table", "form"];

export default function PageSkeleton({ variant = "list", tabs }: { variant?: Variant; tabs?: number }) {
    return (
        <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))]" aria-busy="true" aria-label="Loading">
            <Header tabs={tabs ?? TABS[variant] ?? 0} action={!NO_ACTION.includes(variant)} />
            <div className="page-shell mx-auto p-4 sm:p-8">
                <Body variant={variant} />
            </div>
        </div>
    );
}
