import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { CatalogSync } from "@/components/catalog/CatalogSync";
import { KitchenSync } from "@/components/kitchen/KitchenSync";
import { PrintHost } from "@/components/receipts/PrintHost";
import { ConnectionMonitor } from "@/components/sync/ConnectionMonitor";
import { SalesSync } from "@/components/sync/SalesSync";
import { PwaManager } from "@/components/pwa/PwaManager";
// import TanstackProvider from "@/providers/tanstack-providers";
import { APP_DESCRIPTION, APP_NAME, APP_TITLE, SITE_URL } from "@/lib/seo";
import { ThemeProvider } from "@/providers/theme-provider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: SITE_URL,
  title: { default: APP_TITLE, template: `%s | ${APP_NAME}` },
  description: APP_DESCRIPTION,
  applicationName: APP_NAME,
  keywords: [
    "HalalBite",
    "restaurant POS",
    "offline POS",
    "restaurant POS Nigeria",
    "restaurant management system",
    "POS for tablets",
    "kitchen display",
    "QR code menu",
  ],
  // Only staff use these pages. The start page says otherwise for itself.
  robots: { index: false, follow: true },
  formatDetection: { telephone: false },
  openGraph: {
    type: "website",
    siteName: APP_NAME,
    locale: "en_NG",
    url: "/",
    title: APP_TITLE,
    description: APP_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    creator: "@geodevcodes",
  },
  appleWebApp: {
    capable: true,
    title: "HalalBite",
    statusBarStyle: "black",
  },
  icons: {
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#121212",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col bg-page text-ink selection:bg-orange-500 selection:text-white">
        {/* <TanstackProvider> */}
          {/* Dark unless this device has chosen light; both work offline. */}
          <ThemeProvider
            attribute="class"
            themes={["light", "dark"]}
            defaultTheme="dark"
            enableSystem={false}
          >
            <div className="desktop-app">
              {children}
              <CatalogSync />
              <SalesSync />
              <KitchenSync />
              <ConnectionMonitor />
              <PrintHost />
              <PwaManager />
            </div>
          </ThemeProvider>
        {/* </TanstackProvider> */}
        <section
          className="desktop-only-notice"
          aria-labelledby="desktop-only-title"
        >
          <div className="desktop-only-notice__content">
            <p className="desktop-only-notice__brand">HalalBite</p>
            <h1 id="desktop-only-title">Larger screen required</h1>
            <p>
              HalalBite takes orders on tablets and desktops. Please open it on
              a larger screen to continue.
            </p>
            <p>
              Owner or manager? <Link href="/manager">Open the Manager page</Link>
            </p>
          </div>
        </section>
      </body>
    </html>
  );
}
