"use client";

import { useState } from "react";
import { fitPhoto } from "@/lib/menu/menu";

/** Disappears when it cannot be loaded, instead of showing a broken picture. */
export function DishPhoto({
  url,
  width,
  className,
}: {
  url: string;
  /** In CSS pixels. Sharp screens get twice as many. */
  width: number;
  className: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (failedUrl === url) return null;
  return (
    // Cloudinary already sends the right size, so next/image would only add cost.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={fitPhoto(url, width * 2)}
      alt=""
      loading="lazy"
      decoding="async"
      // It may have failed before React was there to hear about it.
      ref={(img) => {
        if (img?.complete && img.naturalWidth === 0) setFailedUrl(url);
      }}
      onError={() => setFailedUrl(url)}
      className={`object-cover ${className}`}
    />
  );
}
