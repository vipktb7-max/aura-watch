// «حكم» table: the bidding (6–9 with a suit, «طاف», the dealer's «ملزوم»), «باوند», the hand's result.
(function () {
  "use strict";
  const A = window.Aura, C = A.cards;
  const { $, el } = A;
  let pickN = null, pickS = null;

  function bidLabel(n, s) {
    if (!n) return "طاف";
    const name = n === 5 ? "ملزوم" : n === 8 ? "توح" : n === 9 ? "لارنس" : String(n);
    return s ? `${name} ${C.SUITS[s][0]}` : name;
  }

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
      b.onclick = () => { pickN = n; bidding(A.st); };
      numBox.append(b);
    }
    const suitBox = $("bid-suits"); suitBox.innerHTML = "";
    for (const s of "SHDC") {
      const b = el("button", `suit${C.SUITS[s][2] ? " red" : ""}${pickS === s ? " on" : ""}`, C.SUITS[s][0]);
      b.append(el("small", null, C.SUITS[s][1]));
      b.onclick = () => { pickS = s; bidding(A.st); };
      suitBox.append(b);
    }
    $("bid-go").disabled = !(pickN && pickS && opts.includes(`${pickN}:${pickS}`));
    $("bid-pass").hidden = !opts.includes("0:null");
  }
  $("bid-go").onclick = () => { if (pickN && pickS) { A.haptic("medium"); A.send({ t: "bid", n: pickN, suit: pickS }); } };
  $("bid-pass").onclick = () => { A.haptic(); A.send({ t: "bid", n: 0, suit: null }); };
  $("bound").onclick = () => { A.haptic("heavy"); A.send({ t: "bound" }); };

  function contract(G) {
    if (!G) return "بانتظار اللاعبين";
    if (G.phase === "bid") return "المزايده";
    if (G.phase !== "play") return "—";
    const bt = G.buyer % 2;
    return `${bidLabel(G.contract, G.trump)}${G.bound ? " • باوند" : ""} • أكلات ${G.tricks[bt]} من ${G.bound ? 9 : G.contract}`;
  }

  function render(st) {
    const G = st.game;
    $("contract").textContent = contract(G);
    C.seats(st, {
      tags: (seat) => (G.buyer === seat && G.phase === "play" ? [["المشتري", "buyer"]] : G.dealer === seat ? [["الموزع"]] : []),
      bubble: (seat) => {
        const said = (G.bids || []).filter((b) => b[0] === seat).pop();
        return G.phase === "bid" && said ? bidLabel(said[1], said[2]) : "";
      },
    });
    C.trick(st, () => A.st && render(A.st));
    bidding(st);
    C.hand(st);
    $("bound").hidden = !(G && G.can_bound);
  }

  function result(L) {
    const team = A.teamName(L.team);
    let text;
    if (L.why === "burn") text = `انحرق الجوكر 🔥\n${team} +${L.points}`;
    else if (L.game) text = `${L.why === "made" ? "لارنس ناجح" : "انكسر اللارنس"}\n${team} فاز باللعبه`;
    else text = `${L.why === "made" ? "تم الطلب ✅" : "انكسر الطلب ❌"}\n${team} +${L.points}`;
    A.toast(text, 3200);
  }

  A.start({ render, result });
})();
