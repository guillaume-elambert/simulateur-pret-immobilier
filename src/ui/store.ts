import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { applyDefaults, type SharedDefaults, type StoredDefaults } from '../domain/defaults';
import { DEFAULT_COMPARED_YEARS, type SimulationInput, type StoredSimulation } from '../domain/simulation';
import { CachedAdapter } from '../storage/cached';
import { createAdapter, loadConnection } from '../storage/connection';
import { Mirror, mirrorName } from '../storage/mirror';
import { sendPendingDrafts, type WaitingReason } from '../storage/draftsync';
import { cloneWithNewIds, planImport, type ImportPlan } from '../exports/portable';
import {
  isRemote,
  type ChangeEvent,
  type ReadIssue,
  type StorageAdapter,
  type StoreStatus,
} from '../storage/adapter';

// Persistence goes through StorageAdapter only (CLAUDE.md rule 7). Database name is prefixed because the origin is shared.
// The store is chosen at start-up from the connection saved in this browser (none: local). Changing it reloads the app.
export const connection = loadConnection();
const raw = createAdapter(connection);
/** This device's copy of the hosted database (to read offline) and the edits not sent yet. */
export const drafts: Mirror | null = connection ? new Mirror(mirrorName(connection.url)) : null;
export const adapter: StorageAdapter =
  drafts && isRemote(raw) ? new CachedAdapter(raw, drafts, () => raw.ping()) : raw;

/** True while the hosted database cannot be reached: reads come from this device's copy, writes wait. */
export function useOffline(): boolean {
  return useSyncExternalStore(
    (l) => (adapter instanceof CachedAdapter ? adapter.onStatus(l) : () => undefined),
    () => adapter instanceof CachedAdapter && adapter.isOffline,
  );
}

/** Edits kept on this device that the database has not taken yet and that need the user's choice. */
export interface WaitingDraft {
  id: string;
  name: string;
  reason: WaitingReason;
}
let waiting: readonly WaitingDraft[] = [];
const waitingListeners = new Set<() => void>();
let sending: Promise<void> | null = null;

/**
 * Sends the edits kept on this device for every simulation, open or not. Called once the database answers: at start-up
 * and each time it comes back. One run at a time; a run asked for while another is going follows it.
 */
export function sendDrafts(): Promise<void> {
  if (!drafts || !(adapter instanceof CachedAdapter)) return Promise.resolve();
  const run = async () => {
    const report = await sendPendingDrafts(adapter, drafts);
    waiting = await Promise.all(
      report.waiting.map(async (w) => ({ ...w, name: (await drafts.get(w.id))?.data.name ?? w.id })),
    );
    for (const l of waitingListeners) l();
  };
  const next = (sending ?? Promise.resolve()).then(run, run);
  sending = next;
  void next
    .finally(() => {
      if (sending === next) sending = null;
    })
    .catch(() => undefined);
  return next;
}

/** The simulations whose kept edits wait for the user (changed elsewhere too, or put in the trash elsewhere). */
export function useWaitingDrafts(): readonly WaitingDraft[] {
  return useSyncExternalStore(
    (l) => {
      waitingListeners.add(l);
      return () => void waitingListeners.delete(l);
    },
    () => waiting,
  );
}

/** Whether the pages can use the store yet: its layout is checked first (SPEC §7.3). */
export type Gate =
  | { phase: 'checking' }
  | { phase: 'open' }
  | {
      phase: 'closed';
      status: Exclude<StoreStatus, { state: 'ready' } | { state: 'unreachable' }>;
      /** libSQL: the automatic upgrade was tried and failed (why). */
      upgradeProblem?: { code: string; detail?: string };
    };

/**
 * Start-up check of the store. `ready` and `unreachable` (the app then works from its local copy) open the pages; any
 * other state keeps them closed and says why. Once ready, documents stored in an older data format are rewritten in the
 * background (reading already shows them in the current one, so nothing waits for this).
 */
export function useStoreGate() {
  const [gate, setGate] = useState<Gate>({ phase: 'checking' });
  const upgraded = useRef(false);
  const check = useCallback(async () => {
    let s = await adapter.status();
    let upgradeProblem: { code: string; detail?: string } | undefined;
    // libSQL has no administrator: the token this device already holds is what changes the layout, so the upgrade is
    // automatic (ADR-031). PocketBase needs its superuser, asked once on the closed-gate screen.
    if (s.state === 'needs_upgrade' && connection?.engine === 'libsql') {
      const { prepareDatabase } = await import('../storage/libsql/prepare');
      const r = await prepareDatabase(connection.url, connection.key, new Date().toISOString());
      if (r.ok) s = await adapter.status();
      else upgradeProblem = { code: r.problem, ...(r.detail ? { detail: r.detail } : {}) };
    }
    if (s.state === 'ready' || s.state === 'unreachable') {
      setGate({ phase: 'open' });
      if (s.state === 'ready' && !upgraded.current) {
        upgraded.current = true;
        void adapter.upgradeData().catch(() => undefined);
      }
      // Edits kept on this device (made offline, then the simulation was closed) go out as soon as the database answers.
      if (s.state === 'ready') void sendDrafts().catch(() => undefined);
    } else setGate({ phase: 'closed', status: s, ...(upgradeProblem ? { upgradeProblem } : {}) });
  }, []);
  useEffect(() => void check(), [check]);
  // A newer build of the app, in another tab, upgraded the local database: this tab's connection was closed for it.
  useEffect(() => {
    const on = () => setGate({ phase: 'closed', status: { state: 'too_recent', found: null, supported: 0 } });
    window.addEventListener('sp:store-superseded', on);
    return () => window.removeEventListener('sp:store-superseded', on);
  }, []);
  // Waiting for another tab to let go of the local database: look again until it does.
  useEffect(() => {
    if (gate.phase !== 'closed' || gate.status.state !== 'blocked') return;
    const timer = window.setInterval(() => void check(), 2000);
    return () => window.clearInterval(timer);
  }, [gate, check]);
  // Back online after working from the local copy: the database may have been upgraded meanwhile.
  const offline = useOffline();
  const was = useRef(offline);
  useEffect(() => {
    if (was.current && !offline) void check();
    was.current = offline;
  }, [offline, check]);
  return gate;
}

