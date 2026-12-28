import { describe, expect, it } from 'vitest';

import { compareFolderPaths } from './folders';

describe('compareFolderPaths', () => {
  it('keeps subfolders directly under their own parent', () => {
    const sorted = ['Trips', 'Trips old', 'Trips-old', 'Trips/Mexico/Beach'];
    const paths = [...sorted, 'Trips/Mexico', 'Trips-old/A', 'Art'];
    paths.sort(compareFolderPaths);
    const at = (path: string) => paths.indexOf(path);
    expect(paths[0]).toBe('Art');
    expect(at('Trips/Mexico')).toBe(at('Trips') + 1);
    expect(at('Trips/Mexico/Beach')).toBe(at('Trips/Mexico') + 1);
    expect(at('Trips-old/A')).toBe(at('Trips-old') + 1);
  });
});
