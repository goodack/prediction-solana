/**
 * Full-cover bets (bookmaker "system" bets): every combination of the picks, so the slip can
 * still pay out when a leg loses. Each combination of 2+ legs is one accumulator; 1-leg
 * combinations are singles. Client-safe, pure.
 */
/** Combinations of `k` legs out of `n` (indices). */
export function combos(n: number, k: number): number[][] {
  const out: number[][] = [];
  const rec = (start: number, acc: number[]) => {
    if (acc.length === k) return void out.push(acc);
    for (let i = start; i < n; i++) rec(i + 1, [...acc, i]);
  };
  rec(0, []);
  return out;
}

export interface SystemBet {
  key: string;
  name: string;
  hint: string;
  sizes: number[]; // fold sizes included (1 = singles)
}

/** Full-cover bets: every combination, so the slip can still pay out when a leg loses. */
export function systemsFor(n: number): SystemBet[] {
  const s: SystemBet[] = [];
  if (n >= 3) s.push({ key: "doubles", name: "Doubles", hint: "Every pair", sizes: [2] });
  if (n >= 4) s.push({ key: "trebles", name: "Trebles", hint: "Every three", sizes: [3] });
  if (n === 3) {
    s.push({ key: "trixie", name: "Trixie", hint: "3 doubles and a treble", sizes: [2, 3] });
    s.push({ key: "patent", name: "Patent", hint: "Trixie plus 3 singles", sizes: [1, 2, 3] });
  }
  if (n === 4) {
    s.push({ key: "yankee", name: "Yankee", hint: "6 doubles, 4 trebles, a 4-fold", sizes: [2, 3, 4] });
    s.push({ key: "lucky15", name: "Lucky 15", hint: "Yankee plus 4 singles", sizes: [1, 2, 3, 4] });
  }
  if (n === 5) {
    s.push({ key: "canadian", name: "Canadian", hint: "Every double up to the 5-fold", sizes: [2, 3, 4, 5] });
    s.push({ key: "lucky31", name: "Lucky 31", hint: "Canadian plus 5 singles", sizes: [1, 2, 3, 4, 5] });
  }
  return s;
}

export const systemCombos = (n: number, sys: SystemBet) => sys.sizes.flatMap((k) => combos(n, k));
