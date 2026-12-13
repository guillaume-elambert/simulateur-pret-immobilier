import { strToU8, zlibSync } from 'fflate';
import { FIRST_CODE, HELVETICA, HELVETICA_BOLD } from './pdfFonts';
import type { Cell, Report, Section } from './report';

/**
 * PDF report written by hand (ADR-005): PDF 1.4, the standard fonts Helvetica and Helvetica-Bold (nothing embedded,
 * so the file stays a few kilobytes), A4, text laid out with the fonts' real metrics so that lines break where they
 * are drawn. Tables repeat their header on every page; every page carries the disclaimer and its number. Pure: the
 * creation date is a parameter, bytes in, bytes out.
 *
 * Characters outside Windows-1252 (the encoding of the standard fonts) are replaced by an ASCII look-alike or "?".
 */
type Font = 'regular' | 'bold';
const METRICS: Record<Font, readonly number[]> = { regular: HELVETICA, bold: HELVETICA_BOLD };

const CP1252_HIGH: Record<number, number> = {
  0x20ac: 0x80,
  0x201a: 0x82,
  0x0192: 0x83,
  0x201e: 0x84,
  0x2026: 0x85,
  0x2020: 0x86,
  0x2021: 0x87,
  0x02c6: 0x88,
  0x2030: 0x89,
  0x0160: 0x8a,
  0x2039: 0x8b,
  0x0152: 0x8c,
  0x017d: 0x8e,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95,
  0x2013: 0x96,
  0x2014: 0x97,
  0x02dc: 0x98,
  0x2122: 0x99,
  0x0161: 0x9a,
  0x203a: 0x9b,
  0x0153: 0x9c,
  0x017e: 0x9e,
  0x0178: 0x9f,
};
const LOOK_ALIKE: Record<number, string> = {
  0x2264: '<=',
  0x2265: '>=',
  0x2192: '->',
  0x2190: '<-',
  0x2212: '-',
  0x2011: '-',
  0x2010: '-',
  0x2032: "'",
  0x2033: '"',
};
/** Spaces that must not break a line (narrow no-break space is what `Intl` puts in French amounts). */
const SPACES = new Set([0x00a0, 0x2002, 0x2003, 0x2007, 0x2009, 0x200a, 0x202f, 0x3000, 0x09]);
const INVISIBLE = new Set([0x200b, 0x200c, 0x200d, 0x2060, 0xfeff, 0x00ad]);
const NEWLINE = 10;
const SPACE = 32;

/** Text → Windows-1252 codes. Line feeds are kept (they end a line); other spaces become one unbreakable space. */
export function encode(s: string): number[] {
  const out: number[] = [];
  for (const ch of s.normalize('NFC')) {
    const cp = ch.codePointAt(0)!;
    if (cp === NEWLINE || cp === 0x2028 || cp === 0x2029) out.push(NEWLINE);
    else if (SPACES.has(cp)) out.push(NBSP);
    else if (INVISIBLE.has(cp)) continue;
    else if (cp >= 0x20 && cp <= 0x7e) out.push(cp);
    else if (cp >= 0xa1 && cp <= 0xff) out.push(cp);
    else if (CP1252_HIGH[cp] !== undefined) out.push(CP1252_HIGH[cp]!);
    else if (LOOK_ALIKE[cp] !== undefined) out.push(...[...LOOK_ALIKE[cp]!].map((c) => c.charCodeAt(0)));
    else if (cp >= 0x20) out.push(0x3f);
  }
  return out;
}
/** Code used inside a word for a space that must not break: drawn as a space, never split on. */
const NBSP = 0xa0;

const glyph = (code: number, font: Font) =>
  code === NBSP ? METRICS[font][SPACE - FIRST_CODE]! : (METRICS[font][code - FIRST_CODE] ?? 0);

/** Width in points of `codes` at `size`. */
export function textWidth(codes: readonly number[], font: Font, size: number): number {
  let w = 0;
  for (const c of codes) w += c < FIRST_CODE ? 0 : glyph(c, font);
  return (w * size) / 1000;
}

const splitOn = (codes: readonly number[], sep: number): number[][] => {
  const parts: number[][] = [[]];
  for (const c of codes) {
    if (c === sep) parts.push([]);
    else parts[parts.length - 1]!.push(c);
  }
  return parts;
};

