import { expect, it } from 'vitest';
import { niceTop } from '../../src/ui/conclusions';
import { count, leftOver } from '../../src/ui/wording';

it.each([
  [9_300, 10_000],
  [2_000, 2_000],
  [2_001, 5_000],
  [0, 1],
])('tops a chart of %i with %i', (value, top) => expect(niceTop(value)).toBe(top));

it('says left or short, and counts one thing as one', () => {
  expect(leftOver(4_000)).toBe('€40 left');
  expect(leftOver(-4_000)).toBe('€40 short');
  expect(count(1, 'payment is', 'payments are')).toBe('1 payment is');
  expect(count(2, 'payment is', 'payments are')).toBe('2 payments are');
});
