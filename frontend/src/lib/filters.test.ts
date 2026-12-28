import { describe, expect, it } from 'vitest';

import {
  addFilterValue,
  clearFilterRows,
  clearFilters,
  countFilterRows,
  DEFAULT_FILTERS,
  filtersFromQuery,
  filtersToQuery,
  isOptionDisabled,
  listValues,
  normalizeFilters,
  removeFilterValue,
  replaceFilters,
  setDateRange,
  toggleFilterValue,
} from './filters';

const SORT = { sortBy: 'dateCaptured', sortOrder: 'desc' } as const;

describe('people, dogs and keywords: pick several, every one must match', () => {
  it('adding keeps the earlier picks', () => {
    let filters = addFilterValue(DEFAULT_FILTERS, 'people', 'Alice');
    filters = addFilterValue(filters, 'people', 'Ben');
    expect(listValues(filters, 'people')).toEqual(['Alice', 'Ben']);
  });

  it('picks in different groups stack', () => {
    let filters = addFilterValue(DEFAULT_FILTERS, 'people', 'Alice');
    filters = addFilterValue(filters, 'dogs', 'Nira');
    filters = addFilterValue(filters, 'keyword', 'Beach');
    expect(filters).toEqual({
      ...SORT,
      people: 'Alice',
      dogs: 'Nira',
      keyword: 'Beach',
    });
  });

  it('adding the same pick twice changes nothing', () => {
    const once = addFilterValue(DEFAULT_FILTERS, 'dogs', 'Nira');
    expect(addFilterValue(once, 'dogs', 'Nira')).toBe(once);
  });

  it('removing one pick keeps the others', () => {
    const filters = removeFilterValue(
      { ...SORT, keyword: 'Mexico,Beach,Trips' },
      'keyword',
      'Beach',
    );
    expect(listValues(filters, 'keyword')).toEqual(['Mexico', 'Trips']);
  });

  it('removing the last pick removes the filter', () => {
    const filters = removeFilterValue(
      { ...SORT, people: 'Alice' },
      'people',
      'Alice',
    );
    expect(filters).toEqual(SORT);
  });
});

describe('cameras and lenses: pick several, any may match', () => {
  it('toggling adds, then removes', () => {
    let filters = toggleFilterValue(DEFAULT_FILTERS, 'camera', 'Nikon');
    filters = toggleFilterValue(filters, 'camera', 'Canon');
    expect(listValues(filters, 'camera')).toEqual(['Nikon', 'Canon']);
    filters = toggleFilterValue(filters, 'camera', 'Nikon');
    expect(listValues(filters, 'camera')).toEqual(['Canon']);
  });

  it('lenses work the same way', () => {
    let filters = addFilterValue(DEFAULT_FILTERS, 'lens', '40mm');
    filters = addFilterValue(filters, 'lens', '24mm');
    expect(filters.lens).toBe('40mm,24mm');
  });
});

describe('every other filter holds one value', () => {
  it('a new pick replaces the old one', () => {
    let filters = replaceFilters(DEFAULT_FILTERS, { mediaType: 'photo' });
    filters = replaceFilters(filters, { mediaType: 'video' });
    expect(filters.mediaType).toBe('video');

    filters = replaceFilters(filters, { orientation: 'portrait' });
    filters = replaceFilters(filters, { orientation: 'square' });
    expect(filters.orientation).toBe('square');

    filters = replaceFilters(filters, { folder: 'Trips' });
    filters = replaceFilters(filters, { folder: 'Trips/Mexico' });
    expect(filters.folder).toBe('Trips/Mexico');
  });

  it('setting a filter to nothing removes it', () => {
    const filters = replaceFilters(
      { ...SORT, mediaType: 'video', folder: 'Trips' },
      { mediaType: undefined },
    );
    expect(filters).toEqual({ ...SORT, folder: 'Trips' });
  });

  it('changing one filter leaves the rest alone', () => {
    const filters = replaceFilters(
      { ...SORT, people: 'Alice', orientation: 'portrait' },
      { orientation: 'square' },
    );
    expect(filters).toEqual({
      ...SORT,
      people: 'Alice',
      orientation: 'square',
    });
  });

  it('a range sets both ends together', () => {
    const filters = replaceFilters(DEFAULT_FILTERS, {
      minIso: 400,
      maxIso: 1600,
    });
    expect(filters).toMatchObject({ minIso: 400, maxIso: 1600 });
  });
});

describe('one date filter', () => {
  it('a year, a month and an exact range all write the same two fields', () => {
    const year = setDateRange(DEFAULT_FILTERS, '2026-01-01', '2026-12-31');
    const month = setDateRange(year, '2026-12-01', '2026-12-31');
    const range = setDateRange(month, '2026-12-05', '2026-12-18');
    expect(range).toEqual({
      ...SORT,
      startDate: '2026-12-05',
      endDate: '2026-12-18',
    });
  });

  it('clearing it removes both ends', () => {
    const filters = setDateRange(
      { ...SORT, startDate: '2026-12-05', endDate: '2026-12-18', dogs: 'Nira' },
      undefined,
      undefined,
    );
    expect(filters).toEqual({ ...SORT, dogs: 'Nira' });
  });
});

