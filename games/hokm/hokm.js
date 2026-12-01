// «حكم» table: the bidding (6–9 with a hidden suit, «طاف», the dealer's «ملزوم»), every bid read out, the trump
// shown big when the bidding ends and then kept in its corner badge, «باوند», the hand's result, the ready phrases.
(function () {
  "use strict";
  const A = window.Aura, C = A.cards;
  const { $, el } = A;
  let pickN = null, pickS = null;
  const WORD = { 5: "ملزوم", 6: "ستة", 7: "سبعة", 8: "توح", 9: "لارنس" };
  // greetings and reactions only: nothing that tells your partner what you hold or what to play
  const phrases = ["السلام عليكم", "هلا والله", "يلا يلا", "العب بسرعه", "كفو يا شريك", "كفو", "شغل نظيف",
                   "وش ذا اللعب", "حظ اوفر", "هاردلك", "مبروك", "نعيدها؟", "صبر صبر", "ههههه", "توكلنا على الله",
                   "الله يعين", "لعبه حلوه", "اسف", "ما قصرت", "تبطي!"];
  const sym = (s) => `${C.SUITS[s][0]}︎`;
  const suitSvg = (s, cls) => `<svg class="${cls || ""}" viewBox="-11 -11 22 22" aria-hidden="true">` +
    `<g fill="${C.SUITS[s][2] ? "#e0263f" : "#16161a"}">${C.SHAPE[s]}</g></svg>`;
  const nameOf = (st, seat) => (seat === st.you ? "انت" : ((st.seats[seat] || {}).name || "لاعب"));

  function bidLabel(n, s) {
    if (!n) return "طاف";
    const name = n === 5 ? "ملزوم" : n === 8 ? "توح" : n === 9 ? "لارنس" : String(n);
    return s ? `${name} ${sym(s)}` : name;
  }

  // ---------------------------------------------------------------- the bidding
  function bidding(st) {
    const G = st.game;
    const show = !!(G && G.phase === "bid" && G.turn === st.you && G.bid_options && G.bid_options.length);
    $("bidding").hidden = !show;
    if (!show) { pickN = pickS = null; return; }
    const opts = G.bid_options.map((o) => `${o[0]}:${o[1]}`);
    const nums = [...new Set(G.bid_options.filter((o) => o[0]).map((o) => o[0]))];
    const numBox = $("bid-nums"); numBox.innerHTML = "";
    for (const n of nums) {
      const b = el("button", pickN === n ? "on" : "", bidLabel(n));
      b.onclick = () => { pickN = n; A.haptic(); bidding(A.st); };
      numBox.append(b);
    }
    const suitBox = $("bid-suits"); suitBox.innerHTML = "";
    for (const s of "SHDC") {
      const b = el("button", `suit${pickS === s ? " on" : ""}`);
      b.innerHTML = suitSvg(s, "suit-ico");
      b.append(el("small", null, C.SUITS[s][1]));
      b.onclick = () => { pickS = s; A.haptic(); bidding(A.st); };
      suitBox.append(b);
    }
    $("bid-go").disabled = !(pickN && pickS && opts.includes(`${pickN}:${pickS}`));
    $("bid-pass").hidden = !opts.includes("0:null");
  }
  $("bid-go").onclick = () => { if (pickN && pickS) { A.haptic("medium"); A.send({ t: "bid", n: pickN, suit: pickS }); } };
  $("bid-pass").onclick = () => { A.haptic(); A.send({ t: "bid", n: 0, suit: null }); };
  $("bound").onclick = () => { A.haptic("heavy"); A.send({ t: "bound" }); };

  // every new bid is read out: «فلان سار ستة» / «فلان طاف» (the suit stays secret)
  let heardHand = null, heard = 0;
  function announce(st) {
    const G = st.game; if (!G) return;
    const bids = G.bids || [];
    if (G.hand_no !== heardHand) { heardHand = G.hand_no; heard = A.ready ? 0 : bids.length; }
    for (; heard < bids.length; heard++) {
      const [seat, n] = bids[heard];
      A.sfx(n ? "bid" : "pass");
      A.speak(`${nameOf(st, seat) === "انت" ? (st.me || {}).name || "" : nameOf(st, seat)} ${n === 5 ? "ملزوم" : n ? `سار ${WORD[n]}` : "طاف"}`);
    }
  }

  // ---------------------------------------------------------------- the trump: big in the middle, then its corner
  let revealed = null, landing = false, twinTold = null;
  function fillBadge(G, st) {
    const b = $("trump-badge");
    b.innerHTML = `<span class="tb-label">الحكم</span>${suitSvg(G.trump, "tb-suit")}` +
      `<span class="tb-name">${C.SUITS[G.trump][1]}</span>`;
    b.append(el("span", "tb-by", `${G.contract === 5 ? "ملزوم" : bidLabel(G.contract)} • ${nameOf(st, G.buyer)}`));
  }
  function trump(st) {
    const G = st.game, badge = $("trump-badge");
    if (!G || G.phase !== "play" || !G.trump) { badge.hidden = true; return; }
    fillBadge(G, st);
    badge.hidden = landing;
    if (revealed === G.hand_no) return;
    revealed = G.hand_no;
    if (!A.ready) return;
    landing = true; badge.hidden = true;
    const buyer = nameOf(st, G.buyer), spoken = G.buyer === st.you ? ((st.me || {}).name || "") : buyer;
    const ov = el("div", "reveal"), card = el("div", "rv-card");
    card.innerHTML = `<div class="rv-label">الحكم</div>${suitSvg(G.trump, "rv-suit")}<div class="rv-name">${C.SUITS[G.trump][1]}</div>`;
    card.append(el("div", "rv-by", `${buyer} • ${G.contract === 5 ? "ملزوم" : `سار ${bidLabel(G.contract)}`}`));
    ov.append(card); $("app").append(ov);
    A.sfx("reveal"); A.haptic("heavy");
    A.speak(`${spoken} ${G.contract === 5 ? "ملزوم" : `سار ${WORD[G.contract]}`}، الحكم ${C.SUITS[G.trump][1]}`);
    setTimeout(() => {                                                // it flies into the corner badge
      badge.hidden = false; badge.style.visibility = "hidden";
      const from = card.querySelector(".rv-suit").getBoundingClientRect();
      const to = badge.querySelector(".tb-suit").getBoundingClientRect(), box = card.getBoundingClientRect();
      card.style.transformOrigin = `${from.left - box.left + from.width / 2}px ${from.top - box.top + from.height / 2}px`;
      const dx = to.left + to.width / 2 - (from.left + from.width / 2), dy = to.top + to.height / 2 - (from.top + from.height / 2);
      ov.classList.add("go");
      card.style.transform = `translate(${dx}px, ${dy}px) scale(${Math.max(0.15, to.width / from.width)})`;
      setTimeout(() => {
        ov.remove(); landing = false; badge.style.visibility = ""; badge.classList.remove("pop");
        void badge.offsetWidth; badge.classList.add("pop");
      }, 680);
    }, 1900);
  }

  // ---------------------------------------------------------------- the table
  function contract(G) {
    if (!G) return "بانتظار اللاعبين";
    if (G.phase === "bid") return "المزايده";
    if (G.phase !== "play") return "—";
    const bt = G.buyer % 2;
    return `${bidLabel(G.contract, G.trump)}${G.bound ? " • باوند" : ""} • أكلات ${G.tricks[bt]} من ${G.bound ? 9 : G.contract}`;
  }
  function note(st) {
    const G = st.game;
    if (!G || G.phase === "over") return ["", false];
    if (G.phase === "bid") return G.turn === st.you ? ["دورك تطلب", true] : [`${nameOf(st, G.turn)} يطلب…`, false];
    if ((G.trick || []).length) return ["", false];
    return G.turn === st.you ? ["دورك تبدأ", true] : [`دور ${nameOf(st, G.turn)}`, false];
  }

  function render(st) {
    const G = st.game;
    $("contract").textContent = contract(G);
    const [text, mine] = note(st);
    C.seats(st, {
      note: text, noteMine: mine,
      tags: (seat) => (G.buyer === seat && G.phase === "play"
        ? [[G.contract === 5 ? "ملزوم" : "المشتري", "buyer"]] : G.dealer === seat ? [["الموزع"]] : []),
      bubble: (seat) => {
        const said = (G.bids || []).filter((b) => b[0] === seat).pop();
        return G.phase === "bid" && said ? bidLabel(said[1], said[2]) : "";
      },
    });
    C.trick(st, () => A.st && render(A.st));
    bidding(st);
    C.hand(st);
    $("bound").hidden = !(G && G.can_bound);
    if (G) { announce(st); trump(st); }
    if (G && G.phase === "play" && G.twin === st.you && twinTold !== G.hand_no && A.ready) {
      twinTold = G.hand_no;
      setTimeout(() => A.toast("عندك الجوكرين 🃏\nالأسود ما يحترق، ولما تنزل الأحمر\nتقدر تبدأ بالأسود ويصير حكم", 4200), 2700);
    }
  }

  function result(L) {
    const team = A.teamName(L.team);
    let text;
    if (L.why === "burn") { text = `انحرق الجوكر 🔥\n${team} +${L.points}`; A.sfx("burn"); A.speak("انحرق الجوكر"); }
    else if (L.game) text = `${L.why === "made" ? "لارنس ناجح" : "انكسر اللارنس"}\n${team} فاز باللعبه`;
    else { text = `${L.why === "made" ? "تم الطلب ✅" : "انكسر الطلب ❌"}\n${team} +${L.points}`; A.sfx(L.why === "made" ? "made" : "failed"); }
    A.toast(text, 3200);
  }

  A.start({ render, result, phrases });
})();
