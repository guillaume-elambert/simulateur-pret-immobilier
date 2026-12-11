import { useEffect, useState } from 'react';
import { buildIndex, type Index, type Snapshot } from './search';

export interface Loaded {
  index: Index;
  meta: Snapshot['meta'];
}
let promise: Promise<Loaded> | null = null;

/** Loaded lazily (≈ 470 KB gzip), kept in memory. Offline or blocked => rejects and callers show "à confirmer". */
export function loadCommunes(): Promise<Loaded> {
  promise ??= fetch(`${import.meta.env.BASE_URL}data/communes.json`)
    .then((r) => {
      if (!r.ok) throw new Error(`communes snapshot: HTTP ${r.status}`);
      return r.json() as Promise<Snapshot>;
    })
    .then((s) => ({ index: buildIndex(s.rows), meta: s.meta }))
    .catch((e) => {
      promise = null;
      throw e;
    });
  return promise;
}

export function useCommunes(): { data: Loaded | null; error: boolean } {
  const [state, setState] = useState<{ data: Loaded | null; error: boolean }>({ data: null, error: false });
  useEffect(() => {
    void loadCommunes().then(
      (data) => setState({ data, error: false }),
      () => setState({ data: null, error: true }),
    );
  }, []);
  return state;
}
