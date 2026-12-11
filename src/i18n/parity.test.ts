import { expect, it } from 'vitest';
import fr from './fr.json';
import en from './en.json';

const keys = (o: object, p = ''): string[] =>
  Object.entries(o)
    .flatMap(([k, v]) => (typeof v === 'object' && v ? keys(v, `${p}${k}.`) : [`${p}${k}`]))
    .sort();

it('FR and EN have the same keys', () => expect(keys(en)).toEqual(keys(fr)));
