import { D, type Cents } from './cents';

/**
 * Actuarial annual effective rate (percent), from monthly cash flows.
 * `net` = amount actually received (borrowed - upfront costs). `outflows[i]` is paid at month i+1.
 * Solved by bisection on the monthly rate; TAEG = (1 + monthly)^12 - 1.
 */
export function taeg(net: Cents, outflows: readonly number[]): number | null {
  if (net <= 0 || outflows.length === 0) return null;
  const pv = (i: import('decimal.js').default) => outflows.reduce((acc, p, k) => acc.plus(new D(p).div(new D(1).plus(i).pow(k + 1))), new D(0));
  let lo = new D(0);
  let hi = new D(1);
  if (pv(lo).lt(net)) return null; // payments never repay what was received
  for (let k = 0; k < 200; k++) {
    const mid = lo.plus(hi).div(2);
    if (pv(mid).gt(net)) lo = mid; else hi = mid;
  }
  return new D(1).plus(lo.plus(hi).div(2)).pow(12).minus(1).mul(100).toDecimalPlaces(4).toNumber();
}
