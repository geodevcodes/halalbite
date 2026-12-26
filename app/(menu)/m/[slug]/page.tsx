import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MenuLoading } from "@/components/menu/MenuLoading";
import { MenuNotice } from "@/components/menu/MenuNotice";
import { MenuPage } from "@/components/menu/MenuPage";
import { loadMenu, loadTableName, MenuUnavailableError } from "@/lib/menu/load";
import { menuStructuredData } from "@/lib/menu/structured-data";
import { INDEXED, jsonLd, SITE_URL } from "@/lib/seo";

type Props = PageProps<"/m/[slug]">;

/** Also what a chat shows when someone shares the link. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const menu = await loadMenu(slug).catch(() => null);
  if (!menu) return { title: "Menu", robots: { index: false } };
  const title = `${menu.name} - Menu`;
  const description = menu.note || `See the menu and prices of ${menu.name}.`;
  // The codes on tables add the table, but they all open the same menu.
  const url = `/m/${menu.slug}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: INDEXED,
    openGraph: {
      type: "website",
      siteName: menu.name,
      locale: "en_NG",
      url,
      title,
      description,
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default function Page(props: Props) {
  return (
    <Suspense fallback={<MenuLoading />}>
      <Menu {...props} />
    </Suspense>
  );
}

async function Menu({ params, searchParams }: Props) {
  const { slug } = await params;
  const { t } = await searchParams;
  const [menu, tableName] = await Promise.all([
    loadMenu(slug).catch((error) => {
      if (error instanceof MenuUnavailableError) return "UNAVAILABLE" as const;
      throw error;
    }),
    typeof t === "string" ? loadTableName(slug, t) : null,
  ]);
  if (!menu) notFound();
  if (menu === "UNAVAILABLE") {
    return (
      <MenuNotice title="The menu did not load" canRetry>
        Please check your connection and try again.
      </MenuNotice>
    );
  }
  const structured = menuStructuredData(menu, new URL(`/m/${menu.slug}`, SITE_URL).href);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structured)} />
      <MenuPage menu={menu} tableName={tableName} />
    </>
  );
}
