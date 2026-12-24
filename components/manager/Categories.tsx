"use client";

import React, { useCallback, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import type { MenuCategory } from "@/lib/manager/api";
import {
  buttonClass,
  ConfirmDelete,
  fieldClass,
  primaryClass,
  Section,
  useServerData,
  type SectionProps,
} from "./shared";

const iconButtonClass =
  "w-9 h-9 rounded-lg bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center cursor-pointer disabled:opacity-30 disabled:cursor-default";

/** The sections of the menu, in the order the cashier sees them. */
export function Categories({ api, onExpired }: SectionProps) {
  const load = useCallback(
    () => Promise.all([api.categories(), api.products()]),
    [api],
  );
  const { data, error, isBusy, change, reload } = useServerData(load, onExpired);
  const [newName, setNewName] = useState<string>("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [categories, products] = data ?? [[], []];

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    const last = Math.max(-1, ...categories.map((c) => c.sortOrder));
    const isDone = await change(() =>
      api.addCategory({ name: newName.trim(), sortOrder: last + 1 }),
    );
    if (isDone) setNewName("");
  };

  const move = (index: number, step: -1 | 1) => {
    const order = [...categories];
    [order[index], order[index + step]] = [order[index + step], order[index]];
    return change(async () => {
      for (const [sortOrder, category] of order.entries()) {
        if (category.sortOrder !== sortOrder) {
          await api.updateCategory(category.id, { sortOrder });
        }
      }
    });
  };

  return (
    <Section
      title="Categories"
      hint="The sections of the menu, in the order they appear on the terminals. A category can be deleted once it has no items."
      error={error}
      isLoading={!data}
      onRetry={data ? undefined : reload}
    >
      {data && (
        <>
          <form onSubmit={handleAdd} className="flex gap-2">
            <input
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="New category, such as Grill"
              aria-label="New category"
              required
              pattern=".*\S.*"
              title="Type a name"
              maxLength={60}
              className={`${fieldClass} flex-1 min-w-0`}
            />
            <button type="submit" disabled={isBusy} className={primaryClass}>
              Add category
            </button>
          </form>
          {categories.length === 0 && (
            <p className="rounded-lg border border-dashed border-line-strong p-6 text-center text-xs text-zinc-400">
              There are no categories yet. Add the first one above.
            </p>
          )}
          {categories.length > 0 && (
            <ul className="rounded-lg bg-raised border border-line-strong divide-y divide-line-strong text-xs">
              {categories.map((category, index) => {
                const itemCount = products.filter(
                  (p) => p.categoryId === category.id,
                ).length;
                return (
                  <li key={category.id} className="p-3" aria-label={category.name}>
                    {editingId === category.id ? (
                      <RenameForm
                        category={category}
                        isBusy={isBusy}
                        onCancel={() => setEditingId(null)}
                        onSave={async (name) => {
                          const isDone = await change(() =>
                            api.updateCategory(category.id, { name }),
                          );
                          if (isDone) setEditingId(null);
                        }}
                      />
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex-1 min-w-32">
                          <p className="font-semibold break-words">
                            {category.name}
                          </p>
                          <p className="text-zinc-400">
                            {itemCount === 1 ? "1 item" : `${itemCount} items`}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isBusy || index === 0}
                          onClick={() => void move(index, -1)}
                          aria-label={`Move ${category.name} up`}
                          className={iconButtonClass}
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || index === categories.length - 1}
                          onClick={() => void move(index, 1)}
                          aria-label={`Move ${category.name} down`}
                          className={iconButtonClass}
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(category.id)}
                          className={buttonClass}
                        >
                          Rename
                        </button>
                        <ConfirmDelete
                          name={category.name}
                          isBusy={isBusy}
                          blockedReason={
                            itemCount > 0
                              ? "Move or delete its items first"
                              : undefined
                          }
                          onDelete={() =>
                            change(() => api.deleteCategory(category.id))
                          }
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </Section>
  );
}

function RenameForm({
  category,
  isBusy,
  onSave,
  onCancel,
}: {
  category: MenuCategory;
  isBusy: boolean;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState<string>(category.name);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSave(name.trim());
      }}
      className="flex flex-wrap gap-2"
    >
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-label="Category name"
        required
        pattern=".*\S.*"
        title="Type a name"
        maxLength={60}
        autoFocus
        className={`${fieldClass} flex-1 min-w-32`}
      />
      <button type="submit" disabled={isBusy} className={primaryClass}>
        Save
      </button>
      <button type="button" onClick={onCancel} className={buttonClass}>
        Cancel
      </button>
    </form>
  );
}
