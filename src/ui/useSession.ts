import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { SimulationInput } from '../domain/simulation';
import { SimulationSession } from '../storage/session';
import { adapter, drafts, useStoreChanges } from './store';

const SAVE_DELAY_MS = 400;

/**
 * The open simulation, kept in step with the store: edits are saved after a short pause, changes made elsewhere are
 * merged in as they arrive (store feed), and what cannot be merged is surfaced as `conflict` / `deleted`.
 */
export function useSession(id: string) {
  const session = useMemo(() => new SimulationSession(adapter, id, undefined, drafts ?? undefined), [id]);
  const state = useSyncExternalStore(session.subscribe, session.getState);
  const timer = useRef(0);
  useEffect(() => {
    // Edits kept from an earlier visit (database unreachable then) are picked up and sent as soon as possible.
    void session.load().then(() => session.flush());
    return () => {
      // Leaving the page: what is waiting for its 400 ms is saved now.
      if (timer.current) {
        window.clearTimeout(timer.current);
        timer.current = 0;
        void session.flush();
      }
    };
  }, [session]);
  useStoreChanges((e) => void session.onChange(e));
  const edit = useCallback(
    (patch: Partial<SimulationInput>) => {
      session.edit(patch);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        timer.current = 0;
        void session.flush();
      }, SAVE_DELAY_MS);
    },
    [session],
  );
  return { session, state, edit };
}
