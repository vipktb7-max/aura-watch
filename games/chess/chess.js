// «شطرنج» table: a wooden board (turned for black), the other player above it and you below, each with his clock
// and the pieces he has taken. Tap a piece and then a square, or drag it. Nothing shows where a piece may go:
// a wrong move simply goes back. Only the last move is marked, and a king in check.
(function () {
  "use strict";
  const A = window.Aura;
  const { $, el } = A;
  const rerender = () => { if (A.st) render(A.st); };
  const FILES = "abcdefgh";
  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const NAME = { k: "الملك", q: "الوزير", r: "الطابيه", b: "الفيل", n: "الحصان", p: "الجندي" };
  const phrases = ["السلام عليكم", "هلا والله", "بالتوفيق", "حركه حلوه", "كش!", "فكر زين", "تبطي!", "كفو",
                   "ما توقعتها", "اوه لا", "هاردلك", "مبروك", "نعيدها؟", "لعبه حلوه", "خلني افكر", "صبر صبر"];

  // ---------------------------------------------------------------- the pieces (Staunton silhouettes)
  const BASE = '<path d="M10 39.5h25v-3.2c0-1.9-1.6-3.3-3.6-3.3H13.6c-2 0-3.6 1.4-3.6 3.3z"/>';
  const SHAPES = {
    p: BASE + '<path d="M15.5 33c.8-5.6 3.4-8.7 4.4-11h5.2c1 2.3 3.6 5.4 4.4 11z"/>' +
       '<ellipse cx="22.5" cy="21.6" rx="6.4" ry="1.9"/><circle cx="22.5" cy="13.6" r="5.6"/>',
    r: BASE + '<path d="M14 33l1.6-15.3h13.8L31 33z"/><path d="M12.2 17.9v-7.6h4.2v3.1h3.5v-3.1h5.2v3.1h3.5v-3.1h4.2v7.6z"/>' +
       '<path class="ln" d="M15.4 20.3h14.2M14.6 30.4h15.8"/>',
    n: BASE + '<path d="M13.4 33c-.3-3.9.9-6.5 3-8.9 2-2.3 3.3-4 2.8-6.5-1.6.8-3.1 1.6-4.6 2.6l-1.9.4c-1.4 0-2.3-1.2-1.8-2.6' +
       'l2.8-4.8c1.4-3.6 4-6.6 6.9-8l1.9-2.9 1 2.6c4.9.2 8.5 3 10.4 6.7 2.5 5 2.5 12.8 1.5 21.4z"/>' +
       '<circle class="eye" cx="18.3" cy="12.6" r="1.15"/><path class="ln" d="M24.6 9.6c3.6 1.6 6 5.2 6.4 10.6"/>',
    b: BASE + '<path d="M15 33c0-5.2 3.2-8.3 4.6-10.6h5.8c1.4 2.3 4.6 5.4 4.6 10.6z"/>' +
       '<path d="M22.5 7.6c-5 3.8-7.3 7.8-7.3 11 0 2.6 3.2 4.1 7.3 4.1s7.3-1.5 7.3-4.1c0-3.2-2.3-7.2-7.3-11z"/>' +
       '<circle cx="22.5" cy="6.2" r="2"/><path class="ln" d="M24.8 11.4l-4.2 5.4M19.6 22.4h5.8"/>',
    q: BASE + '<path d="M12.8 33l-1.7-15.2 4.6 8.6 1.6-11.4 3.5 10.6 1.7-12.6 1.7 12.6 3.5-10.6 1.6 11.4 4.6-8.6L32.2 33z"/>' +
       '<circle cx="11" cy="16.2" r="2.1"/><circle cx="17.2" cy="13.8" r="2.1"/><circle cx="22.5" cy="11.6" r="2.1"/>' +
       '<circle cx="27.8" cy="13.8" r="2.1"/><circle cx="34" cy="16.2" r="2.1"/><path class="ln" d="M14.6 29.6h15.8"/>',
    k: BASE + '<path d="M14.2 33c-1-4.2-4.1-7.9-2.2-11.2 1.9-3.1 6.2-2.3 10.5.9 4.3-3.2 8.6-4 10.5-.9 1.9 3.3-1.2 7-2.2 11.2z"/>' +
       '<path d="M22.5 22.6c-1.4-2.4-2.2-4.4-2.2-5.9 0-1.4 1-2.4 2.2-2.4s2.2 1 2.2 2.4c0 1.5-.8 3.5-2.2 5.9z"/>' +
       '<path d="M21.2 5h2.6v3h3v2.6h-3v4.2h-2.6v-4.2h-3V8h3z"/><path class="ln" d="M14.6 29.6h15.8"/>',
  };
  function pieceSvg(ch) {
    const white = ch === ch.toUpperCase(), k = ch.toLowerCase();
    return `<svg class="pc ${white ? "w" : "b"}" viewBox="0 0 45 45" aria-hidden="true"><g>${SHAPES[k]}</g></svg>`;
  }

  // ---------------------------------------------------------------- the board
  let flipped = false, sel = null, pending = null, drag = null, shownMove = -1, lastBuzz = "";
  const sqName = (i) => FILES[i % 8] + (Math.floor(i / 8) + 1);
  const idxOf = (n) => (parseInt(n[1], 10) - 1) * 8 + FILES.indexOf(n[0]);
  const isMine = (G, ch) => ch !== "." && (ch === ch.toUpperCase()) === !!G.you_white;
  function board(st) {
    const G = st.game, box = $("board");
    flipped = !!(G && !G.you_white);
    const b = G ? G.board.split("") : "rnbqkbnr pppppppp ........ ........ ........ ........ PPPPPPPP RNBQKBNR"
      .split(" ").reverse().join("").split("");
    if (pending) { b[idxOf(pending.to)] = b[idxOf(pending.from)]; b[idxOf(pending.from)] = "."; }  // shown at once
    box.innerHTML = "";
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const rank = flipped ? row : 7 - row, file = flipped ? 7 - col : col, i = rank * 8 + file;
        const cell = el("div", `sq ${(rank + file) % 2 ? "light" : "dark"}`);
        cell.dataset.sq = sqName(i);
        if (G && G.last && (G.last[0] === cell.dataset.sq || G.last[1] === cell.dataset.sq)) cell.classList.add("last");
        if (G && G.check === cell.dataset.sq) cell.classList.add("check");
        if (sel === cell.dataset.sq) cell.classList.add("sel");
        if (sel && !pending && G && (G.legal || {})[sel] && G.legal[sel].includes(cell.dataset.sq))
          cell.classList.add(b[i] !== "." || (b[idxOf(sel)].toLowerCase() === "p" && cell.dataset.sq[0] !== sel[0]) ? "cap" : "dot");
        if (col === 0) cell.append(el("i", "rk", String(rank + 1)));
        if (row === 7) cell.append(el("i", "fl", FILES[file]));
        if (b[i] !== ".") { cell.insertAdjacentHTML("beforeend", pieceSvg(b[i])); cell.lastChild.dataset.p = b[i]; }
        box.append(cell);
      }
    }
    box.classList.toggle("live", !!(G && G.phase === "play" && G.turn === st.you));
    slideLast(st);
  }
  // the other player's move slides from its square (yours already stands where you put it)
  function slideLast(st) {
    const G = st.game;
    if (!G || !G.last || G.move_no === shownMove) return;
    const first = shownMove < 0 || !A.ready;
    shownMove = G.move_no;
    const mine = G.move_no > 0 && ((G.move_no % 2 === 1) === !!G.you_white) && st.you != null;
    if (first || mine) return;
    const from = cellOf(G.last[0]), to = cellOf(G.last[1]), pc = to && to.querySelector(".pc");
    if (!from || !pc) return;
    const a = from.getBoundingClientRect(), z = to.getBoundingClientRect();
    pc.style.transition = "none";
    pc.style.transform = `translate(${a.left - z.left}px, ${a.top - z.top}px)`;
    requestAnimationFrame(() => requestAnimationFrame(() => { pc.style.transition = ""; pc.style.transform = ""; }));
  }
  const cellOf = (n) => $("board").querySelector(`.sq[data-sq="${n}"]`);
  // a small dot on every square the picked piece may step to, a ring on what it may take
  function showDots(from) {
    const G = A.st && A.st.game;
    for (const c of $("board").querySelectorAll(".sq.dot, .sq.cap, .sq.sel")) c.classList.remove("dot", "cap", "sel");
    const c0 = cellOf(from); if (c0) c0.classList.add("sel");
    const p = G.board[idxOf(from)];
    for (const to of (G.legal || {})[from] || []) {
      const c = cellOf(to);
      if (c) c.classList.add(G.board[idxOf(to)] !== "." || (p.toLowerCase() === "p" && to[0] !== from[0]) ? "cap" : "dot");
    }
  }

  // ---------------------------------------------------------------- moving: tap-tap or drag
  function canMove() {
    const st = A.st, G = st && st.game;
    return !!(G && G.phase === "play" && st.you != null && G.turn === st.you && !pending && !A.busy);
  }
  function tryMove(from, to) {
    const G = A.st.game, b = G.board, p = b[idxOf(from)];
    sel = null;
    if (from === to || !isMine(G, p)) { rerender(); return; }
    if (isMine(G, b[idxOf(to)])) { sel = to; A.haptic(); rerender(); return; }   // another of your own: pick it
    if (!((G.legal || {})[from] || []).includes(to)) { A.haptic("light"); rerender(); return; }   // no dot there
    const last = p === "P" ? "8" : p === "p" ? "1" : null;
    if (last && to[1] === last && Math.abs(FILES.indexOf(to[0]) - FILES.indexOf(from[0])) <= 1) return askPromo(from, to);
    send(from, to, "");
  }
  function send(from, to, promo) {
    pending = { from, to, n: A.st.game.move_no };
    A.busy = true; A.haptic("medium");
    A.send({ t: "move", from, to, promo });
    rerender();
    setTimeout(() => { if (pending && pending.from === from) { pending = null; A.busy = false; rerender(); } }, 2500);
  }
  function askPromo(from, to) {
    const row = $("promo-row"); row.innerHTML = "";
    const white = A.st.game.you_white;
    for (const k of ["q", "r", "b", "n"]) {
      const b = el("button", "promo-pick");
      b.innerHTML = pieceSvg(white ? k.toUpperCase() : k) + `<span>${NAME[k]}</span>`;
      b.onclick = () => { $("promo").hidden = true; send(from, to, k); };
      row.append(b);
    }
    $("promo").hidden = false;
  }
  $("promo-cancel").onclick = () => { $("promo").hidden = true; rerender(); };

  const box = $("board");
  const squareAt = (x, y) => { const e = document.elementFromPoint(x, y); const c = e && e.closest(".sq"); return c && c.dataset.sq; };
  box.addEventListener("pointerdown", (e) => {
    const cell = e.target.closest(".sq");
    if (!cell || !canMove()) return;
    const G = A.st.game, at = cell.dataset.sq, p = G.board[idxOf(at)];
    if (sel && !isMine(G, p)) { const from = sel; tryMove(from, at); return; }
    if (!isMine(G, p)) return;
    const pc = cell.querySelector(".pc");
    sel = at;
    cell.classList.add("sel");
    showDots(at);
    A.haptic();
    drag = { from: at, pc, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
    try { box.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
  });
  box.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    drag.pc.classList.add("lift");
    drag.pc.style.transform = `translate(${dx}px, ${dy}px) scale(1.18)`;
  });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (!d.moved) { rerender(); return; }                          // a tap: it stays picked
    const to = squareAt(e.clientX, e.clientY);
    d.pc.style.transform = ""; d.pc.classList.remove("lift");
    if (to && to !== d.from) tryMove(d.from, to); else { sel = null; rerender(); }
  };
  box.addEventListener("pointerup", endDrag);
  box.addEventListener("pointercancel", endDrag);

  // ---------------------------------------------------------------- the players, their clocks and what they took
  let got = 0, clockAt = 0;
  const fmt = (s) => {
    s = Math.max(0, s);
    if (s < 10) return `0:0${s.toFixed(1)}`;
    const m = Math.floor(s / 60), r = Math.floor(s % 60);
    return `${m}:${String(r).padStart(2, "0")}`;
  };
  function timeLeft(G, seat) {
    let s = G.clock[seat];
    if (G.running === seat) s -= G.elapsed + (Date.now() - got) / 1000;
    return s;
  }
  function players(st) {
    const G = st.game, me = st.you == null ? 0 : st.you, them = 1 - me;
    for (const [seat, id] of [[me, "p-me"], [them, "p-them"]]) {
      const box = $(id), who = box.querySelector(".who"), taken = box.querySelector(".taken"), p = st.seats[seat];
      who.innerHTML = ""; taken.innerHTML = "";
      box.classList.toggle("turn", !!(G && G.phase === "play" && G.turn === seat));
      if (!p) {
        if (!G) {
          const b = el("button", "sit", st.you == null ? "اجلس هنا" : "بانتظار لاعب");
          b.disabled = st.you != null;
          b.onclick = () => { A.haptic(); A.send({ t: "sit", seat }); };
          who.append(b);
        }
        continue;
      }
      const av = A.avatar(p, "avatar sm");
      const name = el("div", "name", seat === st.you ? "انت" : p.name);
      if (p.ai) name.append(el("b", "ai-tag", "AI"));
      const white = G ? (G.white === seat) : null;
      who.append(av, name);
      if (white != null) who.append(el("span", `side ${white ? "w" : "b"}`, white ? "ابيض" : "اسود"));
      if (!G) continue;
      const mine = G.taken[seat] || [];
      const order = "qrbnp";
      mine.slice().sort((a, b) => order.indexOf(a.toLowerCase()) - order.indexOf(b.toLowerCase())).forEach((c) => {
        taken.insertAdjacentHTML("beforeend", pieceSvg(c));
      });
      const score = (s) => (G.taken[s] || []).reduce((n, c) => n + VAL[c.toLowerCase()], 0);
      const lead = score(seat) - score(1 - seat);
      if (lead > 0) taken.append(el("b", "lead", `+${lead}`));
    }
    tickClocks();
  }
  function tickClocks() {
    const st = A.st, G = st && st.game;
    const me = st && st.you == null ? 0 : st && st.you;
    for (const [seat, id] of [[me, "clock-me"], [1 - me, "clock-them"]]) {
      const c = $(id);
      if (!G) { c.textContent = "10:00"; c.className = "clock"; continue; }
      const s = timeLeft(G, seat);
      c.textContent = fmt(s);
      c.classList.toggle("run", G.running === seat);
      c.classList.toggle("low", s < 30);
    }
    if (G && G.running === st.you && st.you != null) {
      const s = timeLeft(G, st.you), whole = Math.ceil(s);
      if (s < 10 && s > 0 && whole !== clockAt) { clockAt = whole; A.sfx("tick"); }
    }
  }
  setInterval(() => { if (A.st) tickClocks(); }, 100);

  // ---------------------------------------------------------------- what just happened
  let seenId = null;
  function events(st) {
    const G = st.game;
    if (!G) { seenId = null; return; }
    if (seenId === null || !A.ready) { seenId = G.seq; return; }
    for (const e of G.events || []) {
      if (e.id <= seenId) continue;
      seenId = e.id;
      if (e.k === "move") {
        A.sfx(e.check ? "check" : e.cap ? "capture" : e.castle ? "castle" : "move");
        if (e.check && G.turn === st.you) { A.haptic("heavy"); A.toast(e.san.endsWith("#") ? "كش مات" : "كش ملك!", 1200); }
      } else if (e.k === "offer" && e.seat !== st.you) { A.sfx("turn"); A.haptic("medium"); }
      else if (e.k === "refuse" && e.seat !== st.you && st.you != null) A.toast("رفض التعادل", 1500);
      else if (e.k === "say") say(st, e.seat, e.text);
    }
  }

  // the AI talking: a speech bubble by its name for a few seconds
  function say(st, seat, text) {
    const me = st.you == null ? 0 : st.you, box = $(seat === me ? "p-me" : "p-them");
    let b = box.querySelector(".say");
    if (!b) { b = el("div", "say"); box.append(b); }
    b.textContent = text;
    b.classList.remove("show"); void b.offsetWidth; b.classList.add("show");
    clearTimeout(b.hideAt);
    b.hideAt = setTimeout(() => b.classList.remove("show"), Math.min(7000, 2600 + text.length * 70));
    A.sfx("chat");
  }

  // ---------------------------------------------------------------- the moves, as written
  function moves(st) {
    const G = st.game, box = $("moves");
    box.innerHTML = "";
    box.hidden = !G || !G.moves.length;
    if (!G) return;
    const first = G.move_no - G.moves.length;                          // the list keeps only the last moves
    G.moves.forEach((m, i) => {
      const n = first + i;
      if (n % 2 === 0) box.append(el("b", "mn", `${n / 2 + 1}.`));
      const s = el("span", "mv", m);
      if (i === G.moves.length - 1) s.classList.add("now");
      box.append(s);
    });
    box.scrollLeft = box.scrollWidth;
  }

  // ---------------------------------------------------------------- draw offers and resigning
  let resignAsk = 0;
  function controls(st) {
    const G = st.game, on = !!(G && G.phase === "play" && st.you != null);
    const vsAi = on && (st.seats[1 - st.you] || {}).ai;
    $("resign").hidden = !on;
    $("draw").hidden = !on || vsAi || G.offer != null;
    const bar = $("offer-bar");
    bar.hidden = !(G && G.phase === "play" && G.offer != null);
    if (!bar.hidden) {
      const theirs = st.you != null && G.offer !== st.you;
      $("offer-text").textContent = theirs ? `${st.seats[G.offer].name} يعرض عليك تعادل` :
        st.you == null ? `${(st.seats[G.offer] || {}).name || "لاعب"} عرض تعادل` : "عرضت تعادل • بانتظار رده";
      $("offer-yes").hidden = $("offer-no").hidden = !theirs;
    }
    if (Date.now() - resignAsk > 3000) $("resign").textContent = "🏳️ استسلام";
  }
  $("resign").onclick = () => {
    if (Date.now() - resignAsk > 3000) { resignAsk = Date.now(); $("resign").textContent = "متأكد؟ اضغط مره ثانيه"; A.haptic(); return; }
    resignAsk = 0; A.haptic("heavy"); A.send({ t: "resign" });
  };
  $("draw").onclick = () => { A.haptic(); A.send({ t: "draw" }); A.toast("عرضت تعادل", 1200); };
  $("offer-yes").onclick = () => { A.haptic("medium"); A.send({ t: "draw_yes" }); };
  $("offer-no").onclick = () => { A.haptic(); A.send({ t: "draw_no" }); };

  // ---------------------------------------------------------------- how it ended
  const WHY = {
    mate: "كش مات", time: "خلص وقته", resign: "استسلم", stalemate: "ما عنده حركه ( تعادل )",
    repetition: "تكرر نفس الوضع 3 مرات", fifty: "50 حركه بدون اكل ولا جندي", material: "القطع الباقيه ما تكفي للكش مات",
    agreed: "تعادل باتفاق", time_draw: "خلص الوقت والقطع ما تكفي للكش مات",
  };
  function overLine(st) {
    const G = st.game, why = WHY[G.reason] || "";
    if (G.winner == null) return why;
    const loser = 1 - G.winner, who = loser === st.you ? "انت" : ((st.seats[loser] || {}).name || "لاعب");
    if (G.reason === "mate") return `كش مات • ${G.moves.length ? G.moves[G.moves.length - 1] : ""}`;
    return `${who} ${G.reason === "resign" ? (loser === st.you ? "استسلمت" : "استسلم") : (loser === st.you ? "خلص وقتك" : "خلص وقته")}`;
  }

  function render(st) {
    const G = st.game;
    if (pending && (!G || G.move_no !== pending.n)) pending = null;     // the move came back from the table
    got = Date.now();
    $("contract").textContent = !G ? "بانتظار اللاعبين" : G.phase === "over" ? "انتهت" :
      G.turn === st.you ? "دورك" : `دور ${(st.seats[G.turn] || {}).name || "لاعب"}`;
    $("contract").classList.toggle("mine", !!(G && G.phase === "play" && G.turn === st.you));
    events(st);
    players(st);
    board(st);
    moves(st);
    controls(st);
    fit();
    if (G && G.phase === "play" && G.turn === st.you) {
      const key = `${G.move_no}`;
      if (key !== lastBuzz) { lastBuzz = key; A.haptic("light"); }
    }
  }

  // the table said no (not a move the rules allow): the piece goes back
  function error() { if (pending) { pending = null; A.busy = false; sel = null; rerender(); } }

  // the board as big as the screen allows: the arena gets what the page leaves, minus the two player lines
  function fit() {
    const ar = $("arena"), fr = $("frame"), b = $("board");
    if (!ar || !ar.clientHeight) return;
    const cs = getComputedStyle(fr), gap = parseFloat(getComputedStyle(ar).rowGap) || 0;
    const padV = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom), padH = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    const plaque = fr.querySelector(".plaque"), pl = plaque ? plaque.offsetHeight + 3 : 0;
    const h = ar.clientHeight - $("p-them").offsetHeight - $("p-me").offsetHeight - 2 * gap - padV - pl;
    let s = Math.floor(Math.max(150, Math.min(ar.clientWidth - padH, h, 520)));
    b.style.width = b.style.height = `${s}px`;
    // whatever still doesn't fit (bigger fonts, a taller player line on this phone) comes off the board too
    const app = $("app"), over = app.scrollHeight - app.clientHeight;
    if (over > 0) { s = Math.floor(Math.max(150, s - over)); b.style.width = b.style.height = `${s}px`; }
  }
  if (window.ResizeObserver) { const ro = new ResizeObserver(() => fit()); for (const id of ["arena", "p-them", "p-me", "tools"]) ro.observe($(id)); }
  window.addEventListener("resize", fit);
  fit();

  A.start({ render, phrases, overLine, error });
})();
