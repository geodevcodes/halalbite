"use client";

import React, { useCallback, useState } from "react";
import type { StockChange, StockMovement } from "@/lib/manager/api";
import {
  buttonClass,
  fieldClass,
  primaryClass,
  Section,
  useServerData,
  type SectionProps,
} from "./shared";

const ACTIONS = {
  COUNT: "Counted",
  RESTOCK: "Delivered",
  WASTE: "Thrown away",
} as const;
type Action = keyof typeof ACTIONS;

const KIND_LABELS: Record<StockMovement["kind"], string> = {
  SALE: "Sale",
  RESTOCK: "Delivery",
  WASTE: "Thrown away",
  CORRECTION: "Correction",
  COUNT: "Count",
};

/** Counting, deliveries and the history of every tracked product. */
export function Stock({ api, onExpired }: SectionProps) {
  const load = useCallback(
    () => Promise.all([api.stock(), api.products()]),
    [api],
  );
  const { data, error, isBusy, change, reload } = useServerData(
    load,
    onExpired,
  );
  const [search, setSearch] = useState<string>("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [changeCount, setChangeCount] = useState<number>(0);
  const [stock, products] = data ?? [[], []];
  const levels = new Map(stock.map((l) => [l.productId, l.quantity]));
  const shown = products
    .filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Section
      title="Stock"
      hint="The first count starts tracking a product. Products that were never counted can always be sold."
      error={error}
      isLoading={!data}
      onRetry={data ? undefined : reload}
    >
      {data && (
        <>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search products"
            aria-label="Search products"
            className={`${fieldClass} w-full`}
          />
          <ul className="rounded-lg bg-raised border border-line-strong divide-y divide-line-strong text-xs">
            {shown.map((product) => {
              const quantity = levels.get(product.id);
              const isOpen = openId === product.id;
              return (
                <li key={product.id} className="p-3 space-y-3">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenId(isOpen ? null : product.id)}
                    className="w-full flex justify-between gap-4 text-left cursor-pointer hover:text-orange-300"
                  >
                    <span className="font-semibold">{product.name}</span>
                    <span
                      className={
                        quantity === undefined
                          ? "text-zinc-500"
                          : quantity <= 0
                            ? "text-amber-300 font-bold"
                            : ""
                      }
                    >
                      {quantity === undefined ? "Not counted" : quantity}
                    </span>
                  </button>
                  {isOpen && (
                    <>
                      <ChangeForm
                        canAdjust={quantity !== undefined}
                        isBusy={isBusy}
                        onChange={async (requestId, stockChange) => {
                          const isDone = await change(() =>
                            api.changeStock(product.id, requestId, stockChange),
                          );
                          if (isDone) setChangeCount((count) => count + 1);
                          return isDone;
                        }}
                      />
                      {quantity !== undefined && (
                        <History
                          api={api}
                          onExpired={onExpired}
                          productId={product.id}
                          version={changeCount}
                        />
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Section>
  );
}

function ChangeForm({
  canAdjust,
  isBusy,
  onChange,
}: {
  canAdjust: boolean;
  isBusy: boolean;
  onChange: (requestId: string, change: StockChange) => Promise<boolean>;
}) {
  const [action, setAction] = useState<Action>("COUNT");
  const [quantity, setQuantity] = useState<string>("");
  // Kept until it worked, so trying again after a lost answer is harmless.
  const [requestId, setRequestId] = useState<string>(() => crypto.randomUUID());

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const amount = Number(quantity);
    const isDone = await onChange(requestId, {
      kind: action,
      quantity: action === "WASTE" ? -amount : amount,
    });
    if (!isDone) return;
    setQuantity("");
    setRequestId(crypto.randomUUID());
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap gap-2">
      <select
        value={action}
        aria-label="What happened"
        onChange={(event) => {
          setAction(event.target.value as Action);
          setRequestId(crypto.randomUUID());
        }}
        className={fieldClass}
      >
        {(Object.keys(ACTIONS) as Action[])
          .filter((key) => canAdjust || key === "COUNT")
          .map((key) => (
            <option key={key} value={key}>
              {ACTIONS[key]}
            </option>
          ))}
      </select>
      <input
        type="number"
        required
        min={action === "COUNT" ? 0 : 1}
        max={1_000_000}
        step={1}
        value={quantity}
        onChange={(event) => {
          setQuantity(event.target.value);
          setRequestId(crypto.randomUUID());
        }}
        placeholder={action === "COUNT" ? "How many are there?" : "How many?"}
        aria-label="Quantity"
        className={`${fieldClass} flex-1 min-w-44`}
      />
      <button type="submit" disabled={isBusy} className={primaryClass}>
        Save
      </button>
    </form>
  );
}

function History({
  api,
  onExpired,
  productId,
  version,
}: SectionProps & { productId: string; version: number }) {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={buttonClass}
      >
        Show history
      </button>
    );
  }
  return (
    <Movements
      key={version} // loads again after every change
      api={api}
      onExpired={onExpired}
      productId={productId}
    />
  );
}

function Movements({
  api,
  onExpired,
  productId,
}: SectionProps & { productId: string }) {
  const load = useCallback(() => api.movements(productId), [api, productId]);
  const { data, error } = useServerData(load, onExpired);
  if (error) return <p className="text-red-400">{error}</p>;
  if (!data) return <p className="text-zinc-500">Loading...</p>;
  return (
    <table className="w-full text-left">
      <thead className="text-zinc-500">
        <tr>
          <th className="font-normal py-1">When</th>
          <th className="font-normal">Why</th>
          <th className="font-normal text-right">Change</th>
          <th className="font-normal text-right">Left</th>
        </tr>
      </thead>
      <tbody>
        {data.map((movement) => (
          <tr
            key={movement.id}
            className={movement.balanceAfter < 0 ? "text-amber-300" : ""}
          >
            <td className="py-1">
              {new Date(movement.occurredAt).toLocaleString()}
            </td>
            <td>
              {KIND_LABELS[movement.kind]}
              {movement.orderNumber && ` #${movement.orderNumber}`}
              {movement.note && ` (${movement.note})`}
            </td>
            <td className="text-right">
              {movement.quantity > 0 && "+"}
              {movement.quantity}
            </td>
            <td className="text-right">{movement.balanceAfter}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
