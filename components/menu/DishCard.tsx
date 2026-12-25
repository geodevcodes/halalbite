import type { Dish } from "@/lib/menu/menu";
import { DishPhoto } from "./DishPhoto";

export function DishCard({
  dish,
  price,
  onOpen,
}: {
  dish: Dish;
  price: string;
  onOpen: () => void;
}) {
  const { name, description, imageUrl, isSoldOut } = dish;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex h-full w-full items-stretch overflow-hidden rounded-2xl border border-line bg-surface text-left cursor-pointer active:bg-sunken"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1 p-4">
          <span className={`font-semibold leading-snug break-words ${isSoldOut ? "text-muted" : ""}`}>
            {name}
          </span>
          {description && (
            <span className="line-clamp-2 text-sm text-muted break-words">{description}</span>
          )}
          <span className="mt-auto flex flex-wrap items-center gap-x-3 pt-1.5">
            <span
              className={`font-bold tabular-nums ${isSoldOut ? "text-muted line-through" : "text-accent"}`}
            >
              {price}
            </span>
            {isSoldOut && (
              <span className="rounded-full bg-sunken px-2.5 py-0.5 text-xs font-semibold">
                Sold out
              </span>
            )}
          </span>
        </span>
        {imageUrl && (
          <DishPhoto
            url={imageUrl}
            width={128}
            className={`w-32 min-h-28 shrink-0 bg-sunken ${isSoldOut ? "grayscale opacity-60" : ""}`}
          />
        )}
      </button>
    </li>
  );
}
