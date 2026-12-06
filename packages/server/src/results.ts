import { type GameState, type LadderId, type Rules } from '@pip/rules';

/** One finished match, as sent to the launcher. Schema documented in docs/launcher-sync.md. */
export interface MatchResult {
  schema: 1;
  matchId: string;
  game: string;
  ranked: boolean;
  ladder: LadderId | null;
  tableName: string;
  rules: Rules;
  startedAt: string;
  endedAt: string;
  endReason: string;
  rounds: number;
  seed: number;
  seats: SeatResult[];
}

export interface SeatResult {
  seat: number;
  /** Launcher player id, or null for a bot seat. */
  playerId: string | null;
  displayName: string;
  bot: boolean;
  botLevel: number | null;
  /** 1 = winner. Equal scores share a place. */
  place: number;
  /** Final score. Named finalCash because that is the launcher's shared score field. */
  finalCash: number;
  /** Turns the Blitz clock ran out on. */
  timedOutTurns: number;
  /** The player left or dropped and a bot finished the game for them. */
  leftEarly: boolean;
  /** Extra per-seat stats. The launcher stores every numeric key; its manifest decides which it shows. */
  stats: { finalScore: number; upperTotal: number; upperBonus: number; lowerTotal: number; storms: number; stormBonus: number; zeroes: number; won: number };
}

export interface SeatMeta { left: boolean; timeouts?: number }

export function buildResult(opts: { matchId: string; game: string; tableName: string; state: GameState; seats: SeatMeta[] }): MatchResult {
  const { state: s } = opts;
  if (s.phase.k !== 'over' || !s.final) throw new Error('Game is not over');
  return {
    schema: 1,
    matchId: opts.matchId,
    game: opts.game,
    ranked: s.ladder !== null,
    ladder: s.ladder,
    tableName: opts.tableName,
    rules: s.rules,
    startedAt: new Date(s.startedAt).toISOString(),
    endedAt: new Date(s.endedAt ?? Date.now()).toISOString(),
    endReason: s.phase.reason,
    rounds: Math.min(s.round, 13 * s.rules.columns),
    seed: s.seed,
    seats: s.final.map(f => {
      const p = s.players[f.seat], m = opts.seats[f.seat];
      return {
        seat: f.seat, playerId: p.bot ? null : p.id, displayName: p.name, bot: p.bot,
        botLevel: p.bot ? p.level : null, place: f.place, finalCash: f.total, timedOutTurns: m?.timeouts ?? 0, leftEarly: m?.left ?? false,
        stats: {
          finalScore: f.total, upperTotal: f.upper.reduce((a, b) => a + b, 0), upperBonus: f.upperBonus, lowerTotal: f.lower.reduce((a, b) => a + b, 0),
          storms: f.storms, stormBonus: f.stormBonus, zeroes: f.zeroes, won: f.place === 1 ? 1 : 0,
        },
      };
    }).sort((a, b) => a.seat - b.seat),
  };
}
