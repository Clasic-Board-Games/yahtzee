import type { Room } from 'colyseus.js';
import { BOT_LEVELS, CATS, CAT_HINT, CAT_LABEL, MODES, UPPER, isStorm, type Cat, type GameView } from '@pip/rules';
import { Tray } from './dice.js';
import { forget, net, remember, type ChatLine, type TableInfo } from './net.js';
import { seatColors } from './state.js';
import { $, $$, ask, closeModal, esc, initials, toast } from './ui.js';
import { voice } from './voice.js';
import { AvDock } from './av-dock.js';
import { bridge } from './launcher-bridge.js';
import { turnAlerts } from './launcher-turn.js';
import { DICE, dice, feltOf, gameLook, onLooksChange, shade, styleTag, theme, wantLooks } from './cosmetics.js';
import { rankDelta, rankTag } from './rank-badge.js';

let room: Room | null = null;
let T: TableInfo | null = null;
let tray: Tray | null = null;
let chat: ChatLine[] = [];
let ratings: any = null;
let result: any = null;
let resultShown = '';
let voiceTried = '';
let tab: 'me' | 'table' = 'me';
let clockT = 0;
let flashT = 0;
/** Holds the player just tapped, shown at once while the server confirms. */
let localHeld: boolean[] | null = null;

const V = () => T?.view ?? null;
const you = () => (T?.you ?? null) as number | null;
const myTurn = () => { const v = V(); return !!v && T?.status === 'playing' && !!v.you?.canAct; };
const colors = () => (V() ? seatColors(V()!.players.length, you()) : []);
function put(sel: string, html: string) { const el = $(sel); if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } }

export const currentRoom = () => room;
export const inTable = () => !!room;

/* ------------------------------------------------------------------ joining */

export async function enter(r: Room) {
  if (room && room !== r) await leave(false);
  room = r; T = null; chat = []; ratings = null; result = null; resultShown = ''; voiceTried = ''; localHeld = null;
  remember(r);
  r.onMessage('table', (t: TableInfo) => { T = t; localHeld = null; render(); });
  r.onMessage('chat', (l: ChatLine) => { chat.push(l); chat = chat.slice(-200); renderChat(); });
  r.onMessage('chatHistory', (ls: ChatLine[]) => { chat = ls; renderChat(); });
  r.onMessage('error', (m: string) => { localHeld = null; toast(m); render(); });
  r.onMessage('notice', (m: string) => toast(m));
  r.onMessage('result', (res: any) => { result = res; setTimeout(() => showResult(), 1200); });
  r.onMessage('ratings', (rr: any) => { ratings = rr; if (resultShown) showResult(true); });
  r.onMessage('pong', () => {});
  r.onLeave(code => {
    if (room !== r) return;
    room = null; T = null; forget(); bridge.setTable(null); void voice.leave();
    if (code === 4001) toast('The host removed you from the table.');
    else if (code > 1000) toast('Disconnected from the table.');
    renderEmpty();
  });
  location.hash = 'play';
}

export async function leave(goLobby = true) {
  turnAlerts.report(null);
  const r = room;
  room = null; T = null; forget(); bridge.setTable(null);
  await voice.leave();
  closeModal();
  if (r) await r.leave(true).catch(() => {});
  renderEmpty();
  if (goLobby) location.hash = 'lobby';
}

export async function tryResume() {
  const r = await net.resume();
  if (r) await enter(r);
  return !!r;
}

function renderEmpty() {
  turnAlerts.report(null);
  $('#empty').hidden = false; $('#waiting').hidden = true; $('#game').classList.add('idle');
  document.body.classList.remove('talk');
  clearInterval(clockT);
}

/* ------------------------------------------------------------------ voice */

/** The table's voice key while this player is seated at a game in progress. */
const voiceSeat = () => (T && !T.spectator && T.you !== null && T.status === 'playing' ? `table:${T.roomId}` : null);
let dock: AvDock | null = null;

async function syncVoice() {
  if (!T || T.spectator || T.you === null) { if (voice.key.startsWith('table:')) await voice.leave(); renderMic(); return; }
  const key = `table:${T.roomId}`;
  if (T.status === 'playing' && voice.key !== key && voiceTried !== key) {
    voiceTried = key;
    await dock?.connect(false); // the MIC and CAM buttons try again
  }
  renderMic();
}

