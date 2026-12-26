import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import { SITE_URL } from "@/lib/seo";
import "./menu.css";

// The rest of the text uses the phone's own font, which costs no data.
const display = Bricolage_Grotesque({
  variable: "--font-menu",
  subsets: ["latin", "latin-ext"],
  weight: ["600", "800"],
});

export const metadata: Metadata = {
  metadataBase: SITE_URL,
  title: "Menu",
  // Phones must not offer to install the POS.
  manifest: null,
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#26150d",
};

/** For customers, so none of the POS is loaded here: no database, no sync. */
export default function MenuLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={display.variable}>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