describe('clearing', () => {
  it('removes every filter and search but keeps the sort', () => {
    const filters = clearFilters({
      sortBy: 'camera',
      sortOrder: 'asc',
      people: 'Alice',
      search: 'beach',
      minIso: 400,
    });
    expect(filters).toEqual({ sortBy: 'camera', sortOrder: 'asc' });
  });

  it('counts filled rows of the Filters screen, not single filters', () => {
    expect(countFilterRows(DEFAULT_FILTERS)).toBe(0);
    expect(countFilterRows({ search: 'beach', folder: 'Trips' })).toBe(0);
    expect(
      countFilterRows({ orientation: 'landscape', aspectRatio: '3:2' }),
    ).toBe(1);
    expect(
      countFilterRows({ people: 'Alice,Ben', startDate: '2024-06-01' }),
    ).toBe(2);
  });

  it('can empty the Filters screen but keep search, folder and sort', () => {
    const kept = {
      contentSearch: 'beach',
      folder: 'Trips',
      sortBy: 'camera',
      sortOrder: 'asc',
    } as const;
    expect(
      clearFilterRows({
        ...kept,
        people: 'Alice',
        minIso: 400,
        startDate: '2024-06-01',
      }),
    ).toEqual(kept);
  });
});

describe('options that would give no photos', () => {
  it('are disabled', () => {
    expect(isOptionDisabled(0, false)).toBe(true);
  });

  it('stay enabled while selected, so they can be turned off', () => {
    expect(isOptionDisabled(0, true)).toBe(false);
  });

  it('are enabled when they give results', () => {
    expect(isOptionDisabled(3, false)).toBe(false);
  });
});

describe('saving filters in a link', () => {
  it('no filters gives an empty link', () => {
    expect(filtersToQuery(DEFAULT_FILTERS)).toBe('');
  });

  it('ignores two dates in one field', () => {
    expect(
      filtersFromQuery('startDate=2024-01-01,2024-02-02&endDate=2024-03-01'),
    ).toEqual({ ...DEFAULT_FILTERS, endDate: '2024-03-01' });
  });

  it('ignores empty lists and blank searches', () => {
    const filters = filtersFromQuery(
      'people=,,,&camera=%20,&search=%20&filename=%20%20&folder=',
    );
    expect(filters).toEqual(DEFAULT_FILTERS);
    expect(countFilterRows(filters)).toBe(0);
    expect(filtersFromQuery('people=,Alice,').people).toBe('Alice');
  });

  it('round-trips every kind of filter', () => {
    const filters = normalizeFilters({
      sortBy: 'camera',
      sortOrder: 'asc',
      people: 'Alice,Ben',
      dogs: 'Nira',
      keyword: 'Beach',
      camera: 'NIKON CORPORATION NIKON Z 5',
      folder: 'Trips/Mexico',
      startDate: '2026-12-05',
      endDate: '2026-12-18',
      mediaType: 'video',
      minIso: 400,
      maxAperture: 2.8,
      minFocalLength: 24,
      maxFocalLength: 70,
      orientation: 'landscape',
      aspectRatio: '3:2',
      filename: 'DSC_',
      contentSearch: 'dog on a beach',
    });
    expect(filtersFromQuery(filtersToQuery(filters))).toEqual(filters);
  });

  it('leaves the default sort out but keeps a chosen one', () => {
    expect(filtersToQuery({ ...SORT, dogs: 'Nira' })).toBe('dogs=Nira');
    expect(filtersToQuery({ sortBy: 'iso', sortOrder: 'desc' })).toBe(
      'sortBy=iso',
    );
  });

  it('ignores anything it does not recognize', () => {
    expect(
      filtersFromQuery(
        'people=Alice&minIso=lots&mediaType=gif&sortBy=size&sortOrder=up&junk=1',
      ),
    ).toEqual({ ...SORT, people: 'Alice' });
  });

  it('drops shapes, dates and numbers that make no sense', () => {
    expect(
      filtersFromQuery(
        'orientation=banana&aspectRatio=0:0&startDate=junk&endDate=2024-02-30&minIso=%20',
      ),
    ).toEqual(SORT);
    expect(
      filtersFromQuery(
        'orientation=portrait,banana&endDate=2024-13-01&startDate=2024-02-29',
      ),
    ).toEqual({
      ...SORT,
      orientation: 'portrait',
      startDate: '2024-02-29',
    });
  });

  it('an empty link is the default view', () => {
    expect(filtersFromQuery('')).toEqual(DEFAULT_FILTERS);
  });
});
