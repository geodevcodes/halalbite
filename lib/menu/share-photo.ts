import type { CustomerMenu } from "./menu";

const TIMEOUT_MS = 4_000;
const MAX_BYTES = 3_000_000;
const PHOTO_STORE = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?=v\d|[^/]+$)/;

/**
 * The first photo on the menu, as a data URL for the picture that is shared.
 * Only the photo store is asked, so that no address typed into the menu can
 * make this server fetch something else. Null when there is none, or it fails.
 */
export async function loadSharePhoto(menu: CustomerMenu): Promise<string | null> {
  const url = menu.categories
    .flatMap(({ items }) => items)
    .find(({ imageUrl }) => imageUrl && PHOTO_STORE.test(imageUrl))?.imageUrl;
  if (!url) return null;
  try {
    const response = await fetch(
      // The picture cannot be drawn from newer formats such as WebP.
      url.replace(PHOTO_STORE, "$1c_fill,g_auto,ar_1:1,w_700,f_jpg,q_auto/"),
      { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "error" },
    );
    if (!response.ok || response.headers.get("content-type") !== "image/jpeg") return null;
    const photo = Buffer.from(await response.arrayBuffer());
    if (photo.length > MAX_BYTES) return null;
    return `data:image/jpeg;base64,${photo.toString("base64")}`;
  } catch {
    return null;
  }
}
