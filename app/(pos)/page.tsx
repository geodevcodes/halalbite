import type { Metadata } from "next";
import { PosLoginScreen } from "@/components/PosLoginScreen";
import { APP_DESCRIPTION, APP_NAME, INDEXED, jsonLd, SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  robots: INDEXED,
};

/** The name that search engines show above the address. */
const website = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: APP_NAME,
  alternateName: "HalalBite",
  description: APP_DESCRIPTION,
  url: SITE_URL.href,
};

export default function Home() {
  return (
    <main className="min-h-screen w-full bg-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(website)} />
      <PosLoginScreen />
    </main>
  );
}
