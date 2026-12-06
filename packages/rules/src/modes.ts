import type { BotLevel, ModeId } from './types.js';

/** Everything the host can set for a table. Only the keys in RULE_KEYS decide whether a table is ranked. */
export interface Rules {
  mode: ModeId;
  /** Scorecard columns: 1, or 3 in Triple Storm (scored x1, x2, x3). */
  columns: number;
  /** Official forced Joker rule for extra five-of-a-kinds. Off: an extra Pipstorm may go in any open box, scored normally. */
  joker: boolean;
  /** +100 for every extra Pipstorm after a 50 in the Pipstorm box. */
  stormBonus: boolean;
  /** Seconds per turn. 0 means no clock. When it runs out the best box is scored for you. */
  clock: number;
  /** Show the best box to score (kids help). Client-side only. */
  hints: boolean;
}

export interface TableSettings extends Rules { name: string; players: number; ranked: boolean }

export const RULE_KEYS = ['mode', 'columns', 'joker', 'stormBonus', 'clock', 'hints'] as const satisfies readonly (keyof Rules)[];

export interface ModeDef { id: ModeId; label: string; blurb: string; ages: string; minutes: string; maxPlayers: number; kids: boolean; defaults: Rules }

const base: Omit<Rules, 'mode'> = { columns: 1, joker: true, stormBonus: true, clock: 0, hints: false };

export const MODES: Record<ModeId, ModeDef> = {
  classic: { id: 'classic', label: 'Classic', blurb: '13 rounds, the official rules.', ages: '8+', minutes: '15–30', maxPlayers: 6, kids: false, defaults: { ...base, mode: 'classic' } },
  triple: { id: 'triple', label: 'Triple Storm', blurb: 'Three columns scored x1, x2 and x3. 39 turns.', ages: '10+', minutes: '40–60', maxPlayers: 6, kids: false, defaults: { ...base, mode: 'triple', columns: 3 } },
  blitz: { id: 'blitz', label: 'Blitz', blurb: 'Classic with a 20 second turn clock.', ages: '10+', minutes: '10–15', maxPlayers: 6, kids: false, defaults: { ...base, mode: 'blitz', clock: 20 } },
  pals: { id: 'pals', label: 'Pip Pals', blurb: 'Kids mode: it shows the best box to score.', ages: '6+', minutes: '15–20', maxPlayers: 4, kids: true, defaults: { ...base, mode: 'pals', hints: true } },
};

export type LadderId = ModeId;
export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 6;
export const BOT_LEVELS = ['Easy', 'Normal', 'Hard', 'Expert'] as const;
export const BOT_BLURB: Record<BotLevel, string> = { 0: 'Easy: holds at random', 1: 'Normal: chases its biggest set', 2: 'Hard: simulates the next roll', 3: 'Expert: plans for the +35 bonus' };

/** Ranked presets: one per mode with its standard rules. Each has its own ladder. */
export const PRESETS: Record<LadderId, { label: string; desc: string; rules: Rules }> = Object.fromEntries(
  Object.values(MODES).map(m => [m.id, { label: m.label, desc: m.blurb, rules: m.defaults }]),
) as any;

const clamp = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

/** Turn untrusted input (from a host's browser) into valid rules. Unknown keys are dropped. */
export function sanitizeRules(input: any): Rules {
  const i = input ?? {};
  const mode: ModeId = i.mode in MODES ? i.mode : 'classic';
  const d = MODES[mode].defaults;
  const clock = Number(i.clock);
  return {
    mode,
    columns: mode === 'triple' ? 3 : 1,
    joker: bool(i.joker, d.joker),
    stormBonus: bool(i.stormBonus, d.stormBonus),
    clock: [0, 15, 20, 30, 45, 60].includes(clock) ? clock : d.clock,
    hints: bool(i.hints, d.hints),
  };
}

export function sanitizeTable(input: any): TableSettings {
  const rules = sanitizeRules(input);
  const name = String(input?.name ?? 'My table').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) || 'My table';
  const max = MODES[rules.mode].maxPlayers;
  return { ...rules, name, players: clamp(input?.players, 2, max, Math.min(4, max)), ranked: input?.ranked !== false };
}

const rulesKey = (r: Rules) => JSON.stringify(RULE_KEYS.map(k => r[k]));

/** A table is ranked only when its rules exactly match its mode's preset. Returns that ladder. */
export function ladderFor(r: Rules): LadderId | null {
  return r.mode in PRESETS && rulesKey(PRESETS[r.mode].rules) === rulesKey(r) ? r.mode : null;
}

/** Plain-language summary of the rules, shown before joining a table. */
export function rulesSummary(r: Rules): string[] {
  const M = MODES[r.mode];
  const turns = 13 * r.columns;
  const out = [`${M.label}: ${turns} turns each. Roll five dice up to three times a turn, holding any you like between rolls, then score one empty box.`];
  if (r.columns === 3) out.push('Three columns: the first counts once, the second twice, the third three times. Each column has its own +35 top bonus.');
  out.push('Reach 63 in the top boxes for +35. Full House 25, Small Straight 30, Large Straight 40, Pipstorm (five of a kind) 50.');
  if (r.stormBonus) out.push('Every extra Pipstorm after a 50 scores +100.');
  out.push(r.joker ? 'Joker rule: an extra Pipstorm goes in its matching top box if open; otherwise any lower box scores full (Full House 25, straights 30 and 40).' : 'House rule: an extra Pipstorm may go in any open box, scored normally.');
  if (r.clock) out.push(`${r.clock} second turn clock. When it runs out, your best box is scored for you.`);
  if (r.hints) out.push('Hints show the best box to score.');
  return out;
}