function renderMic() { dock?.render(); }

/* ------------------------------------------------------------------ render */

function render() {
  if (!T) return renderEmpty();
  $('#empty').hidden = true;
  $('#game').classList.toggle('idle', T.status === 'waiting' || !T.view);
  renderWaiting();
  const v = V();
  if (!v) return;
  renderTop(v);
  renderPlayers(v);
  renderTray(v);
  renderCard(v);
  renderLog(v);
  void syncVoice();
}

function renderTop(v: GameView) {
  const M = MODES[v.rules.mode];
  $('#modeName').textContent = `${M.label}${T!.ladder ? ' · Ranked' : ''}`;
  const turns = 13 * v.rules.columns;
  $('#roundNo').innerHTML = `TURN <b>${Math.min(v.round, turns)}</b> / ${turns}`;
  clearInterval(clockT);
  const clock = $('#clock');
  if (v.clockLeft !== null && v.phase.k === 'turn') {
    let left = v.clockLeft;
    const tick = () => { clock.hidden = false; clock.textContent = `${left}s`; clock.classList.toggle('low', left <= 5); left = Math.max(0, left - 1); };
    tick();
    clockT = window.setInterval(tick, 1000);
  } else clock.hidden = true;
}

function renderPlayers(v: GameView) {
  const cols = colors();
  put('#players', v.players.map((p, i) => {
    const on = i === v.cur && v.phase.k === 'turn';
    const status = on ? (i === you() ? 'Your turn' : p.bot ? `${BOT_LEVELS[p.level]} bot · rolling` : 'Rolling') : p.bot ? `${BOT_LEVELS[p.level]} bot` : T!.seats[i]?.connected === false ? 'Reconnecting…' : T!.seats[i]?.autopilot ? 'Bot is playing' : 'Player';
    return `<div class="pchip${on ? ' on' : ''}"><span class="pav" style="background:${cols[i]}">${esc(initials(p.name))}</span><span class="pinfo"><span class="prow"><b>${esc(i === you() ? 'You' : p.name)}</b><b class="ptot">${p.total}</b></span><small>${rankTag(p.bot ? null : p.id)}${esc(status)}</small></span></div>`;
  }).join(''));
}

// Looks from the launcher Locker: the roller's cup and dice, and the host's table theme on the felt.
function applyLooks(v: GameView | null) {
  if (!T) return;
  const host = T.seats.find(s => s.host && !s.bot)?.id;
  const roller = v ? T.seats[v.cur] : undefined;
  const rid = roller && !roller.bot ? roller.id : undefined;
  wantLooks([host, ...T.seats.filter(s => !s.bot).map(s => s.id)]);
  const cup = gameLook(rid)?.a as string[] | undefined;
  const d = dice(rid) ?? (cup?.[2] && DICE[cup[2]] ? { face: DICE[cup[2]][0], pip: DICE[cup[2]][1], edge: DICE[cup[2]][2] } : null);
  let css = '';
  if (d) css += `.dface { background: ${d.face}; box-shadow: inset 0 0 0 1.5px ${d.edge}, inset -3px -4px 8px ${shade(d.edge, -0.2)}55; } .dface i:not(.red) { background: ${d.pip}; }\n`;
  if (cup) css += `.cpo { background: linear-gradient(180deg, ${cup[1]} 0 9%, ${shade(cup[1], -0.3)} 9% 11%, color-mix(in srgb, ${cup[0]} 70%, hsl(0 0% var(--l))) 11% 86%, ${shade(cup[0], -0.35)} 86%); } .cpi { background: linear-gradient(180deg, ${shade(cup[1], -0.15)} 0 6%, ${shade(cup[0], -0.45)} 6%); } .cupbase { background: radial-gradient(circle at 50% 45%, ${shade(cup[0], -0.3)}, ${shade(cup[0], -0.6)}); }\n`;
  const t = theme(host);
  if (t) { const f = feltOf(t); css += `.felt { background: radial-gradient(120% 90% at 50% 30%, ${shade(f, 0.15)} 0%, ${f} 55%, ${shade(f, -0.35)} 100%); box-shadow: inset 0 0 0 5px ${t.rim}; }\n`; }
  styleTag('pipLooks', css || null);
}
onLooksChange(() => applyLooks(V()));

