// «بلوت» table: the face-up card and the buying (بس / ولا، حكم، صن، أشكل), the doubling (دبل … قهوة), the
// projects bubbles in the first trick, the hand's result.
(function () {
  "use strict";
  const A = window.Aura, C = A.cards;
  const { $, el } = A;
  const WORD = { pass: "بس", hokm: "حكم", sun: "صن", ashkal: "أشكل" };
  const DBL = { skip: "كمل", double: "دبل", three: "ثري", four: "فور", coffee: "قهوة ☕" };

  const PHRASES = ["السلام عليكم", "هلا والله", "يلا يلا", "العب بسرعه", "كفو يا شريك", "كفو", "شغل نظيف",
                   "وش ذا اللعب", "حظ اوفر", "هاردلك", "مبروك", "نعيدها؟", "صبر صبر", "ههههه", "توكلنا على الله",
                   "الله يعين", "لعبه حلوه", "اسف", "ما قصرت", "تبطي!"];
  const SAY = { pass: "بس", hokm: "حكم", sun: "صن", ashkal: "أشكل" };
  const nameOf = (st, seat) => (seat === st.you ? ((st.me || {}).name || "") : ((st.seats[seat] || {}).name || ""));
  const suitSvg = (s) => `<svg class="rv-suit" viewBox="-11 -11 22 22"><g fill="${C.SUITS[s][2] ? "#e0263f" : "#16161a"}">${C.SHAPE[s]}</g></svg>`;

  // every buy said aloud, the doubles too; the mode shown big once it is bought
  let heardHand = null, heard = 0, shownMode = null, lastDouble = 0;
  function announce(st) {
    const G = st.game; if (!G) return;
    const bids = G.bids || [];
    if (G.hand_no !== heardHand) { heardHand = G.hand_no; heard = A.ready ? 0 : bids.length; lastDouble = G.doubled || 0; }
    for (; heard < bids.length; heard++) {
      const [seat, b] = bids[heard];
      const word = b === "pass" && G.phase === "bid2" ? "ولا" : SAY[b] || "";
      A.sfx(b === "pass" ? "pass" : "bid");
      A.speak(`${nameOf(st, seat)} ${word}`);
    }
    if ((G.doubled || 0) > lastDouble) {
      lastDouble = G.doubled;
      A.sfx("bid");
      A.speak(["", "دبل", "ثري", "فور", "قهوة"][G.doubled] || "");
    }
    const key = G.mode ? `${G.hand_no}` : null;
    if (key && key !== shownMode) {
      shownMode = key;
      if (!A.ready) return;
      const by = `${G.buyer === st.you ? "انت" : nameOf(st, G.buyer)} • اشترى`;
      if (G.mode === "sun") { A.reveal("الشرا", `<div class="rv-text">صن</div>`, by); A.speak(`${nameOf(st, G.buyer)} صن`); }
      else { A.reveal("حكم", suitSvg(G.trump) + `<div class="rv-name">${C.SUITS[G.trump][1]}</div>`, by); A.speak(`${nameOf(st, G.buyer)} حكم ${C.SUITS[G.trump][1]}`); }
    }
  }

  const bidWord = (b, phase) => (b[1] === "pass" && phase === "bid2" ? "ولا" : WORD[b[1]] + (b[2] ? ` ${C.SUITS[b[2]][0]}` : ""));

  function buttons(st) {
    const G = st.game, box = $("bid-buttons");
    box.innerHTML = "";
    let show = false;
    if (G && (G.phase === "bid1" || G.phase === "bid2") && G.turn === st.you && G.bid_options.length) {
      show = true;
      $("bid-title").textContent = G.phase === "bid1" ? "دورك • الشرا" : "دورك • الدور الثاني";
      for (const [b, s] of G.bid_options) {
        const label = b === "pass" && G.phase === "bid2" ? "ولا" : WORD[b] + (s ? ` ${C.SUITS[s][0]}` : "");
        const btn = el("button", b === "pass" ? "ghost" : (s && C.SUITS[s][2] ? "suit red" : "suit"), label);
        btn.onclick = () => { A.haptic("medium"); A.send({ t: "bid", b, suit: s }); };
        box.append(btn);
      }
    } else if (G && G.phase === "double" && G.turn === st.you && G.double_options.length) {
      show = true;
      $("bid-title").textContent = "تدبل؟";
      for (const b of G.double_options) {
        const btn = el("button", b === "skip" ? "ghost" : "", DBL[b]);
        btn.onclick = () => { A.haptic("medium"); A.send({ t: "double", b }); };
        box.append(btn);
      }
    }
    $("bidding").hidden = !show;
  }

  function contract(G) {
    if (!G) return "بانتظار اللاعبين";
    if (G.phase === "bid1" || G.phase === "bid2") return G.phase === "bid1" ? "الشرا" : "الشرا • الدور الثاني";
    if (!G.mode) return "—";
    const m = G.mode === "sun" ? "صن" : `حكم ${C.SUITS[G.trump][0]}`;
    const d = G.doubled ? ` • ${["", "دبل", "ثري", "فور", "قهوة"][G.doubled]}` : "";
    return G.phase === "double" ? `${m} • الدبل؟` : `${m}${d} • أكلات ${G.tricks[0]} - ${G.tricks[1]}`;
  }

  function faceup(G) {
    const old = document.querySelector(".faceup"); if (old) old.remove();
    if (!G || !G.faceup) return;
    const box = el("div", "faceup");
    box.append(C.cardEl(G.faceup), el("span", null, "الورقه المكشوفه"));
    $("table").append(box);
  }

  function render(st) {
    const G = st.game;
    $("contract").textContent = contract(G);
    C.seats(st, {
      tags: (seat) => (G.buyer === seat && G.mode ? [["المشتري", "buyer"]] : G.dealer === seat ? [["الموزع"]] : []),
      bubble: (seat) => {
        if (G.phase === "bid1" || G.phase === "bid2") {
          const said = (G.bids || []).filter((b) => b[0] === seat).pop();
          return said ? bidWord(said, G.phase) : "";
        }
        const pr = (G.projects || {})[String(seat)];
        return pr && pr.length ? pr.join(" + ") : "";
      },
    });
    faceup(G);
    C.trick(st, () => A.st && render(A.st));
    buttons(st);
    C.hand(st);
    announce(st);
  }

  function result(L) {
    if (L.why === "pass") return A.toast("الكل قال بس • توزيع يديد", 2400);
    A.sfx(L.why === "failed" ? "failed" : "made");
    const team = A.teamName(L.team);
    const p = L.points || [0, 0];
    const head = L.why === "kaboot" ? "كبوت! 🔥" : L.why === "made" ? "المشتري جابها ✅" : "خسران ❌";
    A.toast(`${head}\n${A.teamName(0)} +${p[0]} • ${A.teamName(1)} +${p[1]}\n${team} اخذ الجوله`, 3400);
  }

  A.start({ render, result, phrases: PHRASES });
})();
