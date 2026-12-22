/** Rates are in basis points: 750 is 7.5%. */
export interface Pricing {
  taxRateBps: number;
  pricesIncludeTax: boolean;
}

export const NO_TAX: Pricing = { taxRateBps: 0, pricesIncludeTax: false };

export interface Totals {
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
}

const FULL_RATE_BPS = 10_000;

/**
 * The one place where order totals are calculated. Everything is in whole
 * kobo, and the discount comes off before tax. Halves are rounded up.
 *
 * With tax-inclusive prices, taxMinor is the part of the total that is tax.
 */
export function calculateTotals(
  lines: { unitPriceMinor: number; quantity: number }[],
  { taxRateBps, pricesIncludeTax }: Pricing,
  discountBps = 0,
): Totals {
  const subtotalMinor = lines.reduce(
    (sum, line) => sum + line.unitPriceMinor * line.quantity,
    0,
  );
  const discountMinor = Math.round(
    (subtotalMinor * discountBps) / FULL_RATE_BPS,
  );
  const discounted = subtotalMinor - discountMinor;
  if (pricesIncludeTax) {
    const taxMinor = Math.round(
      (discounted * taxRateBps) / (FULL_RATE_BPS + taxRateBps),
    );
    return { subtotalMinor, discountMinor, taxMinor, totalMinor: discounted };
  }
  const taxMinor = Math.round((discounted * taxRateBps) / FULL_RATE_BPS);
  return {
    subtotalMinor,
    discountMinor,
    taxMinor,
    totalMinor: discounted + taxMinor,
  };
}

/** Screens show amounts in naira; storage and calculations use kobo. */
export const toMinor = (amount: number) => Math.round(amount * 100);
export const fromMinor = (minor: number) => minor / 100;
