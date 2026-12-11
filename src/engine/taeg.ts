import { D, type Cents } from './cents';

/**
 * Actuarial annual effective rate (percent), from monthly cash flows.
 * `net` = amount actually received (borrowed - upfront costs). `outflows[i]` is paid at month i+1.
 * Bisection on the monthly rate (iterative discount factor, no repeated powers); TAEG = (1 + monthly)^12 - 1.
 */
export function taeg(net: Cents, outflows: readonly number[]): number | null {
  if (net <= 0 || outflows.length === 0) return null;
  const pv = (i: InstanceType<typeof D>) => {
    const v = new D(1).div(new D(1).plus(i));
    let f = new D(1);
    let acc = new D(0);
    for (const p of outflows) {
      f = f.mul(v);
      acc = acc.plus(f.mul(p));
    }
    return acc;
  };
  let lo = new D(0);
  let hi = new D(1);
  if (pv(lo).lt(net)) return null; // payments never repay what was received
  for (let k = 0; k < 70; k++) {
    const mid = lo.plus(hi).div(2);
    if (pv(mid).gt(net)) lo = mid;
    else hi = mid;
  }
  return new D(1).plus(lo.plus(hi).div(2)).pow(12).minus(1).mul(100).toDecimalPlaces(4).toNumber();
}
