import { ImageResponse } from "next/og";
import { MARK_PATH, MARK_DOT, MARK_STROKE } from "./components/BrandMark";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

// Favicon: the SoloTrackr mark (rising line + dot) on the brand gradient.
export default function Icon() {
    return new ImageResponse(
        (
            <div
                style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "linear-gradient(135deg, #1d4ed8 0%, #3730a3 60%, #5b21b6 100%)",
                    borderRadius: 7,
                }}
            >
                <svg width="32" height="32" viewBox="0 0 24 24">
                    <path d={MARK_PATH} fill="none" stroke="#ffffff" strokeWidth={MARK_STROKE} strokeLinecap="round" strokeLinejoin="round" />
                    <circle cx={MARK_DOT.cx} cy={MARK_DOT.cy} r={MARK_DOT.r} fill="#ffffff" />
                </svg>
            </div>
        ),
        { ...size }
    );
}
