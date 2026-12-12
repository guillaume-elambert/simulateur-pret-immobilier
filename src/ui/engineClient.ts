import { useEffect, useReducer, useState } from 'react';
import type { SimulationInput } from '../domain/simulation';
import { computeSimulation, variantOf, type Computation, type Variant } from '../engine/compute';
import type { Index, Zone } from '../geo/search';
import { autoInput, headlineRow } from './summary';

export interface Job {
  sim: SimulationInput;
  date: string;
  ctx: { zone?: Zone | null; variant?: Variant };
}
const keyOf = (j: Job) => JSON.stringify([j.sim, j.date, j.ctx.zone ?? null, j.ctx.variant ?? null]);

const cache = new Map<string, Computation>();
const waiting = new Map<string, Promise<Computation>>();
const MAX = 64;
const remember = (key: string, c: Computation) => {
  cache.set(key, c);
  if (cache.size > MAX) cache.delete(cache.keys().next().value as string);
};

let worker: Worker | null | undefined;
let nextId = 1;
const callbacks = new Map<number, { ok: (c: Computation) => void; fail: (m: string) => void }>();
function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker =
      typeof Worker === 'undefined'
        ? null
        : new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' });
    worker?.addEventListener(
      'message',
      (e: MessageEvent<{ id: number; c?: Computation; error?: string }>) => {
        const cb = callbacks.get(e.data.id);
        callbacks.delete(e.data.id);
        if (!cb) return;
        if (e.data.c) cb.ok(e.data.c);
        else cb.fail(e.data.error ?? 'computation failed');
      },
    );
  } catch {
    worker = null;
  }
  return worker;
}

/** Computes in the background (a worker, or synchronously where there is none, e.g. in tests). Results are cached. */
export function compute(job: Job): Promise<Computation> {
  const key = keyOf(job);
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const running = waiting.get(key);
  if (running) return running;
  const w = getWorker();
  const p = new Promise<Computation>((ok, fail) => {
    if (!w) {
      try {
        ok(computeSimulation(job.sim, job.date, job.ctx));
      } catch (e) {
        fail(e);
      }
      return;
    }
    const id = nextId++;
    callbacks.set(id, { ok, fail: (m) => fail(new Error(m)) });
    w.postMessage({ id, sim: job.sim, date: job.date, ctx: job.ctx });
  }).then((c) => {
    remember(key, c);
    waiting.delete(key);
    return c;
  });
  p.catch(() => waiting.delete(key));
  waiting.set(key, p);
  return p;
}

/**
 * The one place where typing, sliders and toggles are waited for: how long the inputs of a computation must stay
 * unchanged before it starts. Every edit, in any field, restarts the wait, so nothing is recomputed while the user
 * is still changing values (the simulation itself is saved at once; only the recomputation waits).
 */
export const EDIT_SETTLE_MS = 2000;

/**
 * Results of several computations (null = nothing to compute): undefined while a result is not there yet. The page
 * is re-rendered as each one arrives. With `settleMs`, a change of the jobs only takes effect once they have stayed
 * the same for that long (the previous results stay on screen meanwhile); the first jobs, and jobs already
 * computed, apply at once.
 */
export function useComputations(jobs: (Job | null)[], settleMs = 0): (Computation | undefined)[] {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [settled, setSettled] = useState(jobs);
  const wantedKeys = jobs.map((j) => (j ? keyOf(j) : null));
  const wanted = wantedKeys.join('\n');
  useEffect(() => {
    // Nothing on screen yet for a job (first arrival), or already computed: no reason to wait.
    const firstArrival = jobs.some((j, i) => j !== null && settled[i] == null);
    if (settleMs === 0 || firstArrival || wantedKeys.every((k) => k === null || cache.has(k))) {
      setSettled(jobs);
      return;
    }
    const timer = setTimeout(() => setSettled(jobs), settleMs);
    return () => clearTimeout(timer);
  }, [wanted]);
  const active = settleMs === 0 ? jobs : settled;
  const keys = active.map((j) => (j ? keyOf(j) : null));
  const sig = keys.join('\n');
  useEffect(() => {
    let live = true;
    active.forEach((j, i) => {
      if (j && keys[i] && !cache.has(keys[i]!))
        void compute(j)
          .then(() => live && bump())
          .catch(() => undefined);
    });
    return () => {
      live = false;
    };
  }, [sig]);
  return keys.map((k) => (k ? cache.get(k) : undefined));
}

export function useComputation(job: Job | null, settleMs = 0): Computation | undefined {
  return useComputations([job], settleMs)[0];
}

/**
 * What the summary cards describe: for each simulation, the plan of the duration they headline, with the aids chosen
 * for that duration. Undefined while the computation runs.
 */
export function useSummaries(
  datas: (SimulationInput | null | undefined)[],
  index: Index | undefined,
  today = new Date(),
): (Computation | undefined)[] {
  const date = today.toISOString().slice(0, 10);
  const zoneOf = (d: SimulationInput) => ({
    zone: (d.communeInsee ? index?.byCode.get(d.communeInsee)?.zone : undefined) ?? null,
  });
  const base = useComputations(
    datas.map((d) => (d ? { sim: autoInput(d), date, ctx: zoneOf(d) } : null)),
    EDIT_SETTLE_MS,
  );
  const detail = useComputations(
    datas.map((d, i) => {
      const c = base[i];
      const row = c ? headlineRow(c.rows) : undefined;
      const best = row && c ? c.options[row.years]?.[0] : undefined;
      if (!d || !c || !row || !best || row.aids.join() === c.aidIds.join()) return null;
      const v = variantOf(best, row.years);
      return { sim: best.sim, date, ctx: v ? { ...zoneOf(d), variant: v } : zoneOf(d) };
    }),
  );
  return base.map((c, i) => detail[i] ?? c);
}
