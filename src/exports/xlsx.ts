import { strToU8, zipSync } from 'fflate';
import type { Cell, Report } from './report';

/**
 * Excel workbook (.xlsx) written by hand (ADR-005): a zip of a few XML parts, no spreadsheet library. One sheet per
 * section of the report plus an "Info" sheet (title, date, disclaimer). Numbers are real numbers with a format
 * (euros, percent), text is stored as text (a cell starting with "=" is never a formula), the header row is frozen.
 * Pure: bytes in, bytes out.
 */
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** Style ids of `styles.xml` below. */
const STYLE = { text: 0, header: 1, money: 2, percent: 3, number: 4, wrap: 5, title: 6 } as const;

/** XML text: the five markup characters escaped, characters XML 1.0 forbids dropped. */
export function xml(s: string): string {
  return s
    .replace(/[^\u0009\u000A\u000D -퟿-�\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** 0 → A, 25 → Z, 26 → AA. */
export function columnName(index: number): string {
  let n = index;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

/** A sheet name Excel accepts: at most 31 characters, none of `[]:*?/\`, unique among `taken` (case-insensitive). */
export function sheetName(raw: string, taken: readonly string[]): string {
  const base =
    raw
      .replace(/[[\]:*?/\\]/g, ' ')
      .replace(/^'+|'+$/g, '')
      .trim()
      .slice(0, 31) || 'Sheet';
  let name = base;
  for (let i = 2; taken.some((t) => t.toLowerCase() === name.toLowerCase()); i += 1) {
    const suffix = ` (${i})`;
    name = base.slice(0, 31 - suffix.length) + suffix;
  }
  return name;
}

const text = (ref: string, value: string, style: number) =>
  `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;

function cellXml(ref: string, c: Cell): string {
  if (typeof c.value === 'number' && Number.isFinite(c.value)) {
    // Percent cells hold 3.95 for 3.95 %: Excel's percent format wants the fraction.
    const v = c.kind === 'percent' ? c.value / 100 : c.value;
    const style = c.kind === 'money' ? STYLE.money : c.kind === 'percent' ? STYLE.percent : STYLE.number;
    return `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
  }
  // A number that is not known ("to be confirmed") stays visible as text.
  return text(ref, c.text, STYLE.text);
}

interface Sheet {
  name: string;
  rows: string[];
  widths: number[];
  /** Rows above the first data row that must stay visible when scrolling. */
  frozen: number;
}

function table(name: string, headers: string[], body: Cell[][], note?: string): Sheet {
  const width = (len: number) => Math.min(60, Math.max(10, len + 2));
  const widths = headers.map((h) => width(h.length));
  const rows: string[] = [];
  rows.push(`<row r="1">${headers.map((h, i) => text(`${columnName(i)}1`, h, STYLE.header)).join('')}</row>`);
  body.forEach((row, r) => {
    const n = r + 2;
    row.forEach((c, i) => {
      widths[i] = Math.max(widths[i] ?? 10, width(c.text.length));
    });
    rows.push(`<row r="${n}">${row.map((c, i) => cellXml(`${columnName(i)}${n}`, c)).join('')}</row>`);
  });
  if (note) rows.push(`<row r="${body.length + 3}">${text(`A${body.length + 3}`, note, STYLE.text)}</row>`);
  return { name, rows, widths, frozen: 1 };
}

function sheetXml(s: Sheet): string {
  const pane =
    s.frozen > 0
      ? `<pane ySplit="${s.frozen}" topLeftCell="A${s.frozen + 1}" activePane="bottomLeft" state="frozen"/>`
      : '';
  const cols = s.widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${s.rows.join('')}</sheetData></worksheet>`
  );
}

const STYLES_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
  `<styleSheet xmlns="${NS}">` +
  `<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/></numFmts>` +
  `<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font>` +
  `<font><b/><sz val="11"/><name val="Calibri"/></font>` +
  `<font><b/><sz val="14"/><name val="Calibri"/></font></fonts>` +
  `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="FFE8E8E8"/><bgColor indexed="64"/></patternFill></fill></fills>` +
  `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="7">` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
  `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>` +
  `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
  `<xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>` +
  `<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
  `</cellXfs>` +
  `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

export function buildXlsx(report: Report, infoSheetName = 'Info'): Uint8Array {
  const names: string[] = [];
  const sheets: Sheet[] = report.sections.map((s) => {
    const name = sheetName(s.title, names);
    names.push(name);
    return table(name, s.headers, s.rows, s.note);
  });
  const infoName = sheetName(infoSheetName, names);
  sheets.push({
    name: infoName,
    rows: [
      `<row r="1">${text('A1', report.title, STYLE.title)}</row>`,
      `<row r="2">${text('A2', report.subtitle, STYLE.text)}</row>`,
      `<row r="4">${text('A4', report.disclaimer, STYLE.text)}</row>`,
    ],
    widths: [Math.min(120, Math.max(40, report.disclaimer.length + 2))],
    frozen: 0,
  });

  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
        sheets
          .map(
            (_, i) =>
              `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join('') +
        `</Types>`,
    ),
    '_rels/.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="${REL_NS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    'xl/workbook.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<workbook xmlns="${NS}" xmlns:r="${REL_NS}"><sheets>` +
        sheets
          .map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
          .join('') +
        `</sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        sheets
          .map(
            (_, i) =>
              `<Relationship Id="rId${i + 1}" Type="${REL_NS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
          )
          .join('') +
        `<Relationship Id="rId${sheets.length + 1}" Type="${REL_NS}/styles" Target="styles.xml"/></Relationships>`,
    ),
    'xl/styles.xml': strToU8(STYLES_XML),
  };
  sheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(s));
  });
  return zipSync(files, { level: 6 });
}
