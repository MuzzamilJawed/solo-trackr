"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useBackHandler } from "../lib/backStack";

export interface ConfirmOptions {
    title: string;
    message?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    /** Red confirm button — for deletes and other irreversible actions. */
    destructive?: boolean;
    /** The user must type this exact text before Confirm enables (e.g. "RESET"). */
    requireText?: string;
}

type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | undefined>(undefined);

interface Pending extends ConfirmOptions {
    resolve: (ok: boolean) => void;
}

// Styled replacement for window.confirm(), which is jarring (and unstyled) in a
// WebView. `const ok = await confirm({ title: "Delete?", destructive: true })`.
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
    const [pending, setPending] = useState<Pending | null>(null);
    const [typed, setTyped] = useState("");
    const cancelRef = useRef<HTMLButtonElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    const confirm = useCallback<ConfirmFn>((opts) => new Promise<boolean>((resolve) => {
        setTyped("");
        setPending({ ...opts, resolve });
    }), []);

    const close = useCallback((ok: boolean) => {
        setPending((p) => {
            p?.resolve(ok);
            return null;
        });
    }, []);

    // Android Back / Escape cancel.
    useBackHandler(!!pending, () => close(false));
    useEffect(() => {
        if (!pending) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(false); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [pending, close]);

    // Land on the safe choice (Cancel), or on the input when typing is required,
    // and hand focus back to whatever opened the dialog once it closes.
    const returnFocusRef = useRef<HTMLElement | null>(null);
    const dialogRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!pending) return;
        returnFocusRef.current = document.activeElement as HTMLElement | null;
        (pending.requireText ? inputRef.current : cancelRef.current)?.focus();
        return () => { returnFocusRef.current?.focus?.(); };
    }, [pending]);

    // Keep Tab inside the dialog while it is open.
    const trapTab = (e: React.KeyboardEvent) => {
        if (e.key !== "Tab" || !dialogRef.current) return;
        const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>("input, button")).filter(el => !(el as HTMLButtonElement).disabled);
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };

    const canConfirm = !pending?.requireText || typed.trim() === pending.requireText;

    return (
        <ConfirmContext.Provider value={confirm}>
            {children}
            {pending && (
                <div className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center p-0 sm:p-4">
                    <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => close(false)} />
                    <div
                        ref={dialogRef}
                        role="alertdialog"
                        aria-modal="true"
                        onKeyDown={trapTab}
                        aria-labelledby="confirm-title"
                        aria-describedby={pending.message ? "confirm-message" : undefined}
                        className="card-float relative w-full sm:max-w-md rounded-b-none sm:rounded-3xl rounded-t-3xl p-6 pb-[max(1.5rem,var(--sa-bottom))] space-y-4"
                    >
                        <h2 id="confirm-title" className="section-title text-fg">{pending.title}</h2>
                        {pending.message && (
                            <p id="confirm-message" className="text-sm text-fg-2 leading-relaxed">{pending.message}</p>
                        )}
                        {pending.requireText && (
                            <div className="space-y-1.5">
                                <label htmlFor="confirm-input" className="block text-sm font-medium text-fg-2">
                                    Type <span className="font-mono text-fg">{pending.requireText}</span> to confirm
                                </label>
                                <input
                                    id="confirm-input"
                                    ref={inputRef}
                                    value={typed}
                                    onChange={(e) => setTyped(e.target.value)}
                                    onKeyDown={(e) => { if (e.key === "Enter" && canConfirm) close(true); }}
                                    autoComplete="off"
                                    autoCapitalize="characters"
                                    className="field"
                                />
                            </div>
                        )}
                        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                            <button
                                ref={cancelRef}
                                type="button"
                                onClick={() => close(false)}
                                className="btn btn-secondary btn-lg"
                            >
                                {pending.cancelLabel ?? "Cancel"}
                            </button>
                            <button
                                type="button"
                                disabled={!canConfirm}
                                onClick={() => close(true)}
                                className={`btn btn-lg ${pending.destructive ? "btn-danger" : "btn-primary"}`}
                            >
                                {pending.confirmLabel ?? (pending.destructive ? "Delete" : "Confirm")}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </ConfirmContext.Provider>
    );
}

export function useConfirm(): ConfirmFn {
    const ctx = useContext(ConfirmContext);
    if (!ctx) throw new Error("useConfirm must be used within a ConfirmProvider");
    return ctx;
}
