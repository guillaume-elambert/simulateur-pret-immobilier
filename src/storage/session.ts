import { SimulationInputSchema, type SimulationInput } from '../domain/simulation';
import { changedPaths, merge3, same, settle, type Merge, type Path } from '../domain/merge';
import type { ChangeEvent, StorageAdapter } from './adapter';
import { NetworkError } from './errors';
import type { DraftStore } from './mirror';
import type { StoredSimulation } from '../domain/simulation';

/**
 * One open simulation on one device (ADR-015): what the user edits, the last version known from the store (the base
 * of the three-way merge), and the revision to write on top of. Edits are saved by compare-and-swap; when another
 * writer got there first, the two versions are merged field by field. What neither side contradicts is merged
 * silently; what both changed differently waits for the user (`conflict`). A simulation put in the trash elsewhere
 * waits for a decision too (`deleted`). Plain TypeScript: the React hook only wraps it.
 */
export type SessionStatus = 'loading' | 'ready' | 'missing' | 'conflict' | 'deleted';

export interface PendingConflict {
  merge: Merge<SimulationInput>;
  /** The store's version the merge was made against, and its revision. */
  theirs: SimulationInput;
  theirsRev: number;
}

export interface SessionState {
  status: SessionStatus;
  data: SimulationInput | null;
  rev: number;
  /** The edit differs from the store's version and is valid, so a save is due. */
  pending: boolean;
  conflict: PendingConflict | null;
  /** Fields updated by another writer since the last time the user dismissed the notice. */
  remote: Path[];
  /** Bumped when the data was replaced from outside (not by typing): the form must show the new values. */
  external: number;
  /** The edit could not be sent (database unreachable): it is kept as a draft and sent when the database is back. */
  unsent: boolean;
}

const MAX_ROUNDS = 6;

export class SimulationSession {
  private base: SimulationInput | null = null;
  private data: SimulationInput | null = null;
  private rev = 0;
  private status: SessionStatus = 'loading';
  private invalid = false;
  private conflict: PendingConflict | null = null;
  private trashed: StoredSimulation | null = null;
  private remote: Path[] = [];
  private external = 0;
  private unsent = false;
  private listeners = new Set<() => void>();
  private chain: Promise<unknown> = Promise.resolve();
  private snapshot: SessionState;

  constructor(
    private readonly adapter: StorageAdapter,
    readonly id: string,
    private readonly now: () => string = () => new Date().toISOString(),
    /** Where unsent edits are kept across a reload; without it they only live in memory. */
    private readonly drafts?: DraftStore,
  ) {
    this.snapshot = this.compute();
  }

  // --- state -----------------------------------------------------------------------------------------------------

  getState = (): SessionState => this.snapshot;

  private compute(): SessionState {
    return {
      status: this.status,
      data: this.data,
      rev: this.rev,
      pending: this.base !== null && this.data !== null && !this.invalid && !same(this.data, this.base),
      conflict: this.conflict,
      remote: this.remote,
      external: this.external,
      unsent: this.unsent,
    };
  }

  private emit() {
    this.snapshot = this.compute();
    for (const l of this.listeners) l();
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };

  /** Operations run one after the other: a save and a refresh never interleave. */
  private run<T>(job: () => Promise<T>): Promise<T> {
    const next = this.chain.then(job, job);
    this.chain = next.catch(() => undefined);
    return next;
  }

  // --- loading and editing -----------------------------------------------------------------------------------------

  load() {
    return this.run(async () => {
      // Once only: a second call (React's StrictMode mounts effects twice in development) would replace what the user
      // typed since the first one finished with the store's older version.
      if (this.status !== 'loading') return;
      const s = await this.adapter.get(this.id);
      const draft = s ? await this.drafts?.get(this.id).catch(() => null) : null;
      if (s && draft && !same(draft.data, draft.base)) {
        // Edits that never reached the database: pick them up where they were left, then see what moved meanwhile.
        this.base = draft.base;
        this.data = draft.data;
        this.rev = draft.rev;
        this.unsent = true;
        this.status = 'ready';
        this.reconcile(s);
        this.emit();
        return;
      }
      if (draft) await this.drafts?.delete(this.id).catch(() => undefined);
      if (!s || s.deletedAt) {
        this.status = 'missing';
        this.emit();
        return;
      }
      this.base = s.data;
      this.data = s.data;
      this.rev = s.rev;
      this.status = 'ready';
      this.emit();
    });
  }

  /** The user changed something. Saving is the caller's call (`flush`), usually after a short pause. */
  edit(patch: Partial<SimulationInput>) {
    if (!this.data || this.status === 'conflict' || this.status === 'deleted') return;
    this.data = { ...this.data, ...patch };
    this.invalid = !SimulationInputSchema.safeParse(this.data).success;
    this.emit();
  }

  /** Saves the edit if there is one to save, merging with whatever another writer saved meanwhile. */
  flush() {
    return this.run(() => this.save());
  }

