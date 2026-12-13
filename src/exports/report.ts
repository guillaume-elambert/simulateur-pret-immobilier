/**
 * Text exports of a result (SPEC §9): CSV and Markdown. A result is frozen by exporting it (ADR-016), so a report
 * carries its date and the disclaimer. Pure: the UI builds a `Report` (already translated) and these functions
 * serialise it. No DOM, no storage, no secrets: a report only holds figures and labels.
 */
export interface Cell {
  /** Text shown in Markdown (already formatted for the language). */
  text: string;
  /** Raw number for CSV and spreadsheets (euros or percent, not cents); absent for text cells. */
  value?: number | null;
  /** What the number is, so that a spreadsheet can format it: euros, percent (3.95 means 3.95 %) or a plain number. */
  kind?: 'money' | 'percent' | 'number';
}
export interface Section {
  title: string;
  headers: string[];
  rows: Cell[][];
  note?: string;
}
export interface Report {
  title: string;
  /** e.g. "Computed on 13/12/2026 · scales at 13/12/2026". */
  subtitle: string;
  disclaimer: string;
  sections: Section[];
}

export const cell = (text: string, value?: number | null, kind?: Cell['kind']): Cell => {
  if (value === undefined) return { text };
  return kind === undefined ? { text, value } : { text, value, kind };
};

/** A Markdown table cell: pipes escaped, line breaks flattened. */
const mdCell = (s: string) => s.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');

export function toMarkdown(r: Report): string {
  const out = [`# ${r.title}`, '', `_${r.subtitle}_`, ''];
  for (const s of r.sections) {
    out.push(`## ${s.title}`, '');
    if (s.rows.length > 0) {
      out.push(`| ${s.headers.map(mdCell).join(' | ')} |`, `| ${s.headers.map(() => '---').join(' | ')} |`);
      for (const row of s.rows) out.push(`| ${row.map((c) => mdCell(c.text)).join(' | ')} |`);
      out.push('');
    }
    if (s.note) out.push(s.note, '');
  }
  out.push(`> ${r.disclaimer}`, '');
  return out.join('\n');
}

export interface CsvOptions {
  /** `fr`: semicolon and decimal comma (opens correctly in French spreadsheets); `en`: comma and decimal point. */
  locale: 'fr' | 'en';
}

/** Text starting with one of these is read as a formula by spreadsheets: it is prefixed with an apostrophe. */
const FORMULA_START = /^[=+\-@\t\r]/;

export function toCsv(r: Report, { locale }: CsvOptions): string {
  const sep = locale === 'fr' ? ';' : ',';
  const num = (v: number) => {
    const r2 = Math.round(v * 100) / 100;
    const s = Number.isInteger(r2) ? String(r2) : r2.toFixed(2);
    return locale === 'fr' ? s.replace('.', ',') : s;
  };
  const quote = (s: string) => (/["\n\r;,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const text = (s: string) => quote(FORMULA_START.test(s) ? `'${s}` : s);
  const line = (cells: string[]) => cells.join(sep);
  const out = [line([text(r.title)]), line([text(r.subtitle)])];
  for (const s of r.sections) {
    out.push('', line([text(s.title)]), line(s.headers.map(text)));
    for (const row of s.rows) {
      out.push(
        line(
          row.map((c) => (typeof c.value === 'number' ? num(c.value) : text(c.value === null ? '' : c.text))),
        ),
      );
    }
    if (s.note) out.push(line([text(s.note)]));
  }
  out.push('', line([text(r.disclaimer)]));
  // BOM so that spreadsheets read the file as UTF-8; CRLF as in RFC 4180.
  return `﻿${out.join('\r\n')}\r\n`;
}

/** File name safe on every system: `name-2026-12-13.csv`. */
export function reportFileName(name: string, day: string, ext: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `${slug || 'simulation'}-${day}.${ext}`;
}
