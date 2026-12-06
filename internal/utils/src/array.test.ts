import { describe, expect, it } from 'vitest';
import { chunk, fuzzySort, limitMatches, moveItem, pickRandom, shuffled, uniqBy } from './array';

describe('moveItem', () => {
  it('moves an element forwards and backwards without mutating the input', () => {
    const items = ['a', 'b', 'c', 'd'];
    expect(moveItem(items, 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(items, 3, 1)).toEqual(['a', 'd', 'b', 'c']);
    expect(items).toEqual(['a', 'b', 'c', 'd']);
  });

  it('returns a fresh copy when fromIndex is out of range', () => {
    const items = ['a'];
    const result = moveItem(items, 5, 0);
    expect(result).toEqual(['a']);
    expect(result).not.toBe(items);
  });
});

describe('fuzzySort', () => {
  it('places substring matches before non-substrings and breaks ties by Levenshtein distance', () => {
    expect(fuzzySort('app', ['grape', 'pineapple', 'apricot', 'apple'])).toEqual([
      'apple',
      'pineapple',
      'grape',
      'apricot',
    ]);
  });

  it('orders non-substring options by ascending Levenshtein distance', () => {
    expect(fuzzySort('hat', ['fish', 'boat', 'bat'])).toEqual(['bat', 'boat', 'fish']);
  });

  it('matches case-insensitively while preserving original option casing', () => {
    expect(fuzzySort('apple', ['Grape', 'PineApple', 'Apple'])).toEqual([
      'Apple',
      'PineApple',
      'Grape',
    ]);
  });

  it('handles empty query and empty option list', () => {
    expect(fuzzySort('', ['a', 'b', 'c'])).toEqual(['a', 'b', 'c']);
    expect(fuzzySort('test', [])).toEqual([]);
  });
});

describe('shuffled', () => {
  it('preserves all elements from arrays and iterables without mutating input', () => {
    const input = [1, 2, 10, 4, 5];
    const fromArray = shuffled(input);
    expect(fromArray.toSorted((a, b) => a - b)).toEqual([1, 2, 4, 5, 10]);
    expect(fromArray).not.toBe(input);
    expect(input).toEqual([1, 2, 10, 4, 5]);
    expect(shuffled(new Set(input)).toSorted((a, b) => a - b)).toEqual([1, 2, 4, 5, 10]);
  });
});

describe('pickRandom', () => {
  it('returns an element from the array and throws on empty input', () => {
    const items = [1, 2, 3];
    expect(items).toContain(pickRandom(items));
    expect(() => pickRandom([])).toThrow('Cannot pickRandom from empty arrays');
  });
});

describe('chunk', () => {
  it('splits into fixed-size chunks with a short trailing remainder', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 2)).toEqual([]);
  });

  it('throws on zero or negative chunk size', () => {
    expect(() => chunk([1, 2], 0)).toThrow('Chunk size must be greater than 0');
    expect(() => chunk([1, 2], -1)).toThrow('Chunk size must be greater than 0');
  });
});

describe('limitMatches', () => {
  it('caps matching items at limit while keeping all non-matching items in order', () => {
    const items = [1, 2, 3, 4, 5];
    const isOdd = (value: number) => value % 2 === 1;
    expect(limitMatches(items, isOdd, 2)).toEqual([1, 2, 3, 4]);
    expect(limitMatches(items, isOdd, 0)).toEqual([2, 4]);
    expect(limitMatches(items, isOdd, 10)).toEqual(items);
  });
});

describe('uniqBy', () => {
  it('keeps the first occurrence of each derived key', () => {
    const items = [
      { id: 1, value: 'a' },
      { id: 2, value: 'b' },
      { id: 1, value: 'c' },
    ];
    expect(uniqBy(items, item => item.id)).toEqual([
      { id: 1, value: 'a' },
      { id: 2, value: 'b' },
    ]);
    expect(uniqBy([], item => item)).toEqual([]);
  });
});
