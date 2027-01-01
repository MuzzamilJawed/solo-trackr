// Generates every bitmap/static app icon from one definition of the logo (a rising
// price line ending in a dot, on the brand gradient). Geometry must match
// app/components/BrandMark.tsx.  Run:  node scripts/gen-icons.cjs
//
// Writes: public/icon.svg, public/apple-touch-icon.png, public/icons/*.png,
//         android mipmap-*/ic_launcher{,_round,_foreground,_background}.png
const sharp = require("sharp");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const PATH_D = "M5 16.5 L9.5 12 L13 15 L18.5 9.5";
const DOT = { cx: 18.5, cy: 9.5, r: 2.3 };
const STROKE = 2.4;

const defs = `<defs>
  <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#1d4ed8"/><stop offset="0.6" stop-color="#3730a3"/><stop offset="1" stop-color="#5b21b6"/>
  </linearGradient>
  <radialGradient id="h" cx="0" cy="0" r="1.2">
    <stop offset="0" stop-color="#3b82f6" stop-opacity="0.85"/><stop offset="0.6" stop-color="#3b82f6" stop-opacity="0"/>
  </radialGradient>
</defs>`;
const glyph = (scale = 1) => {
    // scale < 1 shrinks the glyph about the centre (for maskable safe zones)
    const t = scale === 1 ? "" : ` transform="translate(${12 - 12 * scale} ${12 - 12 * scale}) scale(${scale})"`;
    return `<g${t}><path d="${PATH_D}" fill="none" stroke="#fff" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${DOT.cx}" cy="${DOT.cy}" r="${DOT.r}" fill="#fff"/></g>`;
};
const bg = (shape) => {
    const fill = (f) => shape === "circle" ? `<circle cx="12" cy="12" r="12" fill="${f}"/>`
        : shape === "rounded" ? `<rect width="24" height="24" rx="5.5" fill="${f}"/>`
        : `<rect width="24" height="24" fill="${f}"/>`;
    return fill("url(#g)") + fill("url(#h)");
};
const svg = (body, size = 512) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">${defs}${body}</svg>`;

const png = (body, size, out) =>
    sharp(Buffer.from(svg(body, size)), { density: 72 * Math.max(1, size / 24) })
        .resize(size, size).png().toFile(path.join(ROOT, out));

(async () => {
    // Full-bleed square, usable as "any" and "maskable" (glyph sits inside the 80% safe zone).
    fs.writeFileSync(path.join(ROOT, "public/icon.svg"),
        `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 24 24" role="img" aria-label="SoloTrackr">${defs}${bg("square")}${glyph(0.92)}</svg>\n`);
    await png(bg("square") + glyph(0.92), 180, "public/apple-touch-icon.png");
    await png(bg("rounded") + glyph(), 192, "public/icons/icon-192.png");
    await png(bg("rounded") + glyph(), 512, "public/icons/icon-512.png");
    await png(bg("square") + glyph(0.8), 512, "public/icons/icon-512-maskable.png");

    // Android. Adaptive icon XML insets both layers by 16.7%, so each layer fills the
    // visible mask: background = full gradient, foreground = glyph at tile proportions.
    const dens = { ldpi: 0.75, mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
    for (const [d, k] of Object.entries(dens)) {
        const dir = `android/app/src/main/res/mipmap-${d}`;
        await png(bg("rounded") + glyph(), Math.round(48 * k), `${dir}/ic_launcher.png`);
        await png(bg("circle") + glyph(), Math.round(48 * k), `${dir}/ic_launcher_round.png`);
        await png(glyph(), Math.round(108 * k), `${dir}/ic_launcher_foreground.png`);
        await png(bg("square"), Math.round(108 * k), `${dir}/ic_launcher_background.png`);
    }
    console.log("icons written");
})().catch((e) => { console.error(e); process.exit(1); });
