/** 3D dice in a felt tray: CSS cubes that tumble and bounce when rolled, and slide onto the hold rail. */
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const POS = [[24, 24], [50, 24], [76, 24], [24, 50], [50, 50], [76, 50], [24, 76], [50, 76], [76, 76]];
/** Cube rotation that brings each value to the front face. */
const FACE: Record<number, [number, number]> = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };
const FACE_TF: Record<number, string> = { 1: '', 6: 'rotateY(180deg)', 3: 'rotateY(90deg)', 4: 'rotateY(-90deg)', 2: 'rotateX(90deg)', 5: 'rotateX(-90deg)' };

interface DieState { v: number; x: number; y: number; sx: number; sy: number; yaw: number; held: boolean; a: boolean }

const slotX = (i: number) => 12 + i * 19;

export class Tray {
  private dice: DieState[];
  private els: HTMLButtonElement[] = [];
  private lastRoll = -1;
  onTap: (i: number) => void = () => {};

  constructor(private host: HTMLElement) {
    this.dice = [3, 5, 2, 6, 4].map((v, i) => ({ v, x: slotX(i), y: 34 + ((i * 37) % 26), sx: 0, sy: 0, yaw: i % 2 ? 14 : -12, held: false, a: false }));
    host.innerHTML = this.dice.map((_, i) => `<button type="button" class="die" data-die="${i}"><span class="dshadow"></span><span class="dbounce"><span class="dcam"><span class="dcube">${[1, 2, 3, 4, 5, 6].map(v =>
      `<span class="dface" style="transform:${FACE_TF[v]} translateZ(calc(var(--ds) / 2))">${PIPS[v].map(p => `<i class="${v === 1 ? 'red' : ''}" style="left:${POS[p][0]}%;top:${POS[p][1]}%"></i>`).join('')}</span>`).join('')}</span></span></span><span class="dheld">HELD</span></button>`).join('');
    this.els = [...host.querySelectorAll<HTMLButtonElement>('.die')];
    host.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-die]'); if (b) this.onTap(+b.dataset.die!); });
    this.paint();
  }

  /** Bring the tray in line with the table. Dice that were just rolled tumble to their new faces. */
  update(values: number[], held: boolean[], rollId: number, rolled: boolean[], canTap: boolean) {
    const fresh = rollId !== this.lastRoll && this.lastRoll !== -1;
    const first = this.lastRoll === -1;
    this.lastRoll = rollId;
    this.dice.forEach((d, i) => {
      if (fresh && rolled[i]) {
        d.sx += 2 + Math.floor(Math.random() * 2); d.sy += 1 + Math.floor(Math.random() * 2);
        d.yaw = -22 + Math.random() * 44; d.a = !d.a;
        d.x = slotX(i) + (Math.random() * 8 - 4); d.y = 26 + Math.random() * 32;
      }
      if (held[i] && !d.held) { d.x = slotX(i); d.y = 80; }
      if (!held[i] && d.held) { d.x = slotX(i) + (Math.random() * 6 - 3); d.y = 28 + Math.random() * 30; }
      if (first) d.y = held[i] ? 80 : d.y;
      d.held = held[i];
      d.v = values[i];
      this.els[i].setAttribute('aria-label', `Die ${i + 1} showing ${d.v}${d.held ? ', held' : ''}${canTap ? (d.held ? '. Tap to release' : '. Tap to hold') : ''}`);
      this.els[i].disabled = !canTap;
      if (fresh && rolled[i]) this.els[i].classList.remove('ra', 'rb'), void this.els[i].offsetWidth, this.els[i].classList.add(d.a ? 'ra' : 'rb');
    });
    this.paint();
    return fresh;
  }

  private paint() {
    this.dice.forEach((d, i) => {
      const el = this.els[i], f = FACE[d.v];
      el.style.left = d.x + '%';
      el.style.top = d.y + '%';
      el.classList.toggle('held', d.held);
      (el.querySelector('.dcam') as HTMLElement).style.transform = `rotateX(-26deg) rotateY(${28 + d.yaw}deg)`;
      (el.querySelector('.dcube') as HTMLElement).style.transform = `rotateX(${f[0] + 360 * d.sx}deg) rotateY(${f[1] + 360 * d.sy}deg)`;
    });
  }
}
