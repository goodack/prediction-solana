// House-backed accumulator pricing. Legs are assumed INDEPENDENT (different fixtures);
// same-fixture legs are rejected because their outcomes are correlated (that needs a bet-builder model).

export type AccaLeg = { fixtureId: string; selection: string; fairProb: number };

export type MarginModel =
  | 'acca' //   one margin on the combined price: offeredProb = fairProb * (1 + m)
  | 'perLeg'; // margin on each leg, compounding:   offeredProb = prod(p_i * (1 + m))  (how most books price accas)

export type AccaOptions = {
  marginPct: number; // e.g. 5 = 5%
  model?: MarginModel;
  stake?: number; // USDC
  maxPayout?: number; // liability cap per ticket, USDC
  minLegProb?: number; // reject legs with p below this (too thin a reference price)
  maxLegProb?: number; // reject near-certain legs (free-money padding)
};

export type AccaQuote = {
  legs: (AccaLeg & { fairDecimal: number })[];
  fairProb: number;
  fairDecimal: number;
  offeredDecimal: number;
  offeredProb: number;
  houseEdgePct: number; // expected house profit / stake
  stake: number;
  payout: number; // stake * offeredDecimal (capped)
  houseLiability: number; // payout - stake if every leg wins
  houseEv: number; // expected house profit on this ticket at fair probabilities
  capped: boolean;
};

export function priceAcca(legs: AccaLeg[], o: AccaOptions): AccaQuote {
  if (legs.length < 2) throw new Error('acca needs at least 2 legs');
  const ids = new Set(legs.map((l) => l.fixtureId));
  if (ids.size !== legs.length) throw new Error('same-fixture legs are correlated: not priceable as independent');
  const minP = o.minLegProb ?? 0.02, maxP = o.maxLegProb ?? 0.97;
  for (const l of legs) {
    if (!(l.fairProb > 0 && l.fairProb < 1)) throw new Error(`bad prob for ${l.selection}`);
    if (l.fairProb < minP || l.fairProb > maxP) throw new Error(`leg ${l.selection} p=${l.fairProb} outside [${minP}, ${maxP}]`);
  }
  const m = o.marginPct / 100;
  const model = o.model ?? 'acca';
  const fairProb = legs.reduce((a, l) => a * l.fairProb, 1);
  const offeredProb = model === 'perLeg'
    ? legs.reduce((a, l) => a * Math.min(l.fairProb * (1 + m), 0.999), 1)
    : Math.min(fairProb * (1 + m), 0.999);
  const offeredDecimal = Math.floor((1 / offeredProb) * 100) / 100; // round odds DOWN (house-favourable)
  const stake = o.stake ?? 10;
  let payout = stake * offeredDecimal;
  let capped = false;
  if (o.maxPayout && payout > o.maxPayout) { payout = o.maxPayout; capped = true; }
  const houseEv = stake - fairProb * payout;
  return {
    legs: legs.map((l) => ({ ...l, fairDecimal: +(1 / l.fairProb).toFixed(3) })),
    fairProb: +fairProb.toFixed(6),
    fairDecimal: +(1 / fairProb).toFixed(2),
    offeredDecimal,
    offeredProb: +(1 / offeredDecimal).toFixed(6),
    houseEdgePct: +((houseEv / stake) * 100).toFixed(2),
    stake,
    payout: +payout.toFixed(2),
    houseLiability: +(payout - stake).toFixed(2),
    houseEv: +houseEv.toFixed(4),
    capped,
  };
}