function renderTray(v: GameView) {
  applyLooks(v);
  const held = localHeld ?? v.held;
  const can = myTurn() && v.rolls > 0 && v.rolls < 3;
  tray!.update(v.dice, held, v.rollId, v.rolled, can);
  const name = v.players[v.cur]?.name ?? '';
  $('#turnName').textContent = v.phase.k === 'over' ? 'Game over' : v.cur === you() ? 'Your turn' : `${name}'s turn`;
  turnAlerts.report(T?.status === 'playing' && v.phase.k === 'turn' && name ? { key: `${v.round}:${v.cur}`, isMe: myTurn(), name } : null);
  put('#rollPips', [0, 1, 2].map(i => `<span class="${i < 3 - v.rolls ? 'on' : ''}"></span>`).join(''));
  const opts = v.curOptions;
  const joker = v.rolls > 0 && isStorm(v.dice) && v.players[v.cur].cols.some(c => c.storm !== null) && v.rules.joker;
  $('#joker').hidden = !joker;
  const b = $<HTMLButtonElement>('#rollBtn');
  const me = myTurn();
  b.disabled = !me || tray!.rolling || v.rolls >= 3 || (v.rolls > 0 && held.every(Boolean));
  b.textContent = v.phase.k === 'over' ? 'Game over' : !me ? `${name} is rolling` : v.rolls === 0 ? 'Roll the dice' : v.rolls < 3 ? `Roll again (${3 - v.rolls} left)` : 'Pick a box';
  $('#hint').textContent = v.phase.k === 'over' ? '' : !me ? (T!.spectator ? 'You are watching this table.' : 'Wait for your turn. Their scores show on the Whole table tab.')
    : v.rolls === 0 ? 'Up to 3 rolls. Tap dice to hold them between rolls.' : v.rolls < 3 ? 'Tap dice to hold, roll again, or score a box now.' : 'No rolls left. Pick a box on your card.';
  void opts;
}

/** One scorecard cell button for you: a filled score, a preview you can tap, or empty. */
function cell(v: GameView, cat: Cat, col: number, big = false) {
  const me = you();
  if (me === null) return '';
  const p = v.players[me], filled = p.cols[col][cat];
  const opt = v.you?.options.find(o => o.cat === cat && o.col === col);
  const hint = v.you?.hint && v.you.hint.cat === cat && v.you.hint.col === col;
  const hot = v.lastPick && v.lastPick.seat === me && v.lastPick.cat === cat && v.lastPick.col === col;
  const cls = ['box', filled !== null ? 'filled' : opt ? (opt.pts > 0 ? 'avail' : 'avail zero') : '', hint ? 'hint' : '', hot ? 'hot' : ''].join(' ');
  const val = filled !== null ? filled : opt ? opt.pts : '';
  const label = big ? `<span class="bl"><b>${CAT_LABEL[cat]}</b><small>${CAT_HINT[cat]}</small></span>` : '';
  const aria = `${CAT_LABEL[cat]}${v.rules.columns > 1 ? ` column ${col + 1}` : ''}: ${filled !== null ? `scored ${filled}` : opt ? `score ${opt.pts}` : 'empty'}`;
  return `<button type="button" class="${cls}" data-cat="${cat}" data-col="${col}" ${opt && myTurn() ? '' : 'tabindex="-1"'} aria-label="${aria}">${label}<span class="bv">${val}</span></button>`;
}

