/**
 * Utilitas perbandingan versi semver ringan tanpa dependensi eksternal (DEC-034).
 * Input yang kosong atau tidak valid dianggap tidak usang (false) untuk mencegah reload loop.
 */
export function parseSemver(version: string | null | undefined): [number, number, number] | null {
  if (!version || typeof version !== "string") return null;
  const trimmed = version.trim();
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?$/.exec(trimmed);
  if (!match) return null;

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    return null;
  }

  return [major, minor, patch];
}

/**
 * Membandingkan dua string semver:
 * -1 jika a < b, 0 jika a === b, 1 jika a > b, atau null jika salah satu tidak valid.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 | null {
  const parsedA = parseSemver(a);
  const parsedB = parseSemver(b);
  if (!parsedA || !parsedB) return null;

  for (let i = 0; i < 3; i++) {
    if (parsedA[i] < parsedB[i]) return -1;
    if (parsedA[i] > parsedB[i]) return 1;
  }
  return 0;
}

/**
 * Mengembalikan true hanya jika current dan min merupakan semver valid dan current < min.
 */
export function isPlayerOutdated(
  currentVersion: string | null | undefined,
  minVersion: string | null | undefined
): boolean {
  if (!currentVersion || !minVersion) return false;
  return compareSemver(currentVersion, minVersion) === -1;
}
