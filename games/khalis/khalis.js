// «خلّصها» table: Aura's own colour cards (drawn here in SVG, the Aura mark on every card and on the back), the pile
// to take from and the card on top ringed in the colour asked for, the turn's direction, your hand (playable cards
// raised), «لون» asks the colour, «اورا!» with two cards, «مسكتك!» on whoever forgot it, every move flies across
// the table and is said on screen a moment.
(function () {
  "use strict";
  const A = window.Aura;
  const { $, el } = A;
  const COL = { R: ["#f0473e", "#b3141b", "احمر"], Y: ["#ffd93b", "#d99a00", "اصفر"],
                G: ["#3cc35a", "#13843a", "اخضر"], B: ["#3b8cf0", "#1747b0", "ازرق"] };
  const ORDER = "RYGB";
  const colName = (k) => (k ? COL[k][2] : "اي لون");
  const POS = ["bottom", "right", "top", "left"];
  // greetings and reactions only
  const phrases = ["السلام عليكم", "هلا والله", "يلا يلا", "العب بسرعه", "كفو", "شغل نظيف", "وش ذا اللعب",
                   "حظ اوفر", "هاردلك", "مبروك", "نعيدها؟", "صبر صبر", "ههههه", "لا تزعل", "ما قصدت والله",
                   "الله يعين", "لعبه حلوه", "تبطي!", "خلصها!", "ذبحتني"];
  const nameOf = (st, seat) => (seat === st.you ? "انت" : ((st.seats[seat] || {}).name || "لاعب"));

  // ---------------------------------------------------------------- the cards
  const MARK = (a, b) => `<path d="M3.5 37 24 3.5l4.8 7.8L13.2 37Z" fill="${b}"/><path d="M24 3.5 44.5 37h-9.7L19.2 11.3Z" fill="${a}"/>` +
    `<path d="m39.5 2 .9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9Z" fill="${a}"/>`;
  const QUARTERS = (cx, cy, r) => {
    const p = [[0, -1, 1, 0], [1, 0, 0, 1], [0, 1, -1, 0], [-1, 0, 0, -1]];
    return ORDER.split("").map((k, i) => {
      const [x1, y1, x2, y2] = p[i];
      return `<path d="M${cx} ${cy}L${cx + x1 * r} ${cy + y1 * r}A${r} ${r} 0 0 1 ${cx + x2 * r} ${cy + y2 * r}Z" fill="${COL[k][0]}"/>`;
    }).join("");
  };
  // a value's sign: the number, «امنع» ⊘, «اعكس» ⇄, «+2»
  function sign(v, x, y, k, fill, edge) {
    const t = (s, size) => `<text x="${x}" y="${y + size * 0.36}" text-anchor="middle" font-size="${size}" font-weight="800" ` +
      `font-family="Outfit,system-ui,sans-serif" fill="${fill}" stroke="${edge}" stroke-width="${size * 0.06}" paint-order="stroke">${s}</text>`;
    if (/^\d$/.test(v)) return t(v, 44 * k);
    if (v === "d") return t("+2", 34 * k);
    if (v === "W4") return t("+4", 34 * k);
    const g = (inner) => `<g transform="translate(${x} ${y}) scale(${k})" fill="none" stroke="${fill}" stroke-width="5" stroke-linecap="round">${inner}</g>`;
    if (v === "s") return g(`<circle r="14" stroke="${edge}" stroke-width="9"/><circle r="14"/><path d="M-10 10 10-10" stroke="${edge}" stroke-width="9"/><path d="M-10 10 10-10"/>`);
    if (v === "r") {
      const arrows = `<path d="M-13 -3a13 13 0 0 1 22-7"/><path d="m5 -15 5 5-6 3"/><path d="M13 3a13 13 0 0 1-22 7"/><path d="m-5 15-5-5 6-3"/>`;
      return g(`<g stroke="${edge}" stroke-width="9">${arrows}</g>${arrows}`);
    }
    return "";
  }
  const cache = {};
  function face(c) {
    if (cache[c]) return cache[c];
    let s;
    if (c === "back") {
      s = `<defs><linearGradient id="kbk" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#3b1d8f"/><stop offset="1" stop-color="#140b33"/></linearGradient>` +
        `<pattern id="kbp" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 6h12" stroke="#e9b949" stroke-opacity=".12" stroke-width="1"/></pattern></defs>` +
        `<rect width="100" height="140" fill="url(#kbk)"/><rect width="100" height="140" fill="url(#kbp)"/>` +
        `<rect x="6" y="6" width="88" height="128" rx="7" fill="none" stroke="#e9b949" stroke-opacity=".7" stroke-width="1.6"/>` +
        `<g transform="translate(26 40) scale(1)">${MARK("#e9ddff", "#8b5cf6")}</g>` +
        `<text x="50" y="104" text-anchor="middle" font-size="19" font-weight="700" letter-spacing="2" font-family="Outfit,system-ui,sans-serif" fill="#e9b949">Aura</text>`;
    } else if (c[0] === "W") {
      const v = c === "W4" ? "W4" : "";
      s = `<rect width="100" height="140" fill="#141729"/>` +
        `<rect x="6" y="6" width="88" height="128" rx="7" fill="none" stroke="#e9b949" stroke-opacity=".6" stroke-width="1.4"/>` +
        QUARTERS(50, 70, 27) + `<circle cx="50" cy="70" r="27" fill="none" stroke="#fff" stroke-width="2"/>` +
        `<g transform="translate(36.5 59) scale(.56)">${MARK("#fff", "#e9ddff")}</g>` +
        (v ? sign(v, 18, 22, 0.5, "#fff", "#141729") + `<g transform="rotate(180 50 70)">${sign(v, 18, 22, 0.5, "#fff", "#141729")}</g>`
          : `<g>${QUARTERS(18, 21, 8)}</g><g transform="rotate(180 50 70)">${QUARTERS(18, 21, 8)}</g>`) +
        `<text x="50" y="121" text-anchor="middle" font-size="12" font-weight="700" font-family="'Reem Kufi',system-ui,sans-serif" fill="#e9b949">${v ? "لون +4" : "لون"}</text>`;
    } else {
      const [lite, deep] = COL[c[0]], v = c.slice(1);
      s = `<defs><linearGradient id="kg${c[0]}" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="${lite}"/><stop offset="1" stop-color="${deep}"/></linearGradient></defs>` +
        `<rect width="100" height="140" fill="url(#kg${c[0]})"/>` +
        `<rect x="6" y="6" width="88" height="128" rx="7" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.4"/>` +
        `<rect x="25" y="45" width="50" height="50" rx="11" transform="rotate(45 50 70)" fill="#fff" fill-opacity=".2" stroke="#fff" stroke-opacity=".5" stroke-width="1.2"/>` +
        sign(v, 50, 68, 1, "#fff", deep) +
        sign(v, 17, 21, 0.42, "#fff", deep) + `<g transform="rotate(180 50 70)">${sign(v, 17, 21, 0.42, "#fff", deep)}</g>` +
        `<g transform="translate(43.3 107) scale(.28)">${MARK("#fff", "#ffffffb0")}</g>` +
        `<text x="50" y="127" text-anchor="middle" font-size="7.5" font-weight="700" letter-spacing="1" font-family="Outfit,system-ui,sans-serif" fill="#fff" fill-opacity=".9">Aura</text>`;
    }
    cache[c] = `<svg viewBox="0 0 100 140" aria-hidden="true">${s}</svg>`;
    return cache[c];
  }
  function cardEl(c) { const e = el("div", "kcard"); e.dataset.card = c; e.innerHTML = face(c); return e; }

  // ---------------------------------------------------------------- the seats
  function posOf(seat) {
    const G = A.st && A.st.game, me = A.you();
    if (G && G.players === 2) return seat === me ? "bottom" : "top";
    if (G && G.players === 3) return ["bottom", "right", "left"][(seat - me + 3) % 3];
    return POS[(seat - me + 4) % 4];
  }
  const seatBox = (seat) => document.querySelector(`.seat[data-pos="${posOf(seat)}"]`);
  A.seatAnchor = (seat) => { const b = seatBox(seat); return b && (b.querySelector(".avatar") || b); };

  function seats(st) {
    const G = st.game;
    for (const b of document.querySelectorAll(".seat")) { b.innerHTML = ""; b.className = "seat"; }
    for (let seat = 0; seat < 4; seat++) {
      if (G && seat >= G.players) continue;
      const box = seatBox(seat), p = st.seats[seat];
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
      if (G && G.turn === seat && G.phase !== "over") { box.classList.add("turn"); av.append(A.ring()); }
      const name = el("div", "name", seat === st.you ? "انت" : p.name);
      if (p.ai) name.append(el("b", "ai-tag", "AI"));
      box.append(av, name);
      if (!G) continue;
      const n = G.counts[seat];
      box.append(el("span", `count${n === 1 ? " one" : ""}`, `${n} ${n === 1 ? "ورقه" : "اوراق"}`));
      box.append(el("span", "tag pts", `${G.scores[seat]} نقطه`));
      if (G.called === seat || (n === 1 && G.open_call !== seat)) box.append(el("span", "tag aura", "اورا!"));
      if (seat !== st.you) {
        const backs = el("div", "backs");
        for (let i = 0; i < Math.min(n, 8); i++) backs.append(el("i"));
        box.append(backs);
      }
    }
  }

  // ---------------------------------------------------------------- the middle
  let pileStack = [], pileKey = "", pileHand = null;
  function center(st) {
    const G = st.game;
    $("center").hidden = !G;
    if (!G) return;
    const deck = $("deck");
    if (!deck.querySelector(".kcard")) for (let i = 0; i < 3; i++) deck.prepend(cardEl("back"));
    $("deck-n").textContent = `${G.deck} ورقه`;
    deck.classList.toggle("can", !!G.can_draw && !A.busy);
    if (pileStack[pileStack.length - 1] !== G.top || pileHand !== G.hand_no) { pileStack = [G.top]; pileHand = G.hand_no; }
    const key = pileStack.join(",");
    if (key !== pileKey) {
      pileKey = key;
      const pile = $("pile"); pile.innerHTML = "";
      pileStack.slice(-3).forEach((c, i, all) => {
        const e = cardEl(c);
        const r = ((c.charCodeAt(0) * 7 + c.length * 13 + i * 29) % 25) - 12;
        e.style.setProperty("--r", `${r}deg`); e.style.transform = `rotate(${r}deg)`;
        if (i === all.length - 1 && A.ready) e.classList.add("land");
        pile.append(e);
      });
    }
    $("pile").style.setProperty("--c", G.colour ? COL[G.colour][0] : "#ffffff");
    $("dir").className = G.dir === 1 ? "" : "cw";
  }
  $("deck").onclick = () => {
    const G = A.st && A.st.game;
    if (!G || !G.can_draw || A.busy) return;
    A.busy = true; A.haptic("medium");
    A.send({ t: "draw" });
    setTimeout(() => { if (A.busy) { A.busy = false; A.rerender(); } }, 2500);
  };

  // a card flying across the table (from a seat to the pile, from the pile to a seat)
  function fly(c, from, to) {
    if (!from || !to) return;
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const f = cardEl(c); f.classList.add("flyer"); f.style.setProperty("--w", "56px");
    const w = 56, h = 78.4;
    f.style.transform = `translate(${a.left + a.width / 2 - w / 2}px, ${a.top + a.height / 2 - h / 2}px) scale(.6)`;
    document.body.append(f);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      f.style.transform = `translate(${b.left + b.width / 2 - w / 2}px, ${b.top + b.height / 2 - h / 2}px) scale(1)`;
    }));
    setTimeout(() => f.remove(), 420);
  }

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
    const who = nameOf(st, e.seat);
    if (e.k === "play") {
      if (e.seat !== st.you) fly(e.card, A.seatAnchor(e.seat), $("pile"));
      if (pileStack[pileStack.length - 1] !== e.card) pileStack.push(e.card);
      A.sfx("card");
      if (e.card[0] === "W") A.say(`${who} ${A.v(e.seat, "اختار", "اخترت")} ${COL[e.colour][2]}`);
      if (e.pending) A.say(e.victim === st.you ? "تاخذ 4 ولا تتحدى؟" : `${nameOf(st, e.victim)} ياخذ 4 ولا يتحدى؟`);
      if (e.victim != null) { A.say(`${nameOf(st, e.victim)} ${A.v(e.victim, "سحب", "سحبت")} ${e.took} 😬`); A.sfx("failed"); }
      else if (e.skipped != null) A.say(`${nameOf(st, e.skipped)} ${A.v(e.skipped, "انمنع", "انمنعت")} ⊘`);
      else if (e.card.slice(1) === "r") A.say("انعكس الدور ⇄");
    } else if (e.k === "last") {
      if (e.seat !== st.you) fly(e.card, A.seatAnchor(e.seat), $("pile"));
      A.sfx("card"); A.say(`${nameOf(st, e.victim)} ${A.v(e.victim, "سحب", "سحبت")} ${e.took} 😬`);
    } else if (e.k === "deal") {
      pileStack = [e.card]; pileHand = e.hand; A.sfx("deal");
      if (e.hand > 1) A.say(`الجوله ${e.hand} • ${e.dealer === st.you ? "انت توزع" : `يوزع ${nameOf(st, e.dealer)}`}`);
    } else if (e.k === "pick") {
      A.say(`${who} ${A.v(e.seat, "اختار", "اخترت")} ${COL[e.colour][2]}`);
    } else if (e.k === "first") {
      A.say(e.victim != null ? `اول ورقه +2: ${nameOf(st, e.victim)} ${A.v(e.victim, "سحب", "سحبت")} ${e.took}` : e.skipped != null
        ? `اول ورقه امنع: ${nameOf(st, e.skipped)} ${A.v(e.skipped, "انمنع", "انمنعت")}` : "اول ورقه اعكس: الموزع يبدأ");
    } else if (e.k === "accept") {
      A.say(`${who} ${A.v(e.seat, "اخذ", "اخذت")} ${e.took} 😬`); A.sfx("failed");
    } else if (e.k === "challenge") {
      A.say(e.won ? `${who} ${A.v(e.seat, "تحدى وفاز", "تحديت وفزت")} 💪 ${nameOf(st, e.by)} ${A.v(e.by, "اخذ", "اخذت")} ${e.took}`
        : `${who} ${A.v(e.seat, "تحدى وخسر، اخذ", "تحديت وخسرت، اخذت")} ${e.took} 😬`);
      A.sfx(e.won ? "made" : "failed"); A.haptic("heavy");
    } else if (e.k === "draw") {
      if (e.n) { fly("back", $("deck"), A.seatAnchor(e.seat)); A.sfx("deal"); }
    } else if (e.k === "keep") {
      A.sfx("pass");
    } else if (e.k === "call") {
      A.say(`${who}: اورا! 🔥`); A.sfx("bid"); A.haptic("medium");
    } else if (e.k === "catch") {
      A.say(`${e.victim === st.you ? `${who} مسكك` : `${who} ${A.v(e.seat, "مسك", "مسكت")} ${nameOf(st, e.victim)}`} ✋ +${e.took}`); A.sfx("failed"); A.haptic("heavy");
    } else if (e.k === "out" && st.game.phase === "between") {
      A.say(`${who} ${A.v(e.seat, "خلص", "خلصت")} الجوله +${e.points} 🎉`); A.sfx("made");
    } else if (e.k === "out") {
      A.say(e.seat === st.you ? "فزت! 🎉" : `${who} اونو! 🎉`);
    }
  }

  // ---------------------------------------------------------------- your hand
  let dealt = "", lastBuzz = "", picking = null;
  function hand(st) {
    const G = st.game, box = $("hand"); box.innerHTML = "";
    if (!G || !G.hand) return;
    const legal = new Set(G.legal || []);
    const deal = `${A.st.room}.${G.hand_no}`;
    const fresh = dealt !== deal && G.hand.length >= 7 && G.phase === "play";
    if (fresh) { dealt = deal; if (A.ready) A.sfx("deal"); }
    const n = G.hand.length, w = window.innerWidth <= 380 ? 50 : 58;
    const room = Math.max(160, box.clientWidth - 16);
    const step = n > 1 ? Math.min(w + 4, (room - w) / (n - 1)) : 0;
    let drawnMarked = false;
    G.hand.forEach((c, i) => {
      const e = cardEl(c);
      if (i) e.style.marginLeft = `${step - w}px`;
      if (fresh && A.ready) { e.classList.add("deal"); e.style.animationDelay = `${i * 45}ms`; }
      if (G.turn === st.you && G.phase === "play") e.classList.add(legal.has(c) ? "legal" : "dim");
      if (G.drawn === c && !drawnMarked) { e.classList.add("drawn"); drawnMarked = true; }
      if (legal.has(c)) e.onclick = () => choose(c, e);
      box.append(e);
    });
    const key = `${G.seq}.${G.turn}`;
    if (G.turn === st.you && G.phase === "play" && key !== lastBuzz) { lastBuzz = key; A.haptic("light"); A.sfx("turn"); }
  }
  function choose(c, e) {
    if (A.busy) return;
    if (c[0] === "W") { picking = [c, e]; openPicker(); return; }
    play(c, e, null);
  }
  function play(c, e, colour) {
    A.busy = true; A.haptic("medium"); A.sfx("card");
    if (e) { e.classList.add("going"); fly(c, e, $("pile")); }
    const G = A.st.game;
    seenId = Math.max(seenId || 0, G.seq);                            // our own card already flew
    pileStack.push(c);
    A.send({ t: "play", card: c, colour });
    setTimeout(() => { if (A.busy) { A.busy = false; A.rerender(); } }, 2500);
  }
  function openPicker() {
    const row = $("picker-row"); row.innerHTML = "";
    for (const k of ORDER) {
      const b = el("button", null, COL[k][2]);
      b.style.background = `linear-gradient(180deg, ${COL[k][0]}, ${COL[k][1]})`;
      b.onclick = () => {
        $("picker").hidden = true;
        const p = picking; picking = null;
        if (p === "first") { A.haptic("medium"); A.send({ t: "pick", colour: k }); }
        else if (p) play(p[0], p[1], k);
      };
      row.append(b);
    }
    $("picker").hidden = false;
  }
  // the first card's colour can't be skipped: the sheet stays until it is picked
  const closePicker = () => { if (picking === "first") return; picking = null; $("picker").hidden = true; };
  $("picker-close").onclick = closePicker;
  $("picker").onclick = (e) => { if (e.target === $("picker")) closePicker(); };
  $("keep").onclick = () => { A.haptic(); A.send({ t: "keep" }); };
  $("call").onclick = () => { A.haptic("heavy"); A.send({ t: "call" }); };
  $("catch").onclick = () => { A.haptic("heavy"); A.send({ t: "catch" }); };
  $("accept").onclick = () => { A.haptic(); A.send({ t: "accept" }); };
  $("next").onclick = () => { A.haptic("medium"); A.send({ t: "next" }); };
  $("challenge").onclick = () => { A.haptic("heavy"); A.send({ t: "challenge" }); };

  // ---------------------------------------------------------------- the table
  function note(st) {
    const G = st.game;
    if (!G || G.phase === "over") return ["", false];
    if (G.phase === "between") {
      const L = G.last_round || {};
      return [`${nameOf(st, L.seat)} ${A.v(L.seat, "خلص", "خلصت")} الجوله ${G.hand_no} • +${L.points || 0}`, L.seat === st.you];
    }
    if (G.need_colour) return G.turn === st.you ? ["اول ورقه «لون»: اختار اللون", true] : [`${nameOf(st, G.turn)} يختار اللون`, false];
    if (G.pending) return G.pending.victim === st.you ? ["لون +4: تاخذ 4 ولا تتحدى؟", true]
      : [`${nameOf(st, G.pending.victim)} يقرر: ياخذ 4 ولا يتحدى`, false];
    if (G.turn !== st.you) return [`دور ${nameOf(st, G.turn)}`, false];
    if (G.drawn) return ["تقدر تلعب اللي سحبته او «خلاص»", true];
    return [G.legal.length ? "دورك" : "ما عندك شي، اسحب", true];
  }
  function render(st) {
    const G = st.game;
    $("contract").textContent = G ? `اللون ↤︎ ${colName(G.colour)}` : "بانتظار اللاعبين";
    $("contract").style.color = G && G.colour ? COL[G.colour][0] : "";
    events(st);
    seats(st);
    center(st);
    hand(st);
    const play = G && G.phase === "play";
    $("next").hidden = !(G && G.can_next);
    if (G && G.can_pick && $("picker").hidden && picking === null) { picking = "first"; openPicker(); }
    $("keep").hidden = !(play && G.can_keep);
    $("call").hidden = !(play && G.can_call);
    $("catch").hidden = !(play && G.can_catch);
    $("accept").hidden = $("challenge").hidden = !(play && G.can_answer);
    if (!play) { $("picker").hidden = true; picking = null; }
    const n = $("center-note"), [text, mine] = note(st);
    n.textContent = !G ? (st.you == null ? "اختار كرسي، كل واحد لحاله" : "بانتظار باقي اللاعبين…") : text;
    n.classList.toggle("mine", mine);
  }

  A.start({ render, phrases });
})();
