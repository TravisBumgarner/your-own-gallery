import { describe, expect, it } from 'vitest';

import { joinList, splitList } from './list.js';

describe('filter lists', () => {
  it('gives back exactly the names that went in', () => {
    const names = ['7. Whitefish, MT', 'Beach', 'a\\', 'b\\,c', ',', 'Zoë'];
    expect(splitList(joinList(names))).toEqual(names);
  });

  it('reads plain lists, as older links have', () => {
    expect(splitList('Alice,Ben')).toEqual(['Alice', 'Ben']);
    expect(splitList(',Alice,,')).toEqual(['Alice']);
    expect(splitList('')).toEqual([]);
    expect(splitList(undefined)).toEqual([]);
  });
});
