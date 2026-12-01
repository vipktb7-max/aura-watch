// «بلوت» table: the face-up card and the buying (بس / ولا، حكم، صن، أشكل), the doubling (دبل … قهوة), the
// projects bubbles in the first trick, the hand's result.
(function () {
  "use strict";
  const A = window.Aura, C = A.cards;
  const { $, el } = A;
  const WORD = { pass: "بس", hokm: "حكم", sun: "صن", ashkal: "أشكل" };
  const DBL = { skip: "كمل", double: "دبل", three: "ثري", four: "فور", coffee: "قهوة ☕" };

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
  }

  function result(L) {
    if (L.why === "pass") return A.toast("الكل قال بس • توزيع يديد", 2400);
    const team = A.teamName(L.team);
    const p = L.points || [0, 0];
    const head = L.why === "kaboot" ? "كبوت! 🔥" : L.why === "made" ? "المشتري جابها ✅" : "خسران ❌";
    A.toast(`${head}\n${A.teamName(0)} +${p[0]} • ${A.teamName(1)} +${p[1]}\n${team} اخذ الجوله`, 3400);
  }

  A.start({ render, result });
})();
