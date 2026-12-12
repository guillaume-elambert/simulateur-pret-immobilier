/** Sections of the results page, by the id of their element (hash links are the router's, so we scroll instead). */
export const SECTION_IDS = {
  plan: 'res-plan',
  decisions: 'res-decisions',
  deferrals: 'res-deferrals',
  durations: 'res-durations',
  detail: 'res-detail',
  aids: 'res-aids',
  costs: 'res-costs',
  charts: 'res-charts',
  inputs: 'res-inputs',
} as const;
export type SectionKey = keyof typeof SECTION_IDS;

/** Brings a section into view and opens it when it is a folded block. */
export function scrollToSection(key: SectionKey) {
  const el = document.getElementById(SECTION_IDS[key]);
  if (!el) return;
  if (el instanceof HTMLDetailsElement) el.open = true;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}
