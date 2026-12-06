import { CATS, CAT_LABEL, UPPER, type BotLevel, type Cat, type Column } from './types.js';
import type { LadderId, Rules } from './modes.js';

export interface PlayerState {
  id: string; name: string; bot: boolean; level: BotLevel;
  /** One column per scorecard column (3 in Triple Storm). */
  cols: Column[];
  /** +100 Storm bonuses earned. */
  stormBonus: number;
  /** Five-of-a-kinds scored (Pipstorm box 50, plus every bonus one). */
  storms: number;
}

export type Phase = { k: 'turn' } | { k: 'over'; reason: string };
export interface LogLine { at: number; seat: number; text: string }
export interface Choice { col: number; cat: Cat; pts: number }

export interface FinalSeat {
  seat: number; place: number; total: number;
  upper: number[]; upperBonus: number; lower: number[]; stormBonus: number; storms: number; zeroes: number;
}

export interface GameState {
  rules: Rules;
  ladder: LadderId | null;
  players: PlayerState[];
  cur: number;
  /** Turn number for the current player, 1-based (13 per column). */
  round: number;
  rolls: number;
  dice: number[];
  held: boolean[];
  /** Goes up by one with every roll, so clients know when to animate. */
  rollId: number;
  /** Which dice moved in the last roll. */
  rolled: boolean[];
  lastPick: { seat: number; col: number; cat: Cat; pts: number; bonus: number } | null;
  phase: Phase;
  log: LogLine[];
  final: FinalSeat[] | null;
  seed: number;
  rng: number;
  startedAt: number;
  endedAt: number | null;
  turnStartedAt: number;
}

export type Action =
  | { t: 'roll' }
  | { t: 'hold'; i: number; on: boolean }
  | { t: 'holds'; held: boolean[] }
  | { t: 'score'; cat: Cat; col?: number };

export type Result = { ok: true } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });

export interface NewGame { rules: Rules; ladder: LadderId | null; players: { id: string; name: string; bot: boolean; level: BotLevel }[]; seed?: number }

const emptyCol = (): Column => Object.fromEntries(CATS.map(c => [c, null])) as Column;

