import type { NextConfig } from "next";

// Where the backend runs. Read when the app is built.
const apiOrigin = process.env.API_ORIGIN ?? "http://localhost:8081";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        // Browsers must always see the newest service worker.
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
        ],
      },
    ];
  },
  async rewrites() {
    // Clears a production worker left over from `next start` on this port.
    const isDev = process.env.NODE_ENV === "development";
    return {
      beforeFiles: isDev
        ? [{ source: "/sw.js", destination: "/sw-dev.js" }]
        : [],
      // The browser only ever talks to this site, so the terminal's cookie
      // belongs to it and page scripts cannot read it.
      afterFiles: [
        {
          source: "/api/v1/:path*",
          destination: `${apiOrigin}/api/v1/:path*`,
        },
      ],
      fallback: [],
    };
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
