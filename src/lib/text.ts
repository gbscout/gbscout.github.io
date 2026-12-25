/** Comparison key that ignores case, accents, spacing and punctuation. */
export const nameKey = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/α/g, 'alpha')
    .replace(/β/g, 'beta')
    .toLowerCase()
    .replace(/[^a-z0-9+]/g, '');

export const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)
    .replace(/-$/, '');

/** True when two name keys differ by one or two typed letters. Different digits mean different names. */
export function looksLikeTypo(a: string, b: string): boolean {
  if (a === b || Math.min(a.length, b.length) < 6) return false;
  if (a.replace(/\D/g, '') !== b.replace(/\D/g, '')) return false;
  const limit = Math.min(a.length, b.length) >= 10 ? 2 : 1;
  if (Math.abs(a.length - b.length) > limit) return false;
  // Optimal string alignment distance, so swapped letters count once.
  const rows: number[][] = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    rows[i] = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, rows[i - 2][j - 2] + 1);
      rows[i][j] = d;
    }
  }
  return rows[a.length][b.length] <= limit;
}

/** Only http(s) links are ever rendered as links. */
export function safeUrl(s: string | null | undefined): string | null {
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}
