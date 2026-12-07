// «جاكارو» board for 2, 4 or 6 players: 18 holes per player, a 4-hole safe lane each, home holes, glass marbles.
// Four players: the real cross-shaped board; two or six: a round track with the lanes going in. Your start is at
// the bottom; play goes to your right. Tap a card, then a glowing marble (or a move button).
(function () {
  "use strict";
  const A = window.Aura, C = A.cards;
  const { $, el } = A;
  const NS = "http://www.w3.org/2000/svg";
  const COLORS = ["#e23b3b", "#2f7ff0", "#f2c230", "#2fbf71", "#a855f7", "#f97316"];
  const NAMES = ["الاحمر", "الازرق", "الاصفر", "الاخضر", "البنفسجي", "البرتقالي"];
  let sel = null, lastMove = null, N = 4;
  const TRACK = () => 18 * N;

  const youSeat = () => (A.st && A.st.you != null && A.st.you < N ? A.st.you : 0);
  // how many play: the game's count; in the lobby four, or six once someone sits on chair 5 or 6
  function players(st) {
    if (st.game) return st.game.players || 4;
    return st.seats.some((s, i) => s && i >= 4) ? 6 : 4;
  }
  // The board as in a real one: a black disc, a cross of four arms (two columns of holes per arm, the safe lane down
  // the middle), curved rows joining the arms, home holes in the corners, a light circle in the middle for cards.
  // Track square 18·p + k: k 0–3 down arm p's start column, 4–12 the curve to arm p+1, 13–16 up its other column,
  // 17 the tip of arm p+1 (the square before that player's lane and start).
  const W = 13, COL = [96, 82, 68, 54], LANE_R = [86, 72, 58, 44], TIP = 99;
  const axis = (q) => Math.PI / 2 - (2 * Math.PI / N) * (((q - youSeat()) % N + N) % N);
  // two or six: a round track (radius R), lanes going in from each start, homes between the lanes
  const RING = () => (N === 6 ? { R: 97, hole: 2.7, lane: [84, 75, 66, 57], home: 74, nest: 4.2, m: 0.66 }
                                 : { R: 84, hole: 4.2, lane: [70, 60, 50, 40], home: 58, nest: 5.5, m: 1 });
  const vec = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
  const add = (u, v, k) => [u[0] + v[0] * k, u[1] + v[1] * k];
  function armPoint(q, r, side) {                                     // side +1: toward the next arm, -1: back
    const a = axis(q), d = vec(a, 1), n = vec(a - Math.PI / 2, 1);
    return add(vec(a, r), n, side * W);
  }
  function trackXY(sq) {
    const p = Math.floor(sq / 18), k = sq % 18, q = (p + 1) % N;
    if (N !== 4) return vec(axis(p) - (2 * Math.PI / N) * (k / 18), RING().R);
    if (k <= 3) return armPoint(p, COL[k], 1);
    if (k <= 12) {
      const P1 = armPoint(p, COL[3], 1), P2 = armPoint(q, COL[3], -1);
      const r = Math.hypot(P1[0], P1[1]);
      let t1 = Math.atan2(P1[1], P1[0]), t2 = Math.atan2(P2[1], P2[0]);
      while (t2 > t1) t2 -= 2 * Math.PI;
      while (t2 < t1 - 2 * Math.PI) t2 += 2 * Math.PI;
      const f = (k - 3) / 10, t = t1 + (t2 - t1) * f;
      const rr = r + 14 * Math.sin(Math.PI * f);                     // the curve bows out, room for every hole
      return [Math.cos(t) * rr, Math.sin(t) * rr];
    }
    if (k <= 16) return armPoint(q, COL[3 - (k - 13)], -1);
    return vec(axis(q), TIP);
  }
  function svg(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.append(e);
    return e;
  }
  function holeXY(o, r, i) {
    const ring = N === 4 ? null : RING();
    if (r < 0) {                                                       // home: a 2 × 2 nest in his corner
      const [cx, cy] = ring ? vec(axis(o) + Math.PI / N, ring.home) : vec(axis(o) - Math.PI / 4, 93);
      const d = ring ? ring.nest : 5.5;
      return [cx + (i % 2 ? d : -d), cy + (i < 2 ? -d : d)];
    }
    if (r >= TRACK()) return vec(axis(o), (ring ? ring.lane : LANE_R)[r - TRACK()]);   // his lane
    return trackXY((18 * o + r) % TRACK());
  }

  function drawBoard(st) {
    const b = $("board"); b.innerHTML = "";
    const defs = svg("defs", {}, b);
    const sheen = svg("radialGradient", { id: "sheen", cx: "35%", cy: "30%", r: "80%" }, defs);
    svg("stop", { offset: "0", "stop-color": "#2b2b2f" }, sheen);
    svg("stop", { offset: "1", "stop-color": "#070708" }, sheen);
    const hole = svg("radialGradient", { id: "holeg", cx: "50%", cy: "40%", r: "60%" }, defs);
    svg("stop", { offset: "0", "stop-color": "#e7d3ae" }, hole);
    svg("stop", { offset: "1", "stop-color": "#b99a6c" }, hole);
    svg("circle", { cx: 0, cy: 0, r: 107, class: "board-bg" }, b);
    svg("circle", { cx: 0, cy: 0, r: N === 6 ? 30 : 33, class: "center-disc" }, b);
    svg("use", { href: "#aura-emblem", x: -24, y: -16, width: 48, height: 32, class: "board-emblem", id: "center-emblem" }, b);
    svg("text", { x: 0, y: 0, class: "center-mark", id: "center-card" }, b);
    const hr = N === 4 ? 4.2 : RING().hole;
    for (let sq = 0; sq < TRACK(); sq++) {
      const owner = sq % 18 === 0 ? sq / 18 : -1;
      const [x, y] = trackXY(sq);
      const h = svg("circle", { cx: x, cy: y, r: hr, class: `hole${owner >= 0 ? " start" : ""}` }, b);
      if (owner >= 0) h.setAttribute("stroke", COLORS[owner]);
    }
    for (let o = 0; o < N; o++) {
      for (let k = 0; k < 4; k++) {
        const [x, y] = holeXY(o, TRACK() + k, 0);
        svg("circle", { cx: x, cy: y, r: hr + 0.4, class: "lane-hole", stroke: COLORS[o] }, b);
        const [hx, hy] = holeXY(o, -1, k);
        svg("circle", { cx: hx, cy: hy, r: hr + 0.4, class: "home-hole" }, b);
      }
    }
    b.dataset.n = N; b.dataset.you = youSeat();
  }

  const CARD_HELP = {
    A: "يطلّع كره من البيت، او يمشي 1 او 11", K: "يطلّع كره، او يمشي 13 ويرجّع للبيت كل كره يعديها",
    Q: "يمشي 12", J: "يبدّل كرتك مع اي كره ثانيه بالمسار", "10": "يمشي 10",
    "7": "يمشي 7، او تقسمها بين كرتين من كراتك", "5": "يمشي 5 لأي كره بالمسار، حتى كرات غيرك",
    "4": "يرجع 4 لورا ( من البدايه يقربك من البيت )",
  };
  let lastPos = null, hopping = 0, helpOn = false;
  // «!»: what the chosen card does, in a box at the bottom right (the board stays in view); it stays open and
  // follows the card you pick until you press «!» again
  const helpBox = el("div", null); helpBox.id = "card-help"; helpBox.hidden = true;
  $("app").append(helpBox);
  helpBox.onclick = () => { helpOn = false; helpBox.hidden = true; };
  function renderHelp() {
    if (!helpOn || !sel) { helpBox.hidden = true; return; }
    const r = sel.slice(0, -1);
    helpBox.innerHTML = "";
    helpBox.append(el("b", null, r), el("span", null, CARD_HELP[r] || `يمشي ${r}`));
    helpBox.hidden = false;
  }

  function piece(b, o, x, y, extra) {
    const k = N === 4 ? 1 : RING().m;
    extra = Object.assign({}, extra, { scale: (extra.scale || 1) * k, shadow: (extra.shadow || 1) * k });
    const g = svg("g", { class: "marble-g" }, b);
    svg("ellipse", { cx: x, cy: y + 3.6, rx: 3.6 * (extra.shadow || 1), ry: 1.3 * (extra.shadow || 1), class: "shadow" }, g);
    // the whole ball in its player's colour, covering the hole; a small shine keeps it round
    const r = 4.8 * (extra.scale || 1);
    const m = svg("circle", { cx: x, cy: y, r, class: "marble", fill: COLORS[o] }, g);
    svg("circle", { cx: x - r * 0.32, cy: y - r * 0.36, r: r * 0.28, class: "marble-shine" }, g);
    return [g, m];
  }

  function drawMarbles(st, can) {
    const G = st.game, b = $("board");
    b.querySelectorAll(".marble-g").forEach((m) => m.remove());
    if (!G) return;
    const moved = [], killed = [];
    for (let o = 0; o < N; o++) {
      for (let i = 0; i < 4; i++) {
        const [x, y] = holeXY(o, G.pos[o][i], i);
        const before = lastPos && lastPos[o][i];
        if (before !== undefined && before !== null && before !== G.pos[o][i]) {
          moved.push([o, i, holeXY(o, before, i), [x, y]]);
          if (G.pos[o][i] < 0 && before >= 0) killed.push(o);
          continue;                                                  // drawn by the hop below
        }
        const [g, m] = piece(b, o, x, y, {});
        const key = `${o}:${i}`;
        if (can[key]) {
          m.classList.add("can");
          g.addEventListener("click", () => pickMarble(can[key]));
        }
      }
    }
    lastPos = G.pos.map((row) => row.slice());
    if (moved.length) { hop(b, moved); A.sfx("card"); if (killed.length) setTimeout(() => A.sfx("burn"), 380); }
  }

  // a move in 3D: the piece lifts off, flies in an arc with its shadow shrinking, and lands
  function hop(b, moved) {
    const id = ++hopping, t0 = performance.now(), T = 520;
    const groups = moved.map(([o, , from]) => ({ o, g: piece(b, o, from[0], from[1], {})[0] }));
    const step = (t) => {
      if (id !== hopping) return;
      const k = Math.min(1, (t - t0) / T), lift = Math.sin(Math.PI * k);
      moved.forEach(([o, , from, to], n) => {
        groups[n].g.remove();
        const x = from[0] + (to[0] - from[0]) * k, y = from[1] + (to[1] - from[1]) * k - 14 * lift;
        groups[n].g = piece(b, o, x, y, { scale: 1 + 0.45 * lift, shadow: 1 - 0.5 * lift })[0];
      });
      if (k < 1) requestAnimationFrame(step);
      else { groups.forEach((x) => x.g.remove()); render(A.st); }
    };
    requestAnimationFrame(step);
  }

  function pickMarble(list) {
    if (list.length === 1) return play(list[0]);
    showMoves(list);
  }
  function play(m) { A.haptic("medium"); A.send({ t: "move", id: m.id }); sel = null; }

  function showMoves(list) {
    const box = $("moves"); box.innerHTML = "";
    if (sel) {                                                       // «!»: what this card does
      const info = el("button", `info${helpOn ? " on" : ""}`, "!");
      info.onclick = () => { helpOn = !helpOn; A.haptic(); render(A.st); };
      box.append(info);
    }
    for (const m of list) {
      const b = el("button", null, m.label);
      b.onclick = () => play(m);
      box.append(b);
    }
    box.hidden = !list.length && !sel;
  }

  // the players around the board: one chip per chair, placed at its colour's start; chairs 5 and 6 (six players)
  // wait in a row under the board until someone takes one
  function chips(st) {
    const G = st.game, wrap = $("board-wrap"), extra = $("extra-seats");
    wrap.querySelectorAll(".chip").forEach((c) => c.remove());
    extra.innerHTML = "";
    for (let seat = 0; seat < st.seats.length; seat++) {
      const p = st.seats[seat];
      if (G && seat >= N) continue;
      if (!p && G) continue;
      if (seat >= N) {                                                 // lobby, chair 5 / 6: the row below
        const b = el("button", "sit small", `${NAMES[seat]} • كرسي ${seat + 1}`);
        b.style.borderColor = COLORS[seat];
        b.onclick = () => { A.haptic(); A.send({ t: "sit", seat }); };
        extra.append(b);
        continue;
      }
      const a = axis(seat), cx = Math.cos(a), cy = Math.sin(a);
      const box = el("div", `chip${Math.abs(cx) > 0.6 ? " side" : ""}`);
      const wr = wrap.getBoundingClientRect(), br = $("board").getBoundingClientRect();
      const rad = Math.min(br.width, br.height) / 2 + 18;              // just outside the board's rim
      const mx = br.left - wr.left + br.width / 2, my = br.top - wr.top + br.height / 2;
      box.style.left = `${Math.min(wr.width - 30, Math.max(30, mx + rad * cx))}px`;
      box.style.top = `${Math.min(wr.height - 20, Math.max(20, my + rad * cy))}px`;
      wrap.append(box);
      if (!p) {
        const b = el("button", "sit", st.you == null ? `اجلس • ${NAMES[seat]}` : NAMES[seat]);
        b.style.borderColor = COLORS[seat];
        b.onclick = () => { A.haptic(); A.send({ t: "sit", seat }); };
        box.append(b);
        continue;
      }
      const dot = el("span", "dot"); dot.style.background = COLORS[seat];
      const av = A.avatar(p);
      if (G && G.turn === seat && G.phase !== "over") { box.classList.add("turn"); av.append(A.ring()); }
      const count = G ? ` • ${G.counts[seat]}🂠` : "";
      box.append(av, dot, el("span", "name", (seat === st.you ? "انت" : p.name) + (p.ai ? " • AI" : "") + count));
    }
  }

  function hand(st) {
    const G = st.game, box = $("hand"); box.innerHTML = "";
    if (!G || !G.hand) return;
    const myTurn = G.turn === st.you && G.phase === "play";
    const usable = new Set((G.moves || []).map((m) => m.card));
    for (const c of G.hand) {
      const e = C.cardEl(c);
      if (myTurn && (usable.has(c) || G.must_burn)) e.classList.add("legal"); else if (myTurn) e.classList.add("dim");
      if (sel === c) e.classList.add("sel");
      if (myTurn) e.onclick = () => { sel = sel === c ? null : c; A.haptic(); render(A.st); };
      box.append(e);
    }
  }

  const PHRASES = ["السلام عليكم", "هلا والله", "يلا يلا", "العب بسرعه", "كفو يا شريك", "كفو", "شغل نظيف",
                   "وش ذا اللعب", "حظ اوفر", "هاردلك", "مبروك", "نعيدها؟", "صبر صبر", "ههههه", "توكلنا على الله",
                   "الله يعين", "لعبه حلوه", "اسف", "ما قصرت", "تبطي!"];
  let lastTurnKey = "";
  function render(st) {
    const G = st.game;
    const n = players(st), b = $("board");
    if (n !== N || !b.firstChild || b.dataset.you !== String(st.you != null && st.you < n ? st.you : 0)) {
      N = n; lastPos = null; drawBoard(st);
    }
    $("target").textContent = `كرات بالامان من ${4 * Math.max(1, N / 2)}`;
    chips(st);
    const myTurn = G && G.turn === st.you && G.phase === "play";
    if (!myTurn || (sel && G.hand.indexOf(sel) < 0)) sel = null;
    const list = myTurn && sel ? G.moves.filter((m) => m.card === sel) : [];
    const can = {};
    for (const m of list) { const k = `${m.o}:${m.i}`; (can[k] = can[k] || []).push(m); }
    drawMarbles(st, can);
    if (myTurn && sel && G.must_burn) {
      const box = $("moves"); box.innerHTML = "";
      const b = el("button", "burn", "احرق هالورقه 🔥"); b.onclick = () => { A.send({ t: "burn", card: sel }); sel = null; };
      box.append(b); box.hidden = false;
    } else showMoves(list);
    $("contract").textContent = !G ? "بانتظار اللاعبين" : myTurn ? (G.must_burn ? "ما عندك حركه • احرق ورقه" : (sel ? "اختار الكره" : "دورك • اختار ورقه")) : "";
    $("center-note").textContent = !G ? (st.you == null ? "اختار لونك\n( الكراسي 1 و3 و5 فريق، 2 و4 و6 فريق )\n2 او 4 او 6 لاعبين" : "بانتظار باقي اللاعبين…") : "";
    const turnKey = G ? `${G.turn}.${(G.counts || []).join("")}` : "";
    if (myTurn && turnKey !== lastTurnKey) { A.sfx("turn"); A.haptic("light"); }
    lastTurnKey = turnKey;
    hand(st);
    renderHelp();
    const cc = $("center-card");
    if (cc) {                                                          // the last card played, in the middle
      const c = G && G.last && G.last.card;
      const suit = c ? C.SUITS[c.slice(-1)] : null;
      cc.textContent = c ? `${c.slice(0, -1)}${suit[0]}` : "";
      const em = $("center-emblem"); if (em) em.style.display = c ? "none" : "";   // the emblem until a card is down
      cc.setAttribute("class", `center-mark${c ? " card" : ""}${suit && suit[2] ? " red" : ""}`);
    }
    if (G && G.last && JSON.stringify(G.last) !== lastMove) {
      lastMove = JSON.stringify(G.last);
      const who = st.seats[G.last.seat];
      if (G.last.kind === "burn") A.sfx("pass");
      if (who && G.last.seat !== st.you) A.toast(`${who.name} ${G.last.kind === "burn" ? "حرق" : "لعب"} ${G.last.card.slice(0, -1)}`, 1400);
    }
  }

  A.start({ render, phrases: PHRASES });
})();
