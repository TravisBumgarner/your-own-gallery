import { describe, expect, it } from 'vitest';

import {
  apertureMarks,
  cameraMarks,
  cameraYearGrid,
  focalLengthMarks,
  isoMarks,
  monthGrid,
  narrowFilters,
  niceMax,
  shadeOf,
  shutterDenominator,
  shutterMarks,
  timeline,
} from './statsMarks';

const TODAY = '2026-12-27';
const total = (marks: { count: number }[]) =>
  marks.reduce((n, m) => n + m.count, 0);

describe('timeline', () => {
  it('uses years for a long stretch and keeps empty ones', () => {
    const { unit, marks } = timeline(
      [
        { date: '2019-03-01', count: 2 },
        { date: '2024-05-01', count: 3 },
      ],
      TODAY,
    );
    expect(unit).toBe('year');
    expect(marks.map((m) => m.count)).toEqual([2, 0, 0, 0, 0, 3]);
    expect(marks[0].filter).toEqual({
      startDate: '2019-01-01',
      endDate: '2019-12-31',
    });
  });

  it('uses months across a new year, then days', () => {
    const months = timeline(
      [
        { date: '2023-11-30', count: 1 },
        { date: '2024-02-01', count: 1 },
      ],
      TODAY,
    );
    expect(months.unit).toBe('month');
    expect(months.marks.map((m) => m.key)).toEqual([
      '2023-11',
      '2023-12',
      '2024-01',
      '2024-02',
    ]);
    const days = timeline(
      [
        { date: '2024-02-28', count: 1 },
        { date: '2024-03-01', count: 4 },
      ],
      TODAY,
    );
    expect(days.unit).toBe('day');
    expect(days.marks.map((m) => m.count)).toEqual([1, 0, 4]);
  });

  it('leaves future dates off the axis but counts them', () => {
    const { marks, future } = timeline(
      [
        { date: '2024-01-01', count: 5 },
        { date: '2036-01-01', count: 1 },
      ],
      TODAY,
    );
    expect(marks).toHaveLength(1);
    expect(future).toBe(1);
    expect(timeline([], TODAY).marks).toEqual([]);
  });
});

describe('grids', () => {
  it('has twelve months for every year, newest first', () => {
    const rows = monthGrid(
      [
        { month: '2022-02', count: 7 },
        { month: '2024-12', count: 1 },
      ],
      TODAY,
    );
    expect(rows.map((r) => r.label)).toEqual(['2024', '2023', '2022']);
    expect(rows[2].cells[1].count).toBe(7);
    expect(rows.every((r) => r.cells.length === 12)).toBe(true);
  });

  it('leaves out months that have not happened yet', () => {
    const today = '2026-06-15';
    const [row] = monthGrid(
      [
        { month: '2026-06', count: 2 },
        { month: '2026-07', count: 9 },
      ],
      today,
    );
    expect(row.cells.map((c) => c.count).slice(5, 7)).toEqual([2, 0]);
    const usage = [
      { month: '2026-06', camera: 'A', count: 2 },
      { month: '2026-07', camera: 'A', count: 9 },
    ];
    expect(cameraYearGrid(usage, today, 5)[0].cells[0].count).toBe(2);
  });

  it('adds camera months into years', () => {
    const rows = cameraYearGrid(
      [
        { month: '2022-01', camera: 'B', count: 1 },
        { month: '2020-01', camera: 'A', count: 2 },
        { month: '2020-06', camera: 'A', count: 3 },
      ],
      TODAY,
      5,
    );
    expect(rows.map((r) => r.key)).toEqual(['A', 'B']);
    expect(rows[0].cells.map((c) => c.count)).toEqual([5, 0, 0]);
  });
});

describe('camera setting buckets', () => {
  it('puts every value in exactly one bucket', () => {
    const iso = [16, 100, 101, 125, 200, 201, 6400, 6401, 65535];
    expect(total(isoMarks(iso.map((v) => ({ iso: v, count: 1 }))))).toBe(
      iso.length,
    );
    const tenths = Array.from({ length: 4000 }, (_, i) => (i + 10) / 10);
    expect(
      total(apertureMarks(tenths.map((v) => ({ aperture: v, count: 1 })))),
    ).toBe(tenths.length);
    expect(
      total(
        focalLengthMarks(tenths.map((v) => ({ focalLength: v, count: 1 }))),
      ),
    ).toBe(tenths.length);
  });

  it('reads shutter speeds written as fractions or decimals', () => {
    expect(shutterDenominator('1/250')).toBe(250);
    expect(shutterDenominator('0.5')).toBe(2);
    expect(shutterDenominator('bulb')).toBeNull();
    const marks = shutterMarks([
      { shutterSpeed: '30', count: 1 },
      { shutterSpeed: '1/60', count: 2 },
      { shutterSpeed: '1/100', count: 3 },
      { shutterSpeed: '1/8000', count: 4 },
    ]);
    expect(marks.find((m) => m.key === 'slow')?.count).toBe(1);
    expect(marks.find((m) => m.key === '60')?.count).toBe(5);
    expect(marks.find((m) => m.key === '2000')?.count).toBe(4);
  });
});

describe('filters', () => {
  it('narrows ranges instead of widening them', () => {
    expect(
      narrowFilters(
        { startDate: '2023-06-01', endDate: '2024-06-30', minIso: 400 },
        {
          startDate: '2024-01-01',
          endDate: '2024-12-31',
          minIso: 201,
          maxIso: 800,
        },
      ),
    ).toMatchObject({
      startDate: '2024-01-01',
      endDate: '2024-06-30',
      minIso: 400,
      maxIso: 800,
    });
  });

  it('escapes a comma in a camera name', () => {
    const [mac, nikon] = cameraMarks([
      { camera: 'Apple MacBookPro18,3', count: 1 },
      { camera: 'NIKON Z 5', count: 1 },
    ]);
    expect(mac.filter).toEqual({ camera: 'Apple MacBookPro18\\,3' });
    expect(nikon.filter).toEqual({ camera: 'NIKON Z 5' });
  });
});

describe('scales', () => {
  it('rounds the axis up and shades from none to most', () => {
    expect(niceMax(4315)).toBe(5000);
    expect(niceMax(1000)).toBe(1000);
    expect(niceMax(1)).toBe(2);
    expect(shadeOf(0, 100)).toBe(0);
    expect(shadeOf(1, 100)).toBe(1);
    expect(shadeOf(100, 100)).toBe(5);
  });
});
