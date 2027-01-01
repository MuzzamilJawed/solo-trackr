"use client";

// Last-resort screen when the root layout itself fails. Keeps the app's look
// and reloads on its own when the connection returns.
import { useEffect } from "react";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
    useEffect(() => {
        const back = () => location.reload();
        window.addEventListener("online", back);
        return () => window.removeEventListener("online", back);
    }, []);
    return (
        <html lang="en">
            <body style={{ margin: 0, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#050505", color: "#e4e4e7", fontFamily: "system-ui, sans-serif", textAlign: "center", padding: 24 }}>
                <div>
                    <h1 style={{ fontSize: 20, margin: "0 0 6px" }}>SoloTrackr</h1>
                    <p style={{ color: "#a1a1aa", margin: 0 }}>Couldn&apos;t load — usually a slow or dropped connection.</p>
                    <button type="button" onClick={() => reset()} style={{ marginTop: 18, minHeight: 48, padding: "0 28px", border: 0, borderRadius: 14, background: "#4f46e5", color: "#fff", fontWeight: 700 }}>Try again</button>
                </div>
            </body>
        </html>
    );
}
