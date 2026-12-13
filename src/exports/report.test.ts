import { describe, expect, it } from 'vitest';
import { cell, reportFileName, toCsv, toMarkdown, type Report } from './report';

const report: Report = {
  title: 'Résultats — Appart',
  subtitle: 'Calculé le 13/12/2026',
  disclaimer: 'Simulation indicative ; pas une offre de prêt.',
  sections: [
    {
      title: 'Durées',
      headers: ['Durée', 'Mensualité', 'Aides'],
      rows: [
        [cell('20 ans', 20), cell('1 234,56 €', 1234.5), cell('PTZ | PEL')],
        [cell('25 ans', 25), cell('—', null), cell('=HYPERLINK("x")')],
      ],
      note: 'Note',
    },
    { title: 'Vide', headers: ['A'], rows: [] },
  ],
};

describe('toMarkdown', () => {
  it('writes a table per section, escapes pipes, ends with the disclaimer', () => {
    const md = toMarkdown(report);
    expect(md).toContain('# Résultats — Appart');
    expect(md).toContain('| Durée | Mensualité | Aides |\n| --- | --- | --- |');
    expect(md).toContain('| 20 ans | 1 234,56 € | PTZ \\| PEL |');
    expect(md).toContain('## Vide');
    expect(md).toContain('\nNote\n');
    expect(md.trimEnd().endsWith('> Simulation indicative ; pas une offre de prêt.')).toBe(true);
  });
});

describe('toCsv', () => {
  it('uses semicolons and decimal commas in French, with a BOM and CRLF', () => {
    const csv = toCsv(report, { locale: 'fr' });
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toContain('Durée;Mensualité;Aides\r\n');
    expect(csv).toContain('20;1234,50;PTZ | PEL\r\n');
  });

  it('uses commas and decimal points in English, and quotes what needs it', () => {
    const csv = toCsv({ ...report, title: 'A, "B"' }, { locale: 'en' });
    expect(csv).toContain('"A, ""B"""');
    expect(csv).toContain('20,1234.50,PTZ | PEL');
  });

  it('empties null numbers and neutralises formulas', () => {
    const csv = toCsv(report, { locale: 'en' });
    expect(csv).toContain('25,,');
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
});

describe('reportFileName', () => {
  it('slugifies', () => {
    expect(reportFileName('Mon Appartement à Chambéry !', '2026-12-13', 'csv')).toBe(
      'mon-appartement-a-chambery-2026-12-13.csv',
    );
    expect(reportFileName('???', '2026-12-13', 'md')).toBe('simulation-2026-12-13.md');
  });
});
