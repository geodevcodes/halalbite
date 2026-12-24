"use client";

import React, { useEffect, useRef, useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import type { MenuCategory, MenuProduct, ProductInput } from "@/lib/manager/api";
import { shrinkPhoto } from "@/lib/manager/photo";
import { fromMinor, toMinor } from "@/lib/orders/totals";
import { buttonClass, fieldClass, primaryClass } from "./shared";

const MAX_PRICE = 20_000_000;

/** Adds a menu item, or changes one. */
export function MenuItemForm({
  item,
  categories,
  firstCategoryId,
  isBusy,
  error,
  uploadPhoto,
  onSave,
  onCancel,
}: {
  item: MenuProduct | null;
  categories: MenuCategory[];
  firstCategoryId: string;
  isBusy: boolean;
  error: string | null;
  uploadPhoto: (photo: Blob) => Promise<{ url: string }>;
  /** Runs the function it is given, which stores a new photo first. */
  onSave: (prepare: () => Promise<ProductInput>) => void;
  onCancel: () => void;
}) {
  const [imageUrl, setImageUrl] = useState<string | null>(item?.imageUrl ?? null);
  /** Chosen, but not uploaded yet. */
  const [photo, setPhoto] = useState<{ blob: Blob; preview: string } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const shownPhoto = photo?.preview ?? imageUrl;

  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.preview);
    },
    [photo],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isBusy) onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isBusy, onCancel]);

  const handleChoose = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // the same file can be chosen again
    if (!file) return;
    setPhotoError(null);
    try {
      const blob = await shrinkPhoto(file);
      setPhoto({ blob, preview: URL.createObjectURL(blob) });
    } catch {
      setPhotoError("This file cannot be opened as a photo. Try a JPG or PNG.");
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const text = (name: string) => String(values.get(name)).trim();
    onSave(async () => {
      let url = imageUrl;
      if (photo) {
        url = (await uploadPhoto(photo.blob)).url;
        // Trying again after a later problem does not upload it twice.
        setImageUrl(url);
        setPhoto(null);
      }
      return {
        name: text("name"),
        description: text("description") || null,
        priceMinor: toMinor(Number(text("price"))),
        categoryId: text("categoryId"),
        isAvailable: values.has("isAvailable"),
        imageUrl: url,
      };
    });
  };

  const label = "block space-y-1 text-[11px] text-zinc-400";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="menu-item-title"
        className="w-full max-w-md max-h-full overflow-y-auto rounded-xl bg-raised border border-zinc-800 p-5 space-y-4 shadow-2xl"
      >
        <h3 id="menu-item-title" className="text-sm font-bold">
          {item ? "Edit menu item" : "New menu item"}
        </h3>

        <div className="flex items-center gap-4">
          <div className="relative w-24 h-24 shrink-0 rounded-lg overflow-hidden bg-control text-zinc-500 flex items-center justify-center">
            <ImageIcon size={24} className="opacity-50" />
            {shownPhoto && (
              <div
                role="img"
                aria-label="Photo of the item"
                className="absolute inset-0 bg-cover bg-center"
                style={{ backgroundImage: `url("${shownPhoto}")` }}
              />
            )}
          </div>
          <div className="space-y-2">
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              aria-label="Photo"
              onChange={handleChoose}
              className="hidden"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => fileInput.current?.click()}
                className={buttonClass}
              >
                {shownPhoto ? "Change photo" : "Choose photo"}
              </button>
              {shownPhoto && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setPhoto(null);
                    setImageUrl(null);
                  }}
                  className={buttonClass}
                >
                  Remove photo
                </button>
              )}
            </div>
            <p className="text-[11px] text-zinc-400">
              Optional. Large photos are made smaller for you.
            </p>
          </div>
        </div>
        {photoError && (
          <p role="alert" className="text-xs text-red-400">
            {photoError}
          </p>
        )}

        <label className={label}>
          <span>Name</span>
          <input
            name="name"
            required
            pattern=".*\S.*"
            title="Type a name"
            maxLength={120}
            defaultValue={item?.name}
            autoFocus
            className={`${fieldClass} w-full`}
          />
        </label>
        <label className={label}>
          <span>Description (optional)</span>
          <textarea
            name="description"
            rows={2}
            maxLength={300}
            defaultValue={item?.description ?? ""}
            className={`${fieldClass} w-full h-auto py-2`}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>
            <span>Price (₦)</span>
            <input
              name="price"
              type="number"
              inputMode="decimal"
              required
              min={0}
              max={MAX_PRICE}
              step={0.01}
              defaultValue={item ? fromMinor(item.priceMinor) : undefined}
              className={`${fieldClass} w-full`}
            />
          </label>
          <label className={label}>
            <span>Category</span>
            <select
              name="categoryId"
              defaultValue={item?.categoryId ?? firstCategoryId}
              className={`${fieldClass} w-full`}
            >
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="flex items-center gap-2 text-xs cursor-pointer">
          <input
            name="isAvailable"
            type="checkbox"
            defaultChecked={item?.isAvailable ?? true}
            className="w-4 h-4 accent-orange-600"
          />
          Available to order
        </label>

        {error && (
          <p role="alert" className="text-xs text-red-400">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className={buttonClass}
          >
            Cancel
          </button>
          <button type="submit" disabled={isBusy} className={primaryClass}>
            {isBusy ? "Saving..." : "Save item"}
          </button>
        </div>
      </form>
    </div>
  );
}
