import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

// The pages for staff say "noindex" themselves. Blocking them here would keep
// search engines from reading that.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: new URL("/sitemap.xml", SITE_URL).href,
  };
}
