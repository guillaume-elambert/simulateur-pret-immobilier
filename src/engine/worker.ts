/// <reference lib="webworker" />
import { computeSimulation } from './compute';

// The exploration of a simulation can take a few seconds: it runs here so that the pages stay responsive (ADR-025).
self.onmessage = (e: MessageEvent<{ id: number; sim: unknown; date: string; ctx: unknown }>) => {
  const { id, sim, date, ctx } = e.data;
  try {
    const c = computeSimulation(sim as never, date, ctx as never);
    self.postMessage({ id, c });
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
