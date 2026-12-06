import { CATS, UPPER, type BotLevel, type Cat } from './types.js';
import { counts, isStorm, options, colUpper, type Action, type GameState, type Choice, type PlayerState } from './engine.js';
import type { Rules } from './modes.js';

/** Rough average each box is worth over a game, so bots don't burn a good box on a weak roll. */
const EV: Record<Cat, number> = { ones: 2.1, twos: 5.3, threes: 8.6, fours: 12.2, fives: 15.7, sixes: 19.2, tk: 15, fk: 9, fh: 16, ss: 22, ls: 20, storm: 12, chance: 22 };

function rng(seed: number) {
  let a = seed | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function utility(rules: Rules, p: Pick<PlayerState, 'cols'>, o: Choice, d: number[], level: BotLevel): number {
  if (level === 0) return o.pts * (o.col + 1);
  const col = p.cols[o.col];
  let u = o.pts - EV[o.cat] * (level >= 2 ? 1 : 0.5);
  const up = UPPER.indexOf(o.cat);
  if (level >= 2 && up >= 0 && colUpper(col) < 63) u += (o.pts - 3 * (up + 1)) * (level >= 3 ? 0.3 : 0.5);
  if (o.cat === 'storm' && o.pts === 50) u += 25;
  u *= o.col + 1;
  if (rules.stormBonus && isStorm(d) && p.cols.some(c => c.storm === 50)) u += 100;
  return u;
}

export function bestPick(rules: Rules, p: Pick<PlayerState, 'cols'>, d: number[], level: BotLevel): Choice & { u: number } {
  let best: (Choice & { u: number }) | null = null;
  for (const o of options(rules, p, d)) { const u = utility(rules, p, o, d, level); if (!best || u > best.u) best = { ...o, u }; }
  return best!;
}

function chooseHolds(s: GameState, p: PlayerState, level: BotLevel, rand: () => number): boolean[] {
  const d = s.dice, c = counts(d);
  if (level === 0) {
    let mv = 1; for (let v = 1; v <= 6; v++) if (c[v] >= c[mv]) mv = v;
    return d.map(v => (rand() < 0.75 ? v === mv : rand() < 0.2));
  }
  if (level === 1) {
    const needStraight = p.cols.some(col => col.ss === null || col.ls === null);
    const lo = [1, 2, 3].find(st => c[st] && c[st + 1] && c[st + 2] && c[st + 3]);
    if (needStraight && lo) { const seen = new Set<number>(); return d.map(v => { if (seen.has(v) || v < lo || v > lo + 3) return false; seen.add(v); return true; }); }
    let mv = 6; for (let v = 6; v >= 1; v--) if (c[v] > c[mv]) mv = v;
    return d.map(v => (c[mv] >= 2 ? v === mv : v >= 5));
  }
  const N = level >= 3 ? 80 : 30;
  let bestMask = 0, bestV = -Infinity;
  for (let m = 0; m < 32; m++) {
    let acc = 0;
    for (let k = 0; k < N; k++) {
      const nd = d.map((v, i) => ((m >> i) & 1 ? v : 1 + Math.floor(rand() * 6)));
      acc += bestPick(s.rules, p, nd, level).u;
    }
    if (acc / N > bestV) { bestV = acc / N; bestMask = m; }
  }
  return d.map((_, i) => !!((bestMask >> i) & 1));
}

function shouldStop(s: GameState, p: PlayerState, level: BotLevel, rand: () => number) {
  if (level === 0) return rand() < 0.15;
  const o = options(s.rules, p, s.dice);
  if (o.some(x => (x.cat === 'storm' && x.pts === 50) || (x.cat === 'ls' && x.pts === 40))) return true;
  if (isStorm(s.dice) && p.cols.some(c => c.storm === 50)) return true;
  if (level === 1 && o.some(x => (x.cat === 'fh' && x.pts === 25) || (x.cat === 'ss' && x.pts === 30))) return true;
  return false;
}

/**
 * The bot's next move. Holds and stop decisions use a random stream seeded from the game and roll number, so
 * asking twice in the same spot gives the same answer: the bot sets its holds in one move, then rolls.
 */
export function botAction(s: GameState, level: BotLevel, seat = s.cur): Action | null {
  if (s.phase.k !== 'turn' || s.cur !== seat) return null;
  const p = s.players[seat];
  if (s.rolls === 0) return { t: 'roll' };
  const rand = rng(s.seed ^ Math.imul(s.rollId + 1, 7919) ^ Math.imul(seat + 1, 104729));
  if (s.rolls < 3 && !shouldStop(s, p, level, rand)) {
    const h = chooseHolds(s, p, level, rand);
    if (!h.every(Boolean)) {
      if (h.some((x, i) => x !== s.held[i])) return { t: 'holds', held: h };
      return { t: 'roll' };
    }
  }
  const b = bestPick(s.rules, p, s.dice, level);
  return { t: 'score', cat: b.cat, col: b.col };
}

/** The best box for these dice, for the kids hint and the turn clock. */
export function hintFor(s: GameState, seat: number) {
  if (s.rolls === 0 || s.phase.k !== 'turn') return null;
  const b = bestPick(s.rules, s.players[seat], s.dice, 2);
  return { cat: b.cat, col: b.col };
}
void CATS;