  private async save() {
    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      if (this.status !== 'ready' || !this.data || !this.base) return;
      const parsed = SimulationInputSchema.safeParse(this.data);
      this.invalid = !parsed.success;
      if (!parsed.success || same(parsed.data, this.base)) {
        // Nothing (left) to send; a draft kept for edits that were since undone is not needed.
        if (parsed.success) await this.settled();
        this.emit();
        return;
      }
      let r;
      try {
        r = await this.adapter.putIfRev(this.id, this.rev, parsed.data, this.now());
      } catch (e) {
        if (!(e instanceof NetworkError)) throw e;
        // Database unreachable: keep the edit where it survives a reload; it is sent when the database is back.
        this.unsent = true;
        await this.drafts
          ?.put({ id: this.id, data: parsed.data, base: this.base, rev: this.rev, savedAt: this.now() })
          .catch(() => undefined);
        this.emit();
        return;
      }
      if (r.ok) {
        this.rev = r.rev;
        this.base = parsed.data;
        await this.settled();
        this.emit();
        return;
      }
      this.reconcile(r.current);
    }
  }

  /** What was pending has reached the database: no draft is needed any more. */
  private async settled() {
    if (!this.unsent && !this.drafts) return;
    this.unsent = false;
    await this.drafts?.delete(this.id).catch(() => undefined);
  }

  // --- other writers -----------------------------------------------------------------------------------------------

  /** A change was announced by the store (or anything may have changed: `*`). */
  onChange(e: ChangeEvent) {
    if (e.id !== this.id && e.id !== '*') return Promise.resolve();
    if (e.id === this.id && e.rev > 0 && e.rev <= this.rev) return Promise.resolve(); // our own write coming back
    return this.refresh();
  }

  refresh() {
    return this.run(async () => {
      if (this.status === 'loading' || this.status === 'missing') return;
      let current: StoredSimulation | null;
      try {
        current = await this.adapter.get(this.id);
      } catch (e) {
        if (e instanceof NetworkError) return; // offline: the next announcement or reconnection tries again
        throw e;
      }
      this.reconcile(current);
      // After a silent merge the merged version differs from the store's: write it back.
      await this.save();
    });
  }

  /** Takes the store's version `current` into account. Never writes. */
  private reconcile(current: StoredSimulation | null) {
    if (!this.base || !this.data) return;
    if (current === null) {
      this.status = 'missing';
      this.emit();
      return;
    }
    if (current.deletedAt) {
      this.trashed = current;
      this.status = 'deleted';
      this.emit();
      return;
    }
    if (current.rev <= this.rev) return;
    const theirs = current.data;
    const before = this.base;
    if (same(this.data, this.base)) {
      // Nothing of ours to protect: take their version.
      this.data = theirs;
      this.base = theirs;
      this.rev = current.rev;
      this.invalid = false;
      this.remote = [...new Set([...this.remote, ...changedPaths(before, theirs)])];
      this.external += 1;
      this.emit();
      return;
    }
    const m = merge3<SimulationInput>(this.base, this.data, theirs);
    const parsed = SimulationInputSchema.safeParse(m.merged);
    if (m.conflicts.length > 0 || !parsed.success) {
      // A merge that breaks the schema cannot be trusted: the user chooses on every field that differs.
      const merge = parsed.success
        ? m
        : { ...m, conflicts: this.describe(changedPaths(this.data, theirs), theirs), merged: theirs };
      this.conflict = { merge, theirs, theirsRev: current.rev };
      this.status = 'conflict';
      this.emit();
      return;
    }
    this.data = parsed.data;
    this.base = theirs;
    this.rev = current.rev;
    this.remote = [...new Set([...this.remote, ...m.fromTheirs])];
    this.external += 1;
    this.emit();
  }

  private describe(paths: Path[], theirs: SimulationInput): Merge<SimulationInput>['conflicts'] {
    const get = (o: object | null, p: Path) =>
      p
        .split('.')
        .reduce<unknown>(
          (v, k) => (v !== null && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined),
          o,
        );
    return paths.map((path) => ({
      path,
      base: get(this.base, path),
      mine: get(this.data, path),
      theirs: get(theirs, path),
    }));
  }

  // --- the user's decisions ----------------------------------------------------------------------------------------

  /** Settles each conflicting field (`mine` or `theirs`) and saves the result. */
  resolve(choices: Record<Path, 'mine' | 'theirs'>) {
    return this.run(async () => {
      const c = this.conflict;
      if (!c) return;
      const chosen = SimulationInputSchema.safeParse(settle(c.merge, choices));
      if (!chosen.success) return;
      this.data = chosen.data;
      this.base = c.theirs;
      this.rev = c.theirsRev;
      this.conflict = null;
      this.status = 'ready';
      this.invalid = false;
      this.remote = [...new Set([...this.remote, ...c.merge.fromTheirs])];
      this.external += 1;
      this.emit();
      await this.save();
    });
  }

  /** The simulation was trashed elsewhere: bring it back and keep what is on this screen. */
  restoreAndKeep() {
    return this.run(async () => {
      const t = this.trashed;
      if (!t || !this.data) return;
      let r;
      try {
        r = await this.adapter.restore(this.id, t.rev, this.now());
      } catch (e) {
        if (e instanceof NetworkError) return; // offline: the choice stays on screen
        throw e;
      }
      if (!r.ok) {
        // Someone moved it again: look at it afresh.
        this.status = 'ready';
        this.reconcile(r.current);
        return;
      }
      this.base = t.data;
      this.rev = r.rev;
      this.trashed = null;
      this.status = 'ready';
      this.emit();
      await this.save();
    });
  }

  dismissRemote() {
    if (this.remote.length === 0) return;
    this.remote = [];
    this.emit();
  }
}
