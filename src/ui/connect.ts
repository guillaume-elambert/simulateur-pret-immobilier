import { clearConnection, createAdapter, saveConnection, type Connection } from '../storage/connection';
import { copyAll } from '../storage/copy';
import { href } from './router';
import { connection, drafts } from './store';

/**
 * Switches the app to another store (`null`: local), optionally copying what is in the current one first (no
 * duplicates, nothing overwritten), then reloads: the adapter is chosen once, at start-up.
 */
export async function applyConnection(next: Connection | null, copy: boolean): Promise<void> {
  if (copy) await copyAll(createAdapter(connection), createAdapter(next), new Date().toISOString());
  // The copy of the database being left is deleted, unless it holds edits that were never sent.
  if (drafts && next?.url !== connection?.url && (await drafts.draftCount()) === 0) await drafts.destroy();
  if (next) saveConnection(next);
  else clearConnection();
  location.hash = href.home();
  location.reload();
}