/** mulberry32: small, seedable, good enough for dice. */
function nextRand(s: GameState) {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const rollDie = (s: GameState) => 1 + Math.floor(nextRand(s) * 6);

export function createGame(o: NewGame): GameState {
  const seed = o.seed ?? Math.floor(Math.random() * 2 ** 31);
  const now = Date.now();
  return {
    rules: o.rules, ladder: o.ladder,
    players: o.players.map(p => ({ ...p, cols: Array.from({ length: o.rules.columns }, emptyCol), stormBonus: 0, storms: 0 })),
    cur: 0, round: 1, rolls: 0, dice: [1, 2, 3, 4, 5], held: [false, false, false, false, false], rollId: 0, rolled: [false, false, false, false, false],
    lastPick: null, phase: { k: 'turn' }, log: [{ at: now, seat: -1, text: `${o.players[0].name} rolls first.` }], final: null,
    seed, rng: seed, startedAt: now, endedAt: null, turnStartedAt: now,
  };
}

export const actor = (s: GameState) => s.cur;
export const canAct = (s: GameState, seat: number) => s.phase.k === 'turn' && s.cur === seat;
export const totalTurns = (r: Rules) => 13 * r.columns;

export function counts(d: number[]) { const c = [0, 0, 0, 0, 0, 0, 0]; d.forEach(v => c[v]++); return c; }
const sum = (d: number[]) => d.reduce((a, b) => a + b, 0);
function hasRun(c: number[], n: number) { for (let s = 1; s + n - 1 <= 6; s++) { let ok = true; for (let k = s; k < s + n; k++) if (!c[k]) ok = false; if (ok) return true; } return false; }
export const isStorm = (d: number[]) => Math.max(...counts(d)) === 5;

/** What these dice score in a box under the plain rules (no Joker). */
export function rawScore(cat: Cat, d: number[]): number {
  const c = counts(d), m = Math.max(...c), s = sum(d), up = UPPER.indexOf(cat);
  if (up >= 0) return c[up + 1] * (up + 1);
  switch (cat) {
    case 'tk': return m >= 3 ? s : 0;
    case 'fk': return m >= 4 ? s : 0;
    case 'fh': return c.includes(3) && c.includes(2) ? 25 : 0;
    case 'ss': return hasRun(c, 4) ? 30 : 0;
    case 'ls': return hasRun(c, 5) ? 40 : 0;
    case 'storm': return m === 5 ? 50 : 0;
    default: return s;
  }
}
const JOKER: Partial<Record<Cat, number>> = { fh: 25, ss: 30, ls: 40 };

/**
 * Every box this player may score these dice in, with the points. With the official Joker rule, a second Pipstorm
 * (Pipstorm box already filled) must go in its matching top box if that is open in any column; otherwise any open
 * lower box, scoring full for Full House and straights; otherwise a zero in an open top box.
 */
export function options(rules: Rules, p: Pick<PlayerState, 'cols'>, d: number[]): Choice[] {
  const open: Choice[] = [];
  p.cols.forEach((col, ci) => CATS.forEach(cat => { if (col[cat] === null) open.push({ col: ci, cat, pts: rawScore(cat, d) }); }));
  if (!isStorm(d) || !rules.joker) return open;
  // First Pipstorm, or (Triple Storm) a Pipstorm box still open in some column: ordinary scoring.
  if (!p.cols.some(c => c.storm !== null) || open.some(o => o.cat === 'storm')) return open;
  const upCat = UPPER[d[0] - 1];
  const upOpen = open.filter(o => o.cat === upCat);
  if (upOpen.length) return upOpen;
  const lower = open.filter(o => !UPPER.includes(o.cat)).map(o => ({ ...o, pts: JOKER[o.cat] ?? o.pts }));
  if (lower.length) return lower;
  return open.map(o => ({ ...o, pts: 0 }));
}

export const colUpper = (c: Column) => UPPER.reduce((a, k) => a + (c[k] ?? 0), 0);
export const colLower = (c: Column) => CATS.filter(k => !UPPER.includes(k)).reduce((a, k) => a + (c[k] ?? 0), 0);
export const colBonus = (c: Column) => (colUpper(c) >= 63 ? 35 : 0);
export const colTotal = (c: Column) => colUpper(c) + colBonus(c) + colLower(c);
/** Running total: each column times its multiplier (1, 2, 3), plus Storm bonuses. */
export const playerTotal = (p: PlayerState) => p.cols.reduce((a, c, i) => a + colTotal(c) * (i + 1), 0) + p.stormBonus;

const log = (s: GameState, seat: number, text: string, now: number) => { s.log.push({ at: now, seat, text }); if (s.log.length > 200) s.log.shift(); };

export function apply(s: GameState, seat: number, a: Action, now = Date.now()): Result {
  if (s.phase.k !== 'turn') return fail('The game is over');
  if (s.cur !== seat) return fail('It is not your turn');
  const p = s.players[seat];
  switch (a?.t) {
    case 'roll': {
      if (s.rolls >= 3) return fail('No rolls left. Choice a box.');
      const moved = s.held.map(h => !h || s.rolls === 0);
      if (s.rolls > 0 && !moved.some(Boolean)) return fail('All five dice are held. Choice a box.');
      s.dice = s.dice.map((v, i) => (moved[i] ? rollDie(s) : v));
      if (s.rolls === 0) s.held = [false, false, false, false, false];
      s.rolled = moved;
      s.rolls++;
      s.rollId++;
      if (isStorm(s.dice)) log(s, seat, `${p.name} rolled a PIPSTORM of ${s.dice[0]}s!`, now);
      return { ok: true };
    }
    case 'hold': {
      if (s.rolls === 0) return fail('Roll first');
      if (s.rolls >= 3) return fail('No rolls left. Choice a box.');
      const i = Number(a.i);
      if (!(i >= 0 && i < 5)) return fail('No such die');
      s.held[i] = !!a.on;
      return { ok: true };
    }
    case 'holds': {
      if (s.rolls === 0) return fail('Roll first');
      if (s.rolls >= 3) return fail('No rolls left. Choice a box.');
      if (!Array.isArray(a.held) || a.held.length !== 5) return fail('Bad holds');
      s.held = a.held.map(Boolean);
      return { ok: true };
    }
    case 'score': {
      if (s.rolls === 0) return fail('Roll first');
      const opts = options(s.rules, p, s.dice);
      const col = Number.isInteger(a.col) ? Number(a.col) : opts.find(o => o.cat === a.cat)?.col ?? 0;
      const pick = opts.find(o => o.cat === a.cat && o.col === col);
      if (!pick) return fail(p.cols[col]?.[a.cat] != null ? 'That box is already filled' : 'You cannot score that box with these dice');
      const storm = isStorm(s.dice);
      const bonus = storm && s.rules.stormBonus && p.cols.some(c => c.storm === 50) && !(pick.cat === 'storm') ? 100 : 0;
      p.cols[col][pick.cat] = pick.pts;
      p.stormBonus += bonus;
      if (storm && (pick.pts === 50 && pick.cat === 'storm' || bonus)) p.storms++;
      s.lastPick = { seat, col, cat: pick.cat, pts: pick.pts, bonus };
      const where = s.rules.columns > 1 ? ` (column x${col + 1})` : '';
      log(s, seat, `${p.name} scored ${pick.pts} in ${CAT_LABEL[pick.cat]}${where}${bonus ? ' and a +100 Storm bonus' : ''}.`, now);
      nextTurn(s, now);
      return { ok: true };
    }
    default: return fail('Unknown move');
  }
}

function nextTurn(s: GameState, now: number) {
  s.rolls = 0;
  s.held = [false, false, false, false, false];
  s.rolled = [false, false, false, false, false];
  s.cur = (s.cur + 1) % s.players.length;
  if (s.cur === 0) s.round++;
  s.turnStartedAt = now;
  if (s.round > totalTurns(s.rules)) finish(s, 'Every box is full', now);
}

export function finalFor(p: PlayerState, seat: number): Omit<FinalSeat, 'place'> {
  return {
    seat, total: playerTotal(p), upper: p.cols.map(colUpper), upperBonus: p.cols.filter(c => colBonus(c) > 0).length,
    lower: p.cols.map(colLower), stormBonus: p.stormBonus, storms: p.storms,
    zeroes: p.cols.reduce((a, c) => a + CATS.filter(k => c[k] === 0).length, 0),
  };
}

export function finish(s: GameState, reason: string, now = Date.now()) {
  const rows = s.players.map((p, i) => finalFor(p, i)).sort((a, b) => b.total - a.total);
  s.final = rows.map(r => ({ ...r, place: 1 + rows.filter(o => o.total > r.total).length }));
  s.phase = { k: 'over', reason };
  s.endedAt = now;
  const w = s.final.filter(f => f.place === 1).map(f => s.players[f.seat].name);
  log(s, -1, `${w.join(' and ')} ${w.length > 1 ? 'tie' : 'wins'} with ${s.final[0].total}.`, now);
}

export const places = (s: GameState) => s.final?.map(f => ({ seat: f.seat, place: f.place, total: f.total })) ?? [];
