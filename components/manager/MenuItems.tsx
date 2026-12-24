"use client";

import React, { useCallback, useState } from "react";
import { Image as ImageIcon, Plus } from "lucide-react";
import type { MenuProduct } from "@/lib/manager/api";
import { fromMinor } from "@/lib/orders/totals";
import { MenuItemForm } from "./MenuItemForm";
import {
  buttonClass,
  ConfirmDelete,
  fieldClass,
  openManagerTab,
  primaryClass,
  Section,
  useServerData,
  type SectionProps,
} from "./shared";

/** Everything on the menu: adding, changing, hiding and deleting items. */
export function MenuItems({ api, onExpired }: SectionProps) {
  const load = useCallback(
    () => Promise.all([api.categories(), api.products()]),
    [api],
  );
  const { data, error, isBusy, change, reload, clearError } = useServerData(
    load,
    onExpired,
  );
  const [search, setSearch] = useState<string>("");
  const [categoryId, setCategoryId] = useState<string>("");
  /** The item in the form, or "new". */
  const [edited, setEdited] = useState<MenuProduct | "new" | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [categories, products] = data ?? [[], []];
  const categoryNames = new Map(categories.map((c) => [c.id, c.name]));
  const wanted = search.trim().toLowerCase();
  const shown = products.filter(
    (product) =>
      (!categoryId || product.categoryId === categoryId) &&
      product.name.toLowerCase().includes(wanted),
  );

  const open = (item: MenuProduct | "new") => {
    clearError();
    setMessage(null);
    setEdited(item);
  };
  const changeItem = (work: () => Promise<unknown>) => {
    setMessage(null);
    return change(work);
  };

  return (
    <Section
      title="Menu items"
      hint="Changes reach every terminal within a minute. Orders already started keep their prices."
      error={edited ? null : error}
      isLoading={!data}
      onRetry={data ? undefined : reload}
    >
      {data && categories.length === 0 && (
        <div className="rounded-lg border border-dashed border-line-strong p-6 text-center text-xs text-zinc-400 space-y-3">
          <p>Every item belongs to a category, so add a category first.</p>
          <button
            type="button"
            onClick={() => openManagerTab("categories")}
            className={primaryClass}
          >
            Go to categories
          </button>
        </div>
      )}
      {data && categories.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search menu items"
              aria-label="Search menu items"
              className={`${fieldClass} flex-1 min-w-40`}
            />
            <select
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              aria-label="Show category"
              className={`${fieldClass} max-w-48`}
            >
              <option value="">All categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => open("new")}
              className={`${primaryClass} flex items-center gap-1.5`}
            >
              <Plus size={14} /> Add item
            </button>
          </div>
          {message && (
            <p role="status" className="text-xs text-emerald-400">
              {message}
            </p>
          )}
          {shown.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line-strong p-6 text-center text-xs text-zinc-400">
              {products.length === 0
                ? "The menu is empty. Add the first item."
                : "No menu items match."}
            </p>
          ) : (
            <ul className="rounded-lg bg-raised border border-line-strong divide-y divide-line-strong text-xs">
              {shown.map((product) => (
                <li
                  key={product.id}
                  aria-label={product.name}
                  className="p-3 flex flex-wrap items-center gap-3"
                >
                  <Thumbnail url={product.imageUrl} />
                  <div className="flex-1 min-w-40 space-y-0.5">
                    <p className="font-semibold break-words">{product.name}</p>
                    {product.description && (
                      <p className="text-zinc-400 line-clamp-2 break-words">
                        {product.description}
                      </p>
                    )}
                    <p className="text-zinc-400">
                      {categoryNames.get(product.categoryId)} ·{" "}
                      <span className="font-mono text-ink">
                        ₦{fromMinor(product.priceMinor).toFixed(2)}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={product.isAvailable}
                    aria-label={`${product.name} is available`}
                    disabled={isBusy}
                    onClick={() =>
                      void changeItem(() =>
                        api.updateProduct(product.id, {
                          isAvailable: !product.isAvailable,
                        }),
                      )
                    }
                    className={`px-2.5 py-2 rounded-lg border font-semibold cursor-pointer disabled:opacity-50 ${
                      product.isAvailable
                        ? "border-success-line bg-success-soft text-success-deep"
                        : "border-line-strong bg-control text-zinc-400"
                    }`}
                  >
                    {product.isAvailable ? "Available" : "Unavailable"}
                  </button>
                  <button
                    type="button"
                    onClick={() => open(product)}
                    className={buttonClass}
                  >
                    Edit
                  </button>
                  <ConfirmDelete
                    name={product.name}
                    isBusy={isBusy}
                    onDelete={() =>
                      changeItem(() => api.deleteProduct(product.id))
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {edited && (
        <MenuItemForm
          item={edited === "new" ? null : edited}
          categories={categories}
          firstCategoryId={categoryId || categories[0]?.id}
          isBusy={isBusy}
          error={error}
          uploadPhoto={api.uploadPhoto}
          onCancel={() => {
            clearError();
            setEdited(null);
          }}
          onSave={async (prepare) => {
            const isDone = await change(async () => {
              const values = await prepare();
              if (edited === "new") await api.addProduct(values);
              else await api.updateProduct(edited.id, values);
            });
            if (!isDone) return;
            setEdited(null);
            setMessage("Saved.");
          }}
        />
      )}
    </Section>
  );
}

function Thumbnail({ url }: { url: string | null }) {
  return (
    <div className="relative w-14 h-14 shrink-0 rounded-md overflow-hidden bg-control text-zinc-500 flex items-center justify-center">
      <ImageIcon size={18} className="opacity-50" />
      {url && (
        <div
          data-photo={url}
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url("${url}")` }}
        />
      )}
    </div>
  );
}
