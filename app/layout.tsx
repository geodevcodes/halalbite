import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { CatalogSync } from "@/components/catalog/CatalogSync";
import { KitchenSync } from "@/components/kitchen/KitchenSync";
import { PrintHost } from "@/components/receipts/PrintHost";
import { ConnectionMonitor } from "@/components/sync/ConnectionMonitor";
import { SalesSync } from "@/components/sync/SalesSync";
import { PwaManager } from "@/components/pwa/PwaManager";
// import TanstackProvider from "@/providers/tanstack-providers";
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
  title: "HalalBite POS - Offline Restaurant Management System",
  description:
    "High-speed offline-first Restaurant POS Management System for tablets, touch terminals and desktops.",
  applicationName: "HalalBite POS",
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
              HalalBite works on tablets and desktops. Please open it on a
              larger screen to continue.
            </p>
          </div>
        </section>
      </body>
    </html>
  );
}
