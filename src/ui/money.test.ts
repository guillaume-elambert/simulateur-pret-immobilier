import { expect, it } from 'vitest';
import { centsToEurosText, eurosToCents } from './money';

it('round-trips euros and cents without floats', () => {
  expect(eurosToCents('200 000')).toBe(20_000_000);
  expect(eurosToCents('1234,5')).toBe(123_450);
  expect(eurosToCents('0,07')).toBe(7);
  expect(eurosToCents('abc')).toBe(0);
  expect(centsToEurosText(123_450)).toBe('1234,50');
});
