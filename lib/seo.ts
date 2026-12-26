import type { Metadata } from "next";

export const APP_NAME = "HalalBite POS";
export const APP_TITLE = "HalalBite POS | Offline Restaurant Management System";
export const APP_TAGLINE = "The restaurant POS that works without internet.";
export const APP_DESCRIPTION =
  "HalalBite is a restaurant POS for tablets and desktops. Take orders, record payments, print receipts and manage tables, even when the internet is down.";

/** The address that is in use until the site has a domain of its own. */
const VERCEL_ADDRESS = "https://halalbite-pos.vercel.app";

/**
 * The public address of this site, for search engines and shared links. Vercel
 * gives the site's own domain, so a new one is used from the next deployment
 * on. Without one it gives any of its free addresses, not always the right one.
 */
export function siteAddress(env: Record<string, string | undefined>): URL {
  if (env.NEXT_PUBLIC_SITE_URL) return new URL(env.NEXT_PUBLIC_SITE_URL);
  const domain = env.VERCEL_PROJECT_PRODUCTION_URL;
  if (domain && !domain.endsWith(".vercel.app")) return new URL(`https://${domain}`);
  return new URL(domain || env.VERCEL ? VERCEL_ADDRESS : "http://localhost:3000");
}

export const SITE_URL = siteAddress({
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
  VERCEL: process.env.VERCEL,
});

/** For pages that search engines may show, with a large picture and full text. */
export const INDEXED: Metadata["robots"] = {
  index: true,
  follow: true,
  "max-image-preview": "large",
  "max-snippet": -1,
};

/** For a <script type="application/ld+json">, which text must not end early. */
export const jsonLd = (data: object) => ({
  __html: JSON.stringify(data).replace(/</g, "\\u003c"),
});
