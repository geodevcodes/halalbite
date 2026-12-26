"use client";

import React, { useState } from "react";
import { MAX_NEW_TABLES, nextTableNames } from "@/lib/manager/table-names";
import {
  buttonClass,
  ConfirmDelete,
  fieldClass,
  MoveButtons,
  primaryClass,
  RenameForm,
  saveMove,
  Section,
  useServerData,
  type SectionProps,
} from "./shared";
import { TableConflicts } from "./TableConflicts";

const MAX_NAME_LENGTH = 20;

/** The restaurant's tables, and those that were given out twice. */
export function Tables(props: SectionProps) {
  return (
    <div className="space-y-8">
      <TableConflicts {...props} />
      <TableList {...props} />
    </div>
  );
}

function TableList({ api, onExpired }: SectionProps) {
  const { data, error, isBusy, change, reload } = useServerData(
    api.tables,
    onExpired,
  );
  const [newName, setNewName] = useState<string>("");
  const [count, setCount] = useState<string>("5");
  const [editingId, setEditingId] = useState<string | null>(null);
  const tables = data ?? [];

  const wanted = Number(count);
  const isCountValid =
    Number.isInteger(wanted) && wanted >= 1 && wanted <= MAX_NEW_TABLES;
  const newNames = nextTableNames(
    tables.map(({ name }) => name),
    isCountValid ? wanted : 0,
  );

  const handleAddOne = async (event: React.FormEvent) => {
    event.preventDefault();
    if (await change(() => api.addTables([newName.trim()]))) setNewName("");
  };
  const handleAddMany = (event: React.FormEvent) => {
    event.preventDefault();
    void change(() => api.addTables(newNames));
  };

  return (
    <Section
      title="Tables"
      hint="Every table under Rooms, Dine In, in the same order. Add as many as your restaurant has. A table can be deleted once its order is paid."
      error={error}
      isLoading={!data}
      onRetry={data ? undefined : reload}
    >
      {data && (
        <>
          <form onSubmit={handleAddOne} className="flex gap-2">
            <input
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="New table, such as T 5 or Garden 1"
              aria-label="New table"
              required
              pattern=".*\S.*"
              title="Type a name"
              maxLength={MAX_NAME_LENGTH}
              className={`${fieldClass} flex-1 min-w-0`}
            />
            <button type="submit" disabled={isBusy} className={primaryClass}>
              Add table
            </button>
          </form>
          <form
            onSubmit={handleAddMany}
            className="flex flex-wrap items-center gap-2 text-xs"
          >
            <label htmlFor="table-count">Or add several at once:</label>
            <input
              id="table-count"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_NEW_TABLES}
              required
              value={count}
              onChange={(event) => setCount(event.target.value)}
              className={`${fieldClass} w-20`}
            />
            <button type="submit" disabled={isBusy} className={buttonClass}>
              {newNames.length === 0
                ? "Add tables"
                : newNames.length === 1
                  ? `Add ${newNames[0]}`
                  : `Add ${newNames[0]} to ${newNames.at(-1)}`}
            </button>
          </form>
          <p className="text-xs text-zinc-400">
            {tables.length === 0
              ? "There are no tables yet. Add the first one above."
              : tables.length === 1
                ? "1 table"
                : `${tables.length} tables`}
          </p>
          {tables.length > 0 && (
            <ul className="rounded-lg bg-raised border border-line-strong divide-y divide-line-strong text-xs">
              {tables.map((table, index) => (
                <li key={table.id} className="p-3" aria-label={table.name}>
                  {editingId === table.id ? (
                    <RenameForm
                      label="Table name"
                      currentName={table.name}
                      maxLength={MAX_NAME_LENGTH}
                      isBusy={isBusy}
                      onCancel={() => setEditingId(null)}
                      onSave={async (name) => {
                        const isDone = await change(() =>
                          api.updateTable(table.id, { name }),
                        );
                        if (isDone) setEditingId(null);
                      }}
                    />
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex-1 min-w-full sm:min-w-32">
                        <p className="font-semibold break-words">{table.name}</p>
                        <p className="text-zinc-400">
                          {table.hasOpenOrder ? "Has an unpaid order" : "Free"}
                        </p>
                      </div>
                      <MoveButtons
                        name={table.name}
                        isBusy={isBusy}
                        isFirst={index === 0}
                        isLast={index === tables.length - 1}
                        onMove={(step) =>
                          void change(() =>
                            saveMove(tables, index, step, ({ id }, sortOrder) =>
                              api.updateTable(id, { sortOrder }),
                            ),
                          )
                        }
                      />
                      <button
                        type="button"
                        onClick={() => setEditingId(table.id)}
                        className={buttonClass}
                      >
                        Rename
                      </button>
                      <ConfirmDelete
                        name={table.name}
                        isBusy={isBusy}
                        blockedReason={
                          table.hasOpenOrder
                            ? "Its order is not paid yet"
                            : undefined
                        }
                        onDelete={() => change(() => api.deleteTable(table.id))}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Section>
  );
}
