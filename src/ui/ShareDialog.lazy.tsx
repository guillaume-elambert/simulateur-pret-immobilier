import { lazy, Suspense } from 'react';
import type { SimulationInput } from '../domain/simulation';

const Dialog = lazy(() => import('./ShareDialog').then((m) => ({ default: m.ShareDialog })));

/** The share dialog, loaded when first opened (it brings the compression and QR libraries). */
export function LazyShareDialog(props: { sim: SimulationInput; onClose: () => void }) {
  return (
    <Suspense fallback={null}>
      <Dialog {...props} />
    </Suspense>
  );
}
