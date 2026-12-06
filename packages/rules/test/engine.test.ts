import { describe, expect, it } from 'vitest';
import {
  CATS, MODES, PRESETS, apply, botAction, createGame, ladderFor, options, playerTotal, rawScore, rulesSummary, sanitizeRules, sanitizeTable, viewFor,
  type BotLevel, type GameState, type ModeId,
} from '../src/index.js';

const players = (n: number, level: BotLevel = 1) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, bot: true, level }));
const game = (mode: ModeId, n = 3, seed = 7) => createGame({ rules: MODES[mode].defaults, ladder: null, players: players(n), seed });

function playOut(s: GameState, levels: BotLevel[], max = 5000) {
  let moves = 0;
  while (s.phase.k !== 'over' && moves++ < max) {
    const a = botAction(s, levels[s.cur % levels.length])!;
    const r = apply(s, s.cur, a);
    if (!r.ok) throw new Error(`${r.error} for ${JSON.stringify(a)}`);
  }
  return moves;
}

describe('scoring', () => {
  it('scores every box like the real game', () => {
    expect(rawScore('threes', [3, 3, 1, 3, 6])).toBe(9);
    expect(rawScore('tk', [4, 4, 4, 2, 1])).toBe(15);
    expect(rawScore('tk', [4, 4, 3, 2, 1])).toBe(0);
    expect(rawScore('fk', [6, 6, 6, 6, 2])).toBe(26);
    expect(rawScore('fh', [2, 2, 5, 5, 5])).toBe(25);
    expect(rawScore('fh', [5, 5, 5, 5, 5])).toBe(0);
    expect(rawScore('ss', [1, 2, 3, 4, 6])).toBe(30);
    expect(rawScore('ss', [3, 4, 5, 6, 6])).toBe(30);
    expect(rawScore('ls', [2, 3, 4, 5, 6])).toBe(40);
    expect(rawScore('ls', [1, 2, 3, 4, 6])).toBe(0);
    expect(rawScore('storm', [4, 4, 4, 4, 4])).toBe(50);
    expect(rawScore('chance', [1, 2, 3, 4, 6])).toBe(16);
  });

  it('adds +35 at 63 in the top boxes', () => {
    const s = game('classic', 1);
    Object.assign(s.players[0].cols[0], { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18 });
    expect(playerTotal(s.players[0])).toBe(63 + 35);
    s.players[0].cols[0].sixes = 12;
    expect(playerTotal(s.players[0])).toBe(57);
  });

  it('applies the forced Joker rule and the +100 Storm bonus', () => {
    const s = game('classic', 2);
    const p = s.players[0];
    p.cols[0].storm = 50;
    const d = [5, 5, 5, 5, 5];
    // Fives open: must go there.
    expect(options(s.rules, p, d).map(o => o.cat)).toEqual(['fives']);
    p.cols[0].fives = 15;
    const lower = options(s.rules, p, d);
    expect(lower.find(o => o.cat === 'fh')!.pts).toBe(25);
    expect(lower.find(o => o.cat === 'ls')!.pts).toBe(40);
    expect(lower.every(o => !['ones', 'twos'].includes(o.cat))).toBe(true);
    s.rolls = 1; s.dice = d;
    expect(apply(s, 0, { t: 'score', cat: 'ls' }).ok).toBe(true);
    expect(p.cols[0].ls).toBe(40);
    expect(p.stormBonus).toBe(100);
    // Nothing lower open: zero in a top box.
    for (const k of ['tk', 'fk', 'fh', 'ss', 'chance'] as const) p.cols[0][k] = 1;
    expect(options(s.rules, p, d).every(o => o.pts === 0 && ['ones', 'twos', 'threes', 'fours', 'sixes'].includes(o.cat))).toBe(true);
  });

  it('gives no Storm bonus when the Pipstorm box holds a zero', () => {
    const s = game('classic', 2);
    s.players[0].cols[0].storm = 0;
    s.rolls = 1; s.dice = [2, 2, 2, 2, 2];
    expect(apply(s, 0, { t: 'score', cat: 'twos' }).ok).toBe(true);
    expect(s.players[0].stormBonus).toBe(0);
  });
});

