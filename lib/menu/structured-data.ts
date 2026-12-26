import type { CustomerMenu } from "./menu";

/** Tells search engines about the restaurant and its dishes, as schema.org. */
export const menuStructuredData = (menu: CustomerMenu, url: string) => ({
  "@context": "https://schema.org",
  "@type": "Restaurant",
  name: menu.name,
  url,
  ...(menu.address && { address: menu.address }),
  ...(menu.phone && { telephone: menu.phone }),
  hasMenu: {
    "@type": "Menu",
    url,
    hasMenuSection: menu.categories.map((section) => ({
      "@type": "MenuSection",
      name: section.name,
      hasMenuItem: section.items.map((item) => ({
        "@type": "MenuItem",
        name: item.name,
        ...(item.description && { description: item.description }),
        ...(item.imageUrl && { image: item.imageUrl }),
        offers: {
          "@type": "Offer",
          price: (item.priceMinor / 100).toFixed(2),
          priceCurrency: menu.currency,
          availability: `https://schema.org/${item.isSoldOut ? "SoldOut" : "InStock"}`,
        },
      })),
    })),
  },
});
