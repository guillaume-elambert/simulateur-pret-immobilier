import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const RuleVersionSchema = z.object({
  validFrom: isoDate,
  validTo: isoDate.nullable(),
  verifiedAt: isoDate,
  confidence: z.enum(['official', 'secondary', 'unverified']),
  sources: z.array(z.object({ title: z.string(), url: z.string().url(), retrievedAt: isoDate })).min(1),
  notes: z.array(z.string()).default([]),
  parameters: z.record(z.string(), z.unknown()),
  paidAt: z.enum(['closing', 'after_works', 'monthly', 'tax_year']),
});
export const RuleFileSchema = z.object({
  id: z.string(),
  kind: z.enum(['loan', 'grant', 'tax_relief', 'cost_table', 'constraint']),
  label: z.object({ fr: z.string(), en: z.string() }),
  versions: z.array(RuleVersionSchema).min(1),
});
export type RuleVersion = z.infer<typeof RuleVersionSchema>;
export type RuleFile = z.infer<typeof RuleFileSchema>;

/** Version in force on `date` (ISO), or null: callers must then display "à confirmer", never a default. */
export function getRuleVersion(rule: RuleFile, date: string): RuleVersion | null {
  return rule.versions.find((v) => v.validFrom <= date && (v.validTo === null || date <= v.validTo)) ?? null;
}