/** Greedy line breaking at spaces; a word wider than the line is cut by characters. Never returns zero lines. */
export function wrap(codes: readonly number[], font: Font, size: number, maxWidth: number): number[][] {
  const lines: number[][] = [];
  const w = (c: readonly number[]) => textWidth(c, font, size);
  const spaceW = w([SPACE]);
  for (const paragraph of splitOn(codes, NEWLINE)) {
    let line: number[] = [];
    let lineW = 0;
    for (const word of splitOn(paragraph, SPACE)) {
      if (word.length === 0) continue;
      const ww = w(word);
      if (line.length > 0 && lineW + spaceW + ww <= maxWidth) {
        line.push(SPACE, ...word);
        lineW += spaceW + ww;
        continue;
      }
      if (line.length > 0) lines.push(line);
      line = [];
      lineW = 0;
      if (ww <= maxWidth) {
        line = [...word];
        lineW = ww;
        continue;
      }
      for (const c of word) {
        const cw = w([c]);
        if (line.length > 0 && lineW + cw > maxWidth) {
          lines.push(line);
          line = [];
          lineW = 0;
        }
        line.push(c);
        lineW += cw;
      }
    }
    lines.push(line);
  }
  return lines;
}

// --- layout -------------------------------------------------------------------------------------------------------

const num = (n: number) => String(Math.round(n * 100) / 100);
const hex = (codes: readonly number[]) =>
  codes.map((c) => (c === NBSP ? SPACE : c).toString(16).padStart(2, '0')).join('');
/** PDF text string for metadata: UTF-16BE with a byte-order mark, as hexadecimal. */
const utf16 = (s: string) => {
  let out = 'FEFF';
  for (let i = 0; i < s.length; i += 1) out += s.charCodeAt(i).toString(16).padStart(4, '0');
  return `<${out}>`;
};

const PAD_H = 4;
const PAD_V = 3;
const LEADING = 1.25;
const GREY_TEXT = 0.35;
/** A column header can be this wide (points) before it is allowed to wrap instead of widening its column. */
const HEADER_FREE_WIDTH = 70;
const WIDE_FROM = 6; // columns: from this many, the page turns landscape

interface Page {
  ops: string[];
}

class Layout {
  readonly pages: Page[] = [];
  readonly W: number;
  readonly H: number;
  readonly margin: number;
  readonly contentW: number;
  readonly footerLines: number[][];
  readonly bottom: number;
  /** Distance from the top of the page. */
  y = 0;

  constructor(landscape: boolean, disclaimer: string) {
    this.W = landscape ? 841.89 : 595.28;
    this.H = landscape ? 595.28 : 841.89;
    this.margin = landscape ? 36 : 42;
    this.contentW = this.W - 2 * this.margin;
    this.footerLines = wrap(encode(disclaimer), 'regular', 7, this.contentW - 60);
    this.bottom = this.H - this.margin - (this.footerLines.length * 7 * LEADING + 10);
    this.newPage();
  }

  /** The page being drawn on. */
  private current!: Page;

  get page() {
    return this.current;
  }

  newPage() {
    this.current = { ops: [] };
    this.pages.push(this.current);
    this.y = this.margin;
  }

  /** Starts a new page unless `height` still fits on this one. */
  ensure(height: number) {
    if (this.y + height > this.bottom && this.y > this.margin) this.newPage();
  }

  text(x: number, top: number, codes: readonly number[], font: Font, size: number, grey = 0) {
    if (codes.length === 0) return;
    const baseline = this.H - (top + size);
    this.page.ops.push(
      `${num(grey)} g BT /F${font === 'bold' ? 2 : 1} ${num(size)} Tf ${num(x)} ${num(baseline)} Td <${hex(codes)}> Tj ET`,
    );
  }

  rect(x: number, top: number, w: number, h: number, grey: number) {
    this.page.ops.push(`${num(grey)} g ${num(x)} ${num(this.H - top - h)} ${num(w)} ${num(h)} re f`);
  }

  hline(x1: number, x2: number, top: number, grey: number, weight = 0.5) {
    const y = num(this.H - top);
    this.page.ops.push(`${num(grey)} G ${num(weight)} w ${num(x1)} ${y} m ${num(x2)} ${y} l S`);
  }

