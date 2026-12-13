import { strFromU8, unzlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildPdf, encode, textWidth, wrap } from './pdf';
import { cell, type Report } from './report';

const decode = (codes: readonly number[]) => String.fromCharCode(...codes.map((c) => (c === 0xa0 ? 32 : c)));

const makeReport = (rows: number, columns = 2): Report => ({
  title: 'Rapport – Appartement à Lyon',
  subtitle: 'Calculé le 13/12/2026',
  disclaimer: 'Simulation indicative, ni conseil financier ni offre de prêt.',
  sections: [
    {
      title: 'Comparaison',
      headers: Array.from({ length: columns }, (_, c) => `Colonne ${c + 1}`),
      rows: Array.from({ length: rows }, (_, r) =>
        Array.from({ length: columns }, (_, c) =>
          c === 0 ? cell(`Ligne ${r + 1}`) : cell(`${r * 100} €`, r * 100, 'money'),
        ),
      ),
      note: 'Une note sous le tableau.',
    },
  ],
});

const latin1 = (b: Uint8Array) => Array.from(b, (x) => String.fromCharCode(x)).join('');

/** Content streams of the file, decompressed. */
function streams(pdf: Uint8Array): string[] {
  const text = latin1(pdf);
  const out: string[] = [];
  for (const m of text.matchAll(/>>\nstream\n/g)) {
    const start = m.index! + m[0].length;
    const end = text.indexOf('\nendstream', start);
    out.push(strFromU8(unzlibSync(pdf.subarray(start, end))));
  }
  return out;
}

/** The text drawn on a page (hex strings of the Tj operators). */
const drawn = (stream: string) =>
  [...stream.matchAll(/<([0-9a-f]*)> Tj/g)].map((m) =>
    decode((m[1]!.match(/../g) ?? []).map((h) => parseInt(h, 16))),
  );

describe('encode', () => {
  it('keeps ASCII and Latin-1, maps Windows-1252 extras, and replaces what the fonts lack', () => {
    expect(decode(encode('Écoute à Lyon'))).toBe('Écoute à Lyon');
    expect(encode('€')).toEqual([0x80]);
    expect(encode('l’été – 5 €')).toEqual(
      [...'l']
        .map((c) => c.charCodeAt(0))
        .concat([0x92, 0xe9, 0x74, 0xe9, 0x20, 0x96, 0x20, 0x35, 0x20, 0x80]),
    );
    expect(decode(encode('a ≤ b → c'))).toBe('a <= b -> c');
    expect(decode(encode('日本'))).toBe('??');
  });
  it('turns every kind of space except the plain one into an unbreakable space', () => {
    expect(encode('1 000 €').filter((c) => c === 0xa0)).toHaveLength(2);
    expect(encode('a​b')).toEqual([0x61, 0x62]);
  });
});

describe('wrap', () => {
  it('breaks at spaces and never exceeds the width', () => {
    const codes = encode(
      'Taux d’endettement supérieur à 35 % ; reste à vivre inférieur au seuil de référence',
    );
    const lines = wrap(codes, 'regular', 9, 120);
    expect(lines.length).toBeGreaterThan(2);
    for (const l of lines) expect(textWidth(l, 'regular', 9)).toBeLessThanOrEqual(120);
    expect(lines.map(decode).join(' ')).toBe(decode(codes));
  });
  it('cuts a word that is wider than the line (a URL) by characters', () => {
    const url = 'https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006074096/LEGISCTA000006159954/';
    const lines = wrap(encode(url), 'regular', 8, 100);
    for (const l of lines) expect(textWidth(l, 'regular', 8)).toBeLessThanOrEqual(100);
    expect(lines.map(decode).join('')).toBe(url);
  });
  it('keeps an amount in one piece and honours line feeds', () => {
    const lines = wrap(encode('Total 250 000 €\nsuite'), 'regular', 9, 60);
    expect(lines.map(decode)).toEqual(['Total', '250 000 \u0080', 'suite']); // 0x80 is the euro sign in Windows-1252
  });
  it('measures with the real metrics: bold is wider, digits are 556/1000 em', () => {
    expect(textWidth(encode('0'), 'regular', 10)).toBeCloseTo(5.56);
    expect(textWidth(encode('Montant'), 'bold', 10)).toBeGreaterThan(
      textWidth(encode('Montant'), 'regular', 10),
    );
    expect(wrap([], 'regular', 9, 50)).toEqual([[]]);
  });
});

