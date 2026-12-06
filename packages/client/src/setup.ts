import { BOT_BLURB, MODES, PRESETS, ladderFor, rulesSummary, sanitizeTable, type BotLevel, type LadderId, type TableSettings } from '@pip/rules';
import { MODE_ART, joinRoom } from './lobby.js';
import { net } from './net.js';
import { app, setSetting } from './state.js';
import { $, esc, toast } from './ui.js';

let S: TableSettings = sanitizeTable({ ...PRESETS.classic.rules, name: '', players: 4 });
let wantRanked = true;

function set(patch: Partial<TableSettings>) {
  S = sanitizeTable({ ...S, ...patch });
  render();
}

function pickMode(m: LadderId) {
  S = sanitizeTable({ ...PRESETS[m].rules, name: S.name, players: Math.min(S.players, MODES[m].maxPlayers) });
  render();
}

function render() {
  const M = MODES[S.mode];
  $('#modeCards').innerHTML = (Object.keys(MODES) as LadderId[]).map(k => `<button type="button" class="mode${k === S.mode ? ' on' : ''}" data-mode="${k}" role="radio" aria-checked="${k === S.mode}" style="--mc:${MODE_ART[k]}"><b>${MODES[k].label}</b><small>${esc(MODES[k].blurb)}</small><span class="meta">${MODES[k].minutes} min · ages ${MODES[k].ages} · up to ${MODES[k].maxPlayers}</span></button>`).join('');
  const f: string[] = [];
  f.push(`<label class="field"><span>Seats</span><select data-k="players">${Array.from({ length: M.maxPlayers - 1 }, (_, i) => i + 2).map(n => `<option ${n === S.players ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`);
  f.push(`<label class="field"><span>Bots fill empty seats at</span><select id="setDiff">${([0, 1, 2, 3] as BotLevel[]).map(l => `<option value="${l}" ${l === 1 ? 'selected' : ''}>${BOT_BLURB[l]}</option>`).join('')}<option value="mix">Mixed table</option></select></label>`);
  f.push(`<label class="field"><span>Turn clock</span><select data-k="clock">${[0, 15, 20, 30, 45, 60].map(n => `<option value="${n}" ${n === S.clock ? 'selected' : ''}>${n ? `${n} seconds` : 'No clock'}</option>`).join('')}</select></label>`);
  f.push(`<label class="chk"><input type="checkbox" data-k="joker" ${S.joker ? 'checked' : ''}> Forced Joker rule for extra Pipstorms (official)</label>`);
  f.push(`<label class="chk"><input type="checkbox" data-k="stormBonus" ${S.stormBonus ? 'checked' : ''}> +100 for each extra Pipstorm after a 50</label>`);
  f.push(`<label class="chk"><input type="checkbox" data-k="hints" ${S.hints ? 'checked' : ''}> Show the best box to score (helper hints)</label>`);
  f.push(`<label class="field"><span>Table name</span><input data-k="name" maxlength="40" value="${esc(S.name)}" placeholder="${esc(M.label)} table"></label>`);
  f.push(`<label class="chk"><input type="checkbox" id="setRanked" ${wantRanked ? 'checked' : ''}> Ranked (only with the standard ${esc(M.label)} rules)</label>`);
  $('#form').innerHTML = f.join('');
  const lad = ladderFor(S);
  const ranked = wantRanked && !!lad;
  $('#sumStatus').innerHTML = ranked ? `<span class="tag rk">Ranked · ${esc(M.label)} ladder</span>` : `<span class="tag">Casual</span> <span class="note">${wantRanked && !lad ? 'Changed rules play casual. ' : ''}Wins count, ratings don't move.</span>`;
  $('#sumList').innerHTML = rulesSummary(S).map(x => `<li>${esc(x)}</li>`).join('');
  const saved = app.settings.game.savedPresets ?? [];
  $('#saved').innerHTML = saved.length ? saved.map((p, i) => `<button data-saved="${i}">${esc(p.name)}</button>`).join('') : '';
}

export function renderPresets() { render(); }

export function initSetup() {
  $('#modeCards').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-mode]'); if (b) pickMode(b.dataset.mode as LadderId); });
  $('#form').addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'setRanked') { wantRanked = t.checked; return render(); }
    const k = t.dataset.k as keyof TableSettings | undefined;
    if (!k) return;
    if (t.type === 'checkbox') return set({ [k]: t.checked } as any);
    if (k === 'name') return set({ [k]: t.value } as any);
    set({ [k]: +t.value } as any);
  });
  $('#form').addEventListener('input', e => { const t = e.target as HTMLInputElement; if (t.type === 'range') (t.previousElementSibling!.querySelector('output') as HTMLOutputElement).value = t.value; });
  $('#create').addEventListener('click', () => {
    const lvl = ($('#setDiff') as HTMLSelectElement | null)?.value ?? '1';
    const settings = { ...S, name: S.name || `${MODES[S.mode].label} table`, ranked: wantRanked && !!ladderFor(S) };
    void joinRoom(net.createTable(settings, (lvl === 'mix' ? 'mix' : +lvl) as BotLevel | 'mix'));
  });
  $('#saveForm').addEventListener('submit', e => {
    e.preventDefault();
    const name = $<HTMLInputElement>('#presetName').value.trim();
    if (!name) return;
    const list = [...(app.settings.game.savedPresets ?? []).filter(p => p.name !== name), { name, rules: { ...S } }].slice(-8);
    setSetting('game', 'savedPresets', list);
    $<HTMLInputElement>('#presetName').value = '';
    toast(`Saved "${name}"`);
    render();
  });
  $('#saved').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-saved]');
    const p = b && app.settings.game.savedPresets?.[+b.dataset.saved!];
    if (p) { S = sanitizeTable(p.rules); render(); }
  });
  render();
}
