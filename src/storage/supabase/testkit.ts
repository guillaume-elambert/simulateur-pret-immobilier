import { execFileSync } from 'node:child_process';

/** Runs SQL as the database owner with `psql` (what the SQL editor of the dashboard does), on a throw-away stack. */
export function psql(dbUrl: string, sql: string): string {
  return execFileSync('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-At', '-q', '-f', '-'], {
    input: sql,
    encoding: 'utf8',
  });
}

/** A SQL string literal. */
export const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

export const until = async (ok: () => Promise<boolean> | boolean, ms = 15_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await ok()) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
};
