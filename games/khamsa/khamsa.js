// «خمسه»: a 10 × 10 board of small cards (every card but the jacks, twice) with four free corners. Tap a card in
// your hand: its squares light up; tap one to put your team's chip there. Each turn starts with drawing a card
// (the deck button). Five in a row is a line; when every card is played, the team with more lines wins.
(function () {
  "use strict";
  const A = window.Aura, C = A.cards;
  const { $, el } = A;
  const TEAM = ["#2f7ff0", "#e23b3b"];
  const TEAM_NAME = ["الازرق", "الاحمر"];
  const TWO_EYED = ["JD", "JC"], ONE_EYED = ["JH", "JS"];
  // the board (games/khamsa.py LAYOUT, the same every game), to show it in the lobby before a game starts
  const LAYOUT = [
    ["*", "5C", "4C", "10H", "5S", "3S", "6C", "4H", "2H", "*"],
    ["10C", "4S", "7S", "7C", "QS", "10D", "3C", "3D", "QC", "6D"],
    ["KH", "3H", "7H", "AS", "5H", "8S", "8D", "9S", "5D", "2S"],
    ["2C", "KD", "6H", "4D", "9H", "2D", "9D", "AC", "AD", "QD"],
    ["7D", "QH", "8C", "9C", "KS", "KC", "8H", "10S", "AH", "6S"],
    ["6S", "AH", "10S", "8H", "KC", "KS", "9C", "8C", "QH", "7D"],
    ["QD", "AD", "AC", "9D", "2D", "9H", "4D", "6H", "KD", "2C"],
    ["2S", "5D", "9S", "8D", "8S", "5H", "AS", "7H", "3H", "KH"],
    ["6D", "QC", "3D", "3C", "10D", "QS", "7C", "7S", "4S", "10C"],
    ["*", "2H", "4H", "6C", "3S", "5S", "10H", "4C", "5C", "*"],
  ];
  const RANK = (c) => (c.slice(0, -1) === "A" ? "A" : c.slice(0, -1));
  let sel = null, lastMove = "", lastLines = -1, lastTurnKey = "", built = false;

  const youSeat = (st) => (st.you != null && st.game && st.you < st.game.players ? st.you : null);

  function buildBoard(layout) {
    const b = $("grid"); b.innerHTML = "";
    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 10; c++) {
        const code = layout[r][c], cell = el("div", "cell");
        cell.dataset.r = r; cell.dataset.c = c;
        if (code === "*") {
          cell.classList.add("free");
          cell.append(el("span", "star", "★"));
        } else {
          const s = C.SUITS[code.slice(-1)];
          cell.classList.add(s[2] ? "red" : "black");
          cell.append(el("span", "rk", RANK(code)), el("span", "st", s[0]));
        }
        cell.append(el("i", "chip-dot"));
        cell.onclick = () => tapCell(r, c);
        b.append(cell);
      }
    }
    built = true;
  }

  function cellAt(r, c) { return $("grid").children[r * 10 + c]; }

  function tapCell(r, c) {
    const st = A.st, G = st && st.game;
    if (!G || !sel || G.turn !== st.you || G.phase !== "play") return;
    const ok = (G.targets[sel] || []).some(([x, y]) => x === r && y === c);
    if (!ok) { A.haptic("light"); return; }
    A.haptic("medium");
    A.send({ t: "place", card: sel, cell: [r, c] });
    sel = null;
  }

  // the squares a card goes on, for the light when it isn't your turn (just to look)
  function squaresOf(layout, card) {
    const out = [];
    for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) if (layout[r][c] === card) out.push([r, c]);
    return out;
  }

  function drawBoard(st) {
    const G = st.game;
    if (!G) {                                                        // the lobby: the board, empty
      if (!built) buildBoard(LAYOUT);
      if (built) for (const cell of $("grid").children) cell.className = cell.className.replace(/ ?(t0|t1|on|lock|target|kill|last|look)/g, "");
      return;
    }
    if (!built) buildBoard(G.layout);
    const myTurn = G.turn === st.you && G.phase === "play";
    const tg = new Set(), look = new Set();
    if (sel && myTurn) for (const [r, c] of G.targets[sel] || []) tg.add(`${r}:${c}`);
    else if (sel && !TWO_EYED.includes(sel) && !ONE_EYED.includes(sel)) for (const [r, c] of squaresOf(G.layout, sel)) look.add(`${r}:${c}`);
    const locked = new Map();
    G.lines.forEach((cells, i) => cells.forEach(([r, c]) => locked.set(`${r}:${c}`, G.line_teams[i])));
    const last = G.last && G.last.cell ? `${G.last.cell[0]}:${G.last.cell[1]}` : "";
    const kill = sel && ONE_EYED.includes(sel);
    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 10; c++) {
        const v = G.board[r][c], cell = cellAt(r, c), k = `${r}:${c}`;
        cell.classList.toggle("on", v >= 0);
        cell.classList.toggle("t0", v === 0);
        cell.classList.toggle("t1", v === 1);
        cell.classList.toggle("lock", locked.has(k));
        cell.classList.toggle("target", tg.has(k) && !kill);
        cell.classList.toggle("kill", tg.has(k) && !!kill);
        cell.classList.toggle("look", look.has(k));
        cell.classList.toggle("last", k === last && G.last.kind === "place");
        cell.classList.toggle("gone", k === last && G.last.kind === "remove");
      }
    }
  }

  // the players: a chip per chair with its team's colour; in the lobby the empty chairs to sit on
  function players(st) {
    const G = st.game, box = $("players"); box.innerHTML = "";
    const n = G ? G.players : st.seats.length;
    for (let seat = 0; seat < n; seat++) {
      const p = st.seats[seat], t = seat % 2;
      if (!p) {
        if (G) continue;
        const b = el("button", "sit", `${st.you == null ? "اجلس • " : ""}${TEAM_NAME[t]} ${seat + 1}`);
        b.style.borderColor = TEAM[t];
        b.onclick = () => { A.haptic(); A.send({ t: "sit", seat }); };
        box.append(b);
        continue;
      }
      const chip = el("div", "pl");
      chip.style.borderColor = TEAM[t];
      const av = A.avatar(p);
      if (G && G.turn === seat && G.phase !== "over") { chip.classList.add("turn"); av.append(A.ring()); }
      const dot = el("span", "dot"); dot.style.background = TEAM[t];
      const count = G ? ` • ${G.counts[seat]}🂠` : "";
      chip.append(av, dot, el("span", "name", (seat === st.you ? "انت" : p.name) + (p.ai ? " • AI" : "") + count));
      box.append(chip);
    }
  }

  function hand(st) {
    const G = st.game, box = $("hand"); box.innerHTML = "";
    if (!G || !G.hand) return;
    const myTurn = G.turn === st.you && G.phase === "play";
    const dead = new Set(G.dead || []);
    for (const c of G.hand) {
      const e = C.cardEl(c);
      const can = myTurn && (G.targets[c] || []).length > 0;
      if (myTurn) e.classList.add(can ? "legal" : "dim");
      if (sel === c) e.classList.add("sel");
      e.onclick = () => { sel = sel === c ? null : c; A.haptic(); render(A.st); };
      box.append(e);
    }
  }

  function actions(st) {
    const G = st.game, box = $("moves"); box.innerHTML = "";
    const myTurn = G && G.turn === st.you && G.phase === "play";
    if (myTurn && G.must_draw) {
      const b = el("button", "swap draw", `اسحب ورقه 🂠 ( الباقي ${G.deck} )`);
      b.onclick = () => { A.haptic("medium"); A.sfx("card"); A.send({ t: "draw" }); };
      box.append(b);
    }
    if (myTurn && sel && G.can_swap && (G.dead || []).includes(sel)) {
      const b = el("button", "swap", "بدّل الورقه الميته ♻️");
      b.onclick = () => { A.haptic("medium"); A.send({ t: "dead", card: sel }); sel = null; };
      box.append(b);
    }
    if (myTurn && G.stuck) {
      const b = el("button", "swap", "ما عندك حركه • مرر الدور");
      b.onclick = () => { A.haptic("medium"); A.send({ t: "pass" }); };
      box.append(b);
    }
    box.hidden = !box.children.length;
  }

  function hint(st) {
    const G = st.game;
    if (!G) return st.you == null ? "اختار كرسي • ( 1 و3 و5 الازرق، 2 و4 و6 الاحمر )" : "بانتظار باقي اللاعبين…";
    if (G.phase !== "play") return "";
    const myTurn = G.turn === st.you;
    if (!myTurn) {
      const who = st.seats[G.turn];
      return who ? `دور ${who.name}` : "";
    }
    if (G.must_draw) return "دورك • اسحب ورقه اول";
    if (G.stuck) return "ما عندك ولا حركه";
    if (!sel) return "دورك • اختار ورقه";
    if (TWO_EYED.includes(sel) || ONE_EYED.includes(sel)) return (G.targets[sel] || []).length ? "اختار مربع" : "ما تقدر تلعبها الحين";
    if ((G.dead || []).includes(sel)) return G.can_swap ? "الورقه ميته ( مربعاتها مليانه ) • بدلها" : "ورقه ميته • بدلت وحده هالدور";
    return "اختار مربعها اللي يلمع";
  }

  const PHRASES = ["السلام عليكم", "هلا والله", "يلا يلا", "العب بسرعه", "كفو يا شريك", "كفو", "سكّرها عليه!",
                   "وش ذا اللعب", "حظ اوفر", "هاردلك", "مبروك", "نعيدها؟", "صبر صبر", "ههههه", "انتبه للخط!",
                   "الله يعين", "لعبه حلوه", "اسف", "ما قصرت", "تبطي!"];

  function render(st) {
    const G = st.game;
    const myTurn = G && G.turn === st.you && G.phase === "play";
    if (G && sel && (!G.hand || G.hand.indexOf(sel) < 0)) sel = null;
    drawBoard(st);
    players(st);
    hand(st);
    actions(st);
    $("contract").textContent = hint(st);
    $("target").textContent = G ? `اكثر خطوط يفوز • الورق الباقي ${G.deck}` : "تخلص لين يخلص الورق • اكثر خطوط يفوز";
    const turnKey = G ? `${G.turn}.${G.counts.join("")}.${G.deck}` : "";
    if (myTurn && turnKey !== lastTurnKey) { A.sfx("turn"); A.haptic("light"); }
    lastTurnKey = turnKey;
    if (G) {
      if (lastLines >= 0 && G.lines.length > lastLines) {
        const t = G.line_teams[G.line_teams.length - 1];
        A.sfx(t === A.myTeam() ? "made" : "failed");
        A.toast(`خط ${t === A.myTeam() ? "لكم" : `لـ${TEAM_NAME[t]}`}! ( صار عندهم ${G.scores[t]} )`, 1800);
      }
      lastLines = G.lines.length;
      const key = JSON.stringify(G.last);
      if (G.last && key !== lastMove) {
        if (lastMove) {
          const kind = G.last.kind;
          A.sfx(kind === "remove" ? "remove" : kind === "place" ? "place" : kind === "draw" ? "card" : "pass");
          const who = st.seats[G.last.seat];
          if (who && G.last.seat !== st.you) {
            const what = kind === "remove" ? "شال قطعه" : kind === "dead" ? "بدّل ورقه ميته" : kind === "pass" ? "مرر" : kind === "draw" ? "سحب ورقه" : "حط قطعته";
            A.toast(`${who.name} ${what}`, 1300);
          }
        }
        lastMove = key;
      }
    } else { lastLines = -1; lastMove = ""; }
  }

  A.start({ render, phrases: PHRASES });
})();
