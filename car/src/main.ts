// Pipstorm on a car screen: roll five dice up to three times, keep the ones you like, fill a box.
import { apply, botAction, CAT_LABEL, CATS, colBonus, colUpper, createGame, MODES, options, playerTotal, UPPER, hintFor, type BotLevel, type Cat, type GameState } from '../../packages/rules/src/index';
import { $, esc, run, seatsBar, sleep, type Ctx, type Game } from './kit';

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const LEVEL: Record<string, BotLevel> = { easy: 0, normal: 1, hard: 2 };
let ctx: Ctx<GameState>;
let shaking = false;

const die = (v: number, i: number, held: boolean, can: boolean, rolling: boolean) =>
  `<button class="die ${held ? 'held' : ''} ${rolling ? 'shake' : ''}" data-hold="${i}" ${can ? '' : 'disabled'} aria-label="${v}${held ? ', kept' : ''}">
    ${Array.from({ length: 9 }, (_, k) => `<i style="visibility:${PIPS[v].includes(k) ? 'visible' : 'hidden'}"></i>`).join('')}
    ${held ? '<span class="keep">KEEP</span>' : ''}</button>`;

function card(s: GameState, me: number | null) {
  const p = me !== null ? s.players[me] : null;
  const opts = p && s.rolls > 0 ? options(s.rules, p, s.dice).filter((o) => o.col === 0) : [];
  const hint = me !== null && s.rolls > 0 ? hintFor(s, me) : null;
  const row = (c: Cat) => `<tr class="${c === 'sixes' ? 'last-up' : ''}"><th>${esc(CAT_LABEL[c])}</th>${s.players.map((pl, i) => {
    const v = pl.cols[0][c];
    if (v != null) return `<td class="${s.lastPick && s.lastPick.seat === i && s.lastPick.cat === c ? 'new' : ''}">${v}</td>`;
    const o = i === me ? opts.find((x) => x.cat === c) : null;
    return o ? `<td><button class="pick ${hint && hint.cat === c ? 'hint' : ''} ${o.pts ? '' : 'zero'}" data-cat="${c}">${o.pts}</button></td>` : '<td></td>';
  }).join('')}</tr>`;
  return `<table class="card">
    <tr class="head"><th></th>${s.players.map((_, i) => `<th style="color:${ctx.seats[i].color}">${esc(ctx.seats[i].name)}</th>`).join('')}</tr>
    ${UPPER.map(row).join('')}
    <tr class="sum"><th>Bonus <small>(63+)</small></th>${s.players.map((pl) => `<td>${colBonus(pl.cols[0]) ? '+35' : `<small>${colUpper(pl.cols[0])}/63</small>`}</td>`).join('')}</tr>
    ${CATS.filter((c) => !UPPER.includes(c)).map(row).join('')}
    <tr class="total"><th>Total</th>${s.players.map((pl) => `<td>${playerTotal(pl)}</td>`).join('')}</tr>
  </table>`;
}

function render(s: GameState, me: number | null) {
  const over = s.phase.k === 'over';
  const p = s.players[s.cur];
  const can = me !== null && !over;
  const left = 3 - s.rolls;
  const msg = over ? `<b>${esc(s.log[s.log.length - 1]?.text || '')}</b>`
    : !can ? `${esc(p.name)} is rolling…`
    : s.rolls === 0 ? `<b>${esc(p.name)}</b>, roll the dice!`
    : left ? `Tap dice to keep them, then roll again. Or pick a box on the card.` : `Pick a box on the card.`;
  document.body.innerHTML = `
    <div class="k-top"><div class="k-title">⚡ Pipstorm</div>${seatsBar(ctx.seats, over ? null : s.cur, (i) => `<b>${playerTotal(s.players[i])}</b>`)}</div>
    <div class="k-main">
      <div class="k-stage">
        <div class="round">Round ${Math.min(13, s.round)} of 13</div>
        <div class="tray">${s.dice.map((v, i) => die(v, i, s.held[i] && s.rolls > 0, can && s.rolls > 0 && s.rolls < 3, shaking && (!s.held[i] || s.rolls === 1))).join('')}</div>
        <div class="k-msg">${msg}</div>
        ${can ? `<button class="bsg-btn roll" id="roll" ${left && !(s.rolls > 0 && s.held.every(Boolean)) ? '' : 'disabled'}>🎲 ${s.rolls === 0 ? 'Roll' : 'Roll again'} · ${left} left</button>` : ''}
      </div>
      <div class="k-side wide">${card(s, can ? s.cur : null)}</div>
    </div>`;
  $('#roll')?.addEventListener('click', () => act(me!, { t: 'roll' }));
  document.querySelectorAll<HTMLElement>('[data-hold]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.hold);
    act(me!, { t: 'hold', i, on: !s.held[i] });
  }));
  document.querySelectorAll<HTMLElement>('[data-cat]').forEach((b) => b.addEventListener('click', () => act(me!, { t: 'score', cat: b.dataset.cat as Cat, col: 0 })));
}

async function rollAnim(s: GameState) {
  shaking = true;
  const keep = s.dice.slice();
  for (let k = 0; k < 5; k++) {
    s.dice = s.dice.map((v, i) => (s.held[i] && s.rolls > 1 ? v : 1 + Math.floor(Math.random() * 6)));
    render(s, null);
    await sleep(90);
  }
  s.dice = keep;
  shaking = false;
}

async function act(seat: number, a: Parameters<typeof apply>[2]) {
  if (ctx.busy) return;
  const s = ctx.state;
  if (!apply(s, seat, a).ok) return;
  if (a.t === 'roll') {
    ctx.busy = true;
    await rollAnim(s);
    ctx.busy = false;
  }
  if (a.t === 'score') {
    render(s, null);
    await sleep(700);
    return ctx.done();
  }
  ctx.save();
  render(s, seat);
}

const game: Game<GameState> = {
  ready: (c) => { ctx = c; },
  create: (m) => createGame({
    rules: { ...MODES.classic.defaults, hints: true }, ladder: null,
    players: m.seats.map((x) => ({ id: `seat${x.seat}`, name: x.name, bot: x.bot, level: LEVEL[x.level || 'normal'] ?? 1 })),
  }),
  turn: (s) => (s.phase.k === 'over' ? null : s.cur),
  result(s) {
    const places = s.players.map((_, i) => s.final!.find((f) => f.seat === i)!.place);
    const stats = s.players.map((_, i) => { const f = s.final!.find((x) => x.seat === i)!; return { finalScore: f.total, upperBonus: f.upperBonus, storms: f.storms, zeroes: f.zeroes }; });
    return { places, stats, endReason: s.log[s.log.length - 1]?.text, rounds: 13 };
  },
  status: (s) => `${s.players[s.cur].name}’s turn · round ${Math.min(13, s.round)} of 13`,
  render,
  async bot(s, seat, level) {
    for (let guard = 0; guard < 20 && s.cur === seat && s.phase.k === 'turn'; guard++) {
      const a = botAction(s, LEVEL[level || 'normal'] ?? 1, seat);
      if (!a) break;
      apply(s, seat, a);
      if (a.t === 'roll') await rollAnim(s);
      render(s, null);
      await sleep(a.t === 'score' ? 1100 : 700);
    }
  },
  coverNote(s, seat) {
    const l = s.lastPick;
    return l ? `${s.players[l.seat].name} scored ${l.pts} in ${CAT_LABEL[l.cat]}. Pass the screen to ${s.players[seat].name}.` : undefined;
  },
};
void run(game);
