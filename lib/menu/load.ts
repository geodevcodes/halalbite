import { cache } from "react";
import type { CustomerMenu } from "./menu";

const TIMEOUT_MS = 8_000;

/** The server did not answer. The menu may well exist. */
export class MenuUnavailableError extends Error {
  constructor() {
    super("The menu could not be loaded");
    this.name = "MenuUnavailableError";
  }
}

/**
 * Runs on the site's own server. The API's host keeps answers for half a
 * minute, so many customers cause few database reads.
 */
async function load<T>(path: string): Promise<T | null> {
  const origin = process.env.API_ORIGIN ?? "http://localhost:8081";
  let response: Response;
  try {
    response = await fetch(`${origin}/api/v1/menus/${path}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new MenuUnavailableError();
  }
  if (response.status >= 400 && response.status < 500) return null;
  if (!response.ok) throw new MenuUnavailableError();
  return response.json();
}

/** Null when there is no such menu, or it is switched off. */
export const loadMenu = cache((slug: string) =>
  load<CustomerMenu>(encodeURIComponent(slug)),
);

/** Null for a table that is gone. The menu opens all the same. */
export const loadTableName = (slug: string, tableId: string) =>
  load<{ name: string }>(
    `${encodeURIComponent(slug)}/tables/${encodeURIComponent(tableId)}`,
  ).then(
    (table) => table?.name ?? null,
    () => null,
  );
