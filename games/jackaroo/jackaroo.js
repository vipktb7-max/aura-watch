// «جاكارو» board: a round wooden board of 72 holes, a 4-hole safe lane per player, home holes, glass marbles.
// Your start is at the bottom; play goes to your right. Tap a card, then a glowing marble (or a move button).
(function () {
  "use strict";
  const A = window.Aura, C = A.cards;
  const { $, el } = A;
  const NS = "http://www.w3.org/2000/svg";
  const COLORS = ["#e23b3b", "#2f7ff0", "#f2c230", "#2fbf71"];
  const NAMES = ["الاحمر", "الازرق", "الاصفر", "الاخضر"];
  const TRACK = 72;
  const POS = ["bottom", "right", "top", "left"];
  let sel = null, lastMove = null;

  const youSeat = () => A.you();
  // The board as in a real one: a black disc, a cross of four arms (two columns of holes per arm, the safe lane down
  // the middle), curved rows joining the arms, home holes in the corners, a light circle in the middle for cards.
  // Track square 18·p + k: k 0–3 down arm p's start column, 4–12 the curve to arm p+1, 13–16 up its other column,
  // 17 the tip of arm p+1 (the square before that player's lane and start).
  const W = 13, COL = [96, 82, 68, 54], LANE_R = [86, 72, 58, 44], TIP = 99;
  const axis = (q) => Math.PI / 2 - (Math.PI / 2) * (((q - youSeat()) % 4 + 4) % 4);
  const vec = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
  const add = (u, v, k) => [u[0] + v[0] * k, u[1] + v[1] * k];
  function armPoint(q, r, side) {                                     // side +1: toward the next arm, -1: back
    const a = axis(q), d = vec(a, 1), n = vec(a - Math.PI / 2, 1);
    return add(vec(a, r), n, side * W);
  }
  function trackXY(sq) {
    const p = Math.floor(sq / 18), k = sq % 18, q = (p + 1) % 4;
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
    if (r < 0) {                                                       // home: a 2 × 2 nest in his corner
      const [cx, cy] = vec(axis(o) - Math.PI / 4, 93);
      return [cx + (i % 2 ? 5.5 : -5.5), cy + (i < 2 ? -5.5 : 5.5)];
    }
    if (r >= TRACK) return vec(axis(o), LANE_R[r - TRACK]);           // his lane: down the middle of his arm
    return trackXY((18 * o + r) % TRACK);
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
    for (let o = 0; o < 4; o++) {
      const mg = svg("radialGradient", { id: `m${o}`, cx: "35%", cy: "30%", r: "70%" }, defs);
      svg("stop", { offset: "0", "stop-color": "#ffffff", "stop-opacity": ".9" }, mg);
      svg("stop", { offset: ".25", "stop-color": COLORS[o] }, mg);
      svg("stop", { offset: "1", "stop-color": "#000", "stop-opacity": ".85" }, mg);
    }
    svg("circle", { cx: 0, cy: 0, r: 107, class: "board-bg" }, b);
    svg("circle", { cx: 0, cy: 0, r: 33, class: "center-disc" }, b);
    const t = svg("text", { x: 0, y: 0, class: "center-mark", id: "center-card" }, b); t.textContent = "جاكارو";
    for (let sq = 0; sq < TRACK; sq++) {
      const owner = sq % 18 === 0 ? sq / 18 : -1;
      const [x, y] = trackXY(sq);
      const h = svg("circle", { cx: x, cy: y, r: 4.2, class: `hole${owner >= 0 ? " start" : ""}` }, b);
      if (owner >= 0) h.setAttribute("stroke", COLORS[owner]);
    }
    for (let o = 0; o < 4; o++) {
      for (let k = 0; k < 4; k++) {
        const [x, y] = holeXY(o, 72 + k, 0);
        svg("circle", { cx: x, cy: y, r: 4.6, class: "lane-hole", stroke: COLORS[o] }, b);
        const [hx, hy] = holeXY(o, -1, k);
        svg("circle", { cx: hx, cy: hy, r: 4.6, class: "home-hole" }, b);
      }
    }
  }

  function drawMarbles(st, can) {
    const G = st.game, b = $("board");
    b.querySelectorAll(".marble").forEach((m) => m.remove());
    if (!G) return;
    for (let o = 0; o < 4; o++) {
      for (let i = 0; i < 4; i++) {
        const [x, y] = holeXY(o, G.pos[o][i], i);
        const m = svg("circle", { cx: x, cy: y, r: 4.3, class: "marble", fill: `url(#m${o})` }, b);
        const key = `${o}:${i}`;
        if (can[key]) {
          m.classList.add("can");
          m.addEventListener("click", () => pickMarble(can[key]));
        }
      }
    }
  }

  function pickMarble(list) {
    if (list.length === 1) return play(list[0]);
    showMoves(list);
  }
  function play(m) { A.haptic("medium"); A.send({ t: "move", id: m.id }); sel = null; }

  function showMoves(list) {
    const box = $("moves"); box.innerHTML = "";
    for (const m of list) {
      const b = el("button", null, m.label);
      b.onclick = () => play(m);
      box.append(b);
    }
    box.hidden = !list.length;
  }

  function chips(st) {
    const G = st.game;
    for (let seat = 0; seat < 4; seat++) {
      const box = document.querySelector(`.chip[data-pos="${POS[(seat - youSeat() + 4) % 4]}"]`);
      box.innerHTML = ""; box.className = "chip";
      const p = st.seats[seat];
      if (!p) {
        if (!G) {
          const b = el("button", "sit", st.you == null ? `اجلس • ${NAMES[seat]}` : NAMES[seat]);
          b.onclick = () => { A.haptic(); A.send({ t: "sit", seat }); };
          box.append(b);
        }
        continue;
      }
      const dot = el("span", "dot"); dot.style.background = COLORS[seat];
      const av = A.avatar(p);
      if (G && G.turn === seat && G.phase !== "over") { box.classList.add("turn"); av.append(A.ring()); }
      const count = G ? ` • ${G.counts[seat]}🂠` : "";
      box.append(av, dot, el("span", "name", (seat === st.you ? "انت" : p.name) + (p.bot ? " 🤖" : "") + count));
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

  function render(st) {
    const G = st.game;
    if (!$("board").firstChild) drawBoard(st);
    if (st._you !== st.you) { st._you = st.you; drawBoard(st); }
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
    $("center-note").textContent = !G ? (st.you == null ? "اختار لونك ( الاحمر والاصفر فريق، الازرق والاخضر فريق )" : "بانتظار باقي اللاعبين…") : "";
    hand(st);
    const cc = $("center-card");
    if (cc) {                                                          // the last card played, in the middle
      const c = G && G.last && G.last.card;
      const suit = c ? C.SUITS[c.slice(-1)] : null;
      cc.textContent = c ? `${c.slice(0, -1)}${suit[0]}` : "جاكارو";
      cc.setAttribute("class", `center-mark${c ? " card" : ""}${suit && suit[2] ? " red" : ""}`);
    }
    if (G && G.last && JSON.stringify(G.last) !== lastMove) {
      lastMove = JSON.stringify(G.last);
      const who = st.seats[G.last.seat];
      if (who && G.last.seat !== st.you) A.toast(`${who.name} ${G.last.kind === "burn" ? "حرق" : "لعب"} ${G.last.card.slice(0, -1)}`, 1400);
    }
  }

  A.start({ render });
})();
