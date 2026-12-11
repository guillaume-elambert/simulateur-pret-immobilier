import Decimal from 'decimal.js';

/** Integer euro cents. Every amount crossing a module boundary is Cents (ADR-008). */
export type Cents = number & { readonly __brand: 'Cents' };
export const cents = (n: number): Cents => {
  if (!Number.isSafeInteger(n)) throw new RangeError(`Cents must be a safe integer, got ${n}`);
  return n as Cents;
};

/** Rounding convention (ADR-008): half up, to the cent, at every instalment. */
export const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export const toCents = (d: Decimal): Cents => cents(d.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber());
export const sum = (xs: readonly number[]): Cents => cents(xs.reduce((a, b) => a + b, 0));
