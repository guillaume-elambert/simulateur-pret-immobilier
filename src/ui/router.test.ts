import { expect, it } from 'vitest';
import { parseHash } from './router';

it('parses hash routes', () => {
  expect(parseHash('')).toEqual({ name: 'home' });
  expect(parseHash('#/storage')).toEqual({ name: 'storage' });
  expect(parseHash('#/trash')).toEqual({ name: 'trash' });
  expect(parseHash('#/compare/a,b')).toEqual({ name: 'compare', ids: ['a', 'b'] });
  expect(parseHash('#/sim/abc')).toEqual({ name: 'editor', id: 'abc' });
  expect(parseHash('#/sim/abc/results')).toEqual({ name: 'results', id: 'abc' });
  expect(parseHash('#/shared/1.ab-_c')).toEqual({ name: 'shared', payload: '1.ab-_c' });
  expect(parseHash('#/shared')).toEqual({ name: 'shared', payload: '' });
});