function renderCard(v: GameView) {
  $$('#cardTabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  const me = you();
  if (me === null && tab === 'me') tab = 'table';
  const meTab = $<HTMLButtonElement>('#cardTabs [data-tab="me"]');
  meTab.hidden = me === null;
  if (me !== null) meTab.textContent = `My card · ${v.players[me].total}`;
  if (tab === 'table' || me === null) return put('#cardBody', wholeTable(v));
  const p = v.players[me];
  if (v.rules.columns === 1) {
    const up = p.upper[0];
    put('#cardBody', `<div class="sc1"><div class="scol">${UPPER.map(c => cell(v, c, 0, true)).join('')}
      <div class="upbar"><span class="uprow"><span>Top ${up} / 63</span><b>+35</b></span><span class="track"><span style="width:${Math.min(100, Math.round(up / 63 * 100))}%"></span></span><small>${up >= 63 ? 'Bonus +35 earned' : `${63 - up} more for +35`}</small></div></div>
      <div class="scol">${CATS.filter(c => !UPPER.includes(c)).map(c => cell(v, c, 0, true)).join('')}<div class="sbonus"><span>Storm bonus</span><b>${p.stormBonus}</b></div></div></div>`);
  } else {
    const head = `<tr><th>Box</th>${p.cols.map((_, i) => `<th class="num">x${i + 1}</th>`).join('')}</tr>`;
    const rows = CATS.map(c => `<tr><th><b>${CAT_LABEL[c]}</b><small>${CAT_HINT[c]}</small></th>${p.cols.map((_, i) => `<td>${cell(v, c, i)}</td>`).join('')}</tr>`).join('');
    const foot = `<tr class="sum"><th>Top / bonus</th>${p.cols.map((_, i) => `<td class="num">${p.upper[i]}${p.bonus[i] ? ' +35' : ''}</td>`).join('')}</tr><tr class="sum"><th>Storm bonus</th><td class="num" colspan="${p.cols.length}">${p.stormBonus}</td></tr>`;
    put('#cardBody', `<table class="sc3">${head}${rows}${foot}</table>`);
  }
}

function wholeTable(v: GameView) {
  const cols = colors();
  const head = `<tr><th>Box</th>${v.players.map((p, i) => `<th class="num"><span class="sw" style="background:${cols[i]}"></span>${esc(i === you() ? 'You' : p.name)}</th>`).join('')}</tr>`;
  const val = (p: GameView['players'][number], c: Cat) => {
    const xs = p.cols.map(col => col[c]);
    return xs.every(x => x === null) ? '' : v.rules.columns === 1 ? String(xs[0]) : xs.map(x => (x === null ? '·' : x)).join(' / ');
  };
  const rows = CATS.map(c => `<tr><th>${CAT_LABEL[c]}</th>${v.players.map((p, i) => {
    const hot = v.lastPick && v.lastPick.seat === i && v.lastPick.cat === c;
    const prev = i === v.cur && v.cur !== you() && v.curOptions.find(o => o.cat === c && o.col === 0);
    return `<td class="num${hot ? ' hot' : ''}">${val(p, c) || (prev && v.rules.columns === 1 ? `<span class="prev">${prev.pts}</span>` : '')}</td>`;
  }).join('')}</tr>`).join('');
  const sums = [
    ['Top total', (p: GameView['players'][number]) => p.upper.join(' / ')],
    ['Top bonus', (p: GameView['players'][number]) => p.bonus.map((b, k) => (b ? 35 : `${Math.max(0, 63 - p.upper[k])} to go`)).join(' / ')],
    ['Storm bonus', (p: GameView['players'][number]) => String(p.stormBonus)],
    ['Total', (p: GameView['players'][number]) => `<b>${p.total}</b>`],
  ] as const;
  const foot = sums.map(([l, f]) => `<tr class="sum"><th>${l}</th>${v.players.map(p => `<td class="num">${f(p)}</td>`).join('')}</tr>`).join('');
  return `<div class="scroll"><table class="whole">${head}${rows}${foot}</table></div>`;
}

function renderLog(v: GameView) {
  put('#log', v.log.slice(-40).map(l => `<div class="${l.seat < 0 ? 'sys' : ''}">${esc(l.text)}</div>`).join(''));
  const f = $('#log'); f.scrollTop = f.scrollHeight;
}

function renderChat() {
  const f = $('#gchat');
  f.innerHTML = chat.map(m => m.sys ? `<div class="sys">${esc(m.text)}</div>` : voice.blocked.has(m.id) ? '<div class="sys">Message from a blocked player hidden.</div>' : `<div><b>${esc(m.name)}${m.spectator ? ' (watching)' : ''}</b> ${esc(m.text)}</div>`).join('');
  f.scrollTop = f.scrollHeight;
}

/** Tell the launcher which table you sit at, so friends you invite land here and show up in the waiting room. */
function reportTable() {
  const t = T;
  if (!t || t.spectator || t.you === null) { bridge.setTable(null); return; }
  const people = t.seats.filter(s => !s.bot).length;
  bridge.setTable({ id: t.roomId, name: t.settings.name, status: t.status === 'waiting' ? 'waiting' : 'playing', openSeats: Math.max(0, t.settings.players - people) });
}

function renderWaiting() {
  const t = T!;
  reportTable();
  const w = $('#waiting');
  w.hidden = t.status !== 'waiting';
  if (w.hidden) return;
  const invited = bridge.invited(t.roomId, t.seats.map(s => s.id)).filter(i => i.status !== 'declined').length;
  const host = t.seats[t.you ?? -1]?.host;
  $('#wTitle').textContent = `${t.settings.name}: waiting for players`;
  put('#wSeats', t.seats.map((s, i) => `<div class="seatrow"><span class="lb-who"><span class="dot ${s.connected ? '' : 'off'}"></span>${s.bot ? '' : bridge.avatarImg(s.id, s.name) + rankTag(s.id)}${esc(s.name)}${s.bot ? ` <span class="note">${s.level} bot</span>` : ''}${s.host ? ' <span class="tag">host</span>' : ''}</span>${host && s.bot ? `<button class="pm" data-rm="${i}">Remove</button>` : ''}</div>`).join('') +
    bridge.invitedHtml(t.roomId, t.seats.map(s => s.id)) +
    Array.from({ length: Math.max(0, t.settings.players - t.seats.length - invited) }, () => '<div class="seatrow note">Empty seat: a bot fills it at the start</div>').join(''));
  $('#wRules').innerHTML = t.summary.slice(0, 5).map(x => `<li>${esc(x)}</li>`).join('');
  $('#wHost').hidden = !host;
  put('#wInvite', t.spectator ? '' : bridge.inviteButtonHtml('Invite friends'));
  $('#wNote').textContent = host ? 'Family members can join from the lobby. Start now and bots fill the empty seats.' : t.spectator ? 'You will watch once the host starts.' : 'Waiting for the host to start the game.';
  const lad = t.ladder ? MODES[t.ladder as keyof typeof MODES]?.label : null;
  $('#wRank').textContent = lad ? `Ranked on the ${lad} ladder. Ranks move when two or more people play.` : 'Casual game: ranks do not change.';
}

function showResult(update = false) {
  const v = V();
  if (!result || !T || !v?.final) return;
  if (resultShown === result.matchId && !update) return;
  resultShown = result.matchId;
  const cols = colors();
  const order = [...v.final].sort((a, b) => a.place - b.place);
  const mine = order.find(f => f.seat === T!.you);
  const delta = (seat: number) => { const pid = result.seats.find((s: any) => s.seat === seat)?.playerId; const r = ratings?.ratings?.find((x: any) => x.playerId === pid); return rankDelta(r); };
  const ord = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'];
  const title = T.spectator ? `${esc(v.players[order[0].seat].name)} takes the storm` : mine?.place === 1 ? 'You take the storm!' : `You finished ${ord[mine?.place ?? 0] ?? ''}`;
  const note = T.spectator ? 'You watched as a spectator, so your record does not change.' : result.ranked ? (!ratings ? 'Sending the result to your launcher…' : ratings.ratings?.length ? 'Ranks updated by your launcher.' : (result.seats.filter((x: any) => !x.bot).length < 2 ? 'Saved as a win or loss. Ranks only move when two or more people play.' : 'Saved by your launcher.')) : 'Casual game: wins and losses count, ranks do not change.';
  const head = `<tr><th>Player</th><th class="num">Top</th><th class="num">Bonus</th><th class="num">Pipstorms</th><th class="num">Total</th>${result.ranked ? '<th class="num">Rank</th>' : ''}</tr>`;
  const rows = order.map(f => {
    const p = v.players[f.seat], d = delta(f.seat);
    return `<tr class="${f.seat === T!.you ? 'me' : ''}"><td><span class="sw" style="background:${cols[f.seat]}"></span>${f.place}. ${rankTag(p.bot ? null : p.id)}${esc(f.seat === T!.you ? 'You' : p.name)}${p.bot ? ' <span class="note">bot</span>' : ''}</td><td class="num">${f.upper.reduce((a, b) => a + b, 0)}</td><td class="num">${f.upperBonus ? `+${35 * f.upperBonus}` : '–'}</td><td class="num">${f.storms}${f.stormBonus ? ` <small>(+${f.stormBonus})</small>` : ''}</td><td class="num"><b>${f.total}</b></td>${result.ranked ? `<td class="num ${d === null ? '' : d >= 0 ? 'pos' : 'neg'}">${d === null ? '' : (d >= 0 ? '+' : '') + d}</td>` : ''}</tr>`;
  }).join('');
  const host = T.seats[T.you ?? -1]?.host;
  void ask(title, `<p>${esc((v.phase as any).reason ?? result.endReason)}.</p><div class="scroll"><table class="res">${head}${rows}</table></div><p class="note">${note}</p>
    <div class="row">${host ? '<button class="pri" data-v="again">Rematch</button>' : ''}<button data-v="ranks">See rankings</button><button data-v="lobby">Back to lobby</button><button data-v="stay">Look at the scores</button></div>`)
    .then(r => { if (r === 'again') room?.send('rematch'); else if (r === 'ranks') location.hash = 'ranks'; else if (r === 'lobby') void leave(); });
}

function act(a: object) { room?.send('act', a); }

export function initTable() {
  dock = new AvDock({
    game: 'yahtzee', strip: true, toast,
    seat: voiceSeat,
    join: async () => { const k = voiceSeat(); if (k) await voice.join(k, { mic: false, cam: true }); },
    corner: 'bl', landCorner: 'tr', foldOnPhone: true, offset: { x: 0, y: 0, lx: 150, ly: 0 },
  });
  bridge.onChange(() => { if (T && T.status === 'waiting') renderWaiting(); });
  tray = new Tray($('#dice'));
  // The storm flash waits until the dice are out of the cup and you can see all five match.
  tray.onLanded = values => {
    if (isStorm(values)) {
      const f = $('#flash');
      f.hidden = false; f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
      clearTimeout(flashT); flashT = window.setTimeout(() => (f.hidden = true), 1900);
    }
    render();
  };
  tray.onTap = i => {
    const v = V();
    if (!v || tray!.rolling || !myTurn() || v.rolls === 0 || v.rolls >= 3) return;
    const held = (localHeld ?? v.held).slice();
    held[i] = !held[i];
    localHeld = held;
    act({ t: 'hold', i, on: held[i] });
    render();
  };
  $('#rollBtn').addEventListener('click', () => { if (!tray!.rolling) act({ t: 'roll' }); });
  $('#cardBody').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-cat]');
    if (!b || !myTurn() || !b.classList.contains('avail')) return;
    act({ t: 'score', cat: b.dataset.cat, col: +b.dataset.col! });
  });
  $('#cardTabs').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]'); if (b) { tab = b.dataset.tab as 'me' | 'table'; render(); } });
  $('#chatBtn').addEventListener('click', () => document.body.classList.toggle('talk'));
  $('#talkClose').addEventListener('click', () => document.body.classList.remove('talk'));
  $('#gsay').addEventListener('submit', e => { e.preventDefault(); const i = $<HTMLInputElement>('#gmsg'); if (i.value.trim()) room?.send('chat', { text: i.value }); i.value = ''; });
  $('#gemo').addEventListener('click', e => { const b = e.target as HTMLElement; if (b.tagName === 'BUTTON') room?.send('chat', { text: b.textContent }); });
  $('#talkTabs').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-t]'); if (!b) return;
    $$('#talkTabs button').forEach(x => x.classList.toggle('on', x === b));
    $('#chatPane').hidden = b.dataset.t !== 'chat'; $('#logPane').hidden = b.dataset.t !== 'log';
  });
  $('#leaveBtn').addEventListener('click', async () => {
    if (T?.status === 'playing' && !T.spectator && (await ask('Leave the game?', '<p>An Easy bot finishes the game for you. In a ranked game this counts as your result.</p><div class="row"><button class="pri" data-v="go">Leave</button><button data-v="x">Stay</button></div>')) !== 'go') return;
    void leave();
  });
  $('#wLeave').addEventListener('click', () => void leave());
  $('#wStart').addEventListener('click', () => room?.send('start'));
  $('#wBot').addEventListener('click', () => room?.send('addBot', {}));
  $('#wSeats').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-rm]'); if (b) room?.send('removeSeat', { seat: +b.dataset.rm! }); });
  document.addEventListener('keydown', e => {
    if (!$('#play').classList.contains('on') || !myTurn() || (e.target as HTMLElement).closest('input,textarea')) return;
    if (e.key === ' ' || e.key === 'r') { e.preventDefault(); if (!tray!.rolling) act({ t: 'roll' }); }
    else if (/^[1-5]$/.test(e.key)) tray!.onTap(+e.key - 1);
  });
  voice.onChange(renderMic);
  renderEmpty();
}
