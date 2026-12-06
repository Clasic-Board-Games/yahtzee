import { options, playerTotal, colUpper, colBonus, type FinalSeat, type GameState, type LogLine, type Phase, type Choice } from './engine.js';
import { hintFor } from './bots.js';
import type { Column } from './types.js';
import type { LadderId, Rules } from './modes.js';

export interface SeatView { id: string; name: string; bot: boolean; level: number; cols: Column[]; upper: number[]; bonus: number[]; stormBonus: number; storms: number; total: number }
export interface YourView { seat: number; canAct: boolean; options: Choice[]; hint: { cat: string; col: number } | null }

export interface GameView {
  rules: Rules; ladder: LadderId | null; players: SeatView[]; you: YourView | null;
  cur: number; round: number; rolls: number; dice: number[]; held: boolean[]; rollId: number; rolled: boolean[];
  lastPick: GameState['lastPick']; phase: Phase; log: LogLine[]; final: FinalSeat[] | null;
  /** Seconds left on the turn clock, if the table has one. */
  clockLeft: number | null;
  /** Options for the player whose turn it is (so spectators can follow). */
  curOptions: Choice[];
}

/** Everything on a dice table is public, so every seat sees the same board; `you` adds your own choices. */
export function viewFor(s: GameState, seat: number | null, now = Date.now()): GameView {
  const turn = s.phase.k === 'turn';
  const curOptions = turn && s.rolls > 0 ? options(s.rules, s.players[s.cur], s.dice) : [];
  return {
    rules: s.rules, ladder: s.ladder,
    players: s.players.map(p => ({ id: p.id, name: p.name, bot: p.bot, level: p.level, cols: p.cols.map(c => ({ ...c })), upper: p.cols.map(colUpper), bonus: p.cols.map(colBonus), stormBonus: p.stormBonus, storms: p.storms, total: playerTotal(p) })),
    you: seat !== null ? { seat, canAct: turn && s.cur === seat, options: s.cur === seat ? curOptions : [], hint: s.cur === seat && s.rules.hints ? hintFor(s, seat) : null } : null,
    cur: s.cur, round: s.round, rolls: s.rolls, dice: s.dice.slice(), held: s.held.slice(), rollId: s.rollId, rolled: s.rolled.slice(),
    lastPick: s.lastPick, phase: s.phase, log: s.log.slice(-60), final: s.final,
    clockLeft: turn && s.rules.clock ? Math.max(0, Math.ceil(s.rules.clock - (now - s.turnStartedAt) / 1000)) : null,
    curOptions,
  };
}
