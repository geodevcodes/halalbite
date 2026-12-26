import { shareImage } from "@/components/opengraph-image/share-image";
import { loadMenu } from "@/lib/menu/load";
import { loadSharePhoto } from "@/lib/menu/share-photo";

export { contentType, size } from "@/components/opengraph-image/share-image";
export const alt = "The restaurant's menu";

/** Keeps up with a changed name or photo, unlike a picture made only once. */
const keepFor = (seconds: number) => ({
  "Cache-Control": `public, max-age=${seconds}, s-maxage=${seconds}`,
});

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const menu = await loadMenu(slug).catch(() => null);
  if (!menu) {
    return shareImage({ title: "Menu", text: "Served by HalalBite", headers: keepFor(60) });
  }
  return shareImage({
    title: menu.name,
    text: "See our menu and prices",
    photo: await loadSharePhoto(menu),
    headers: keepFor(3600),
  });
}
