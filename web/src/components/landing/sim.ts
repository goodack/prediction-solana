"use client";
/**
 * The hero's match simulation: a football match ticking through rolling 10-minute goal
 * windows, the way the live loop runs them. A goal suspends the open window, the next one
 * reopens at the new price after a cool-down, and full time settles everything.
 * Illustration only: the real thing runs at accana.vercel.app.
 */
import { useEffect, useReducer } from "react";

export type SimPhase = "open" | "suspended" | "ft";

export interface SimChip {
  range: string;
  goal: boolean;
}

export interface SimState {
  minute: number;
  home: number;
  away: number;
  phase: SimPhase;
  win: { start: number; end: number };
  settled: SimChip[];
  lastGoal: { side: "home" | "away"; minute: number } | null;
  /** increments on every state flip, so panels can re-key and replay their entrance */
  flip: number;
}

export const GOALS: { minute: number; side: "home" | "away" }[] = [
  { minute: 30, side: "home" },
  { minute: 71, side: "away" },
  { minute: 84, side: "home" },
];

const START = 23;
const MINUTE_MS = 650;
const SUSPEND_MS = 3400;
const FT_MS = 5200;

const capEnd = (start: number) => Math.min(start + 10, start < 45 ? 45 : 90);

export function initialSim(): SimState {
  return { minute: START, home: 0, away: 0, phase: "open", win: { start: 20, end: 30 }, settled: [{ range: "10'–20'", goal: false }], lastGoal: null, flip: 0 };
}

export const rangeLabel = (w: { start: number; end: number }) => `${w.start}'–${w.end}'`;

/** Odds for "goal in what's left of this window?" from a Poisson goal rate, with a small margin. */
export function windowOdds(s: SimState): { yes: number; no: number } {
  const remaining = Math.max(0.6, s.win.end - s.minute);
  const p = 1 - Math.exp(-0.029 * remaining);
  const m = 1.03;
  return { yes: Math.min(29, 1 / (p * m)), no: 1 / ((1 - p) * m) };
}

type Action = { type: "minute" } | { type: "reopen" } | { type: "reset" };

function reduce(s: SimState, a: Action): SimState {
  if (a.type === "reset") return { ...initialSim(), flip: s.flip + 1 };
  if (a.type === "reopen") {
    const start = s.minute;
    return { ...s, phase: "open", win: { start, end: capEnd(start) }, flip: s.flip + 1 };
  }
  if (s.phase !== "open") return s;
  const minute = s.minute + 1;
  const goal = GOALS.find((g) => g.minute === minute);
  if (goal) {
    return {
      ...s,
      minute,
      home: s.home + (goal.side === "home" ? 1 : 0),
      away: s.away + (goal.side === "away" ? 1 : 0),
      phase: "suspended",
      lastGoal: goal,
      settled: [...s.settled, { range: rangeLabel({ start: s.win.start, end: minute }), goal: true }].slice(-4),
      flip: s.flip + 1,
    };
  }
  if (minute >= 90) {
    return { ...s, minute: 90, phase: "ft", settled: [...s.settled, { range: rangeLabel(s.win), goal: false }].slice(-4), flip: s.flip + 1 };
  }
  if (minute >= s.win.end) {
    const start = s.win.end;
    return { ...s, minute, settled: [...s.settled, { range: rangeLabel(s.win), goal: false }].slice(-4), win: { start, end: capEnd(start) }, flip: s.flip + 1 };
  }
  return { ...s, minute };
}

/** Runs the simulation. `paused` freezes it (WCAG 2.2.2: moving content can be paused). */
export function useMatchSim(paused: boolean): SimState {
  const [s, dispatch] = useReducer(reduce, undefined, initialSim);
  useEffect(() => {
    if (paused) return;
    let t: ReturnType<typeof setTimeout>;
    if (s.phase === "open") t = setTimeout(() => dispatch({ type: "minute" }), MINUTE_MS);
    else if (s.phase === "suspended") t = setTimeout(() => dispatch({ type: "reopen" }), SUSPEND_MS);
    else t = setTimeout(() => dispatch({ type: "reset" }), FT_MS);
    return () => clearTimeout(t);
  }, [s, paused]);

  return s;
}
