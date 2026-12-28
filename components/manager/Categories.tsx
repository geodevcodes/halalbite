"use client";

import React, { useCallback, useState } from "react";
import {
  ConfirmDelete,
  EditButton,
  EmptyNote,
  fieldClass,
  listClass,
  MoveButtons,
  primaryClass,
  RenameForm,
  saveMove,
  Section,
  type SectionProps,
  useServerData,
} from "./shared";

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

  const move = (index: number, step: -1 | 1) =>
    change(() =>
      saveMove(categories, index, step, ({ id }, sortOrder) =>
        api.updateCategory(id, { sortOrder }),
      ),
    );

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
          <form onSubmit={handleAdd} className="flex gap-2 max-w-xl">
            <input
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="Such as Grill"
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
            <EmptyNote>
              There are no categories yet. Add the first one above.
            </EmptyNote>
          )}
          {categories.length > 0 && (
            <ul className={listClass}>
              {categories.map((category, index) => {
                const itemCount = products.filter(
                  (p) => p.categoryId === category.id,
                ).length;
                return (
                  <li key={category.id} className="px-4 py-3" aria-label={category.name}>
                    {editingId === category.id ? (
                      <RenameForm
                        label="Category name"
                        currentName={category.name}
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
                      <div className="flex flex-wrap items-center gap-x-0.5 sm:gap-x-1 gap-y-2">
                        <div className="flex-1 min-w-28">
                          <p className="font-semibold break-words">
                            {category.name}
                          </p>
                          <p className="text-zinc-400">
                            {itemCount === 1 ? "1 item" : `${itemCount} items`}
                          </p>
                        </div>
                        <MoveButtons
                          name={category.name}
                          isBusy={isBusy}
                          isFirst={index === 0}
                          isLast={index === categories.length - 1}
                          onMove={(step) => void move(index, step)}
                        />
                        <EditButton label="Rename" onClick={() => setEditingId(category.id)} />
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
