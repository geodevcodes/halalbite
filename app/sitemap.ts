import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

// Restaurants share their menus themselves, so menus are not listed for
// everyone here. Search engines find them through the links.
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: SITE_URL.href, changeFrequency: "monthly", priority: 1 }];
}
