import type { Cents } from './cents';

/**
 * Actuarial annual effective rate (percent), from monthly cash flows.
 * `net` = amount actually received (borrowed - upfront costs). `outflows[i]` is paid at month i+1.
 * Bisection on the monthly rate (iterative discount factor, no repeated powers); TAEG = (1 + monthly)^12 - 1.
 */
export function taeg(net: Cents, outflows: readonly number[]): number | null {
  if (net <= 0 || outflows.length === 0) return null;
  // Double precision is ample for a rate shown to two decimals, and ~100x faster than decimal arithmetic here.
  const pv = (i: number) => {
    const v = 1 / (1 + i);
    let f = 1;
    let acc = 0;
    for (const p of outflows) {
      f *= v;
      acc += f * p;
    }
    return acc;
  };
  let lo = 0;
  let hi = 1;
  if (pv(lo) < net) return null; // payments never repay what was received
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (pv(mid) > net) lo = mid;
    else hi = mid;
  }
  const monthly = (lo + hi) / 2;
  return Math.round(((1 + monthly) ** 12 - 1) * 100 * 10_000) / 10_000;
}
