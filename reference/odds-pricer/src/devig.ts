// De-vig helpers. Input: raw implied probabilities (1/decimalOdds, or exchange mid prices).
// Output: probabilities that sum to exactly 1.

export type DevigMethod = 'multiplicative' | 'power' | 'shin';

export function overround(q: number[]): number {
  return q.reduce((a, b) => a + b, 0) - 1;
}

/** Proportional normalisation. Fine for exchange mids where the overround is ~0-1%. */
export function multiplicative(q: number[]): number[] {
  const s = q.reduce((a, b) => a + b, 0);
  return q.map((x) => x / s);
}

/** Power method: find k with sum(q_i^k) = 1. Removes more margin from longshots (fav-longshot bias). */
export function power(q: number[]): number[] {
  let lo = 0.5, hi = 3;
  for (let i = 0; i < 100; i++) {
    const k = (lo + hi) / 2;
    const s = q.reduce((a, x) => a + Math.pow(x, k), 0);
    if (s > 1) lo = k; else hi = k;
  }
  const k = (lo + hi) / 2;
  return multiplicative(q.map((x) => Math.pow(x, k)));
}

/** Shin (1993) insider-trading model. Standard choice for bookmaker (Pinnacle) 1X2 prices. */
export function shin(q: number[]): number[] {
  const S = q.reduce((a, b) => a + b, 0);
  if (S <= 1) return multiplicative(q); // no margin to remove
  const pz = (z: number) => q.map((x) => (Math.sqrt(z * z + 4 * (1 - z) * (x * x) / S) - z) / (2 * (1 - z)));
  // sum p_i(z) is decreasing in z; bisect for sum = 1. z = share of "insider" money.
  let lo = 0, hi = 0.5;
  for (let i = 0; i < 100; i++) {
    const z = (lo + hi) / 2;
    const s = pz(z).reduce((a, b) => a + b, 0);
    if (s > 1) lo = z; else hi = z;
  }
  return multiplicative(pz((lo + hi) / 2)); // final renormalise removes residual float error
}

export function devig(q: number[], method: DevigMethod): number[] {
  if (method === 'power') return power(q);
  if (method === 'shin') return shin(q);
  return multiplicative(q);
}

export function americanToDecimal(a: number): number {
  return a > 0 ? 1 + a / 100 : 1 + 100 / Math.abs(a);
}

/**
 * Probabilities -> integer basis points that sum to exactly 10_000 (largest remainder),
 * clamped to pm-AMM's accepted seed range [100, 9900].
 */
export function toBps(p: number[], min = 100, max = 9900): number[] {
  const raw = p.map((x) => Math.min(Math.max(x * 10_000, min), max));
  const floors = raw.map(Math.floor);
  let rem = 10_000 - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) { if (rem <= 0) break; if (floors[i] < max) { floors[i]++; rem--; } }
  return floors;
}
