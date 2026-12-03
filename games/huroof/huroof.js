// «سمّي» table: the players in a row, the 24 letters round a wheel with the topic and the clock in the hub. On your
// turn you type a word of the topic (tapping a letter is optional: the word's first letter is picked for you) and send
// it; the others judge it for a few seconds («تمام» / «اعتراض»). Used letters go dark; every move is said on screen.
(function () {
  "use strict";
  const A = window.Aura;
  const { $, el } = A;
  const phrases = ["السلام عليكم", "هلا والله", "يلا يلا", "بسرعه!", "كفو", "ما تصير!", "صح عليك", "غلط غلط",
                   "حظ اوفر", "هاردلك", "مبروك", "نعيدها؟", "صبر صبر", "ههههه", "سهله", "صعبه ذي", "ركز", "لا تغش 😏",
                   "اعتراض!", "مقبوله"];
  const nameOf = (st, seat) => (seat === st.you ? "انت" : ((st.seats[seat] || {}).name || "لاعب"));

  // the same spelling rules as the server (games/huroof.py): no harakat, أإآ → ا, ى → ي, ة → ه
  function norm(w) {
    return String(w).replace(/[ً-ْٰـ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي")
      .replace(/ة/g, "ه").split(/\s+/).filter(Boolean).join(" ");
  }
  const bare = (w) => (w.startsWith("ال") && w.length > 3 ? w.slice(2) : w);
  const startsWith = (w, l) => w.length >= 2 && (w.startsWith(l) || (w.length > 3 && w.startsWith("ال") && w[2] === l));

  // ---------------------------------------------------------------- the players
  const chips = {};
  A.seatAnchor = (seat) => chips[seat] && chips[seat].querySelector(".avatar");
  function players(st) {
    const G = st.game, box = $("players"); box.innerHTML = "";
    const n = G ? G.players : st.seats.length;
    for (let seat = 0; seat < n; seat++) {
      const p = st.seats[seat], chip = el("div", "pl"); chips[seat] = chip;
      if (!p) {
        if (!G) {
          const b = el("button", "sit", st.you == null ? `اجلس\n${seat + 1}` : `كرسي ${seat + 1}`);
          b.onclick = () => { A.haptic(); A.send({ t: "sit", seat }); };
          chip.append(b); box.append(chip);
        }
        continue;
      }
      if (seat === st.you) chip.classList.add("us");
      const av = A.avatar(p);
      if (G && G.turn === seat && G.phase === "word") { chip.classList.add("turn"); av.append(A.ring()); }
      if (G && !G.alive[seat]) chip.classList.add("out");
      chip.append(av, el("div", "name", seat === st.you ? "انت" : p.name));
      if (G) chip.append(el("div", "wins", "★".repeat(G.scores[seat]) || " "));
      box.append(chip);
    }
  }

  // ---------------------------------------------------------------- the wheel
  let picked = null, built = "";
  function layout() {
    const t = $("table"), size = Math.max(200, Math.min(t.clientWidth - 4, t.clientHeight - 4, 380));
    const w = $("wheel");
    w.style.setProperty("--size", `${size}px`);
    const tile = Math.max(26, Math.min(42, size * 0.115));
    w.style.setProperty("--tile-w", `${tile}px`);
    w.style.setProperty("--rad", `${size / 2 - tile / 2 - 8}px`);
  }
  window.addEventListener("resize", layout);
  function wheel(st) {
    const G = st.game, w = $("wheel");
    const letters = (G && G.letters) || "ابتجحخدرزسشصطعغفقكلمنهوي";
    if (built !== letters) {
      built = letters;
      for (const b of w.querySelectorAll(".lt")) b.remove();
      [...letters].forEach((l, i) => {
        const b = el("button", "lt", l); b.type = "button"; b.dataset.l = l;
        b.style.setProperty("--a", `${-i * (360 / letters.length)}deg`);                // right to left, from the top
        b.onclick = () => tap(l);
        w.append(b);
      });
    }
    const used = new Set((G && G.used) || []);
    if (picked && used.has(picked)) picked = null;
    const typed = guess();
    for (const b of w.querySelectorAll(".lt")) {
      b.classList.toggle("used", used.has(b.dataset.l));
      b.classList.toggle("pick", !!G && G.can_word && b.dataset.l === typed);
    }
    w.classList.toggle("mine", !!(G && G.can_word));
    layout();
  }
  function tap(l) {
    const G = A.st && A.st.game;
    if (!G || !G.can_word || G.used.includes(l)) return;
    picked = picked === l ? null : l; A.haptic();
    A.rerender();
    $("word").focus();
  }
  // the letter the word will go under: the one tapped, else the word's own first letter (or after «ال») if free
  function guess() {
    const G = A.st && A.st.game;
    if (!G) return null;
    const w = norm($("word").value), free = (l) => G.letters.includes(l) && !G.used.includes(l);
    if (picked) return picked;
    if (!w) return null;
    if (w.length > 3 && w.startsWith("ال") && free(w[2])) return w[2];
    return free(w[0]) ? w[0] : null;
  }

  // ---------------------------------------------------------------- the clock in the hub
  (function tickClock() {
    const st = A.st, c = $("clock");
    if (st && st.game && st.game.phase !== "over") {
      const left = Math.max(0, Math.ceil(st.deadline - (Date.now() + A.offset) / 1000));
      c.textContent = st.game.phase === "between" ? "" : String(left);
      c.classList.toggle("low", st.game.phase === "word" && left <= 3);
      // a countdown clock for everyone while someone types: «طق» each second, a little firmer in the last three
      if (st.game.phase === "word" && left > 0 && tickClock.last !== undefined && left !== tickClock.last) A.sfx(left <= 3 ? "tock" : "tick");
      tickClock.last = left;
    } else { c.textContent = ""; }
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
    const who = nameOf(st, e.seat);
    if (e.k === "word") {
      A.sfx("bid");
      if (e.seat !== st.you) A.haptic("light");
    } else if (e.k === "ok") {
      A.say(`${who}: ${e.word} ✓`); A.sfx("card");
      const b = document.querySelector(`.lt[data-l="${e.letter}"]`);
      if (b) { b.classList.remove("said"); void b.offsetWidth; b.classList.add("said"); }
    } else if (e.k === "object") {
      A.say(`${who}: اعتراض ✋`);
    } else if (e.k === "out") {
      const me = e.seat === st.you;
      A.say(e.why === "time" ? (me ? "خلص وقتك ⏰ طلعت" : `${who} خلص وقته ⏰ طلع`)
        : (me ? `انرفضت «${e.word}» ✋ طلعت` : `${who}: انرفضت «${e.word}» ✋ طلع`));
      A.sfx("failed"); A.haptic("heavy");
    } else if (e.k === "reset") {
      A.say("خلصت الحروف! ترجع كلها 🔄");
    } else if (e.k === "round_won") {
      A.say(e.seat === st.you ? "فزت بالجوله 🎉" : `${who} فاز بالجوله 🎉`); A.sfx("made");
    } else if (e.k === "round") {
      if (e.round > 1) A.say(`الجوله ${e.round} • ${e.topic}`);
      A.sfx("deal");
    }
  }

  // ---------------------------------------------------------------- your word, your vote
  let lastTurn = "";
  // you type the word, then press the button in the middle of the wheel (the keyboard's Enter does nothing)
  $("entry").onsubmit = (ev) => ev.preventDefault();
  const hub = $("hub");
  hub.addEventListener("pointerdown", (ev) => { if (hub.classList.contains("go")) ev.preventDefault(); });  // keep the keyboard up
  hub.onclick = () => {
    const G = A.st && A.st.game, inp = $("word");
    if (!G || !G.can_word || A.busy) return;
    const w = norm(inp.value), l = guess();
    const bad = (t) => { A.toast(t, 1600); inp.classList.remove("bad"); void inp.offsetWidth; inp.classList.add("bad"); A.haptic("heavy"); };
    if (w.length < 2) return bad("اكتب كلمه");
    if (!/^[ء-ي ]+$/.test(w)) return bad("بالعربي بس");
    if (!l) return bad("ما في حرف فاضي تبدأ فيه الكلمه");
    if (!startsWith(w, l)) return bad(`الكلمه لازم تبدأ بحرف ( ${l} )`);
    if ((G.words || []).some(([, x]) => bare(x) === bare(w))) return bad("انقالت قبل!");
    A.busy = true; A.haptic("medium");
    A.send({ t: "word", letter: l, word: w });
    setTimeout(() => { if (A.busy) { A.busy = false; A.rerender(); } }, 2500);
  };
  $("word").addEventListener("input", () => {
    const G = A.st && A.st.game; if (!G) return;
    A.rerender();
  });
  $("ok").onclick = () => { A.haptic(); A.send({ t: "vote", ok: true }); };
  $("no").onclick = () => { A.haptic("heavy"); A.send({ t: "vote", ok: false }); };

  function entry(st) {
    const G = st.game, form = $("entry"), inp = $("word");
    const mine = !!(G && G.can_word);
    const key = G ? `${G.round_no}.${G.seq}.${G.turn}` : "";
    if (mine && key !== lastTurn && G.phase === "word") {
      lastTurn = key; inp.value = ""; picked = null; A.busy = false;
      A.sfx("turn"); A.haptic("medium");
      setTimeout(() => { try { inp.focus(); } catch (e) { /* no keyboard */ } }, 60);
    }
    form.hidden = !mine;
    hub.classList.toggle("go", mine);
    hub.classList.toggle("ready", mine && !!norm(inp.value));
    if (!mine && document.activeElement === inp) inp.blur();
  }
  function vote(st) {
    const G = st.game, p = G && G.pending, box = $("vote");
    box.hidden = !p;
    if (!p) return;
    $("vote-word").innerHTML = "";
    $("vote-word").append(document.createTextNode(p.word),
      el("small", null, `${nameOf(st, p.seat)} • حرف ( ${p.letter} ) • ${G.topic}`));
    const can = !!G.can_vote;
    $("ok").hidden = $("no").hidden = !can;
    const voted = p.mine === true ? " • قلت تمام" : p.mine === false ? " • اعترضت" : "";
    $("vote-count").textContent = p.seat === st.you ? `ينتظرون حكمهم… اعتراض ${p.no} • تمام ${p.yes}`
      : `اعتراض ${p.no} • تمام ${p.yes} من ${p.voters}${voted}`;
  }
  function words(st) {
    const G = st.game, box = $("words"); box.innerHTML = "";
    if (!G) return;
    for (const [seat, w] of (G.words || []).slice(-8)) box.append(el("span", seat === st.you ? "mine" : "", w));
  }

  // ---------------------------------------------------------------- the table
  function note(st) {
    const G = st.game;
    if (!G) return [st.you == null ? "اختار كرسي واجلس" : "بانتظار اللاعبين… من 2 لين 6 ويضغطون «ابدأ»", false];
    if (G.phase === "over") return ["", false];
    if (G.phase === "between") {
      const L = G.last_round || {};
      return [L.seat === st.you ? `فزت بالجوله ${G.round_no} • الجايه تبدأ…`
        : `${nameOf(st, L.seat)} فاز بالجوله ${G.round_no} • الجايه تبدأ…`, L.seat === st.you];
    }
    if (G.phase === "vote") return [G.pending.seat === st.you ? "ينتظرون حكمهم" : "تمام ولا اعتراض؟", G.can_vote];
    if (G.can_word) return [norm($("word").value) ? "اضغط هنا ✋" : "دورك! اكتب واضغط هنا", true];
    if (st.you != null && !G.alive[st.you]) return [`طلعت • دور ${nameOf(st, G.turn)}`, false];
    return [`دور ${nameOf(st, G.turn)}`, false];
  }
  function render(st) {
    const G = st.game;
    $("contract").textContent = G ? `الجوله ${G.round_no}` : "بانتظار اللاعبين";
    $("topic").textContent = G ? G.topic : "سمّي 🔤";
    events(st);
    players(st);
    wheel(st);
    entry(st);
    vote(st);
    words(st);
    const n = $("center-note"), [text, mine] = note(st);
    n.textContent = text;
    n.classList.toggle("mine", mine);
  }

  A.start({ render, phrases });
})();
