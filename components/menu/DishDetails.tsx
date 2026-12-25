"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { Dish } from "@/lib/menu/menu";
import { DishPhoto } from "./DishPhoto";

/** The browser's own dialog, so Escape and Android's Back button close it. */
export function DishDetails({
  dish,
  price,
  onClose,
}: {
  dish: Dish | null;
  price: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Stays while the sheet slides away.
  const [shown, setShown] = useState<{ dish: Dish; price: string } | null>(null);
  if (dish && dish !== shown?.dish) setShown({ dish, price });

  useEffect(() => {
    if (dish) dialog.current?.showModal();
    else dialog.current?.close();
  }, [dish]);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(event) => {
        // Only the area around the sheet is the dialog itself.
        if (event.target === event.currentTarget) onClose();
      }}
      aria-labelledby="dish-name"
      className="dish m-0 mt-auto max-h-[88dvh] w-full max-w-none overflow-y-auto rounded-t-3xl bg-surface text-ink sm:m-auto sm:max-w-md sm:rounded-3xl"
    >
      {shown && (
        <div>
          {shown.dish.imageUrl && (
            <DishPhoto
              url={shown.dish.imageUrl}
              width={448}
              className="aspect-4/3 w-full bg-sunken"
            />
          )}
          <div className="space-y-3 p-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
            <div className="flex items-start gap-3">
              <h2
                id="dish-name"
                className="flex-1 font-display text-2xl font-extrabold leading-tight break-words min-w-0"
              >
                {shown.dish.name}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="-mr-2 -mt-1.5 grid size-11 shrink-0 place-items-center rounded-full bg-sunken cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
            <p className="flex items-center gap-3 text-xl font-bold tabular-nums text-accent">
              {shown.price}
              {shown.dish.isSoldOut && (
                <span className="rounded-full bg-sunken px-3 py-1 text-sm font-semibold text-ink">
                  Sold out for now
                </span>
              )}
            </p>
            {shown.dish.description && (
              <p className="whitespace-pre-line leading-relaxed text-muted break-words">
                {shown.dish.description}
              </p>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
