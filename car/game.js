// Built by car/build.mjs from car/src (npm run build:car). Do not edit.
"use strict";
(() => {
  // packages/rules/src/types.ts
  var CATS = ["ones", "twos", "threes", "fours", "fives", "sixes", "tk", "fk", "fh", "ss", "ls", "storm", "chance"];
  var UPPER = ["ones", "twos", "threes", "fours", "fives", "sixes"];
  var CAT_LABEL = {
    ones: "Ones",
    twos: "Twos",
    threes: "Threes",
    fours: "Fours",
    fives: "Fives",
    sixes: "Sixes",
    tk: "3 of a Kind",
    fk: "4 of a Kind",
    fh: "Full House",
    ss: "Sm Straight",
    ls: "Lg Straight",
    storm: "Pipstorm",
    chance: "Chance"
  };

  // packages/rules/src/modes.ts
  var base = { columns: 1, joker: true, stormBonus: true, clock: 0, hints: false };
  var MODES = {
    classic: { id: "classic", label: "Classic", blurb: "13 rounds, the official rules.", ages: "8+", minutes: "15–30", maxPlayers: 6, kids: false, defaults: { ...base, mode: "classic" } },
    triple: { id: "triple", label: "Triple Storm", blurb: "Three columns scored x1, x2 and x3. 39 turns.", ages: "10+", minutes: "40–60", maxPlayers: 6, kids: false, defaults: { ...base, mode: "triple", columns: 3 } },
    blitz: { id: "blitz", label: "Blitz", blurb: "Classic with a 20 second turn clock.", ages: "10+", minutes: "10–15", maxPlayers: 6, kids: false, defaults: { ...base, mode: "blitz", clock: 20 } },
    pals: { id: "pals", label: "Pip Pals", blurb: "Kids mode: it shows the best box to score.", ages: "6+", minutes: "15–20", maxPlayers: 4, kids: true, defaults: { ...base, mode: "pals", hints: true } }
  };
  var PRESETS = Object.fromEntries(
    Object.values(MODES).map((m) => [m.id, { label: m.label, desc: m.blurb, rules: m.defaults }])
  );

  // packages/rules/src/engine.ts
  var fail = (error) => ({ ok: false, error });
  var emptyCol = () => Object.fromEntries(CATS.map((c) => [c, null]));
  function nextRand(s) {
    let t = s.rng = s.rng + 1831565813 | 0;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  var rollDie = (s) => 1 + Math.floor(nextRand(s) * 6);
  function createGame(o) {
    const seed = o.seed ?? Math.floor(Math.random() * 2 ** 31);
    const now = Date.now();
    return {
      rules: o.rules,
      ladder: o.ladder,
      players: o.players.map((p) => ({ ...p, cols: Array.from({ length: o.rules.columns }, emptyCol), stormBonus: 0, storms: 0 })),
      cur: 0,
      round: 1,
      rolls: 0,
      dice: [1, 2, 3, 4, 5],
      held: [false, false, false, false, false],
      rollId: 0,
      rolled: [false, false, false, false, false],
      lastPick: null,
      phase: { k: "turn" },
      log: [{ at: now, seat: -1, text: `${o.players[0].name} rolls first.` }],
      final: null,
      seed,
      rng: seed,
      startedAt: now,
      endedAt: null,
      turnStartedAt: now
    };
  }
  var totalTurns = (r) => 13 * r.columns;
  function counts(d) {
    const c = [0, 0, 0, 0, 0, 0, 0];
    d.forEach((v) => c[v]++);
    return c;
  }
  var sum = (d) => d.reduce((a, b) => a + b, 0);
  function hasRun(c, n) {
    for (let s = 1; s + n - 1 <= 6; s++) {
      let ok = true;
      for (let k = s; k < s + n; k++) if (!c[k]) ok = false;
      if (ok) return true;
    }
    return false;
  }
  var isStorm = (d) => Math.max(...counts(d)) === 5;
  function rawScore(cat, d) {
    const c = counts(d), m = Math.max(...c), s = sum(d), up = UPPER.indexOf(cat);
    if (up >= 0) return c[up + 1] * (up + 1);
    switch (cat) {
      case "tk":
        return m >= 3 ? s : 0;
      case "fk":
        return m >= 4 ? s : 0;
      case "fh":
        return c.includes(3) && c.includes(2) ? 25 : 0;
      case "ss":
        return hasRun(c, 4) ? 30 : 0;
      case "ls":
        return hasRun(c, 5) ? 40 : 0;
      case "storm":
        return m === 5 ? 50 : 0;
      default:
        return s;
    }
  }
  var JOKER = { fh: 25, ss: 30, ls: 40 };
  function options(rules, p, d) {
    const open = [];
    p.cols.forEach((col, ci) => CATS.forEach((cat) => {
      if (col[cat] === null) open.push({ col: ci, cat, pts: rawScore(cat, d) });
    }));
    if (!isStorm(d) || !rules.joker) return open;
    if (!p.cols.some((c) => c.storm !== null) || open.some((o) => o.cat === "storm")) return open;
    const upCat = UPPER[d[0] - 1];
    const upOpen = open.filter((o) => o.cat === upCat);
    if (upOpen.length) return upOpen;
    const lower = open.filter((o) => !UPPER.includes(o.cat)).map((o) => ({ ...o, pts: JOKER[o.cat] ?? o.pts }));
    if (lower.length) return lower;
    return open.map((o) => ({ ...o, pts: 0 }));
  }
  var colUpper = (c) => UPPER.reduce((a, k) => a + (c[k] ?? 0), 0);
  var colLower = (c) => CATS.filter((k) => !UPPER.includes(k)).reduce((a, k) => a + (c[k] ?? 0), 0);
  var colBonus = (c) => colUpper(c) >= 63 ? 35 : 0;
  var colTotal = (c) => colUpper(c) + colBonus(c) + colLower(c);
  var playerTotal = (p) => p.cols.reduce((a, c, i) => a + colTotal(c) * (i + 1), 0) + p.stormBonus;
  var log = (s, seat, text, now) => {
    s.log.push({ at: now, seat, text });
    if (s.log.length > 200) s.log.shift();
  };
  function apply(s, seat, a, now = Date.now()) {
    if (s.phase.k !== "turn") return fail("The game is over");
    if (s.cur !== seat) return fail("It is not your turn");
    const p = s.players[seat];
    switch (a?.t) {
      case "roll": {
        if (s.rolls >= 3) return fail("No rolls left. Choice a box.");
        const moved = s.held.map((h) => !h || s.rolls === 0);
        if (s.rolls > 0 && !moved.some(Boolean)) return fail("All five dice are held. Choice a box.");
        s.dice = s.dice.map((v, i) => moved[i] ? rollDie(s) : v);
        if (s.rolls === 0) s.held = [false, false, false, false, false];
        s.rolled = moved;
        s.rolls++;
        s.rollId++;
        if (isStorm(s.dice)) log(s, seat, `${p.name} rolled a PIPSTORM of ${s.dice[0]}s!`, now);
        return { ok: true };
      }
      case "hold": {
        if (s.rolls === 0) return fail("Roll first");
        if (s.rolls >= 3) return fail("No rolls left. Choice a box.");
        const i = Number(a.i);
        if (!(i >= 0 && i < 5)) return fail("No such die");
        s.held[i] = !!a.on;
        return { ok: true };
      }
      case "holds": {
        if (s.rolls === 0) return fail("Roll first");
        if (s.rolls >= 3) return fail("No rolls left. Choice a box.");
        if (!Array.isArray(a.held) || a.held.length !== 5) return fail("Bad holds");
        s.held = a.held.map(Boolean);
        return { ok: true };
      }
      case "score": {
        if (s.rolls === 0) return fail("Roll first");
        const opts = options(s.rules, p, s.dice);
        const col = Number.isInteger(a.col) ? Number(a.col) : opts.find((o) => o.cat === a.cat)?.col ?? 0;
        const pick = opts.find((o) => o.cat === a.cat && o.col === col);
        if (!pick) return fail(p.cols[col]?.[a.cat] != null ? "That box is already filled" : "You cannot score that box with these dice");
        const storm = isStorm(s.dice);
        const bonus = storm && s.rules.stormBonus && p.cols.some((c) => c.storm === 50) && !(pick.cat === "storm") ? 100 : 0;
        p.cols[col][pick.cat] = pick.pts;
        p.stormBonus += bonus;
        if (storm && (pick.pts === 50 && pick.cat === "storm" || bonus)) p.storms++;
        s.lastPick = { seat, col, cat: pick.cat, pts: pick.pts, bonus };
        const where = s.rules.columns > 1 ? ` (column x${col + 1})` : "";
        log(s, seat, `${p.name} scored ${pick.pts} in ${CAT_LABEL[pick.cat]}${where}${bonus ? " and a +100 Storm bonus" : ""}.`, now);
        nextTurn(s, now);
        return { ok: true };
      }
      default:
        return fail("Unknown move");
    }
  }
  function nextTurn(s, now) {
    s.rolls = 0;
    s.held = [false, false, false, false, false];
    s.rolled = [false, false, false, false, false];
    s.cur = (s.cur + 1) % s.players.length;
    if (s.cur === 0) s.round++;
    s.turnStartedAt = now;
    if (s.round > totalTurns(s.rules)) finish(s, "Every box is full", now);
  }
  function finalFor(p, seat) {
    return {
      seat,
      total: playerTotal(p),
      upper: p.cols.map(colUpper),
      upperBonus: p.cols.filter((c) => colBonus(c) > 0).length,
      lower: p.cols.map(colLower),
      stormBonus: p.stormBonus,
      storms: p.storms,
      zeroes: p.cols.reduce((a, c) => a + CATS.filter((k) => c[k] === 0).length, 0)
    };
  }
  function finish(s, reason, now = Date.now()) {
    const rows = s.players.map((p, i) => finalFor(p, i)).sort((a, b) => b.total - a.total);
    s.final = rows.map((r) => ({ ...r, place: 1 + rows.filter((o) => o.total > r.total).length }));
    s.phase = { k: "over", reason };
    s.endedAt = now;
    const w = s.final.filter((f) => f.place === 1).map((f) => s.players[f.seat].name);
    log(s, -1, `${w.join(" and ")} ${w.length > 1 ? "tie" : "wins"} with ${s.final[0].total}.`, now);
  }

  // packages/rules/src/bots.ts
  var EV = { ones: 2.1, twos: 5.3, threes: 8.6, fours: 12.2, fives: 15.7, sixes: 19.2, tk: 15, fk: 9, fh: 16, ss: 22, ls: 20, storm: 12, chance: 22 };
  function rng(seed) {
    let a = seed | 0;
    return () => {
      a = a + 1831565813 | 0;
      let t = Math.imul(a ^ a >>> 15, a | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function utility(rules, p, o, d, level) {
    if (level === 0) return o.pts * (o.col + 1);
    const col = p.cols[o.col];
    let u = o.pts - EV[o.cat] * (level >= 2 ? 1 : 0.5);
    const up = UPPER.indexOf(o.cat);
    if (level >= 2 && up >= 0 && colUpper(col) < 63) u += (o.pts - 3 * (up + 1)) * (level >= 3 ? 0.3 : 0.5);
    if (o.cat === "storm" && o.pts === 50) u += 25;
    u *= o.col + 1;
    if (rules.stormBonus && isStorm(d) && p.cols.some((c) => c.storm === 50)) u += 100;
    return u;
  }
  function bestPick(rules, p, d, level) {
    let best = null;
    for (const o of options(rules, p, d)) {
      const u = utility(rules, p, o, d, level);
      if (!best || u > best.u) best = { ...o, u };
    }
    return best;
  }
  function chooseHolds(s, p, level, rand) {
    const d = s.dice, c = counts(d);
    if (level === 0) {
      let mv = 1;
      for (let v = 1; v <= 6; v++) if (c[v] >= c[mv]) mv = v;
      return d.map((v) => rand() < 0.75 ? v === mv : rand() < 0.2);
    }
    if (level === 1) {
      const needStraight = p.cols.some((col) => col.ss === null || col.ls === null);
      const lo = [1, 2, 3].find((st) => c[st] && c[st + 1] && c[st + 2] && c[st + 3]);
      if (needStraight && lo) {
        const seen = /* @__PURE__ */ new Set();
        return d.map((v) => {
          if (seen.has(v) || v < lo || v > lo + 3) return false;
          seen.add(v);
          return true;
        });
      }
      let mv = 6;
      for (let v = 6; v >= 1; v--) if (c[v] > c[mv]) mv = v;
      return d.map((v) => c[mv] >= 2 ? v === mv : v >= 5);
    }
    const N = level >= 3 ? 80 : 30;
    let bestMask = 0, bestV = -Infinity;
    for (let m = 0; m < 32; m++) {
      let acc = 0;
      for (let k = 0; k < N; k++) {
        const nd = d.map((v, i) => m >> i & 1 ? v : 1 + Math.floor(rand() * 6));
        acc += bestPick(s.rules, p, nd, level).u;
      }
      if (acc / N > bestV) {
        bestV = acc / N;
        bestMask = m;
      }
    }
    return d.map((_, i) => !!(bestMask >> i & 1));
  }
  function shouldStop(s, p, level, rand) {
    if (level === 0) return rand() < 0.15;
    const o = options(s.rules, p, s.dice);
    if (o.some((x) => x.cat === "storm" && x.pts === 50 || x.cat === "ls" && x.pts === 40)) return true;
    if (isStorm(s.dice) && p.cols.some((c) => c.storm === 50)) return true;
    if (level === 1 && o.some((x) => x.cat === "fh" && x.pts === 25 || x.cat === "ss" && x.pts === 30)) return true;
    return false;
  }
  function botAction(s, level, seat = s.cur) {
    if (s.phase.k !== "turn" || s.cur !== seat) return null;
    const p = s.players[seat];
    if (s.rolls === 0) return { t: "roll" };
    const rand = rng(s.seed ^ Math.imul(s.rollId + 1, 7919) ^ Math.imul(seat + 1, 104729));
    if (s.rolls < 3 && !shouldStop(s, p, level, rand)) {
      const h = chooseHolds(s, p, level, rand);
      if (!h.every(Boolean)) {
        if (h.some((x, i) => x !== s.held[i])) return { t: "holds", held: h };
        return { t: "roll" };
      }
    }
    const b = bestPick(s.rules, p, s.dice, level);
    return { t: "score", cat: b.cat, col: b.col };
  }
  function hintFor(s, seat) {
    if (s.rolls === 0 || s.phase.k !== "turn") return null;
    const b = bestPick(s.rules, s.players[seat], s.dice, 2);
    return { cat: b.cat, col: b.col };
  }

  // car/src/kit.ts
  var sdk = () => window.BackseatGames;
  var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  var esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  var $ = (sel) => document.querySelector(sel);
  async function run(game2) {
    const m = await sdk().start();
    const ctx2 = {
      state: m.state ?? game2.create(m),
      seats: m.seats,
      options: m.options || {},
      busy: false,
      save: () => {
        void sdk().save(ctx2.state, game2.status(ctx2.state, ctx2.seats));
      },
      done: async () => {
        if (ctx2.busy) return;
        ctx2.busy = true;
        try {
          for (; ; ) {
            ctx2.save();
            const t = game2.turn(ctx2.state);
            if (t === null) {
              game2.render(ctx2.state, null);
              await sleep(900);
              await sdk().finish(game2.result(ctx2.state));
              return;
            }
            const seat = ctx2.seats[t];
            if (seat.bot) {
              game2.render(ctx2.state, null);
              await sleep(500);
              await game2.bot(ctx2.state, t, seat.level);
              continue;
            }
            game2.render(ctx2.state, null);
            if (!game2.noCover) await sdk().cover(t, game2.coverNote?.(ctx2.state, t));
            game2.render(ctx2.state, t);
            return;
          }
        } finally {
          ctx2.busy = false;
        }
      }
    };
    game2.ready?.(ctx2);
    await ctx2.done();
    return ctx2;
  }
  function seatsBar(seats, turn, extra = () => "") {
    return `<div class="k-seats">${seats.map((s, i) => `<div class="k-seat ${turn === i ? "on" : ""}" style="--sc:${esc(s.color)}">
    <span class="k-dot">${s.bot ? "🤖" : esc(s.name.slice(0, 1).toUpperCase())}</span><span class="k-nm">${esc(s.name)}</span>${extra(i)}</div>`).join("")}</div>`;
  }

  // car/src/main.ts
  var PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  var LEVEL = { easy: 0, normal: 1, hard: 2 };
  var ctx;
  var shaking = false;
  var die = (v, i, held, can, rolling) => `<button class="die ${held ? "held" : ""} ${rolling ? "shake" : ""}" data-hold="${i}" ${can ? "" : "disabled"} aria-label="${v}${held ? ", kept" : ""}">
    ${Array.from({ length: 9 }, (_, k) => `<i style="visibility:${PIPS[v].includes(k) ? "visible" : "hidden"}"></i>`).join("")}
    ${held ? '<span class="keep">KEEP</span>' : ""}</button>`;
  function card(s, me) {
    const p = me !== null ? s.players[me] : null;
    const opts = p && s.rolls > 0 ? options(s.rules, p, s.dice).filter((o) => o.col === 0) : [];
    const hint = me !== null && s.rolls > 0 ? hintFor(s, me) : null;
    const row = (c) => `<tr class="${c === "sixes" ? "last-up" : ""}"><th>${esc(CAT_LABEL[c])}</th>${s.players.map((pl, i) => {
      const v = pl.cols[0][c];
      if (v != null) return `<td class="${s.lastPick && s.lastPick.seat === i && s.lastPick.cat === c ? "new" : ""}">${v}</td>`;
      const o = i === me ? opts.find((x) => x.cat === c) : null;
      return o ? `<td><button class="pick ${hint && hint.cat === c ? "hint" : ""} ${o.pts ? "" : "zero"}" data-cat="${c}">${o.pts}</button></td>` : "<td></td>";
    }).join("")}</tr>`;
    return `<table class="card">
    <tr class="head"><th></th>${s.players.map((_, i) => `<th style="color:${ctx.seats[i].color}">${esc(ctx.seats[i].name)}</th>`).join("")}</tr>
    ${UPPER.map(row).join("")}
    <tr class="sum"><th>Bonus <small>(63+)</small></th>${s.players.map((pl) => `<td>${colBonus(pl.cols[0]) ? "+35" : `<small>${colUpper(pl.cols[0])}/63</small>`}</td>`).join("")}</tr>
    ${CATS.filter((c) => !UPPER.includes(c)).map(row).join("")}
    <tr class="total"><th>Total</th>${s.players.map((pl) => `<td>${playerTotal(pl)}</td>`).join("")}</tr>
  </table>`;
  }
  function render(s, me) {
    const over = s.phase.k === "over";
    const p = s.players[s.cur];
    const can = me !== null && !over;
    const left = 3 - s.rolls;
    const msg = over ? `<b>${esc(s.log[s.log.length - 1]?.text || "")}</b>` : !can ? `${esc(p.name)} is rolling…` : s.rolls === 0 ? `<b>${esc(p.name)}</b>, roll the dice!` : left ? `Tap dice to keep them, then roll again. Or pick a box on the card.` : `Pick a box on the card.`;
    document.body.innerHTML = `
    <div class="k-top"><div class="k-title">⚡ Pipstorm</div>${seatsBar(ctx.seats, over ? null : s.cur, (i) => `<b>${playerTotal(s.players[i])}</b>`)}</div>
    <div class="k-main">
      <div class="k-stage">
        <div class="round">Round ${Math.min(13, s.round)} of 13</div>
        <div class="tray">${s.dice.map((v, i) => die(v, i, s.held[i] && s.rolls > 0, can && s.rolls > 0 && s.rolls < 3, shaking && (!s.held[i] || s.rolls === 1))).join("")}</div>
        <div class="k-msg">${msg}</div>
        ${can ? `<button class="bsg-btn roll" id="roll" ${left && !(s.rolls > 0 && s.held.every(Boolean)) ? "" : "disabled"}>🎲 ${s.rolls === 0 ? "Roll" : "Roll again"} · ${left} left</button>` : ""}
      </div>
      <div class="k-side wide">${card(s, can ? s.cur : null)}</div>
    </div>`;
    $("#roll")?.addEventListener("click", () => act(me, { t: "roll" }));
    document.querySelectorAll("[data-hold]").forEach((b) => b.addEventListener("click", () => {
      const i = Number(b.dataset.hold);
      act(me, { t: "hold", i, on: !s.held[i] });
    }));
    document.querySelectorAll("[data-cat]").forEach((b) => b.addEventListener("click", () => act(me, { t: "score", cat: b.dataset.cat, col: 0 })));
  }
  async function rollAnim(s) {
    shaking = true;
    const keep = s.dice.slice();
    for (let k = 0; k < 5; k++) {
      s.dice = s.dice.map((v, i) => s.held[i] && s.rolls > 1 ? v : 1 + Math.floor(Math.random() * 6));
      render(s, null);
      await sleep(90);
    }
    s.dice = keep;
    shaking = false;
  }
  async function act(seat, a) {
    if (ctx.busy) return;
    const s = ctx.state;
    if (!apply(s, seat, a).ok) return;
    if (a.t === "roll") {
      ctx.busy = true;
      await rollAnim(s);
      ctx.busy = false;
    }
    if (a.t === "score") {
      render(s, null);
      await sleep(700);
      return ctx.done();
    }
    ctx.save();
    render(s, seat);
  }
  var game = {
    ready: (c) => {
      ctx = c;
    },
    create: (m) => createGame({
      rules: { ...MODES.classic.defaults, hints: true },
      ladder: null,
      players: m.seats.map((x) => ({ id: `seat${x.seat}`, name: x.name, bot: x.bot, level: LEVEL[x.level || "normal"] ?? 1 }))
    }),
    turn: (s) => s.phase.k === "over" ? null : s.cur,
    result(s) {
      const places = s.players.map((_, i) => s.final.find((f) => f.seat === i).place);
      const stats = s.players.map((_, i) => {
        const f = s.final.find((x) => x.seat === i);
        return { finalScore: f.total, upperBonus: f.upperBonus, storms: f.storms, zeroes: f.zeroes };
      });
      return { places, stats, endReason: s.log[s.log.length - 1]?.text, rounds: 13 };
    },
    status: (s) => `${s.players[s.cur].name}’s turn · round ${Math.min(13, s.round)} of 13`,
    render,
    async bot(s, seat, level) {
      for (let guard = 0; guard < 20 && s.cur === seat && s.phase.k === "turn"; guard++) {
        const a = botAction(s, LEVEL[level || "normal"] ?? 1, seat);
        if (!a) break;
        apply(s, seat, a);
        if (a.t === "roll") await rollAnim(s);
        render(s, null);
        await sleep(a.t === "score" ? 1100 : 700);
      }
    },
    coverNote(s, seat) {
      const l = s.lastPick;
      return l ? `${s.players[l.seat].name} scored ${l.pts} in ${CAT_LABEL[l.cat]}. Pass the screen to ${s.players[seat].name}.` : void 0;
    }
  };
  void run(game);
})();
