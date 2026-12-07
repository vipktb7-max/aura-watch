// «هاند» table: the other player on top (his cards face down), the stock and the pile in the middle, your hand
// below in the order you keep it («رتب» sorts by suit or by rank). Tap the stock or the pile to draw, tap a card
// and «ارمها» (or «دق»). Nothing on screen tells you which of your cards make melds: you see that yourself, like
// at a real table. When a hand ends both hands are laid down in their melds.
(function () {
  "use strict";
  const A = window.Aura, C = A.cards;
  const { $, el } = A;
  const cardEl = C.cardEl;
  const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const SUITS = "SHDC";
  const rk = (c) => RANKS.indexOf(c.slice(0, -1)) + 1;
  const su = (c) => c.slice(-1);
  const pts = (c) => Math.min(rk(c), 10);
  const BY = {
    suit: (a, b) => SUITS.indexOf(su(a)) - SUITS.indexOf(su(b)) || rk(a) - rk(b),
    rank: (a, b) => rk(a) - rk(b) || SUITS.indexOf(su(a)) - SUITS.indexOf(su(b)),
  };
  const phrases = ["السلام عليكم", "هلا والله", "يلا يلا", "العب بسرعه", "كفو", "شغل نظيف", "وش ذا اللعب",
                   "حظ اوفر", "هاردلك", "مبروك", "نعيدها؟", "صبر صبر", "ههههه", "لا تزعل", "ما قصدت والله",
                   "الله يعين", "لعبه حلوه", "تبطي!", "دق دق!", "ذبحتني"];
  const nameOf = (st, seat) => (seat === st.you ? "انت" : ((st.seats[seat] || {}).name || "لاعب"));
  const back = (w) => { const b = el("div", "gback"); if (w) b.style.setProperty("--w", `${w}px`); return b; };

  // ---------------------------------------------------------------- deadwood (only to refuse a knock that can't be)
  function melds(cards) {
    const out = [], byR = {}, byS = {};
    for (const c of cards) { (byR[rk(c)] = byR[rk(c)] || []).push(c); (byS[su(c)] = byS[su(c)] || {})[rk(c)] = c; }
    for (const k in byR) {
      const s = byR[k];
      if (s.length >= 3) { out.push(s.slice()); if (s.length === 4) for (const x of s) out.push(s.filter((y) => y !== x)); }
    }
    for (const k in byS) {
      const m = byS[k];
      for (let start = 1; start <= 11; start++) {
        const run = [];
        for (let r = start; m[r]; r++) { run.push(m[r]); if (run.length >= 3) out.push(run.slice()); }
      }
    }
    return out;
  }
  function deadwood(cards, memo) {
    memo = memo || {};
    if (!cards.length) return 0;
    const key = cards.slice().sort().join(",");
    if (key in memo) return memo[key];
    const first = cards.slice().sort(BY.suit)[0], rest = cards.filter((c) => c !== first);
    let best = pts(first) + deadwood(rest, memo);
    for (const m of melds(cards)) if (m.includes(first)) best = Math.min(best, deadwood(cards.filter((c) => !m.includes(c)), memo));
    memo[key] = best;
    return best;
  }

  // ---------------------------------------------------------------- the seats: you below, the other on top
  const seatBox = (st, seat) => document.querySelector(`.seat[data-pos="${seat === (st.you == null ? 0 : st.you) ? "bottom" : "top"}"]`);
  A.seatAnchor = (seat) => { const b = A.st && seatBox(A.st, seat); return b && (b.querySelector(".avatar") || b); };
  function seats(st) {
    const G = st.game;
    for (const b of document.querySelectorAll(".seat")) { b.innerHTML = ""; b.className = "seat"; }
    for (let seat = 0; seat < 2; seat++) {
      const box = seatBox(st, seat), p = st.seats[seat];
      if (seat === st.you) box.classList.add("us");
      if (!p) {
        if (!G) {
          const b = el("button", "sit", st.you == null ? `اجلس هنا\nكرسي ${seat + 1}` : `كرسي ${seat + 1}`);
          b.onclick = () => { A.haptic(); A.send({ t: "sit", seat }); };
          box.append(b);
        }
        continue;
      }
      const av = A.avatar(p);
      if (G && G.turn === seat && G.phase !== "over" && G.phase !== "between") { box.classList.add("turn"); av.append(A.ring()); }
      const name = el("div", "name", seat === st.you ? "انت" : p.name);
      if (p.ai) name.append(el("b", "ai-tag", "AI"));
      box.append(av, name);
      if (!G) continue;
      if (G.dealer === seat) box.append(el("span", "tag", "الموزع"));
      if (seat !== st.you) {
        const backs = el("div", "backs");
        for (let i = 0; i < Math.min(G.counts[seat], 11); i++) backs.append(el("i"));
        box.append(backs);
      }
    }
  }

  // ---------------------------------------------------------------- the middle
  let shownTop = null;
  function center(st) {
    const G = st.game;
    $("center").hidden = !G || G.phase === "between" || G.phase === "over";
    if (!G) return;
    const deck = $("deck");
    if (!deck.querySelector(".gback")) for (let i = 0; i < 3; i++) deck.prepend(back(62));
    $("deck-n").textContent = `${G.deck} ورقه`;
    deck.classList.toggle("can", !!G.can_stock && !A.busy);
    $("pile").classList.toggle("can", !!(G.can_pile || G.can_take) && !A.busy);
    const key = `${G.hand_no}.${G.top}.${G.pile_n}`;
    if (key !== shownTop) {
      const pile = $("pile"), fresh = shownTop !== null && A.ready;
      shownTop = key; pile.innerHTML = "";
      if (G.pile_n > 1) { const u = back(62); u.className = "gback under"; u.style.transform = "rotate(-7deg)"; pile.append(u); }
      if (G.top) { const e = cardEl(G.top); if (fresh) e.classList.add("land"); pile.append(e); }
    }
  }
  function draw(kind) {
    const G = A.st && A.st.game;
    if (!G || A.busy) return;
    if (kind === "stock" && !G.can_stock) return;
    if (kind === "pile" && !G.can_pile && !G.can_take) return;
    A.busy = true; A.haptic("medium"); A.sfx("card");
    A.send({ t: kind === "pile" && G.can_take ? "take" : kind });
    setTimeout(() => { if (A.busy) { A.busy = false; A.rerender(); } }, 2500);
  }
  $("deck").onclick = () => draw("stock");
  $("pile").onclick = () => draw("pile");

  function fly(node, from, to) {
    if (!from || !to) return;
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    if (!a.width || !b.width) return;
    node.classList.add("flyer"); node.style.setProperty("--w", "56px");
    const w = 56, h = 78.4;
    node.style.transform = `translate(${a.left + a.width / 2 - w / 2}px, ${a.top + a.height / 2 - h / 2}px) scale(.6)`;
    document.body.append(node);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      node.style.transform = `translate(${b.left + b.width / 2 - w / 2}px, ${b.top + b.height / 2 - h / 2}px) scale(1)`;
    }));
    setTimeout(() => node.remove(), 420);
  }

  // ---------------------------------------------------------------- what just happened
  let seenId = null;
  function events(st) {
    const G = st.game;
    if (!G) { seenId = null; return; }
    if (seenId === null || !A.ready) { seenId = G.seq; return; }
    for (const e of G.events || []) {
      if (e.id <= seenId) continue;
      seenId = e.id;
      const who = nameOf(st, e.seat), mine = e.seat === st.you;
      if (e.k === "deal") { A.sfx("deal"); }
      else if (e.k === "pass") { A.say(`${who} ${A.v(e.seat, "مرر", "مررت")}`); A.sfx("pass"); }
      else if (e.k === "stock" && !mine) { fly(back(), $("deck"), A.seatAnchor(e.seat)); A.sfx("card"); }
      else if (e.k === "pile" && !mine) {
        fly(cardEl(e.card), $("pile"), A.seatAnchor(e.seat));
        A.say(`${who} ${A.v(e.seat, "اخذ المكشوفه", "اخذت المكشوفه")}`); A.sfx("card");
      } else if (e.k === "discard" && !mine) { fly(cardEl(e.card), A.seatAnchor(e.seat), $("pile")); A.sfx("card"); }
      else if (e.k === "knock") { A.say(`${who} ${A.v(e.seat, "دق", "دقيت")}! ✊`); A.haptic("heavy"); }
      else if (e.k === "void") { A.say("خلصت الكومه، الجوله ملغيه"); A.sfx("pass"); }
      else if (e.k === "result") A.sfx(e.winner === st.you ? "made" : "failed");
    }
  }

  // ---------------------------------------------------------------- your hand, in your order
  let mine = [], handNo = null, mode = "suit", sel = null, dealt = "", lastBuzz = "";
  function keepOrder(G) {
    if (handNo !== G.hand_no) { handNo = G.hand_no; mine = G.hand.slice().sort(BY[mode]); sel = null; return; }
    const have = new Set(G.hand);
    mine = mine.filter((c) => have.has(c));
    for (const c of G.hand) if (!mine.includes(c)) mine.push(c);           // a new card goes on the end
    if (sel && !have.has(sel)) sel = null;
  }
  function hand(st) {
    const G = st.game, box = $("hand"); box.innerHTML = "";
    if (!G || !G.hand || G.phase === "between" || G.phase === "over") return;
    keepOrder(G);
    const deal = `${st.room}.${G.hand_no}`;
    const fresh = dealt !== deal;
    if (fresh) dealt = deal;
    const n = mine.length, w = window.innerWidth <= 380 ? 48 : 56;
    const room = Math.max(200, box.clientWidth - 16);
    const step = n > 1 ? Math.min(w + 3, (room - w) / (n - 1)) : 0;
    mine.forEach((c, i) => {
      const e = cardEl(c);
      if (i) e.style.marginLeft = `${step - w}px`;
      if (fresh && A.ready) { e.classList.add("deal"); e.style.animationDelay = `${i * 45}ms`; }
      if (c === G.drawn) e.classList.add("drawn");
      if (c === sel) e.classList.add("sel");
      e.onclick = () => tap(c);
      box.append(e);
    });
    const key = `${G.seq}.${G.turn}.${G.phase}`;
    if (G.turn === st.you && ["first", "draw"].includes(G.phase) && key !== lastBuzz) { lastBuzz = key; A.haptic("light"); A.sfx("turn"); }
  }
  // tap a card: it rises (tap another selected card's neighbour to move it there: «رتب» by hand)
  function tap(c) {
    if (sel && sel !== c && !(A.st.game && A.st.game.can_discard)) {
      const from = mine.indexOf(sel), to = mine.indexOf(c);
      mine.splice(from, 1); mine.splice(to, 0, sel); sel = null;
    } else sel = sel === c ? null : c;
    A.haptic(); A.rerender();
  }
  $("sort").onclick = () => {
    mode = mode === "suit" ? "rank" : "suit";
    mine.sort(BY[mode]); A.haptic(); A.toast(mode === "suit" ? "مرتب حسب النقش" : "مرتب حسب الرقم", 1100); A.rerender();
  };
  function out(knock) {
    const G = A.st.game;
    if (!G || !G.can_discard || !sel || A.busy) return;
    if (sel === G.taken) { A.toast("ما تقدر ترمي الورقه اللي اخذتها من المكشوفه هالدور", 2200); return; }
    if (knock && deadwood(G.hand.filter((c) => c !== sel)) > 10) { A.toast("ما تقدر تدق، الورق اللي برا المجموعات فوق 10", 2200); return; }
    const node = [...$("hand").children].find((x) => x.dataset.card === sel);
    if (node && !knock) { node.classList.add("going"); fly(cardEl(sel), node, $("pile")); }
    A.busy = true; A.haptic(knock ? "heavy" : "medium"); A.sfx("card");
    A.send({ t: knock ? "knock" : "discard", card: sel });
    sel = null;
    setTimeout(() => { if (A.busy) { A.busy = false; A.rerender(); } }, 2500);
  }
  $("throw").onclick = () => out(false);
  $("knock").onclick = () => out(true);
  $("take").onclick = () => draw("pile");
  $("pass").onclick = () => { if (A.busy) return; A.busy = true; A.haptic(); A.send({ t: "pass" }); };
  $("next").onclick = () => { A.haptic("medium"); A.send({ t: "next" }); };

  // ---------------------------------------------------------------- a hand's result: both hands laid down
  const KIND = { gin: "جن! 🔥", knock: "دق ✊", undercut: "اندركت! 😮", void: "الجوله ملغيه" };
  function group(cards, cls, laid) {
    const g = el("div", `res-group${cls ? " " + cls : ""}`);
    for (const c of cards) { const e = cardEl(c); if (laid && laid.includes(c)) e.classList.add("laid"); g.append(e); }
    return g;
  }
  function result(st) {
    const G = st.game, L = G && G.last_round;
    const on = !!(G && G.phase === "between" && L);
    $("result").hidden = !on;
    if (!on) return;
    $("result-title").textContent = `الجوله ${L.hand} • ${KIND[L.kind] || ""}`;
    const body = $("result-body"); body.innerHTML = "";
    const order = st.you === 1 ? [1, 0] : [0, 1];
    for (const s of order) {
      const H = L.hands[s];
      if (!H) continue;
      const who = el("div", "res-who");
      who.append(el("b", null, nameOf(st, s)), el("span", null, L.seat === s ? "• دق" : ""), el("span", "dw", `برا المجموعات ${H.deadwood}`));
      const row = el("div", "res-row");
      for (const m of H.melds) row.append(group(m));
      if (H.laid && H.laid.length) row.append(group(H.laid, "", H.laid));
      if (H.dead.length) row.append(group(H.dead, "dead"));
      body.append(who, row);
    }
    const line = el("div", "res-line");
    if (L.kind === "void") line.textContent = "خلصت الكومه وما احد دق، ما احد ياخذ شي";
    else {
      line.textContent = `${nameOf(st, L.winner)} ${A.v(L.winner, "اخذ", "اخذت")} ${L.points} نقطه`;
      line.classList.toggle("good", L.winner === st.you);
    }
    body.append(line);
    $("next").hidden = !G.can_next;
    $("result-wait").textContent = G.can_next ? "" : "الجوله الجايه تبدأ بعد شوي";
  }

  // ---------------------------------------------------------------- the line in the middle
  function note(st) {
    const G = st.game;
    if (!G || G.phase === "over" || G.phase === "between") return ["", false];
    if (G.turn !== st.you) {
      return [G.phase === "first" ? `${nameOf(st, G.turn)} يقرر ياخذ المكشوفه ولا يمرر` : `دور ${nameOf(st, G.turn)}`, false];
    }
    if (G.phase === "first") return ["تاخذ الورقه المكشوفه؟", true];
    if (G.phase === "draw") return ["دورك • اسحب", true];
    return [sel ? "ارمها او دق" : "اختار ورقه ترميها", true];
  }

  function render(st) {
    const G = st.game;
    $("contract").textContent = G ? `الجوله ${G.hand_no}` : "بانتظار اللاعبين";
    events(st);
    seats(st);
    center(st);
    hand(st);
    result(st);
    const play = G && !["between", "over"].includes(G.phase);
    $("take").hidden = $("pass").hidden = !(play && G.can_take);
    $("throw").hidden = $("knock").hidden = !(play && G.can_discard && sel);
    $("sort").hidden = !(play && G.hand);
    const n = $("center-note"), [text, me] = note(st);
    n.textContent = !G ? (st.you == null ? "اختار كرسي • تقدر تلعب ضد AI لحالك" : "بانتظار لاعب ثاني، او اضغط «كمل بـ AI»") : text;
    n.classList.toggle("mine", me);
  }

  A.start({ render, phrases });
})();
