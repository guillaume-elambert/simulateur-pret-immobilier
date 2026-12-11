import { describe, expect, it } from 'vitest';
import { buildIndex, normalize, search, type Row } from './search';

const rows: Row[] = [
  ['73065', 'Chambéry', ['73000'], 60000, 'B1', '73'],
  ['73011', 'Aix-les-Bains', ['73100'], 30000, 'B1', '73'],
  ['21571', 'Sainte-Colombe', ['21350'], 100, 'C', '21'],
  ['77434', 'Sainte-Colombe', ['77650'], 600, 'C', '77'],
  ['93066', 'Saint-Denis', ['93200', '93210'], 110000, 'A', '93'],
  ['13055', 'Marseille', ['13001', '13002'], 870000, 'A', '13'],
  ['97501', 'Miquelon-Langlade', ['97500'], 600, null, '975'],
];
const idx = buildIndex(rows);
const names = (q: string) => search(idx, q).map((c) => c.code);

describe('commune search', () => {
  it('ignores accents and case', () => expect(names('chambery')).toEqual(['73065']));
  it('finds by partial postal code (impossible with geo.api)', () => expect(names('730')).toEqual(['73065']));
  it('finds a commune by one of its several postal codes', () => expect(names('13002')).toEqual(['13055']));
  it('matches word prefixes and hyphenated names', () => expect(names('aix bains')).toEqual(['73011']));
  it('normalizes st/ste abbreviations', () => {
    expect(names('st denis')).toEqual(['93066']);
    expect(names('ste colombe')).toEqual(['77434', '21571']);
  });
  it('ranks homonyms by population', () => expect(names('sainte colombe')[0]).toBe('77434'));
  it('matches an exact INSEE code first', () => expect(names('73065')[0]).toBe('73065'));
  it('returns nothing under 2 characters and keeps overseas collectivities without a zone', () => {
    expect(search(idx, 'c')).toEqual([]);
    expect(search(idx, 'miquelon')[0]?.zone).toBeNull();
  });
  it('normalize', () => expect(normalize("L'Abergement-de-Varey")).toBe('l abergement de varey'));
});