// One feed of store changes for the whole page, started with the first listener and stopped with the last.
const listeners = new Set<(e: ChangeEvent) => void>();
let stopFeed: (() => void) | null = null;
export function onStoreChange(fn: (e: ChangeEvent) => void): () => void {
  listeners.add(fn);
  if (!stopFeed && adapter.subscribe) {
    stopFeed = adapter.subscribe((e) => {
      for (const l of listeners) l(e);
    });
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0) {
      stopFeed?.();
      stopFeed = null;
    }
  };
}

/** Runs `handler` for each change of the store (other tabs, other devices) while the component is mounted. */
export function useStoreChanges(handler: (e: ChangeEvent) => void) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => onStoreChange((e) => latest.current(e)), []);
}

export function newSimulation(name: string): SimulationInput {
  return {
    id: crypto.randomUUID(),
    name,
    usage: 'primary',
    propertyType: 'apartment',
    acquisition: 'existing',
    priceCents: 0,
    worksCents: 0,
    contributionCents: 0,
    loans: [],
    comparedYears: [...DEFAULT_COMPARED_YEARS],
  };
}

export function useSimulations() {
  const [items, setItems] = useState<StoredSimulation[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [issues, setIssues] = useState<readonly ReadIssue[]>([]);
  const reload = useCallback(
    () =>
      void adapter.list().then(
        (l) => {
          setFailed(false);
          setItems(l);
          setIssues(adapter.readIssues().filter((i) => !i.trashed));
        },
        () => {
          setFailed(true);
          setItems((cur) => cur ?? []);
        },
      ),
    [],
  );
  useEffect(reload, [reload]);
  // Another device added, changed or removed a simulation: the list follows (changes arrive in bursts: one reload).
  const timer = useRef(0);
  useStoreChanges((e) => {
    if (e.id === 'defaults') return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(reload, 150);
  });
  /** `failed`: the store could not be read (hosted base unreachable); `items` then holds what was last read. */
  return { items, reload, failed, issues };
}

/** A new simulation starts from the common values, when the user has set some (ADR-018). */
export async function createSimulation(name: string): Promise<string> {
  const stored = await adapter.getDefaults();
  const blank = newSimulation(name);
  const sim = stored ? applyDefaults(blank, stored.data, () => crypto.randomUUID()) : blank;
  await adapter.putIfRev(sim.id, 0, sim, new Date().toISOString());
  return sim.id;
}
export async function duplicateSimulation(s: StoredSimulation, copySuffix: string): Promise<void> {
  const data = cloneWithNewIds(s.data, () => crypto.randomUUID(), `${s.data.name} ${copySuffix}`);
  await adapter.putIfRev(data.id, 0, data, new Date().toISOString());
}

/** Writes an import (ADR-005): ids found in storage, trash included, are compared by content (duplicates are skipped). */
export async function importSimulations(
  incoming: readonly SimulationInput[],
  copySuffix: string,
): Promise<ImportPlan> {
  const existing = new Map<string, SimulationInput>();
  for (const sim of incoming) {
    const cur = await adapter.get(sim.id);
    if (cur) existing.set(sim.id, cur.data);
  }
  const plan = planImport(incoming, existing, () => crypto.randomUUID(), copySuffix);
  const now = new Date().toISOString();
  for (const sim of plan.create) await adapter.putIfRev(sim.id, 0, sim, now);
  return plan;
}

/** Common values: read once, saved with a short delay after each change (compare-and-swap on the revision). */
export function useDefaults() {
  const [stored, setStored] = useState<StoredDefaults | null | undefined>(undefined);
  const rev = useRef(0);
  const timer = useRef(0);
  useEffect(() => {
    void adapter.getDefaults().then((d) => {
      rev.current = d?.rev ?? 0;
      setStored(d);
    });
  }, []);
  // The common values changed elsewhere: take them, unless this device has a save in flight.
  useStoreChanges((e) => {
    if (e.id !== 'defaults' && e.id !== '*') return;
    if (e.id === 'defaults' && e.rev > 0 && e.rev <= rev.current) return;
    if (timer.current) return;
    void adapter.getDefaults().then((d) => {
      if (d && d.rev > rev.current) {
        rev.current = d.rev;
        setStored(d);
      }
    });
  });
  const save = useCallback((next: SharedDefaults) => {
    setStored((cur) => ({ rev: cur?.rev ?? 0, updatedAt: new Date().toISOString(), data: next }));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      void adapter.putDefaultsIfRev(rev.current, next, new Date().toISOString()).then((r) => {
        if (r.ok) rev.current = r.rev;
        else if (r.current) rev.current = r.current.rev; // another tab wrote first: the next change goes on top
      });
    }, 400);
  }, []);
  return { defaults: stored === undefined ? undefined : (stored?.data ?? {}), save };
}