  paragraph(text: string, font: Font, size: number, grey = 0, x = this.margin, width = this.contentW) {
    const lines = wrap(encode(text), font, size, width);
    for (const line of lines) {
      this.ensure(size * LEADING);
      this.text(x, this.y, line, font, size, grey);
      this.y += size * LEADING;
    }
  }

  /** Disclaimer and page number at the bottom of every page, once the number of pages is known. */
  footers() {
    const total = this.pages.length;
    const top = this.H - this.margin - (this.footerLines.length * 7 * LEADING + 4);
    this.pages.forEach((p, i) => {
      this.current = p;
      this.hline(this.margin, this.W - this.margin, top - 3, 0.75);
      this.footerLines.forEach((line, k) =>
        this.text(this.margin, top + k * 7 * LEADING, line, 'regular', 7, GREY_TEXT),
      );
      const label = encode(`${i + 1} / ${total}`);
      this.text(this.W - this.margin - textWidth(label, 'regular', 8), top, label, 'regular', 8, GREY_TEXT);
    });
  }
}

function columnWidths(section: Section, size: number, available: number): number[] {
  const n = section.headers.length;
  const natural: number[] = [];
  const minimum: number[] = [];
  for (let c = 0; c < n; c += 1) {
    let nat = 0;
    let min = 0;
    const measure = (t: string, font: Font) => {
      let widest = 0;
      for (const para of splitOn(encode(t), NEWLINE)) {
        widest = Math.max(widest, textWidth(para, font, size));
        for (const word of splitOn(para, SPACE))
          min = Math.max(min, Math.min(textWidth(word, font, size), 70));
      }
      return widest;
    };
    for (const r of section.rows) nat = Math.max(nat, measure(r[c]?.text ?? '', 'regular'));
    // A long title may wrap over several lines rather than make its column wider than its figures.
    nat = Math.max(nat, Math.min(measure(section.headers[c]!, 'bold'), HEADER_FREE_WIDTH));
    natural.push(nat + 2 * PAD_H + 1);
    minimum.push(min + 2 * PAD_H + 1);
  }
  const sumNat = natural.reduce((a, b) => a + b, 0);
  if (sumNat <= available) return natural.map((w) => (w * available) / sumNat);
  const sumMin = minimum.reduce((a, b) => a + b, 0);
  if (sumMin >= available) return minimum.map((w) => (w * available) / sumMin);
  const spare = available - sumMin;
  const demand = natural.map((w, i) => w - minimum[i]!);
  const sumDemand = demand.reduce((a, b) => a + b, 0);
  return minimum.map((w, i) => w + (spare * demand[i]!) / sumDemand);
}

const isNumeric = (section: Section, c: number) =>
  section.rows.length > 0 && section.rows.every((r) => (r[c] as Cell | undefined)?.value !== undefined);

