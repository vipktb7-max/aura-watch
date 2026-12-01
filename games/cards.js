// Card tables («حكم», «بلوت»): cards, the four seats around the felt, the trick in the middle, your hand.
// You sit at the bottom; the next player (play goes to the right) is on your right, your partner on top.
(function () {
  "use strict";
  const A = window.Aura;
  const { $, el } = A;
  const SUITS = { S: ["♠", "سبيت", false], H: ["♥", "هاس", true], D: ["♦", "ديمن", true], C: ["♣", "شريها", false] };
  const POS = ["bottom", "right", "top", "left"];
  const posOf = (seat) => POS[(seat - A.you() + 4) % 4];

  function cardEl(c) {
    const e = el("div", "card");
    if (c === "XR" || c === "XB") {
      e.classList.add("joker"); if (c === "XB") e.classList.add("black");
      e.append(el("span", "r", "JOKER"), el("span", "big", "★"));
      return e;
    }
    const r = c.slice(0, -1), s = SUITS[c.slice(-1)];
    if (s[2]) e.classList.add("red");
    const corner = el("span", "r", r); corner.append(el("small", null, s[0]));
    e.append(corner, el("span", "big", s[0]));
    return e;
  }

  // the seats: name, photo, timer ring, tags («الموزع», «المشتري»), a speech bubble, the backs of his cards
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
      box.append(av, el("div", "name", (seat === st.you ? "انت" : p.name) + (p.bot ? " 🤖" : "")));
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
    $("center-note").textContent = !G ? (st.you == null ? "اختار كرسي ( 1 و3 فريق، 2 و4 فريق )" : "بانتظار باقي اللاعبين…") : (opt.note || "");
  }

  // the trick: the cards on the table; a finished trick stays a moment with the winner's card lit
  let shownTrick = "", holdUntil = 0, holdTimer = null;
  function trick(st, rerender) {
    const G = st.game, box = $("trick"); box.innerHTML = "";
    if (!G) return;
    let cards = G.trick || [], winner = null;
    const L = G.last_trick;
    if (L && L.id !== shownTrick && !cards.length) {
      shownTrick = L.id; holdUntil = Date.now() + 1500;
      clearTimeout(holdTimer); holdTimer = setTimeout(rerender, 1550);
    }
    if (!cards.length && L && Date.now() < holdUntil) { cards = L.cards; winner = L.winner; }
    for (const [seat, c] of cards) {
      const e = cardEl(c); e.dataset.pos = posOf(seat);
      if (winner === seat) e.classList.add("won");
      box.append(e);
    }
  }

  // your hand: legal cards raised and tappable, the rest dimmed; a buzz when it's your turn
  let lastBuzz = "";
  function hand(st) {
    const G = st.game, box = $("hand"); box.innerHTML = "";
    if (!G || !G.hand) return;
    const legal = new Set(G.legal || []);
    for (const c of G.hand) {
      const e = cardEl(c);
      if (G.phase === "play" && legal.size) e.classList.add(legal.has(c) ? "legal" : "dim");
      if (legal.has(c)) e.onclick = () => { if (A.busy) return; A.busy = true; A.haptic("medium"); A.send({ t: "play", card: c }); };
      box.append(e);
    }
    const key = `${G.hand_no}.${G.trick_no}.${(G.trick || []).length}.${G.phase}`;
    if (G.turn === st.you && G.phase !== "over" && key !== lastBuzz) { lastBuzz = key; A.haptic("light"); }
  }

  A.cards = { SUITS, POS, posOf, cardEl, seats, trick, hand };
})();
