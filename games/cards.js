// Card tables («حكم», «بلوت»): real playing cards (drawn in SVG: corner indices, pips, court figures, jokers),
// the four seats around the felt, the trick in the middle (cards fly in from their player and sweep to the
// winner), your hand (dealt in, legal cards raised). You sit at the bottom; your partner on top.
(function () {
  "use strict";
  const A = window.Aura;
  const { $, el } = A;
  const SUITS = { S: ["♠", "سبيت", false], H: ["♥", "هاس", true], D: ["♦", "ديمن", true], C: ["♣", "شريها", false] };
  const POS = ["bottom", "right", "top", "left"];
  const posOf = (seat) => POS[(seat - A.you() + 4) % 4];

  // ---------------------------------------------------------------- the faces
  const RED = "#c8102e", INK = "#141414", GOLD = "#e0a82e", BLUE = "#1d3f9e";
  const SHAPE = {
    H: '<path d="M0 9C-6 4-10 0-10-4c0-4 3-6 5.5-6 2 0 3.7 1.2 4.5 3 .8-1.8 2.5-3 4.5-3C7-10 10-8 10-4 10 0 6 4 0 9Z"/>',
    D: '<path d="M0-10 7.5 0 0 10-7.5 0Z"/>',
    S: '<path d="M0-10C-6-5-10-1-10 3c0 3.5 2.5 5 5 5 2 0 3.5-1 4.2-2.4C-1 8-2 9.5-3.5 10.5h7C2 9.5 1 8 .8 5.6 1.5 7 3 8 5 8c2.5 0 5-1.5 5-5 0-4-4-8-10-13Z"/>',
    C: '<circle cx="0" cy="-5.2" r="4.6"/><circle cx="-5.2" cy="2" r="4.6"/><circle cx="5.2" cy="2" r="4.6"/>' +
       '<circle cx="0" cy="0" r="2.6"/><path d="M-.9 1.5C-1 6-2 8.5-4 10.5h8C2 8.5 1 6 .9 1.5Z"/>',
  };
  const color = (s) => (SUITS[s][2] ? RED : INK);
  const pip = (s, x, y, k, flip) =>
    `<g transform="translate(${x} ${y}) scale(${k})${flip ? " rotate(180)" : ""}" fill="${color(s)}">${SHAPE[s]}</g>`;
  const PIPS = {
    "2": [[50, 30], [50, 110]],
    "3": [[50, 30], [50, 70], [50, 110]],
    "4": [[34, 30], [66, 30], [34, 110], [66, 110]],
    "5": [[34, 30], [66, 30], [50, 70], [34, 110], [66, 110]],
    "6": [[34, 30], [66, 30], [34, 70], [66, 70], [34, 110], [66, 110]],
    "7": [[34, 30], [66, 30], [50, 50], [34, 70], [66, 70], [34, 110], [66, 110]],
    "8": [[34, 30], [66, 30], [50, 50], [34, 70], [66, 70], [50, 90], [34, 110], [66, 110]],
    "9": [[34, 28], [66, 28], [34, 56], [66, 56], [50, 70], [34, 84], [66, 84], [34, 112], [66, 112]],
    "10": [[34, 28], [66, 28], [50, 43], [34, 56], [66, 56], [34, 84], [66, 84], [50, 97], [34, 112], [66, 112]],
  };
  function corner(text, s, fill) {
    const small = text.length > 1 && text !== "JOKER";
    const t = `<text x="11" y="23" text-anchor="middle" font-size="${small ? 17 : 21}" ${small ? 'letter-spacing="-1.5"' : ""}` +
      ` font-family="Georgia,'Times New Roman',serif" font-weight="700" fill="${fill}">${text}</text>` + pip(s, 11, 35, 0.62);
    return t + `<g transform="rotate(180 50 70)">${t}</g>`;
  }
  // a court figure (one half; the card shows it twice, mirrored like a real deck)
  function court(r, s) {
    const robe = SUITS[s][2] ? RED : BLUE, trim = SUITS[s][2] ? BLUE : RED;
    const hat = r === "K"
      ? `<path d="M39 37 41 24l5 7 4-9 4 9 5-7 2 13Z" fill="${GOLD}" stroke="#7a5600" stroke-width=".8"/><circle cx="50" cy="22" r="1.8" fill="${trim}"/>`
      : r === "Q"
        ? `<path d="M40 37 42 27l4 5 4-7 4 7 4-5 2 10Z" fill="${GOLD}" stroke="#7a5600" stroke-width=".8"/>` +
          `<circle cx="42" cy="26" r="1.5" fill="#fff"/><circle cx="50" cy="24" r="1.5" fill="#fff"/><circle cx="58" cy="26" r="1.5" fill="#fff"/>`
        : `<path d="M39 38c0-9 6-13 13-13 5 0 9 3 10 7l-5 1 4 5Z" fill="${trim}" stroke="#222" stroke-width=".7"/>`;
    const face = r === "K"
      ? `<path d="M42 47c1 8 4 11 8 11s7-3 8-11c-2 3-5 4-8 4s-6-1-8-4Z" fill="#f4efe6" stroke="#555" stroke-width=".6"/>`
      : r === "Q" ? `<path d="M40 38c-3 6-3 14 0 18M60 38c3 6 3 14 0 18" stroke="#6b3b12" stroke-width="2.4" fill="none"/>` : "";
    // the one-eyed jacks (J♥ J♠) look sideways like in a real deck: one eye and the nose to the side
    // the jack's head is drawn bigger, so its eyes can be counted on a small card
    const jack = r === "J", profile = jack && (s === "H" || s === "S");
    const eyes = profile
      ? `<ellipse cx="54" cy="43" rx="1.5" ry="1.9" fill="#222"/><path d="M58.3 41l3.4 4.3-3.4 1" fill="#f6d4b4" stroke="#333" stroke-width=".7"/>` +
        `<path d="M52 48.5q2.5 1 4.5-.4" stroke="#a33" stroke-width=".9" fill="none"/>`
      : `<ellipse cx="46.6" cy="43" rx="1.4" ry="1.8" fill="#222"/><ellipse cx="53.4" cy="43" rx="1.4" ry="1.8" fill="#222"/>` +
        `<path d="M47.5 48q2.5 1.6 5 0" stroke="#a33" stroke-width=".9" fill="none"/>`;
    const head = hat + `<circle cx="50" cy="44" r="8.5" fill="#f6d4b4" stroke="#333" stroke-width=".7"/>` + eyes + face;
    return `<rect x="22" y="17" width="56" height="53" fill="#fbf1d2"/>` +
      (jack ? `<g transform="translate(50 48) scale(1.5) translate(-50 -48)">${head}</g>` : head) +
      `<path d="M26 70c1-10 9-14 24-14s23 4 24 14Z" fill="${robe}" stroke="#222" stroke-width=".7"/>` +
      `<path d="M36 70 44 57h12l8 13" fill="none" stroke="${GOLD}" stroke-width="3"/>` +
      `<path d="M50 57v13" stroke="${GOLD}" stroke-width="1.6"/>` + pip(s, 29, 25, 0.42);
  }
  function jester(black) {
    const c = black ? ["#1b1b1b", "#6b6b6b", "#1b1b1b"] : [RED, GOLD, BLUE];
    const bell = black ? "#c9c9c9" : GOLD;
    return `<path d="M36 61C30 47 24 41 15 41c10 5 16 11 21 18Z" fill="${c[0]}"/>` +
      `<path d="M44 58c0-17 6-29 12-31-2 10-2 20 0 31Z" fill="${c[1]}" stroke="#333" stroke-width=".5"/>` +
      `<path d="M62 59c6-6 12-12 23-18-9 0-16 6-26 16Z" fill="${c[2]}"/>` +
      `<circle cx="15" cy="41" r="3.2" fill="${bell}"/><circle cx="56" cy="27" r="3.2" fill="${bell}"/><circle cx="85" cy="41" r="3.2" fill="${bell}"/>` +
      `<rect x="34" y="57" width="32" height="7" rx="3.5" fill="${black ? "#444" : GOLD}"/>` +
      `<circle cx="50" cy="74" r="11" fill="#f6d4b4" stroke="#333" stroke-width=".7"/>` +
      `<circle cx="46" cy="72" r="1.3" fill="#222"/><circle cx="54" cy="72" r="1.3" fill="#222"/>` +
      `<path d="M44.5 77.5q5.5 5 11 0" stroke="#a11" stroke-width="1.3" fill="none"/>` +
      `<circle cx="42.5" cy="76.5" r="2" fill="#f19a9a" opacity=".7"/><circle cx="57.5" cy="76.5" r="2" fill="#f19a9a" opacity=".7"/>` +
      `<path d="M30 90l6-5 5 6 5-6 4 6 4-6 5 6 5-6 6 5-3 10H33Z" fill="${c[0]}" stroke="#222" stroke-width=".6"/>` +
      `<path d="M41 91l5-6 4 6 4-6 5 6" fill="none" stroke="${black ? "#9a9a9a" : GOLD}" stroke-width="1.4"/>`;
  }
  const SVG_CACHE = {};
  function face(c) {
    if (SVG_CACHE[c]) return SVG_CACHE[c];
    let inner = "";
    if (c === "XR" || c === "XB") {
      const black = c === "XB", ink = black ? INK : RED;
      const letters = "JOKER".split("").map((ch, i) =>
        `<text x="10" y="${17 + i * 10}" text-anchor="middle" font-size="10" font-weight="800" font-family="Georgia,serif" fill="${ink}">${ch}</text>`).join("");
      inner = letters + `<g transform="rotate(180 50 70)">${letters}</g>` + jester(black) +
        `<text x="50" y="118" text-anchor="middle" font-size="11" letter-spacing="2" font-weight="800" font-family="Georgia,serif" fill="${ink}">JOKER</text>` +
        `<path d="M50 104l1.6 3.4 3.7.4-2.8 2.5.8 3.7-3.3-1.9-3.3 1.9.8-3.7-2.8-2.5 3.7-.4Z" fill="${black ? INK : GOLD}"/>`;
    } else {
      const r = c.slice(0, -1), s = c.slice(-1);
      inner = corner(r, s, color(s));
      if (PIPS[r]) inner += PIPS[r].map(([x, y]) => pip(s, x, y, 0.95, y > 70)).join("");
      else if (r === "A") inner += pip(s, 50, 70, 2.5) + (s === "S" ? `<circle cx="50" cy="70" r="30" fill="none" stroke="${INK}" stroke-width=".6" opacity=".35"/>` : "");
      else inner += `<g>${court(r, s)}</g><g transform="rotate(180 50 70)">${court(r, s)}</g>` +
        `<rect x="22" y="17" width="56" height="106" fill="none" stroke="${color(s)}" stroke-width="1.4"/>` +
        `<path d="M22 70h56" stroke="${color(s)}" stroke-width=".8"/>`;
    }
    SVG_CACHE[c] = `<svg viewBox="0 0 100 140" aria-hidden="true">${inner}</svg>`;
    return SVG_CACHE[c];
  }

  function cardEl(c) {
    const e = el("div", "card");
    e.dataset.card = c;
    if (c === "XR" || c === "XB") e.classList.add("joker");
    e.innerHTML = face(c);
    return e;
  }

  // ---------------------------------------------------------------- the seats
  function seats(st, opt) {
    const G = st.game, mine = A.myTeam() < 0 ? 0 : A.myTeam();
    for (let seat = 0; seat < 4; seat++) {
      const box = document.querySelector(`.seat[data-pos="${posOf(seat)}"]`);
      box.innerHTML = ""; box.className = `seat${seat % 2 === mine ? " us" : ""}`;
      const p = st.seats[seat];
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
      if (G) {
        for (const t of (opt.tags ? opt.tags(seat) : [])) box.append(el("span", `tag ${t[1] || ""}`, t[0]));
        const said = opt.bubble ? opt.bubble(seat) : "";
        if (said) box.append(el("span", "bubble", said));
        if (seat !== st.you && G.counts) {
          const backs = el("div", "backs");
          for (let i = 0; i < Math.min(G.counts[seat], 9); i++) backs.append(el("i"));
          box.append(backs);
        }
      }
    }
    const note = $("center-note");
    note.textContent = !G ? (st.you == null ? "اختار كرسي ( 1 و3 فريق، 2 و4 فريق )" : "بانتظار باقي اللاعبين…") : (opt.note || "");
    note.classList.toggle("mine", !!opt.noteMine);
  }
  A.seatAnchor = (seat) => {
    const box = document.querySelector(`.seat[data-pos="${posOf(seat)}"]`);
    return box && (box.querySelector(".avatar") || box);
  };

  // ---------------------------------------------------------------- the trick
  const seen = new Set();
  let shownTrick = "", holdUntil = 0, holdTimer = null, sweepTimer = null;
  function trick(st, rerender) {
    const G = st.game, box = $("trick"); box.innerHTML = "";
    if (!G) return;
    let cards = G.trick || [], winner = null, id = `${G.hand_no}.${G.trick_no}`;
    const L = G.last_trick;
    if (L && L.id !== shownTrick && !cards.length) {
      shownTrick = L.id;
      if (A.ready) {                                                     // (not a trick from before the page opened)
        holdUntil = Date.now() + 1500;
        clearTimeout(holdTimer); holdTimer = setTimeout(rerender, 1550);
        clearTimeout(sweepTimer);
        sweepTimer = setTimeout(() => {                                  // the trick slides to whoever took it
          for (const c of box.querySelectorAll(".card")) { c.classList.add("sweep"); c.dataset.to = posOf(L.winner); }
        }, 1050);
        setTimeout(() => A.sfx("trick"), 380);
      }
    }
    if (!cards.length && L && Date.now() < holdUntil) { cards = L.cards; winner = L.winner; id = L.id; }
    let flew = false;
    for (const [n, [seat, c]] of cards.entries()) {
      const e = cardEl(c); e.dataset.pos = posOf(seat); e.dataset.order = n + 1;
      const key = `${id}.${seat}`;
      if (!seen.has(key)) { seen.add(key); if (A.ready) { e.classList.add("fly"); flew = true; } }
      if (winner === seat) e.classList.add("won");
      box.append(e);
    }
    if (flew) A.sfx("card");
    $("center-note").style.visibility = cards.length ? "hidden" : "";
    if (seen.size > 400) seen.clear();
  }

  // ---------------------------------------------------------------- your hand
  let lastBuzz = "", dealt = "";
  function hand(st) {
    const G = st.game, box = $("hand"); box.innerHTML = "";
    if (!G || !G.hand) return;
    const legal = new Set(G.legal || []);
    const fresh = dealt !== String(G.hand_no) && G.hand.length >= 8;
    if (fresh) { dealt = String(G.hand_no); if (A.ready) A.sfx("deal"); }
    G.hand.forEach((c, i) => {
      const e = cardEl(c);
      if (fresh && A.ready) { e.classList.add("deal"); e.style.animationDelay = `${i * 45}ms`; }
      if (G.phase === "play" && legal.size) e.classList.add(legal.has(c) ? "legal" : "dim");
      if (legal.has(c)) e.onclick = () => play(st, c, e);
      box.append(e);
    });
    const key = `${G.hand_no}.${G.trick_no}.${(G.trick || []).length}.${G.phase}`;
    if (G.turn === st.you && G.phase !== "over" && key !== lastBuzz) { lastBuzz = key; A.haptic("light"); A.sfx("turn"); }
  }
  // the card leaves your hand and lands on the table at once; the server's answer just confirms it
  function play(st, c, e) {
    if (A.busy) return;
    A.busy = true; A.haptic("medium"); A.sfx("card");
    const G = st.game;
    seen.add(`${G.hand_no}.${G.trick_no}.${st.you}`);
    e.classList.add("going");
    const t = cardEl(c); t.dataset.pos = "bottom"; t.classList.add("fly"); t.dataset.order = (G.trick || []).length + 1;
    $("trick").append(t);
    A.send({ t: "play", card: c });
    setTimeout(() => { if (A.busy) { A.busy = false; A.st && A.rerender(); } }, 2500);
  }

  A.cards = { SUITS, POS, posOf, cardEl, face, seats, trick, hand, pip, SHAPE };
})();
