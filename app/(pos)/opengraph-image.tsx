import { APP_NAME, APP_TAGLINE } from "@/lib/seo";
import { shareImage } from "@/components/opengraph-image/share-image";

export { contentType, size } from "@/components/opengraph-image/share-image";
export const alt = `${APP_NAME}: ${APP_TAGLINE}`;

export default function Image() {
  return shareImage({ title: "HalalBite", text: APP_TAGLINE });
}
