import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { cell, type Report } from './report';
import { buildXlsx, columnName, sheetName, xml } from './xlsx';

const report: Report = {
  title: 'Mon projet <A & B>',
  subtitle: 'Calculé le 13/12/2026',
  disclaimer: 'Simulation indicative, pas un conseil.',
  sections: [
    {
      title: 'Projet',
      headers: ['Poste', 'Montant'],
      rows: [
        [cell('Coût du projet'), cell('250 000,00 €', 250000, 'money')],
        [cell('=HYPERLINK("http://evil")'), cell('à confirmer', null)],
      ],
    },
    {
      title: 'Comparaison : 10/15 ans?',
      headers: ['Durée', 'Taux', 'Mensualité'],
      rows: [
        [cell('20 ans', 20, 'number'), cell('3,95 %', 3.95, 'percent'), cell('1 500,00 €', 1500, 'money')],
      ],
      note: 'Note de bas de tableau',
    },
  ],
};

/** Throws unless the document has balanced tags, quoted attributes and only the five predefined entities. */
function assertWellFormed(doc: string) {
  const body = doc.replace(/^<\?xml[^>]*\?>\s*/, '');
  expect(body.replace(/&(amp|lt|gt|quot|apos);/g, '')).not.toMatch(/&/);
  const stack: string[] = [];
  let roots = 0;
  for (const m of body.matchAll(/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>/g)) {
    const [, close, name, , selfClose] = m;
    if (close) expect(stack.pop()).toBe(name);
    else if (!selfClose) {
      if (stack.length === 0) roots += 1;
      stack.push(name!);
    } else if (stack.length === 0) roots += 1;
  }
  expect(stack).toEqual([]);
  expect(roots).toBe(1);
  // Nothing but tags and text: no stray "<" left once the tags are removed.
  expect(body.replace(/<[^>]*>/g, '')).not.toMatch(/[<>]/);
}

const parts = (b: Uint8Array) =>
  Object.fromEntries(Object.entries(unzipSync(b)).map(([k, v]) => [k, strFromU8(v)]));

describe('buildXlsx', () => {
  const files = parts(buildXlsx(report, 'Infos'));

  it('contains the parts of a valid workbook, all well-formed XML', () => {
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/workbook.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
      'xl/worksheets/sheet3.xml',
    ]);
    for (const [name, content] of Object.entries(files)) {
      assertWellFormed(content);
      expect(content, name).toMatch(/^<\?xml version="1.0"/);
    }
  });

  it('names one sheet per section (valid names) plus the info sheet', () => {
    const names = [...files['xl/workbook.xml']!.matchAll(/<sheet name="([^"]*)"/g)].map((m) => m[1]);
    expect(names).toEqual(['Projet', 'Comparaison   10 15 ans', 'Infos']);
  });

  it('writes amounts and rates as typed numbers with a format, not as text', () => {
    const s1 = files['xl/worksheets/sheet1.xml']!;
    expect(s1).toContain('<c r="B2" s="2"><v>250000</v></c>');
    const s2 = files['xl/worksheets/sheet2.xml']!;
    expect(s2).toContain('<c r="A2" s="4"><v>20</v></c>');
    expect(s2).toContain('<c r="B2" s="3"><v>0.0395</v></c>');
    expect(s2).toContain('<c r="C2" s="2"><v>1500</v></c>');
  });

  it('keeps an unknown amount and any text as text, never as a formula', () => {
    const s1 = files['xl/worksheets/sheet1.xml']!;
    expect(s1).toContain('t="inlineStr"');
    expect(s1).toContain('=HYPERLINK(&quot;http://evil&quot;)');
    expect(s1).not.toMatch(/<f[ >]/);
    expect(s1).toContain('à confirmer');
  });

  it('freezes the header row, widens columns and keeps the note under the table', () => {
    const s2 = files['xl/worksheets/sheet2.xml']!;
    expect(s2).toContain('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>');
    expect(s2).toContain('<col min="1" max="1"');
    expect(s2).toContain('Note de bas de tableau');
  });

  it('carries the title, date and disclaimer on the info sheet, escaped', () => {
    const s3 = files['xl/worksheets/sheet3.xml']!;
    expect(s3).toContain('Mon projet &lt;A &amp; B&gt;');
    expect(s3).toContain('Calculé le 13/12/2026');
    expect(s3).toContain('Simulation indicative');
  });

  it('is deterministic', () => {
    expect(buildXlsx(report)).toEqual(buildXlsx(report));
  });
});

describe('helpers', () => {
  it('names columns like a spreadsheet', () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(columnName)).toEqual([
      'A',
      'B',
      'Z',
      'AA',
      'AB',
      'AZ',
      'BA',
      'ZZ',
      'AAA',
    ]);
  });
  it('makes sheet names Excel accepts: 31 characters, no forbidden character, unique', () => {
    expect(sheetName('A/B:C*D?E[F]G\\H', [])).toBe('A B C D E F G H');
    expect(sheetName('x'.repeat(40), [])).toHaveLength(31);
    expect(sheetName('Projet', ['projet'])).toBe('Projet (2)');
    expect(sheetName('x'.repeat(40), ['x'.repeat(31)])).toHaveLength(31);
    expect(sheetName('', [])).toBe('Sheet');
  });
  it('drops characters XML forbids and escapes the markup ones', () => {
    expect(xml('a\u0000b\u0008c<&>"\'')).toBe('abc&lt;&amp;&gt;&quot;&apos;');
  });
});
