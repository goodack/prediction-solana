// Fixture config: one entry per match, with the per-venue identifiers we verified on 2 Dec 2026.
// Outcome order is always [home, draw, away] for soccer and [home, away] for NFL.
// `names` are substrings used to map each venue's outcome labels onto our legs.

export type Outcome = { key: 'home' | 'draw' | 'away'; label: string; names: string[] };

export type Fixture = {
  id: string;
  title: string;
  kickoff: string; // ISO UTC
  sport: 'soccer' | 'nfl';
  outcomes: Outcome[];
  polymarketSlug?: string; // Gamma event slug (Jupiter eventId is POLY-<gamma event id>)
  jupiterEventId?: string;
  kalshiEventTicker?: string;
  smarkets?: { type: string; windowMins?: number };
  pinnacle?: { leagueId: number };
  oddsApi?: { sportKey: string };
};

const draw: Outcome = { key: 'draw', label: 'Draw', names: ['Draw', 'Tie'] };

export const FIXTURES: Record<string, Fixture> = {
  'che-liv': {
    id: 'che-liv',
    title: 'Chelsea v Liverpool',
    kickoff: '2026-12-05T12:30:00Z',
    sport: 'soccer',
    outcomes: [
      { key: 'home', label: 'Chelsea', names: ['Chelsea'] },
      draw,
      { key: 'away', label: 'Liverpool', names: ['Liverpool'] },
    ],
    polymarketSlug: 'epl-che-liv-2026-12-05',
    jupiterEventId: 'POLY-1468046',
    kalshiEventTicker: 'KXEPLGAME-26DEC05CFCLFC',
    smarkets: { type: 'football_match' },
    pinnacle: { leagueId: 1980 }, // England - Premier League
    oddsApi: { sportKey: 'soccer_epl' },
  },
  'tot-ars': {
    id: 'tot-ars',
    title: 'Tottenham v Arsenal',
    kickoff: '2026-12-06T16:30:00Z',
    sport: 'soccer',
    outcomes: [
      { key: 'home', label: 'Tottenham', names: ['Tottenham'] },
      draw,
      { key: 'away', label: 'Arsenal', names: ['Arsenal'] },
    ],
    polymarketSlug: 'epl-tot-ars-2026-12-06',
    jupiterEventId: 'POLY-1473808',
    kalshiEventTicker: 'KXEPLGAME-26DEC06TOTARS',
    smarkets: { type: 'football_match' },
    pinnacle: { leagueId: 1980 },
    oddsApi: { sportKey: 'soccer_epl' },
  },
  'bre-mci': {
    id: 'bre-mci',
    title: 'Brentford v Manchester City',
    kickoff: '2026-12-05T20:00:00Z',
    sport: 'soccer',
    outcomes: [
      { key: 'home', label: 'Brentford', names: ['Brentford'] },
      draw,
      { key: 'away', label: 'Man City', names: ['Manchester City', 'Man City'] },
    ],
    polymarketSlug: 'epl-bre-mac-2026-12-05',
    jupiterEventId: 'POLY-1469825',
    smarkets: { type: 'football_match' },
    pinnacle: { leagueId: 1980 },
    oddsApi: { sportKey: 'soccer_epl' },
  },
  'ne-buf': {
    id: 'ne-buf',
    title: 'Patriots v Bills',
    kickoff: '2026-12-06T21:25:00Z',
    sport: 'nfl',
    outcomes: [
      { key: 'home', label: 'Patriots', names: ['Patriots', 'New England'] },
      { key: 'away', label: 'Bills', names: ['Bills', 'Buffalo'] },
    ],
    polymarketSlug: 'nfl-buf-ne-2026-12-06',
    jupiterEventId: 'POLY-1440904',
    kalshiEventTicker: 'KXNFLGAME-26DEC06BUFNE',
    pinnacle: { leagueId: 889 }, // NFL
    oddsApi: { sportKey: 'americanfootball_nfl' },
  },
};
