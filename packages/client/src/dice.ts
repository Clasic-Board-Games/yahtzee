/**
 * 3D dice in a felt tray. A roll scoops the loose dice into a 3D cup, shakes it, tips it over and the dice
 * tumble out across the felt. Every die lands flat with the rolled face looking straight at the player,
 * so the pips are easy to read. Held dice stay put on the hold rail.
 */
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const POS = [[25, 25], [50, 25], [75, 25], [25, 50], [50, 50], [75, 50], [25, 75], [50, 75], [75, 75]];
/** Cube rotation that brings each value to the front face (the face looking at the player). */
const FACE: Record<number, [number, number]> = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };
const FACE_TF: Record<number, string> = { 1: '', 6: 'rotateY(180deg)', 3: 'rotateY(90deg)', 4: 'rotateY(-90deg)', 2: 'rotateX(90deg)', 5: 'rotateX(-90deg)' };

/** Where the cup stands on the felt (percent of the tray), and where the dice spill out once it tips. */
const CUP = { x: 13, y: 34 };
const MOUTH = { x: 28, y: 44 };
const RAIL_Y = 84;
/** Animation timings in ms: scoop the dice in, shake, tip, then the dice roll across the felt. */
const T_GATHER = 320, T_SHAKE = 620, T_TIP = 180, T_ROLL = 900;
const CUP_PANELS = 20;

interface DieState { v: number; x: number; y: number; sx: number; sy: number; yaw: number; held: boolean; a: boolean }
interface Update { values: number[]; held: boolean[]; rollId: number; rolled: boolean[]; canTap: boolean }

const slotX = (i: number) => 12 + i * 19;
const looseY = () => 30 + Math.random() * 22;
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

function cupHtml() {
  const step = 360 / CUP_PANELS;
  const panels = Array.from({ length: CUP_PANELS }, (_, k) => {
    const a = k * step;
    // Light comes from the upper left: shade each panel of the cylinder by how much it faces the light.
    const lit = Math.cos(((a + 35) * Math.PI) / 180);
    const outer = Math.round(46 + 22 * lit), inner = Math.round(16 + 8 * -lit);
    return `<span class="cpan" style="transform:rotateY(${a}deg) translateZ(var(--cr))"><span class="cpo" style="--l:${outer}%"></span><span class="cpi" style="--l:${inner}%"></span></span>`;
  }).join('');
  return `<div class="cup" aria-hidden="true"><span class="cupshadow"></span><span class="cuptilt"><span class="cupview">${panels}<span class="cupbase"></span></span></span></div>`;
}

export class Tray {
  private dice: DieState[];
  private els: HTMLButtonElement[] = [];
  private cup: HTMLElement;
  private shownRoll = -1;
  private pending: Update | null = null;
  private busy = false;
  private canTap = false;
  onTap: (i: number) => void = () => {};
  /** Called once freshly rolled dice have come to rest, with the values now showing. */
  onLanded: (values: number[]) => void = () => {};

