import type { Cents } from '../engine/cents';

/** Machine-readable explanation line; the UI translates `code` (aid.* keys) and interpolates `params`. */
export interface Line {
  code: string;
  params?: Record<string, string | number>;
}
export interface AidSource {
  title: string;
  url: string;
}

/**
 * Result of one aid (CLAUDE.md rule 5). `eligible: null` = cannot decide from the inputs given: the reasons list what
 * is missing, and no amount is invented.
 */
export interface AidResult {
  id: string;
  eligible: boolean | null;
  amount: Cents | null;
  reasons: Line[];
  steps: Line[];
  sources: AidSource[];
  confidence: 'official' | 'secondary' | 'unverified';
  paidAt: 'closing' | 'after_works' | 'monthly' | 'tax_year';
  /** For loan-type aids: how the amount enters the financing plan. */
  loan?: {
    years: number;
    deferralYears: number;
    annualRatePercent?: number;
    /** A deferral is possible but its type and length are not set by the rules: the simulator presumes one (unverified). */
    optionalDeferral?: boolean;
  };
  /** Loan released after the works: repaid later, not part of the plan at signing, but counted in the monthly burden. */
  repaidAfterWorks?: { years: number; annualRatePercent: number };
}
