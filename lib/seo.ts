import type { Metadata } from "next";

export const APP_NAME = "HalalBite POS";
export const APP_TITLE = "HalalBite POS | Offline Restaurant Management System";
export const APP_TAGLINE = "The restaurant POS that works without internet.";
export const APP_DESCRIPTION =
  "HalalBite is a restaurant POS for tablets and desktops. Take orders, record payments, print receipts and manage tables, even when the internet is down.";

/**
 * The public address of this site, for search engines and shared links. Vercel
 * gives the main domain, so a new one is used from the next deployment on.
 */
export const SITE_URL = new URL(
  process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "http://localhost:3000"),
);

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