  constructor(private host: HTMLElement) {
    this.dice = [3, 5, 2, 6, 4].map((v, i) => ({ v, x: slotX(i), y: looseY(), sx: 0, sy: 0, yaw: 0, held: false, a: false }));
    host.innerHTML = cupHtml() + this.dice.map((_, i) => `<button type="button" class="die" data-die="${i}"><span class="dshadow"></span><span class="dbounce"><span class="dcam"><span class="dcube">${[1, 2, 3, 4, 5, 6].map(v =>
      `<span class="dface" style="transform:${FACE_TF[v]} translateZ(calc(var(--ds) / 2))">${PIPS[v].map(p => `<i class="${v === 1 ? 'red' : ''}" style="left:${POS[p][0]}%;top:${POS[p][1]}%"></i>`).join('')}</span>`).join('')}</span></span></span><span class="dval"></span><span class="dheld">HELD</span></button>`).join('');
    this.els = [...host.querySelectorAll<HTMLButtonElement>('.die')];
    this.cup = host.querySelector('.cup')!;
    host.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-die]'); if (b && !this.busy) this.onTap(+b.dataset.die!); });
    this.paint();
  }

  /** True while the cup is out and dice are still moving. */
  get rolling() { return this.busy; }

  /**
   * Bring the tray in line with the table. A new roll plays the cup animation; anything that arrives while it
   * plays waits and is applied once the dice land. Returns true when this update is a new roll.
   */
  update(values: number[], held: boolean[], rollId: number, rolled: boolean[], canTap: boolean) {
    const u: Update = { values: values.slice(), held: held.slice(), rollId, rolled: rolled.slice(), canTap };
    const fresh = rollId !== this.shownRoll && this.shownRoll !== -1;
    if (this.busy) { this.pending = u; return fresh; }
    this.apply(u);
    return fresh;
  }

  private apply(u: Update) {
    const first = this.shownRoll === -1;
    const fresh = !first && u.rollId !== this.shownRoll;
    this.shownRoll = u.rollId;
    this.canTap = u.canTap;
    const moving = fresh ? u.rolled.map((r, i) => r && !u.held[i]) : u.rolled.map(() => false);
    if (moving.some(Boolean) && !reduced()) { void this.playRoll(u, moving); return; }
    this.dice.forEach((d, i) => {
      if (moving[i]) { d.sx += 1; d.x = slotX(i); d.y = looseY(); d.yaw = this.restYaw(); }
      this.place(d, i, u.held[i], first);
      d.v = u.values[i];
    });
    this.paint();
    this.label();
    if (moving.some(Boolean)) this.onLanded(u.values);
  }

  /** Scoop, shake, tip and spill. Dice that are not moving (held ones) are left exactly where they are. */
  private async playRoll(u: Update, moving: boolean[]) {
    this.busy = true;
    this.label();
    const idx = moving.flatMap((m, i) => (m ? [i] : []));
    // Held dice still follow any hold changes straight away.
    this.dice.forEach((d, i) => { if (!moving[i]) { this.place(d, i, u.held[i], false); d.v = u.values[i]; } });

    // 1. Dice slide into the cup and drop out of sight.
    this.cup.classList.remove('tip', 'shake');
    this.cup.classList.add('out');
    for (const i of idx) {
      const d = this.dice[i];
      d.held = false; d.x = CUP.x; d.y = CUP.y - 4;
      this.els[i].classList.add('gather');
      this.els[i].classList.remove('held', 'landed');
    }
    this.paint();
    await wait(T_GATHER);
    for (const i of idx) this.els[i].classList.add('incup');

    // 2. Shake the cup.
    this.cup.classList.add('shake');
    await wait(T_SHAKE);
    this.cup.classList.remove('shake');

    // 3. Tip it over towards the middle of the table.
    this.cup.classList.add('tip');
    await wait(T_TIP);

    // 4. Dice pour out of the mouth and tumble to their spots, landing flat with the new face up.
    for (const i of idx) {
      const el = this.els[i], d = this.dice[i];
      el.classList.remove('gather');
      el.classList.add('spill');
      d.x = MOUTH.x; d.y = MOUTH.y;
    }
    this.paint();
    void this.host.offsetWidth;
    idx.forEach((i, n) => {
      const el = this.els[i], d = this.dice[i];
      el.classList.remove('spill', 'incup', 'ra', 'rb');
      void el.offsetWidth;
      d.a = !d.a;
      el.classList.add('rolling', d.a ? 'ra' : 'rb');
      el.style.setProperty('--delay', `${n * 40}ms`);
      d.sx += 2 + Math.floor(Math.random() * 2); d.sy += 1 + Math.floor(Math.random() * 2);
      d.yaw = this.restYaw();
      d.x = slotX(i) + (Math.random() * 3 - 1.5); d.y = looseY();
      d.v = u.values[i];
    });
    this.paint();
    setTimeout(() => this.cup.classList.remove('tip', 'out'), 260);
    await wait(T_ROLL + idx.length * 40);

    for (const i of idx) this.els[i].classList.remove('rolling');
    this.busy = false;
    this.label();
    this.onLanded(u.values);
    const next = this.pending;
    this.pending = null;
    if (next) this.apply(next);
  }

  /** Move a die onto the rail when it is held, and back onto the felt when it is let go. */
  private place(d: DieState, i: number, held: boolean, first: boolean) {
    if (held && (!d.held || first)) { d.x = slotX(i); d.y = RAIL_Y; d.yaw = 0; }
    if (!held && d.held) { d.x = slotX(i) + (Math.random() * 3 - 1.5); d.y = looseY(); d.yaw = this.restYaw(); }
    d.held = held;
  }

  /** A small twist on the table so the dice look thrown, but never enough to make the face hard to read. */
  private restYaw() { return Math.random() * 14 - 7; }

  private label() {
    this.dice.forEach((d, i) => {
      const el = this.els[i];
      el.classList.toggle('held', d.held);
      el.classList.toggle('landed', !this.busy);
      (el.querySelector('.dval') as HTMLElement).textContent = String(d.v);
      el.disabled = !this.canTap || this.busy;
      el.setAttribute('aria-label', `Die ${i + 1} showing ${d.v}${d.held ? ', held' : ''}${this.canTap ? (d.held ? '. Tap to release' : '. Tap to hold') : ''}`);
    });
  }

  private paint() {
    this.dice.forEach((d, i) => {
      const el = this.els[i], f = FACE[d.v];
      el.style.left = d.x + '%';
      el.style.top = d.y + '%';
      (el.querySelector('.dcam') as HTMLElement).style.transform = `rotateX(-12deg) rotateZ(${d.yaw}deg)`;
      (el.querySelector('.dcube') as HTMLElement).style.transform = `rotateX(${f[0] + 360 * d.sx}deg) rotateY(${f[1] + 360 * d.sy}deg)`;
    });
    // Never let the cup poke out past the edge of a narrow phone tray.
    this.cup.style.left = `max(${CUP.x}%, calc(var(--cr) + 12px))`;
    this.cup.style.top = CUP.y + '%';
  }
}
