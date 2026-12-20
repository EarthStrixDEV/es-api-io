import type { NextConfig } from "next";

// Static export: the whole site is plain files served by Workers Static Assets
// (spec: "Next.js + TailwindCSS แบบ static export"). Static export does not
// support cacheComponents / partialPrefetching, so those scaffold defaults are off.
const nextConfig: NextConfig = {
  output: "export",
  // /docs/ → /docs/index.html, which Workers Static Assets serves without extra routing.
  trailingSlash: true,
  // Pages live under two root layouts (app/(root) for "/", app/[lang] for the
  // languages), so the 404 page brings its own document: app/global-not-found.tsx.
  experimental: {
    globalNotFound: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