describe('turns', () => {
  it('allows three rolls, holds keep their dice, and the turn passes after scoring', () => {
    const s = game('classic', 2);
    expect(apply(s, 1, { t: 'roll' }).ok).toBe(false);
    expect(apply(s, 0, { t: 'score', cat: 'chance' }).ok).toBe(false);
    expect(apply(s, 0, { t: 'roll' }).ok).toBe(true);
    const keep = s.dice[0];
    expect(apply(s, 0, { t: 'hold', i: 0, on: true }).ok).toBe(true);
    apply(s, 0, { t: 'roll' });
    apply(s, 0, { t: 'roll' });
    expect(s.dice[0]).toBe(keep);
    expect(apply(s, 0, { t: 'roll' }).ok).toBe(false);
    expect(apply(s, 0, { t: 'hold', i: 1, on: true }).ok).toBe(false);
    expect(apply(s, 0, { t: 'score', cat: 'chance' }).ok).toBe(true);
    expect(s.cur).toBe(1);
    expect(s.rolls).toBe(0);
    expect(s.players[0].cols[0].chance).not.toBeNull();
    s.rolls = 1;
    s.cur = 0;
    expect(apply(s, 0, { t: 'score', cat: 'chance' }).ok).toBe(false);
  });

  it('rolls fair dice', () => {
    const s = game('classic', 1, 99);
    const n = [0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 2000; i++) { s.rolls = 0; apply(s, 0, { t: 'roll' }); s.dice.forEach(v => n[v]++); }
    for (let v = 1; v <= 6; v++) expect(n[v]).toBeGreaterThan(1450);
  });
});

describe('full games', () => {
  for (const mode of Object.keys(MODES) as ModeId[]) {
    for (const lv of [0, 1, 2, 3] as BotLevel[]) {
      it(`${mode} with ${['Easy', 'Normal', 'Hard', 'Expert'][lv]} bots fills every box`, () => {
        const s = game(mode, 3, 11 + lv);
        playOut(s, [lv]);
        expect(s.phase.k).toBe('over');
        for (const p of s.players) for (const c of p.cols) for (const k of CATS) expect(c[k]).not.toBeNull();
        expect(s.final!.map(f => f.place)).toContain(1);
        expect(s.final![0].total).toBe(playerTotal(s.players[s.final![0].seat]));
      }, 30000);
    }
  }

  it('better bots score more on average', () => {
    const avg = (lv: BotLevel) => {
      let t = 0;
      for (let k = 0; k < 20; k++) { const s = game('classic', 1, 500 + k); playOut(s, [lv]); t += s.final![0].total; }
      return t / 20;
    };
    const easy = avg(0), normal = avg(1), expert = avg(3);
    expect(normal).toBeGreaterThan(easy);
    expect(expert).toBeGreaterThan(normal);
  }, 60000);
});

describe('tables', () => {
  it('ranks only standard rules', () => {
    expect(ladderFor(PRESETS.classic.rules)).toBe('classic');
    expect(ladderFor({ ...PRESETS.classic.rules, joker: false })).toBeNull();
    expect(ladderFor(PRESETS.blitz.rules)).toBe('blitz');
  });
  it('cleans host input', () => {
    expect(sanitizeRules({ mode: 'triple', columns: 9, clock: 7, x: 1 })).toEqual(MODES.triple.defaults);
    expect(sanitizeTable({ mode: 'pals', players: 99 }).players).toBe(4);
    expect(rulesSummary(PRESETS.triple.rules).join(' ')).toContain('three times');
  });
  it('shows options only to the player whose turn it is', () => {
    const s = game('pals', 2);
    apply(s, 0, { t: 'roll' });
    expect(viewFor(s, 0).you!.options.length).toBe(13);
    expect(viewFor(s, 0).you!.hint).not.toBeNull();
    expect(viewFor(s, 1).you!.options.length).toBe(0);
    expect(viewFor(s, null).you).toBeNull();
  });
});
