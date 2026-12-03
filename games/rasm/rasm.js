// «ارسم» table: a sheet of paper. The drawer draws with his finger (colours, three widths, a sponge, wipe it all,
// one new word a turn); every bit of the line goes to his team as he draws ({"t": "draw"} → {"t": "ink"}). His team
// types guesses under it. The other team plays its own word at the same time on its own paper. After each round both
// pictures and both words show side by side.
(function () {
  "use strict";
  const A = window.Aura;
  const { $, el } = A;
  const phrases = ["السلام عليكم", "هلا والله", "يلا يلا", "بسرعه!", "كفو", "ما تصير!", "قريب قريب", "بعيد",
                   "شو هذا 😂", "ارسم زين!", "فنان 🎨", "هاردلك", "مبروك", "نعيدها؟", "ركز", "سهله", "صعبه ذي",
                   "ههههه", "صح عليك", "لا تغش 😏"];
  // seven colours to pick; the eighth (7) is the paper itself: the sponge draws with it
  const COLOURS = ["#1b1b1f", "#e11d48", "#f59e0b", "#16a34a", "#2563eb", "#7c3aed", "#8b5a2b", "#fffdf6"];
  const PALETTE = 7;
  const WIDTHS = [6, 14, 30];                    // in the 1000 × 1000 sheet
  const nameOf = (st, seat) => (seat === st.you ? "انت" : ((st.seats[seat] || {}).name || "لاعب"));
  const myT = () => (A.st && A.st.you != null ? A.st.you % 2 : -1);

  // ---------------------------------------------------------------- the sheet: 1000 × 1000, any screen size
  const paper = $("paper"), ctx = paper.getContext("2d");
  let strokes = [];                              // what is on my team's sheet now
  let colour = 0, width = 1, erasing = false;
  function fit() {
    const t = $("table"), size = Math.max(200, Math.min(t.clientWidth - 6, t.clientHeight - 6, 520));
    $("board").style.setProperty("--size", `${size}px`);
    const px = Math.round(size * (window.devicePixelRatio || 1));
    if (paper.width !== px) { paper.width = paper.height = px; redraw(); }
  }
  window.addEventListener("resize", fit);
  function line(c, s, scale) {
    const p = s.p;
    c.strokeStyle = c.fillStyle = COLOURS[s.c] || COLOURS[0];
    c.lineWidth = WIDTHS[s.w] * scale; c.lineCap = "round"; c.lineJoin = "round";
    if (p.length === 2) { c.beginPath(); c.arc(p[0] * scale, p[1] * scale, c.lineWidth / 2, 0, Math.PI * 2); c.fill(); return; }
    c.beginPath(); c.moveTo(p[0] * scale, p[1] * scale);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i] * scale, p[i + 1] * scale);
    c.stroke();
  }
  function paint(c, list, size) { const k = size / 1000; c.clearRect(0, 0, size, size); for (const s of list) line(c, s, k); }
  function redraw() { paint(ctx, strokes, paper.width); }
  function add(s) { strokes.push(s); line(ctx, s, paper.width / 1000); }

  // ---------------------------------------------------------------- drawing with a finger
  let drawing = null, sentUpTo = 0, flushTimer = null;
  const at = (ev) => {
    const r = paper.getBoundingClientRect();
    return [Math.max(0, Math.min(1000, Math.round((ev.clientX - r.left) / r.width * 1000))),
            Math.max(0, Math.min(1000, Math.round((ev.clientY - r.top) / r.height * 1000)))];
  };
  const canDraw = () => !!(A.st && A.st.game && A.st.game.can_draw);
  function flush(done) {
    if (!drawing) return;
    const p = drawing.p;
    // each piece starts at the last point already sent, so the pieces join into one line on the other phones
    const from = Math.max(0, sentUpTo - 2);
    if (p.length - from >= 4 || (done && p.length > sentUpTo) || (done && p.length === 2)) {
      const piece = p.slice(from, from + 400);
      A.send({ t: "draw", s: { c: drawing.c, w: drawing.w, p: piece } });
      sentUpTo = from + piece.length;
      if (sentUpTo < p.length) return flush(done);            // a very long line: the next piece now
    }
  }
  paper.addEventListener("pointerdown", (ev) => {
    if (!canDraw()) return;
    ev.preventDefault();
    try { paper.setPointerCapture(ev.pointerId); } catch (e) { /* old browser */ }
    const [x, y] = at(ev);
    drawing = { c: erasing ? 7 : colour, w: erasing ? 2 : width, p: [x, y] };
    sentUpTo = 0;
    line(ctx, drawing, paper.width / 1000);
    clearInterval(flushTimer); flushTimer = setInterval(() => flush(false), 60);
  });
  paper.addEventListener("pointermove", (ev) => {
    if (!drawing) return;
    const [x, y] = at(ev), p = drawing.p, lx = p[p.length - 2], ly = p[p.length - 1];
    if (Math.abs(x - lx) + Math.abs(y - ly) < 4) return;
    p.push(x, y);
    const k = paper.width / 1000;
    ctx.strokeStyle = COLOURS[drawing.c]; ctx.lineWidth = WIDTHS[drawing.w] * k; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(lx * k, ly * k); ctx.lineTo(x * k, y * k); ctx.stroke();
  });
  const up = () => {
    if (!drawing) return;
    clearInterval(flushTimer);
    flush(true);
    strokes.push(drawing);
    drawing = null;
  };
  paper.addEventListener("pointerup", up);
  paper.addEventListener("pointercancel", up);

  // ---------------------------------------------------------------- the tools
  const sw = [];
  for (let i = 0; i < PALETTE; i++) {
    const b = el("button", null); b.style.background = COLOURS[i]; b.setAttribute("aria-label", `لون ${i + 1}`);
    b.onclick = () => { colour = i; erasing = false; A.haptic(); tools(); };
    $("colours").append(b); sw.push(b);
  }
  for (const w of [0, 1, 2]) $(`w${w}`).onclick = () => { width = w; erasing = false; A.haptic(); tools(); };
  $("erase").onclick = () => { erasing = !erasing; A.haptic(); tools(); };
  $("wipe").onclick = () => {
    if (!canDraw()) return;
    A.haptic("medium"); strokes = []; redraw(); A.send({ t: "draw", s: { x: 1 } });
  };
  $("skip").onclick = () => { A.haptic("medium"); A.send({ t: "skip" }); };
  function tools() {
    const G = A.st && A.st.game;
    $("tools").hidden = !(G && G.can_draw);
    sw.forEach((b, i) => b.classList.toggle("on", !erasing && i === colour));
    for (const w of [0, 1, 2]) $(`w${w}`).classList.toggle("on", !erasing && w === width);
    $("erase").classList.toggle("on", erasing);
    $("skip").hidden = !(G && G.can_skip);
    $("board").classList.toggle("mine", !!(G && G.can_draw));
  }

  // ---------------------------------------------------------------- the line from the drawer
  function message(m) {
    if (m.t === "ink") {
      if (m.s.x) { strokes = []; redraw(); } else add(m.s);
    } else if (m.t === "ink_all") {
      strokes = (m.strokes || []).slice(); redraw();
    }
    if (m.t === "ink_all" || m.s.x || strokes.length <= 1) A.rerender();   // the «يرسم… خمنوا» note comes / goes
  }

  // ---------------------------------------------------------------- the players
  const chips = {};
  A.seatAnchor = (seat) => chips[seat] && chips[seat].querySelector(".avatar");
  function players(st) {
    const G = st.game, box = $("players"); box.innerHTML = "";
    const n = G ? G.players : st.seats.length;
    for (let seat = 0; seat < n; seat++) {
      const p = st.seats[seat], chip = el("div", `pl t${seat % 2}`); chips[seat] = chip;
      if (!p) {
        if (!G) {
          const b = el("button", `sit t${seat % 2}`, st.you == null ? `اجلس\n${seat + 1}` : `كرسي ${seat + 1}`);
          b.onclick = () => { A.haptic(); A.send({ t: "sit", seat }); };
          chip.append(b); box.append(chip);
        }
        continue;
      }
      if (seat === st.you) chip.classList.add("us");
      if (p.bot) chip.classList.add("away");
      chip.append(A.avatar(p), el("div", "name", seat === st.you ? "انت" : p.name));
      if (G && G.phase === "draw") {
        const T = G.teams[seat % 2];
        if (T.drawer === seat) chip.append(el("span", "tag", "✏️"));
        if (T.got === seat) chip.classList.add("got");
      }
      box.append(chip);
    }
  }

  // ---------------------------------------------------------------- the clock
  (function tickClock() {
    const st = A.st, c = $("clock"), G = st && st.game;
    if (G && (G.phase === "draw" || G.phase === "pick")) {
      const left = Math.max(0, Math.ceil(st.deadline - (Date.now() + A.offset) / 1000));
      c.textContent = String(left);
      const low = G.phase === "draw" && left <= 10;
      c.classList.toggle("low", low);
      const mine = myT() >= 0 && G.teams[myT()].got == null;
      if (low && mine && left > 0 && tickClock.last !== undefined && left !== tickClock.last) A.sfx(left <= 3 ? "tock" : "tick");
      tickClock.last = left;
    } else { c.textContent = ""; tickClock.last = undefined; }
    setTimeout(tickClock, 200);
  })();

  // ---------------------------------------------------------------- what just happened
  let seenId = null;
  function events(st) {
    const G = st.game;
    if (!G) { seenId = null; return; }
    if (seenId === null || !A.ready || G.seq < seenId) { seenId = G.seq; return; }
    for (const e of G.events) if (e.id > seenId) told(st, e);
    seenId = G.seq;
  }
  function told(st, e) {
    const mine = e.team === myT();
    if (e.k === "picked" && mine) {
      A.say(e.seat === st.you ? "انت ترسم اول ✏️" : `${nameOf(st, e.seat)} يرسم اول ✏️`);
    } else if (e.k === "round") {
      A.sfx("deal");
      if (myT() >= 0 && e.drawers[myT()] === st.you) { A.say(`الجوله ${e.round} • دورك ترسم ✏️`); A.haptic("heavy"); A.sfx("turn"); }
      else A.say(`الجوله ${e.round}`);
    } else if (e.k === "got") {
      if (mine) { A.say(e.seat === st.you ? "جبتها! ✓ +1" : `${nameOf(st, e.seat)} جابها! ✓ +1`); A.sfx("made"); A.haptic("heavy"); }
      else if (myT() >= 0) { A.say("الفريق الثاني جابها 😬 اسرعوا"); A.sfx("pass"); }
      else A.say(`${A.teamName(e.team)} جاب كلمته ✓`);
    } else if (e.k === "guess" && mine && e.seat !== st.you) {
      A.sfx("chat");
    } else if (e.k === "skip" && mine) {
      strokes = []; redraw();
      if (st.game.teams[myT()].drawer !== st.you) A.say("تغيرت الكلمه 🔄");
    } else if (e.k === "round_end") {
      if (myT() >= 0 && e.got[myT()] == null) A.sfx("failed");
    }
  }

  // ---------------------------------------------------------------- the sheet's words and notes
  function banner(st) {
    const G = st.game, b = $("banner"); b.innerHTML = "";
    if (!G || G.phase !== "draw" || myT() < 0) return;
    const T = G.teams[myT()];
    if (T.word) { b.append("ارسم: ", el("span", "word", T.word)); return; }
    if (T.got != null) { b.append(T.got === st.you ? "جبتها ✓" : `${nameOf(st, T.got)} جابها ✓`); return; }
    if (T.lens) b.append(el("span", "slots", T.lens.map((n) => "_".repeat(n).split("").join(" ")).join("   ")),
      ` ( ${T.lens.reduce((a, x) => a + x, 0)} )`);
  }
  function note(st) {
    const G = st.game;
    if (!G) return [st.you == null ? "اختار كرسي واجلس" : "بانتظار اللاعبين…\n4 او 6 ويضغطون «ابدأ»", false];
    if (G.phase === "over" || G.phase === "pick" || G.phase === "between") return ["", false];
    if (myT() < 0) return ["الفريقين يرسمون… 🎨", false];
    const T = G.teams[myT()], other = G.teams[1 - myT()];
    if (G.can_draw && !strokes.length) return ["ارسم هنا بإصبعك ✏️", true];
    if (T.got != null) return [other.got != null ? "" : "تنتظرون الفريق الثاني ⏳", false];
    if (!strokes.length) return [`${nameOf(st, T.drawer)} بيرسم… خمنوا 👀`, false];
    return ["", false];
  }

  // ---------------------------------------------------------------- who draws first
  function pick(st) {
    const G = st.game, box = $("pick");
    box.hidden = !(G && G.phase === "pick");
    if (box.hidden) return;
    const list = $("pick-list"); list.innerHTML = "";
    if (myT() < 0) { $("pick-title").textContent = "الفريقين يختارون رسامهم…"; $("pick-count").textContent = ""; return; }
    const T = G.teams[myT()];
    $("pick-title").textContent = T.picked ? `${nameOf(st, T.drawer)} يرسم اول ✏️` : "مين يرسم اول؟ صوّت";
    if (!T.picked) {
      for (const seat of G.members[myT()]) {
        const p = st.seats[seat] || {}, b = el("button", G.my_vote === seat ? "mine" : "");
        b.append(A.avatar(p), el("span", null, seat === st.you ? "انا" : p.name || "لاعب"));
        b.onclick = () => { A.haptic(); A.send({ t: "pick", seat }); };
        list.append(b);
      }
    }
    $("pick-count").textContent = T.picked ? "ينتظرون الفريق الثاني…" : `صوّتوا ${T.votes}/${G.members[myT()].length}`;
  }

  // ---------------------------------------------------------------- both pictures after the round
  let shownRound = "";
  function reveal(st) {
    const G = st.game, box = $("reveal"), L = G && G.last_round;
    box.hidden = !(G && G.phase === "between" && L);
    if (box.hidden) return;
    const key = `${L.round}`;
    for (const t of [0, 1]) {
      const h = $(`rv-h${t}`); h.innerHTML = "";
      h.append(el("span", null, A.teamName(t)), el("b", null, L.words[t]),
        el("span", L.got[t] != null ? "ok" : "no", L.got[t] != null ? `✓ ${nameOf(st, L.got[t])}` : "✗ ما جابوها"));
      const c = $(`rv${t}`), size = Math.round((c.clientWidth || 150) * (window.devicePixelRatio || 1));
      if (key !== shownRound || c.width !== size) { c.width = c.height = size; paint(c.getContext("2d"), L.ink[t], size); }
    }
    shownRound = key;
  }

  // ---------------------------------------------------------------- your guess
  $("entry").onsubmit = (ev) => {
    ev.preventDefault();
    const G = A.st && A.st.game, inp = $("guess"), text = inp.value.trim();
    if (!G || !G.can_guess || !text) return;
    A.haptic(); A.send({ t: "guess", text }); inp.value = "";
  };
  function guesses(st) {
    const G = st.game, box = $("guesses"); box.innerHTML = "";
    if (!G || G.phase !== "draw" || myT() < 0) return;
    for (const [seat, w] of G.teams[myT()].guesses.slice(-8)) box.append(el("span", seat === st.you ? "mine" : "", w));
  }
  let roundKey = "";
  function entry(st) {
    const G = st.game, inp = $("guess");
    const can = !!(G && G.can_guess);
    $("entry").hidden = !can;
    if (!can && document.activeElement === inp) inp.blur();
    // a new round (or a new word) is a clean sheet
    const key = G ? `${G.round_no}.${G.phase === "draw"}.${myT() >= 0 ? G.teams[myT()].skipped : ""}` : "";
    if (key !== roundKey) { roundKey = key; if (G && G.phase === "draw") { strokes = []; redraw(); inp.value = ""; } }
  }

  function render(st) {
    const G = st.game;
    $("contract").textContent = G ? (G.phase === "pick" ? "اختيار الرسام" : `الجوله ${G.round_no}`) : "بانتظار اللاعبين";
    entry(st);
    events(st);
    players(st);
    fit();
    tools();
    banner(st);
    pick(st);
    reveal(st);
    guesses(st);
    const n = $("center-note"), [text, mine] = note(st);
    n.textContent = text;
    n.classList.toggle("mine", mine);
  }

  A.start({ render, phrases, message });
})();