function drawSection(L: Layout, section: Section) {
  const n = section.headers.length;
  const size = n >= WIDE_FROM ? 7.5 : 9;
  // A two-column list (label, amount) stays compact instead of stretching over the whole page.
  const tableW = n <= 2 ? Math.min(L.contentW, 380) : L.contentW;
  const widths = columnWidths(section, size, tableW);
  const numeric = section.headers.map((_, c) => isNumeric(section, c));
  const xs = widths.reduce<number[]>((acc, w, i) => [...acc, (acc[i] ?? L.margin) + w], [L.margin]);

  const cellLines = (text: string, c: number, font: Font) =>
    wrap(encode(text), font, size, widths[c]! - 2 * PAD_H);
  const rowHeight = (lines: number[][][]) =>
    Math.max(...lines.map((l) => l.length), 1) * size * LEADING + 2 * PAD_V;

  const headerLines = section.headers.map((h, c) => cellLines(h, c, 'bold'));
  const headerH = rowHeight(headerLines);
  const drawHeader = () => {
    L.rect(L.margin, L.y, tableW, headerH, 0.92);
    headerLines.forEach((lines, c) =>
      lines.forEach((line, k) => {
        const x = numeric[c] ? xs[c + 1]! - PAD_H - textWidth(line, 'bold', size) : xs[c]! + PAD_H;
        L.text(x, L.y + PAD_V + k * size * LEADING, line, 'bold', size);
      }),
    );
    L.hline(L.margin, L.margin + tableW, L.y + headerH, 0.55);
    L.y += headerH;
  };

  const body = section.rows.map((row) =>
    section.headers.map((_, c) => cellLines(row[c]?.text ?? '', c, 'regular')),
  );
  // The heading is never left alone at the bottom of a page: it needs the header row and the first row after it.
  L.y += 6;
  L.ensure(11 * LEADING + 4 + headerH + (body[0] ? rowHeight(body[0]) : 0));
  L.paragraph(section.title, 'bold', 11);
  L.y += 4;
  drawHeader();
  body.forEach((lines) => {
    const h = rowHeight(lines);
    if (L.y + h > L.bottom && L.y > L.margin) {
      L.newPage();
      drawHeader();
    }
    lines.forEach((cellOf, c) =>
      cellOf.forEach((line, k) => {
        const x = numeric[c] ? xs[c + 1]! - PAD_H - textWidth(line, 'regular', size) : xs[c]! + PAD_H;
        L.text(x, L.y + PAD_V + k * size * LEADING, line, 'regular', size);
      }),
    );
    L.hline(L.margin, L.margin + tableW, L.y + h, 0.82);
    L.y += h;
  });
  if (section.note) {
    L.y += 4;
    L.paragraph(section.note, 'regular', 8, GREY_TEXT);
  }
  L.y += 8;
}

// --- file ---------------------------------------------------------------------------------------------------------

export interface PdfOptions {
  /** BCP 47 tag of the document language ("fr", "en"). */
  lang: string;
  /** ISO date-time written in the metadata; omitted when absent (the file then only depends on the report). */
  created?: string;
}

export function buildPdf(report: Report, options: PdfOptions): Uint8Array {
  const landscape = report.sections.some((s) => s.headers.length >= WIDE_FROM);
  const L = new Layout(landscape, report.disclaimer);
  L.paragraph(report.title, 'bold', 16);
  L.y += 2;
  L.paragraph(report.subtitle, 'regular', 9, GREY_TEXT);
  L.y += 6;
  for (const section of report.sections) drawSection(L, section);
  L.footers();

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let offset = 0;
  const push = (u: Uint8Array) => {
    chunks.push(u);
    offset += u.length;
  };
  const object = (id: number, dict: string, stream?: Uint8Array) => {
    offsets[id] = offset;
    push(strToU8(`${id} 0 obj\n`));
    if (stream) {
      push(strToU8(`<< ${dict} /Length ${stream.length} >>\nstream\n`));
      push(stream);
      push(strToU8('\nendstream\nendobj\n'));
    } else push(strToU8(`${dict}\nendobj\n`));
  };

  push(
    new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a,
    ]),
  );
  const pageId = (i: number) => 6 + 2 * i;
  const lang = options.lang.replace(/[^A-Za-z-]/g, '') || 'en';
  object(
    1,
    `<< /Type /Catalog /Pages 2 0 R /Lang (${lang}) /ViewerPreferences << /DisplayDocTitle true >> >>`,
  );
  object(
    2,
    `<< /Type /Pages /Count ${L.pages.length} /Kids [${L.pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>`,
  );
  object(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  object(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const m = options.created?.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/);
  const date = m ? ` /CreationDate (D:${m[1]}${m[2]}${m[3]}${m[4]}${m[5]}${m[6]}Z)` : '';
  object(5, `<< /Title ${utf16(report.title)} /Producer ${utf16('Simulateur d’achat immobilier')}${date} >>`);
  L.pages.forEach((p, i) => {
    object(
      pageId(i),
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(L.W)} ${num(L.H)}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageId(i) + 1} 0 R >>`,
    );
    object(pageId(i) + 1, '/Filter /FlateDecode', zlibSync(strToU8(p.ops.join('\n')), { level: 9 }));
  });

  const size = pageId(L.pages.length - 1) + 2;
  const xref = offset;
  let table = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let id = 1; id < size; id += 1) table += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  push(strToU8(`${table}trailer\n<< /Size ${size} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`));

  const out = new Uint8Array(offset);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
