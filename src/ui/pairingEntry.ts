import { useSyncExternalStore } from 'react';
import { pairingPayloadOf } from '../storage/pairing';

/**
 * A pairing link is a secret (ADR-011): as soon as one is seen in the address, its payload is moved to memory and the
 * address is cleaned (`history.replaceState`), before anything is rendered, so that it is not left in the history
 * entry, a bookmark or a screenshot of the address bar. Nothing is connected without the user's confirmation.
 */
let pending: string | null = null;
const listeners = new Set<() => void>();

export function capturePairing(): void {
  const payload = pairingPayloadOf(location.hash);
  if (!payload) return;
  history.replaceState(null, '', `${location.pathname}${location.search}#/`);
  pending = payload;
  for (const l of listeners) l();
}

export function startPairingCapture(): void {
  capturePairing();
  window.addEventListener('hashchange', capturePairing);
}

export const clearPendingPairing = () => {
  pending = null;
  for (const l of listeners) l();
};

export const usePendingPairing = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => pending,
  );
