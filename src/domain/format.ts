import { SharedDefaultsSchema, type SharedDefaults } from './defaults';
import { DATA_VERSION, SimulationInputSchema, type SimulationInput } from './simulation';

/**
 * Versioned format of what is stored (SPEC §7.3, ADR-016): every stored document carries the `dataVersion` it was
 * written with. When the format changes, bump `DATA_VERSION` and add the pure function that turns a version-n document
 * into a version-(n+1) one (`upcasters[n]`). Reading goes through here, so the app only ever sees the current format,
 * whatever wrote the document. Pure: no storage, no clock.
 */
export type Upcaster = (raw: Record<string, unknown>) => Record<string, unknown>;

export interface DataFormat {
  /** The version this build reads and writes. */
  version: number;
  /** `upcasters[n]` turns a version-n document into version n + 1. A step without one means "no change needed". */
  upcasters: Readonly<Record<number, Upcaster>>;
}

/** No upcaster yet: the format has not changed since version 1. Add them here, one per bump of `DATA_VERSION`. */
export const UPCASTERS: Readonly<Record<number, Upcaster>> = {};

export const CURRENT_FORMAT: DataFormat = { version: DATA_VERSION, upcasters: UPCASTERS };

/** Why a stored document cannot be used: written by a newer app version, or not valid for the format it claims. */
export type ReadFailure = 'too_recent' | 'invalid';

export type ReadResult<T> = { ok: true; data: T } | { ok: false; reason: ReadFailure; paths: string[] };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Applies the upcasters from `from` up to `format.version`. Throws when an upcaster does. */
export function upcast(
  raw: Record<string, unknown>,
  from: number,
  format: DataFormat = CURRENT_FORMAT,
): Record<string, unknown> {
  let cur = raw;
  for (let v = from; v < format.version; v += 1) cur = format.upcasters[v]?.(cur) ?? cur;
  return cur;
}

function read<T>(
  raw: unknown,
  from: unknown,
  format: DataFormat,
  parse: (
    v: unknown,
  ) => { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[] }[] } },
): ReadResult<T> {
  if (typeof from !== 'number' || !Number.isInteger(from) || from < 1) {
    return { ok: false, reason: 'invalid', paths: ['dataVersion'] };
  }
  if (from > format.version) return { ok: false, reason: 'too_recent', paths: [] };
  if (!isRecord(raw)) return { ok: false, reason: 'invalid', paths: ['(root)'] };
  let upgraded: Record<string, unknown>;
  try {
    upgraded = upcast(raw, from, format);
  } catch {
    return { ok: false, reason: 'invalid', paths: ['(upcast)'] };
  }
  const r = parse(upgraded);
  if (r.success) return { ok: true, data: r.data };
  return {
    ok: false,
    reason: 'invalid',
    paths: [...new Set(r.error.issues.map((i) => i.path.map(String).join('.') || '(root)'))],
  };
}

/** A stored simulation as the app sees it: upgraded to the current format and strictly validated. */
export const readSimulation = (
  raw: unknown,
  from: unknown,
  format: DataFormat = CURRENT_FORMAT,
): ReadResult<SimulationInput> => read(raw, from, format, (v) => SimulationInputSchema.safeParse(v));

/** The stored common values, read the same way. */
export const readDefaults = (
  raw: unknown,
  from: unknown,
  format: DataFormat = CURRENT_FORMAT,
): ReadResult<SharedDefaults> => read(raw, from, format, (v) => SharedDefaultsSchema.safeParse(v));
