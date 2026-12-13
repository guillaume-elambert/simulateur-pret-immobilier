import type { StorageAdapter } from './adapter';
import type { Mirror } from './mirror';
import { SimulationSession } from './session';

/** Why an edit kept on this device is still waiting. */
export type WaitingReason = 'conflict' | 'deleted' | 'offline';
export interface DraftSyncReport {
  /** Simulations whose edits reached the database. */
  sent: string[];
  /** Simulations whose edits are still on this device, and why. */
  waiting: { id: string; reason: WaitingReason }[];
}

/**
 * Sends the edits kept on this device (drafts) once the database answers, for every simulation, open or not
 * (ADR-015). Each draft goes through the same session as the editor, so the outcome is the one the user would get by
 * opening it: what no one contradicted is merged and sent; a field changed on both sides, or a simulation trashed
 * elsewhere, waits for the user's choice, and the draft stays where it is until then. Nothing is ever dropped here.
 *
 * Without this, an edit made offline in a simulation that was then closed would stay on the device, invisible on every
 * other one, until someone happened to open that simulation again.
 */
export async function sendPendingDrafts(
  adapter: StorageAdapter,
  drafts: Pick<Mirror, 'draftIds' | 'get'>,
  now: () => string = () => new Date().toISOString(),
): Promise<DraftSyncReport> {
  const report: DraftSyncReport = { sent: [], waiting: [] };
  for (const id of await drafts.draftIds()) {
    if (!(await drafts.get(id))) continue; // written by a build this one cannot read: left alone
    const session = new SimulationSession(adapter, id, now, drafts as Mirror);
    try {
      await session.load();
      await session.flush();
    } catch {
      report.waiting.push({ id, reason: 'offline' }); // the database went away again, or refused: try again later
      continue;
    }
    const state = session.getState();
    if (state.status === 'conflict') report.waiting.push({ id, reason: 'conflict' });
    else if (state.status === 'deleted') report.waiting.push({ id, reason: 'deleted' });
    else if (state.unsent || (await drafts.get(id))) report.waiting.push({ id, reason: 'offline' });
    else report.sent.push(id);
  }
  return report;
}
