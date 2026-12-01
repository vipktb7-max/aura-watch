// «لودو» board: the classic 15 × 15 cross, four coloured yards, home columns into the middle, stars on the safe
// squares. Your corner is at the bottom. Roll the die on your turn, then tap a glowing pin.
(function () {
  "use strict";
  const A = window.Aura;
  const { $, el } = A;
  const NS = "http://www.w3.org/2000/svg";
  const COLORS = ["#e23b3b", "#2fbf71", "#f2c230", "#2f7ff0"];      // by board corner (quarter)
  const FACES = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
  // the loop, square 0 = the bottom corner's start, going round clockwise (cell centres in grid units)
  const PATH = [];
  (function build() {
    const add = (c, r) => PATH.push([c + 0.5, r + 0.5]);
    for (let r = 13; r >= 9; r--) add(6, r);
    for (let c = 5; c >= 0; c--) add(c, 8);
    add(0, 7);
    for (let c = 0; c <= 5; c++) add(c, 6);
    for (let r = 5; r >= 0; r--) add(6, r);
    add(7, 0); add(8, 0);
    for (let r = 1; r <= 5; r++) add(8, r);
    for (let c = 9; c <= 14; c++) add(c, 6);
    add(14, 7); add(14, 8);
    for (let c = 13; c >= 9; c--) add(c, 8);
    for (let r = 9; r <= 14; r++) add(8, r);
    add(7, 14); add(6, 14);
  })();
  const HOME_COL = [[7.5, 13.5], [7.5, 12.5], [7.5, 11.5], [7.5, 10.5], [7.5, 9.5]];
  const YARD = [[1.5, 10.5], [3.5, 10.5], [1.5, 12.5], [3.5, 12.5]];
  const FINISH = [[6.9, 8.2], [8.1, 8.2], [6.9, 8.7], [8.1, 8.7]];
  let shownRoll = 0, rollingUntil = 0;

  const rot = (p, k) => { let [x, y] = p; for (let i = 0; i < ((k % 4) + 4) % 4; i++) [x, y] = [15 - y, x]; return [x, y]; };
  function svg(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.append(e);
    return e;
  }
  const view = () => { const G = A.st && A.st.game; return ((4 - ((G && G.you_quarter) || 0)) % 4); };
  const at = (p, q) => rot(rot(p, q), view());                       // a quarter-0 point for corner q, as shown

  function cell(p, q, cls, fill, b) {
    const [x, y] = at(p, q);
    const r = svg("rect", { x: x - 0.5, y: y - 0.5, width: 1, height: 1, class: cls }, b);
    if (fill) r.style.fill = fill;                                  // (the stylesheet colours plain cells)
    return [x, y];
  }

  function board() {
    const b = $("board"); b.innerHTML = "";
    svg("rect", { x: -0.2, y: -0.2, width: 15.4, height: 15.4, rx: 0.4, fill: "#2a1d12" }, b);
    svg("rect", { x: 0, y: 0, width: 15, height: 15, fill: "#fbf7ee" }, b);
    for (let q = 0; q < 4; q++) {
      const [x, y] = at([3, 12], q);                                 // the yard: a 6 × 6 square in the corner
      svg("rect", { x: x - 3, y: y - 3, width: 6, height: 6, fill: COLORS[q] }, b);
      svg("rect", { x: x - 2.1, y: y - 2.1, width: 4.2, height: 4.2, rx: 0.5, class: "yard-in" }, b);
      for (const s of YARD) { const [sx, sy] = at(s, q); svg("circle", { cx: sx, cy: sy, r: 0.55, class: "spot" }, b); }
    }
    PATH.forEach((p, i) => {
      const startOf = i % 13 === 0 ? i / 13 : -1;
      const safe = i % 13 === 8;
      const [x, y] = cell(p, 0, `cell${safe ? " safe" : ""}`, startOf >= 0 ? COLORS[startOf] : "", b);
      if (safe) { const t = svg("text", { x, y, class: "star" }, b); t.textContent = "★"; }
    });
    for (let q = 0; q < 4; q++) for (const p of HOME_COL) cell(p, q, "cell", COLORS[q], b);
    for (let q = 0; q < 4; q++) {                                    // the middle: four triangles, one per colour
      const pts = [[6, 9], [9, 9], [7.5, 7.5]].map((p) => at(p, q).join(",")).join(" ");
      svg("polygon", { points: pts, fill: COLORS[q], stroke: "#fff", "stroke-width": 0.05 }, b);
    }
    svg("g", { id: "tokens" }, b);
  }

  function tokenXY(G, seat, i, r) {
    const q = G.quarters[String(seat)];
    if (r < 0) return at(YARD[i], q);
    if (r === 56) return at(FINISH[i], q);
    if (r > 50) return at(HOME_COL[r - 51], q);
    return at(PATH[(13 * q + r) % 52], 0);
  }

  function tokens(st) {
    const G = st.game, box = $("tokens"); if (!box) return;
    box.innerHTML = "";
    if (!G) return;
    const mine = G.turn === st.you && G.phase === "move";
    const ctl = G.controls;
    const legal = new Set(mine ? G.legal : []);
    const seen = {};
    for (const s of Object.keys(G.pos)) {
      const seat = +s, q = G.quarters[s];
      G.pos[s].forEach((r, i) => {
        let [x, y] = tokenXY(G, seat, i, r);
        const key = `${x.toFixed(2)},${y.toFixed(2)}`;
        const k = (seen[key] = (seen[key] || 0) + 1) - 1;
        if (r >= 0 && r < 56 && k) { x += (k % 2 ? 0.22 : -0.22); y += (k > 1 ? 0.22 : -0.22); }
        const g = svg("g", { class: "token" + (seat === ctl && legal.has(i) ? " can" : "") }, box);
        svg("ellipse", { cx: x, cy: y + 0.32, rx: 0.32, ry: 0.1, fill: "rgb(0 0 0 / 30%)" }, g);
        svg("circle", { cx: x, cy: y, r: 0.36, fill: COLORS[q], stroke: "#fff", "stroke-width": 0.08 }, g);
        svg("circle", { cx: x - 0.1, cy: y - 0.12, r: 0.1, fill: "rgb(255 255 255 / 70%)" }, g);
        if (seat === ctl && legal.has(i)) g.addEventListener("click", () => { A.haptic("medium"); A.send({ t: "move", i }); });
      });
    }
  }

  function chips(st) {
    const G = st.game, POS = ["bottom", "left", "top", "right"], LOBBY = ["bottom", "top", "left", "right"];
    document.querySelectorAll(".chip").forEach((c) => { c.innerHTML = ""; c.className = "chip"; });
    for (let seat = 0; seat < 4; seat++) {
      const p = st.seats[seat];
      let pos = LOBBY[seat], q = seat;
      if (G) {
        if (G.quarters[String(seat)] === undefined) continue;
        q = G.quarters[String(seat)];
        pos = POS[((q - G.you_quarter) % 4 + 4) % 4];
      }
      const box = document.querySelector(`.chip[data-pos="${pos}"]`);
      if (!p) {
        if (!G) {
          const b = el("button", "sit", `كرسي ${seat + 1}`);
          b.onclick = () => { A.haptic(); A.send({ t: "sit", seat }); };
          box.append(b);
        }
        continue;
      }
      const av = A.avatar(p);
      if (G && G.turn === seat && G.phase !== "over") { box.classList.add("turn"); av.append(A.ring()); }
      const dot = el("span", "dot"); dot.style.background = COLORS[q];
      box.append(av, dot, el("span", "name", (seat === st.you ? "انت" : p.name) + (p.ai ? " • AI" : "")));
    }
  }

  function dice(st) {
    const G = st.game, b = $("dice");
    const mine = !!(G && G.turn === st.you && G.phase === "roll");
    b.disabled = !mine;
    b.classList.toggle("mine", mine);
    if (G && G.roll_no !== shownRoll) {
      if (shownRoll) { rollingUntil = Date.now() + 500; b.classList.add("rolling"); setTimeout(() => { b.classList.remove("rolling"); dice(A.st); }, 520); }
      shownRoll = G.roll_no;
    }
    const last = G && G.last;
    $("dice-face").textContent = Date.now() < rollingUntil ? "🎲" : (G && (G.dice || (last && last.dice))) ? FACES[G.dice || last.dice] : "🎲";
    let tip = "";
    if (!G) tip = "";
    else if (mine) tip = "دورك • ارمِ النرد";
    else if (G.turn === st.you && G.phase === "move") tip = "اختار حجر";
    else if (last && last.note === "three") tip = "ثلاث ستات! راح الدور";
    else if (last && last.note === "none") tip = "ما فيه حركه";
    $("dice-tip").textContent = tip;
  }
  $("dice").onclick = () => { A.haptic("heavy"); A.send({ t: "roll" }); };

  function render(st) {
    const G = st.game;
    if (G && G.you_quarter !== render._q) { render._q = G.you_quarter; board(); }
    if (!$("tokens")) board();
    chips(st);
    $("start").textContent = "ابدأ ( ثنين )";
    tokens(st);
    dice(st);
    $("contract").textContent = !G ? "بانتظار اللاعبين" : (G.turn === st.you ? "دورك" : "الدور عند " + ((st.seats[G.turn] || {}).name || ""));
    if (G && G.last && G.last.caught && G.roll_no !== render._caught) {
      render._caught = G.roll_no; A.toast("أكلها! 💥 ورجعها للبيت", 1600);
    }
  }

  A.start({ render });
})();
