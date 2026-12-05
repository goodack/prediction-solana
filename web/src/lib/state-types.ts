// Shapes returned by /api/state and /api/me (client-safe: no server imports).
import type { Fixture } from "./feeds/types";

export type MarketStatus = "open" | "suspended" | "closed" | "settled";

export interface MarketView {
  address: string;
  kind: string; // 1X2:H | 1X2:D | 1X2:A | OU25 | GW:<n>
  label: string;
  price: number | null; // YES probability (null when suspended/closed)
  seedPrice: number; // initial (fair) price
  status: MarketStatus;
  winningSide: number; // 0 / 1 YES / 2 NO
  endTs: number;
  window?: { start: number; end: number; home: number; away: number };
  suspendedAt?: number; // unix secs (last accrual when suspended)
  amm?: { x: number; y: number; lEff: number }; // reserves (base units) for return estimates
}

export interface FixtureView extends Fixture {
  markets: MarketView[];
  /** Polymarket lists this game: standard singles can be priced on its order book (router). */
  poly?: boolean;
  /** Full-time result proven on-chain with a TxODDS score proof (H/D/A + the devnet proof tx). */
  txodds?: { outcome: "H" | "D" | "A"; proofTx: string };
}

export interface PoolView {
  equity: number; // mUSDC
  reserve: number;
  protocolFees: number;
  pendingDeposits: number;
  claimable: number;
  totalShares: number; // whole shares (6 dp)
  sharePrice: number; // mUSDC per share
  hwm: number;
  epoch: number;
  lastEpochTs: number;
  epochIntervalSecs: number;
  liability: number;
  openTickets: number;
  openMarkets: number;
  paused: boolean;
  vault: number;
  capital: number;
  ticketCap: number;
  epochs: { epoch: number; price: number; pnl: number; ts: number }[];
}

export interface StateView {
  serverTime: number;
  fixtures: FixtureView[];
  pool: PoolView | null;
  program: string;
  authority: string;
}

/** What an open bet would pay if cashed out now. */
export type CashOutView =
  | { available: true; value: number; via: "amm" | "house"; inPlay: boolean; refund?: boolean }
  | { available: false; reason: string };

export interface PositionView {
  market: string;
  fixtureId: string;
  kind: string;
  label: string;
  side: "yes" | "no";
  shares: number; // outcome tokens (each pays 1 mUSDC if it wins)
  price: number | null; // current price of this side
  status: MarketStatus;
  won: boolean | null;
  cashOut?: CashOutView;
}

export interface AccaLegView {
  market: string;
  side: 1 | 2;
  fixtureId?: string;
  kind?: string;
  label?: string;
  status?: MarketStatus;
  result?: "won" | "lost" | "pending" | "void";
}

export interface AccaView {
  address: string;
  nonce: string;
  stake: number;
  odds: number;
  payout: number; // locked return (for a cashed-out ticket: what it would have paid)
  status: "open" | "won" | "lost" | "cashed_out";
  cashedOut?: number; // amount paid on cash out
  cashOut?: CashOutView;
  placedTs: number;
  settledTs: number;
  legs: AccaLegView[];
}

export interface ProfileView {
  handle: string;
  adult: boolean;
  createdTs: number;
}

export interface MeView {
  wallet: string;
  profile: ProfileView | null;
  usdc: number;
  sol: number;
  positions: PositionView[];
  accas: AccaView[];
  lp: { shares: number; pendingDeposit: number; pendingWithdrawShares: number; pendingEpoch: number; claimable: number; value: number } | null;
}

/** Lay-off desk (paper): pool exposure per outcome and the Polymarket order that would offset it. */
export interface HedgeDeskView {
  threshold: number;
  openTickets: number;
  totalExposure: number;
  layOffCost: number;
  rows: {
    fixture: string;
    fixtureId: string;
    outcome: string;
    exposure: number; // mUSDC the pool pays if this outcome happens
    tickets: number;
    layOff: { shares: number; cost: number | null; avg: number | null; venue: "Polymarket" | null } | null;
  }[];
  at: number;
}
