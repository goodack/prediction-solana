/**
 * Lossy type-ahead matching for teams, leagues and markets. Results appear from the first
 * letter and are ranked, best first:
 *   whole text starts with the query > a word starts with it > initials ("mu" → Man United)
 *   > contains it > letters in order ("mnchstr") > one or two typos ("liverpol").
 * Client-safe, pure. Returns 0 for no match.
 */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Damerau-Levenshtein distance (adjacent swaps count as one edit). */
function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** All query letters appear in order; tighter spans score higher (0..1). */
function subsequence(q: string, t: string): number {
  let i = 0;
  let first = -1;
  let last = -1;
  for (let j = 0; j < t.length && i < q.length; j++) {
    if (t[j] === q[i]) {
      if (first < 0) first = j;
      last = j;
      i++;
    }
  }
  if (i < q.length) return 0;
  return q.length / (last - first + 1);
}

export function matchScore(query: string, text: string): number {
  const q = norm(query);
  const t = norm(text);
  if (!q || !t) return 0;
  if (t === q) return 120;
  if (t.startsWith(q)) return 100;
  const words = t.split(" ");
  const wi = words.findIndex((w) => w.startsWith(q));
  if (wi >= 0) return 90 - Math.min(wi, 5);
  const initials = words.map((w) => w[0]).join("");
  if (q.length >= 2 && initials.startsWith(q)) return 80;
  if (q.length >= 2 && t.includes(q)) return 70;
  const qc = q.replace(/ /g, "");
  if (qc.length >= 3) {
    const sub = Math.max(subsequence(qc, t.replace(/ /g, "")), ...words.map((w) => subsequence(qc, w)));
    if (sub >= 0.5) return 40 + Math.round(sub * 20);
  }
  if (q.length >= 4) {
    // typo tolerance against each word's prefix of the same length
    const allowed = q.length >= 7 ? 2 : 1;
    const best = Math.min(...words.map((w) => editDistance(q, w.slice(0, Math.max(q.length, Math.min(w.length, q.length + 1))))));
    if (best <= allowed) return 30 - best * 5;
  }
  return 0;
}

/** Best score of the query against several names for the same thing. */
export function bestScore(query: string, names: (string | undefined)[]): number {
  let best = 0;
  for (const n of names) if (n) best = Math.max(best, matchScore(query, n));
  return best;
}
