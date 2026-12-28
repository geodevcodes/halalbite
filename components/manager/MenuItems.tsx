"use client";

import React, { useCallback, useState } from "react";
import { Image as ImageIcon, Plus } from "lucide-react";
import type { MenuProduct } from "@/lib/manager/api";
import { formatMoney } from "@/lib/receipts/receipt";
import { MenuItemForm } from "./MenuItemForm";
import {
  ConfirmDelete,
  EditButton,
  EmptyNote,
  fieldClass,
  listClass,
  openManagerTab,
  primaryClass,
  Section,
  type SectionProps,
  useServerData,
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
        <EmptyNote>
          <p>Every item belongs to a category, so add a category first.</p>
          <button
            type="button"
            onClick={() => openManagerTab("categories")}
            className={primaryClass}
          >
            Go to categories
          </button>
        </EmptyNote>
      )}
      {data && categories.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search menu items"
              aria-label="Search menu items"
              className={`${fieldClass} flex-1 min-w-full sm:min-w-40`}
            />
            <select
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              aria-label="Show category"
              className={`${fieldClass} max-sm:flex-1 min-w-0 sm:max-w-48`}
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
              className={primaryClass}
            >
              <Plus size={18} aria-hidden /> Add item
            </button>
          </div>
          {message && (
            <p role="status" className="text-sm text-emerald-400">
              {message}
            </p>
          )}
          {shown.length === 0 ? (
            <EmptyNote>
              {products.length === 0
                ? "The menu is empty. Add the first item."
                : "No menu items match."}
            </EmptyNote>
          ) : (
            <ul className={listClass}>
              {shown.map((product) => (
                <li
                  key={product.id}
                  aria-label={product.name}
                  className="px-4 py-3 flex flex-wrap items-center gap-x-1 gap-y-2"
                >
                  <Thumbnail url={product.imageUrl} />
                  <div className="flex-1 min-w-40 px-3 space-y-0.5">
                    <p className="font-semibold break-words">{product.name}</p>
                    {product.description && (
                      <p className="text-zinc-400 line-clamp-2 break-words">
                        {product.description}
                      </p>
                    )}
                    <p className="text-zinc-400">
                      {categoryNames.get(product.categoryId)} ·{" "}
                      <span className="font-semibold text-ink tabular-nums">
                        {formatMoney(product.priceMinor, "NGN")}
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
                    className={`h-9 px-3 max-sm:ml-17 max-sm:mr-auto sm:mr-1 rounded-full border text-[13px] font-semibold cursor-pointer disabled:opacity-50 transition-colors ${
                      product.isAvailable
                        ? "border-success-line bg-success-soft text-success-deep"
                        : "border-line-strong bg-control text-zinc-400"
                    }`}
                  >
                    {product.isAvailable ? "Available" : "Unavailable"}
                  </button>
                  <EditButton label="Edit" onClick={() => open(product)} />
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
    <div className="relative w-14 h-14 shrink-0 rounded-lg overflow-hidden bg-control text-zinc-500 flex items-center justify-center">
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
