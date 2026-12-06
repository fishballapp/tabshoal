import { describe, expect, it } from 'vitest';
import { sortBy } from './sortBy';

describe('sortBy', () => {
  it('sorts numerically rather than lexicographically', () => {
    expect(sortBy(item => item.n, [{ n: 10 }, { n: 2 }, { n: 1 }])).toEqual([
      { n: 1 },
      { n: 2 },
      { n: 10 },
    ]);
    expect(sortBy(item => item, [])).toEqual([]);
  });

  it('sorts by a string key in ascending order', () => {
    expect(sortBy(item => item.key, [{ key: 'b' }, { key: 'a' }, { key: 'c' }])).toEqual([
      { key: 'a' },
      { key: 'b' },
      { key: 'c' },
    ]);
  });

  it('returns a new array without mutating the input', () => {
    const items = [{ n: 3 }, { n: 1 }];
    const sorted = sortBy(item => item.n, items);
    expect(items).toEqual([{ n: 3 }, { n: 1 }]);
    expect(sorted).not.toBe(items);
  });

  it('preserves input order for equal keys', () => {
    const first = { id: 1, key: 'x' };
    const second = { id: 2, key: 'x' };
    expect(sortBy(item => item.key, [first, second])).toEqual([first, second]);
  });
});