describe('buildPdf', () => {
  const opts = { lang: 'fr', created: '2026-12-13T10:00:00Z' };

  it('writes a well-formed file: header, trailer, and a cross-reference table that points at every object', () => {
    const pdf = buildPdf(makeReport(5), opts);
    const text = latin1(pdf);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.endsWith('%%EOF\n')).toBe(true);
    const startxref = Number(/startxref\n(\d+)\n%%EOF/.exec(text)![1]);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');
    const size = Number(/xref\n0 (\d+)\n/.exec(text)![1]);
    const entries = [...text.slice(startxref).matchAll(/(\d{10}) (\d{5}) ([nf]) \n/g)];
    expect(entries).toHaveLength(size);
    entries.slice(1).forEach((e, i) => {
      expect(text.slice(Number(e[1]), Number(e[1]) + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`);
    });
    expect(text).toContain(`/Size ${size}`);
  });

  it('declares the language, title and creation date, and uses only the standard fonts', () => {
    const text = latin1(buildPdf(makeReport(2), opts));
    expect(text).toContain('/Lang (fr)');
    expect(text).toContain('/CreationDate (D:20261213100000Z)');
    expect(text).toContain('/Title <FEFF');
    expect(text).toContain('/BaseFont /Helvetica ');
    expect(text).toContain('/BaseFont /Helvetica-Bold ');
    expect(text).not.toContain('/FontFile');
  });

  it('draws the title, the table, the note, the disclaimer and the page number', () => {
    const pdf = buildPdf(makeReport(3), opts);
    const all = streams(pdf).flatMap(drawn);
    expect(all).toContain('Rapport – Appartement à Lyon'.replace('–', '\u0096'));
    expect(all).toContain('Ligne 3');
    expect(all).toContain('200 \u0080');
    expect(all).toContain('Une note sous le tableau.');
    expect(all).toContain('Simulation indicative, ni conseil financier ni offre de prêt.');
    expect(all).toContain('1 / 1');
  });

  it('flows a long table over several pages, repeating the header and numbering the pages', () => {
    const pdf = buildPdf(makeReport(200), opts);
    const pages = streams(pdf);
    expect(pages.length).toBeGreaterThan(3);
    pages.forEach((p, i) => {
      const t = drawn(p);
      expect(t).toContain('Colonne 1'); // the header, on every page
      expect(t).toContain(`${i + 1} / ${pages.length}`);
      expect(t).toContain('Simulation indicative, ni conseil financier ni offre de prêt.');
    });
    const rows = pages.flatMap(drawn).filter((t) => /^Ligne \d+$/.test(t));
    expect(rows).toHaveLength(200); // none lost, none duplicated
    expect(new Set(rows).size).toBe(200);
  });

  it('turns the page to landscape for a wide table only', () => {
    const size = (b: Uint8Array) =>
      /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(latin1(b))!.slice(1).map(Number);
    const [pw, ph] = size(buildPdf(makeReport(2, 3), opts));
    const [lw, lh] = size(buildPdf(makeReport(2, 8), opts));
    expect(pw).toBeLessThan(ph!);
    expect(lw).toBeGreaterThan(lh!);
  });

  it('keeps every drawn line inside the margins', () => {
    const wide: Report = {
      ...makeReport(30, 11),
      sections: [
        {
          title: 'Aides',
          headers: ['Aide', 'Sources'],
          rows: [
            [
              cell('PTZ'),
              cell(
                'https://www.service-public.gouv.fr/particuliers/vosdroits/F10871/with/a/very/long/path/'.repeat(
                  4,
                ),
              ),
            ],
          ],
        },
        ...makeReport(30, 11).sections,
      ],
    };
    const pdf = buildPdf(wide, opts);
    const text = streams(pdf).join('\n');
    const W = 841.89;
    for (const m of text.matchAll(/\/F([12]) ([\d.]+) Tf ([\d.]+) [\d.]+ Td <([0-9a-f]*)>/g)) {
      const codes = (m[4]!.match(/../g) ?? []).map((h) => parseInt(h, 16));
      const right = Number(m[3]) + textWidth(codes, m[1] === '2' ? 'bold' : 'regular', Number(m[2]));
      expect(right).toBeLessThanOrEqual(W - 36 + 0.5);
      expect(Number(m[3])).toBeGreaterThanOrEqual(36 - 0.5);
    }
  });

  it('is deterministic and does not depend on the clock', () => {
    expect(buildPdf(makeReport(20), opts)).toEqual(buildPdf(makeReport(20), opts));
    expect(latin1(buildPdf(makeReport(2), { lang: 'en' }))).not.toContain('CreationDate');
  });

  it('survives a report without any row', () => {
    const r = makeReport(0);
    expect(() => buildPdf(r, opts)).not.toThrow();
    expect(streams(buildPdf(r, opts)).flatMap(drawn)).toContain('Colonne 1');
  });
});
