/** The server accepts this many at a time. */
export const MAX_NEW_TABLES = 100;

/**
 * Names for more tables, numbered on from the last numbered one: after "T 4"
 * come "T 5" and "T 6". Names that are taken are skipped.
 */
export function nextTableNames(existing: string[], count: number): string[] {
  const taken = new Set(existing.map((name) => name.trim().toLowerCase()));
  const last = existing.findLast((name) => /\d{1,6}$/.test(name));
  const [, prefix, digits] = last?.match(/^(.*?)(\d{1,6})$/) ?? ["", "T ", "0"];
  const names: string[] = [];
  for (let number = Number(digits) + 1; names.length < count; number++) {
    const name = `${prefix}${String(number).padStart(digits.length, "0")}`;
    if (!taken.has(name.toLowerCase())) names.push(name);
  }
  return names;
}
