import { describe, expect, it } from 'vitest';

import { UNKNOWN_CAMERA } from '../lib/types';
import {
  formatApertureRange,
  formatCameraName,
  formatDay,
  formatDayRange,
  formatFocalLengthRange,
  formatIsoRange,
  formatMonth,
  formatPhotoCount,
} from './format';

describe('formatCameraName', () => {
  it('drops a repeated make', () => {
    expect(formatCameraName('Canon Canon EOS REBEL T3i')).toBe(
      'Canon EOS REBEL T3i',
    );
    expect(formatCameraName('NIKON CORPORATION NIKON Z 5')).toBe('NIKON Z 5');
  });

  it('leaves other names alone', () => {
    expect(formatCameraName('Apple iPhone 15 Pro')).toBe('Apple iPhone 15 Pro');
    expect(formatCameraName('SONY DSC-RX100')).toBe('SONY DSC-RX100');
  });

  it('names photos with no camera', () => {
    expect(formatCameraName(UNKNOWN_CAMERA)).toBe('Unknown camera');
  });
});

describe('dates', () => {
  it('formats months and days', () => {
    expect(formatMonth('2026-12')).toBe('Dec 2026');
    expect(formatDay('2026-12-05')).toBe('Dec 5, 2026');
  });

  it('formats ranges, including open ends and single days', () => {
    expect(formatDayRange('2026-12-05', '2026-12-18')).toBe('Dec 5–18, 2026');
    expect(formatDayRange('2026-11-28', '2026-12-05')).toBe(
      'Nov 28 – Dec 5, 2026',
    );
    expect(formatDayRange('2025-12-30', '2026-01-02')).toBe(
      'Dec 30, 2025 – Jan 2, 2026',
    );
    expect(formatDayRange('2026-12-05', '2026-12-05')).toBe('Dec 5, 2026');
    expect(formatDayRange('2026-12-05', undefined)).toBe('From Dec 5, 2026');
    expect(formatDayRange(undefined, '2026-12-18')).toBe('Until Dec 18, 2026');
  });

  it('names whole years and whole months', () => {
    expect(formatDayRange('2026-01-01', '2026-12-31')).toBe('2026');
    expect(formatDayRange('2026-12-01', '2026-12-31')).toBe('Dec 2026');
    expect(formatDayRange('2024-02-01', '2024-02-29')).toBe('Feb 2024');
  });

  it('passes through anything that is not a date', () => {
    expect(formatMonth('soon')).toBe('soon');
    expect(formatDay('2026-13-40')).toBe('2026-13-40');
  });
});

describe('formatPhotoCount', () => {
  it('handles one, many and thousands', () => {
    expect(formatPhotoCount(1)).toBe('1 photo');
    expect(formatPhotoCount(0)).toBe('0 photos');
    expect(formatPhotoCount(28811)).toBe('28,811 photos');
  });
});

describe('range labels', () => {
  it('names both ends without repeating the unit', () => {
    expect(formatIsoRange(400, 1600)).toBe('ISO 400–1600');
    expect(formatFocalLengthRange(24, 70)).toBe('24–70mm');
    expect(formatApertureRange(1.8, 4)).toBe('f/1.8–f/4');
  });

  it('names a single value once', () => {
    expect(formatIsoRange(400, 400)).toBe('ISO 400');
    expect(formatFocalLengthRange(35, 35)).toBe('35mm');
    expect(formatApertureRange(2.8, 2.8)).toBe('f/2.8');
  });

  it('says so when only one end is set', () => {
    expect(formatIsoRange(400, undefined)).toBe('ISO 400+');
    expect(formatFocalLengthRange(undefined, 300)).toBe('Up to 300mm');
    expect(formatApertureRange(2, undefined)).toBe('f/2+');
  });

  it('is empty when neither end is set', () => {
    expect(formatIsoRange(undefined, undefined)).toBe('');
  });
});
