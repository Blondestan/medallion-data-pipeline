import { expect, it } from 'vitest';
import { niceTop } from '../../src/ui/conclusions';

it.each([
  [9_300, 10_000],
  [2_000, 2_000],
  [2_001, 5_000],
  [0, 1],
])('tops a chart of %i with %i', (value, top) => expect(niceTop(value)).toBe(top));
