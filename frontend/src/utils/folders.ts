/**
 * Sorts folder paths ("Trips/Mexico") into tree order, one level at a time.
 * Comparing whole paths as text would put "Trips-old" between "Trips" and
 * "Trips/Mexico".
 */
export function compareFolderPaths(a: string, b: string): number {
  const left = a.split('/');
  const right = b.split('/');
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const order = left[i].localeCompare(right[i]);
    if (order !== 0) return order;
  }
  return left.length - right.length;
}
