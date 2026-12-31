import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // Pin the workspace root: a package.json/lockfile higher up the drive (e.g. D:\)
  // otherwise makes Turbopack resolve tailwindcss from the wrong folder.
  turbopack: { root: path.join(__dirname) },
  // Lets a production build (e.g. NEXT_DIST_DIR=.next-verify npx next build) run
  // beside a running `next dev` without overwriting its .next cache.
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
