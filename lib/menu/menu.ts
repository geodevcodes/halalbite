/** What GET /menus/:slug answers. Everyone may see all of it. */
export interface CustomerMenu {
  slug: string;
  name: string;
  note: string;
  address: string;
  phone: string;
  currency: string;
  /** Added to the prices at the till; 0 when they include it. */
  addedTaxBps: number;
  categories: MenuSection[];
}

export interface MenuSection {
  id: string;
  name: string;
  items: Dish[];
}

export interface Dish {
  id: string;
  name: string;
  description: string | null;
  priceMinor: number;
  imageUrl: string | null;
  isSoldOut: boolean;
}

/** Customers see ₦4,000 rather than ₦4,000.00. */
export function formatPrice(minor: number, currency: string): string {
  const amount = (minor / 100).toLocaleString("en-US", {
    minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return currency === "NGN" ? `₦${amount}` : `${currency} ${amount}`;
}

const simplify = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Finds dishes that contain every word, also without the accents. */
export function searchMenu(sections: MenuSection[], query: string): MenuSection[] {
  const words = simplify(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return sections;
  return sections
    .map((section) => ({
      ...section,
      items: section.items.filter(({ name, description }) => {
        const text = simplify(`${name} ${description ?? ""} ${section.name}`);
        return words.every((word) => text.includes(word));
      }),
    }))
    .filter(({ items }) => items.length > 0);
}

/**
 * Asks Cloudinary, where menu photos are stored, for one that fits, so phones
 * do not download the full size. Other addresses are used as they are.
 */
export function fitPhoto(url: string, width: number): string {
  return url.replace(
    /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?=v\d|[^/]+$)/,
    `$1c_fill,g_auto,ar_4:3,w_${width},f_auto,q_auto/`,
  );
}

/** "T 5" and "table 5" are Table 5 to a guest; "Garden 1" stays as it is. */
export const tableLabel = (name: string) =>
  name.trim().replace(/^t(able)?[\s.-]*(?=\d+$)/i, "Table ");

export const digitsOf = (phone: string) => phone.replace(/[^\d+]/g, "");
