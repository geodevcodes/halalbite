/** Enough for a menu tile on a large tablet, and quick to load on a slow line. */
const MAX_SIDE = 1000;
const QUALITY = 0.85;

/** The chosen file is not a picture this browser can open. */
export class NotAPhotoError extends Error {
  constructor() {
    super("The file is not a photo");
    this.name = "NotAPhotoError";
  }
}

/**
 * Makes a photo small enough to upload. Phone photos are often larger than the
 * server accepts, and every terminal keeps a copy of them for offline use.
 */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => {
    throw new NotAPhotoError();
  });
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new NotAPhotoError();
    // JPEG has no transparency; without this, clear areas turn black.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const photo = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", QUALITY),
    );
    if (!photo) throw new NotAPhotoError();
    return photo;
  } finally {
    image.close();
  }
}
