import { expect, it } from 'vitest';
import { parseHash } from './router';

it('parses hash routes', () => {
  expect(parseHash('')).toEqual({ name: 'home' });
  expect(parseHash('#/storage')).toEqual({ name: 'storage' });
  expect(parseHash('#/sim/abc')).toEqual({ name: 'editor', id: 'abc' });
  expect(parseHash('#/sim/abc/results')).toEqual({ name: 'results', id: 'abc' });
});
