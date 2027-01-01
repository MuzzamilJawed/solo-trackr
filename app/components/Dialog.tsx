"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Modal dialog: a bottom sheet on phones, a centred card from `sm` up.
 * Escape and the backdrop close it, page scroll is locked, focus moves in on
 * open, Tab stays inside, and focus returns to the opener on close.
 * Label it with `labelledBy` (the id of the heading inside `children`).
 */
export default function Dialog({
    open,
    onClose,
    labelledBy,
    children,
    className = "sm:max-w-2xl",
}: {
    open: boolean;
    onClose: () => void;
    labelledBy: string;
    children: React.ReactNode;
    /** Width of the panel from `sm` up. */
    className?: string;
}) {
    const panelRef = useRef<HTMLDivElement>(null);
    const [mounted, setMounted] = useState(false);
    useEffect(() => setMounted(true), []);
    // Parents often pass a new onClose each render; read it through a ref so the
    // effect below runs only on open/close (not on every keystroke in the form).
    const closeRef = useRef(onClose);
    closeRef.current = onClose;

    useEffect(() => {
        if (!open) return;
        const opener = document.activeElement as HTMLElement | null;
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        // From tablet up, focus the first field. On phones focus the sheet itself:
        // focusing a field would pop the keyboard up over the sheet straight away.
        const t = window.setTimeout(() => {
            const panel = panelRef.current;
            if (!panel) return;
            if (!window.matchMedia("(min-width: 640px)").matches) { panel.focus({ preventScroll: true }); return; }
            const first = panel.querySelector<HTMLElement>("input, select, textarea, [autofocus]")
                ?? panel.querySelector<HTMLElement>("button, [href], [tabindex]:not([tabindex='-1'])");
            (first ?? panel).focus({ preventScroll: true });
        }, 30);

        const onKey = (e: KeyboardEvent) => {
            // A control inside (e.g. an open dropdown) can claim Escape with preventDefault.
            if (e.key === "Escape") { if (!e.defaultPrevented) closeRef.current(); return; }
            if (e.key !== "Tab" || !panelRef.current) return;
            const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(
                "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])",
            )).filter(el => el.offsetParent !== null);
            if (items.length === 0) return;
            const first = items[0], last = items[items.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        };
        document.addEventListener("keydown", onKey);

        return () => {
            window.clearTimeout(t);
            document.removeEventListener("keydown", onKey);
            document.body.style.overflow = prevOverflow;
            opener?.focus?.({ preventScroll: true });
        };
    }, [open]);

    if (!open || !mounted) return null;

    return createPortal(
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center sm:p-6" role="presentation">
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm animate-in fade-in" onClick={() => closeRef.current()} aria-hidden />
            <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={labelledBy}
                tabIndex={-1}
                className={`relative w-full ${className} card-float !rounded-b-none sm:!rounded-2xl max-h-[92dvh] sm:max-h-[88dvh] overflow-y-auto overscroll-contain outline-none pb-[var(--sa-bottom)] sm:pb-0 animate-in slide-in-from-bottom-4 sm:slide-in-from-bottom-0 sm:zoom-in-95 fade-in`}
            >
                {/* Grab handle: a visual cue that this is a sheet on phones. */}
                <div className="sm:hidden flex justify-center pt-2.5" aria-hidden>
                    <span className="h-1 w-10 rounded-full bg-zinc-300 dark:bg-white/20" />
                </div>
                {children}
            </div>
        </div>,
        document.body,
    );
}
