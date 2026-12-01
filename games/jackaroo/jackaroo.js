// «جاكارو» board: a round wooden board of 72 holes, a 4-hole safe lane per player, home holes, glass marbles.
// Your start is at the bottom; play goes to your right. Tap a card, then a glowing marble (or a move button).
(function () {
  "use strict";
  const A = window.Aura, C = A.cards;
  const { $, el } = A;
  const NS = "http://www.w3.org/2000/svg";
  const COLORS = ["#e23b3b", "#2f7ff0", "#f2c230", "#2fbf71"];
  const NAMES = ["الاحمر", "الازرق", "الاصفر", "الاخضر"];
  const R = 88, TRACK = 72;
  const POS = ["bottom", "right", "top", "left"];
  let sel = null, lastMove = null;

  const youSeat = () => A.you();
  const relOf = (sq) => (sq - 18 * youSeat() + 720) % TRACK;
  const ang = (rel) => Math.PI / 2 - (rel / TRACK) * 2 * Math.PI;
  const at = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
  function svg(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.append(e);
    return e;
  }
  function holeXY(o, r, i) {
    if (r < 0) {                                                       // home: a 2 × 2 nest beside his start
      const base = ang(relOf(18 * o) + 9);
      const [cx, cy] = at(base, 56);
      return [cx + (i % 2 ? 5 : -5), cy + (i < 2 ? -5 : 5)];
    }
    if (r >= TRACK) {                                                  // his lane: a spoke inward
      const a = ang(relOf(18 * o) - 0.5);
      return at(a, R - 14 - (r - TRACK) * 11);
    }
    return at(ang(relOf((18 * o + r) % TRACK)), R);
  }

  function drawBoard(st) {
    const b = $("board"); b.innerHTML = "";
    const defs = svg("defs", {}, b);
    const g = svg("radialGradient", { id: "wood", cx: "40%", cy: "35%", r: "75%" }, defs);
    svg("stop", { offset: "0", "stop-color": "#e2b07a" }, g);
    svg("stop", { offset: ".55", "stop-color": "#b9783f" }, g);
    svg("stop", { offset: "1", "stop-color": "#7a4620" }, g);
    svg("rect", { x: -106, y: -106, width: 212, height: 212, rx: 26, class: "board-bg" }, b);
    svg("circle", { cx: 0, cy: 0, r: R, class: "ring-line" }, b);
    const t = svg("text", { x: 0, y: 0, class: "center-mark" }, b); t.textContent = "جاكارو";
    for (let sq = 0; sq < TRACK; sq++) {
      const owner = sq % 18 === 0 ? sq / 18 : -1;
      const [x, y] = at(ang(relOf(sq)), R);
      const h = svg("circle", { cx: x, cy: y, r: owner >= 0 ? 4.6 : 3.4, class: `hole${owner >= 0 ? " start" : ""}` }, b);
      if (owner >= 0) h.setAttribute("stroke", COLORS[owner]);
    }
    for (let o = 0; o < 4; o++) {
      for (let k = 0; k < 4; k++) {
        const [x, y] = holeXY(o, 72 + k, 0);
        svg("circle", { cx: x, cy: y, r: 3.8, class: "lane-hole", stroke: COLORS[o] }, b);
        const [hx, hy] = holeXY(o, -1, k);
        svg("circle", { cx: hx, cy: hy, r: 3.4, class: "home-hole" }, b);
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
        const m = svg("circle", { cx: x, cy: y, r: 4.2, class: "marble", fill: COLORS[o] }, b);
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
    if (G && G.last && JSON.stringify(G.last) !== lastMove) {
      lastMove = JSON.stringify(G.last);
      const who = st.seats[G.last.seat];
      if (who && G.last.seat !== st.you) A.toast(`${who.name} ${G.last.kind === "burn" ? "حرق" : "لعب"} ${G.last.card.slice(0, -1)}`, 1400);
    }
  }

  A.start({ render });
})();
