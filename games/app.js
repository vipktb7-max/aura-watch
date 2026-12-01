// «حكم» table. The server decides everything; this page shows the table and sends taps.
// You sit at the bottom; the next player (play goes to the right) is on your right, your partner on top.
(function () {
  "use strict";
  const tg = window.Telegram && window.Telegram.WebApp;
  const qs = new URLSearchParams(location.search);
  const $ = (id) => document.getElementById(id);
  if (tg) { tg.ready(); tg.expand(); try { tg.setHeaderColor("#0b0d18"); tg.setBackgroundColor("#0b0d18"); } catch (e) { /* old */ } }

  // «g-<room>_<tunnel>»: the room, and today's address of the games server (free Cloudflare tunnel)
  const start = (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) || "";
  const body = start.indexOf("g-") === 0 ? start.slice(2) : "";
  const cut = body.indexOf("_");
  const roomId = (cut > 0 ? body.slice(0, cut) : body) || qs.get("room") || "";
  const tunnel = cut > 0 ? body.slice(cut + 1) : "";
  const server = qs.get("api") || (tunnel ? `${tunnel}.trycloudflare.com` : location.host);
  const init = (tg && tg.initData) || "";
  const guest = qs.get("guest") || "";

  const SUITS = { S: ["♠", "سبيت", false], H: ["♥", "هاس", true], D: ["♦", "ديمن", true], C: ["♣", "شريها", false] };
  const POS = ["bottom", "right", "top", "left"];
  let ws = null, st = null, offset = 0, retry = 800, pickN = null, pickS = null, lastHand = -1;
  let toastTimer = null, sending = false, lastBuzz = "";

  // ---------------------------------------------------------------- connection
  function notice(t) { $("notice-text").textContent = t; $("notice").hidden = !t; }
  function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
  function connect() {
    if (!roomId) return notice("افتح اللعبه من زر «العب» في القروب");
    const proto = (tunnel || location.protocol === "https:") ? "wss" : "ws";
    let url = `${proto}://${server}/ws?room=${encodeURIComponent(roomId)}&init=${encodeURIComponent(init)}`;
    if (guest) url += `&guest=${encodeURIComponent(guest)}`;
    ws = new WebSocket(url);
    ws.onopen = () => { retry = 800; notice(""); send({ t: "ping" }); };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === "pong") { offset = m.now * 1000 - Date.now(); return; }
      if (m.t === "error") {
        if (m.why === "room" || m.why === "auth") {
          ws.onclose = null;
          return notice(m.why === "room" ? "هذي اللعبه انتهت" : "افتح اللعبه من زر البوت في القروب");
        }
        return toast(m.why, 1800);
      }
      if (m.t === "state") { sending = false; st = m; render(); }
    };
    ws.onclose = () => { notice("انقطع الاتصال… يرجع بروحه"); setTimeout(connect, retry); retry = Math.min(retry * 2, 8000); };
  }

  // ---------------------------------------------------------------- helpers
  const g = () => st && st.game;
  const you = () => (st && st.you != null ? st.you : 0);
  const posOf = (seat) => POS[(seat - you() + 4) % 4];
  const myTeam = () => (st && st.you != null ? st.you % 2 : -1);
  // seated: your team is «لنا», the other «لهم» (like the paper score sheet); watching: فريق ١ / ٢
  const teamName = (t) => (myTeam() < 0 ? (t === 0 ? "فريق ١" : "فريق ٢") : (t === myTeam() ? "لنا" : "لهم"));
  function avatar(p, cls) {
    const a = el("div", cls || "avatar", p.photo ? "" : ((p.name || "?").trim().charAt(0) || "?"));
    if (p.photo) a.style.backgroundImage = `url("${String(p.photo).replace(/["\\\s]/g, "")}")`;
    return a;
  }
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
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
  function haptic(kind) { try { tg && tg.HapticFeedback && tg.HapticFeedback.impactOccurred(kind || "light"); } catch (e) { /* none */ } }
  function toast(text, ms) {
    const t = $("toast"); t.textContent = text; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms || 2600);
  }
  function bidLabel(n, s) {
    if (!n) return "طاف";
    const name = n === 5 ? "ملزوم" : n === 8 ? "توح" : n === 9 ? "لارنس" : String(n);
    return s ? `${name} ${SUITS[s][0]}` : name;
  }

  // ---------------------------------------------------------------- drawing
  function render() {
    const G = g();
    $("over").hidden = true;
    renderBar(G);
    renderSeats(G);
    renderTrick(G);
    renderBidding(G);
    renderHand(G);
    $("bound").hidden = !(G && G.can_bound);
    renderMe();
    renderEye();
    if (G && G.hand_no !== lastHand) {
      if (lastHand >= 0 && G.last) showResult(G.last);
      lastHand = G.hand_no;
    }
    if (G && G.phase === "over") showOver(G);
    else if (st.closed) {
      $("over").hidden = false; $("over-text").textContent = "انتهت اللعبه"; $("over-score").textContent = "";
      $("over-series").textContent = ""; $("again").hidden = true;
    }
  }
  function renderBar(G) {
    $("s0").textContent = G ? G.scores[0] : 0;
    $("s1").textContent = G ? G.scores[1] : 0;
    document.querySelector(".team.t0").classList.toggle("mine", myTeam() === 0);
    document.querySelector(".team.t1").classList.toggle("mine", myTeam() === 1);
    $("tn0").textContent = teamName(0); $("tn1").textContent = teamName(1);
    const q = st.series || [0, 0];
    $("q0").textContent = q[0]; $("q1").textContent = q[1];
    let c = "بانتظار اللاعبين";
    if (G && G.phase === "bid") c = "المزايده";
    if (G && G.phase === "play") {
      const bt = G.buyer % 2;
      c = `${bidLabel(G.contract, G.trump)}${G.bound ? " • باوند" : ""} • أكلات ${G.tricks[bt]} من ${G.bound ? 9 : G.contract}`;
    }
    $("contract").textContent = c;
  }
  function renderSeats(G) {
    for (let seat = 0; seat < 4; seat++) {
      const box = document.querySelector(`.seat[data-pos="${posOf(seat)}"]`);
      box.innerHTML = ""; box.className = `seat${seat % 2 === (myTeam() < 0 ? 0 : myTeam()) ? " us" : ""}`;
      const p = st.seats[seat];
      if (!p) {
        if (!G && st.you == null) {
          const b = el("button", "sit", `اجلس هنا\nكرسي ${seat + 1}`);
          b.onclick = () => { haptic(); send({ t: "sit", seat }); };
          box.append(b);
        } else if (!G && st.you != null) {
          const b = el("button", "sit", `كرسي ${seat + 1}`);
          b.onclick = () => send({ t: "sit", seat });
          box.append(b);
        }
        continue;
      }
      const av = avatar(p);
      if (G && G.turn === seat && G.phase !== "over") { box.classList.add("turn"); av.append(ring()); }
      box.append(av, el("div", "name", (seat === st.you ? "انت" : p.name) + (p.bot ? " 🤖" : "")));
      if (G) {
        if (G.buyer === seat && G.phase === "play") box.append(el("span", "tag buyer", "المشتري"));
        else if (G.dealer === seat) box.append(el("span", "tag", "الموزع"));
        const said = (G.bids || []).filter((b) => b[0] === seat).pop();
        if (G.phase === "bid" && said) box.append(el("span", "bubble", bidLabel(said[1], said[2])));
        if (seat !== st.you) {
          const backs = el("div", "backs");
          for (let i = 0; i < Math.min(G.counts[seat], 9); i++) backs.append(el("i"));
          box.append(backs);
        }
      }
    }
    $("center-note").textContent = !G ? (st.you == null ? "اختار كرسي ( 1 و3 فريق، 2 و4 فريق )" : "بانتظار باقي اللاعبين…") : "";
  }
  function ring() {
    const svgNS = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(svgNS, "svg"); s.setAttribute("class", "ring"); s.setAttribute("viewBox", "0 0 58 58");
    const c = document.createElementNS(svgNS, "circle"); c.setAttribute("cx", "29"); c.setAttribute("cy", "29"); c.setAttribute("r", "26");
    const len = 2 * Math.PI * 26; c.style.strokeDasharray = String(len);
    s.append(c); ringEls.push([c, len]);
    return s;
  }
  let ringEls = [];
  function tickRings() {
    if (!st) return;
    const left = Math.max(0, st.deadline * 1000 - (Date.now() + offset)) / 30000;
    ringEls = ringEls.filter(([c]) => c.isConnected);
    for (const [c, len] of ringEls) c.style.strokeDashoffset = String(len * (1 - Math.min(1, left)));
  }
  setInterval(tickRings, 250);

  let shownTrick = "", holdUntil = 0, holdTimer = null;
  function renderTrick(G) {
    const box = $("trick"); box.innerHTML = "";
    if (!G) return;
    let cards = G.trick, winner = null;
    const L = G.last_trick;
    if (L && L.id !== shownTrick && !G.trick.length) {            // a trick just ended: show it for a moment
      shownTrick = L.id; holdUntil = Date.now() + 1500;
      clearTimeout(holdTimer); holdTimer = setTimeout(() => st && render(), 1550);
    }
    if (!G.trick.length && L && Date.now() < holdUntil) { cards = L.cards; winner = L.winner; }
    for (const [seat, c] of cards) {
      const e = cardEl(c); e.dataset.pos = posOf(seat);
      if (winner === seat) e.classList.add("won");
      box.append(e);
    }
  }
  function renderHand(G) {
    const box = $("hand"); box.innerHTML = "";
    if (!G || !G.hand) return;
    const legal = new Set(G.legal || []);
    for (const c of G.hand) {
      const e = cardEl(c);
      if (G.phase === "play" && legal.size) e.classList.add(legal.has(c) ? "legal" : "dim");
      if (legal.has(c)) e.onclick = () => { if (sending) return; sending = true; haptic("medium"); send({ t: "play", card: c }); };
      box.append(e);
    }
    const key = `${G.hand_no}.${G.trick_no}.${G.trick.length}`;
    if (G.turn === st.you && G.phase !== "over" && key !== lastBuzz) { lastBuzz = key; haptic("light"); }
  }
  function renderBidding(G) {
    const show = !!(G && G.phase === "bid" && G.turn === st.you && G.bid_options && G.bid_options.length);
    $("bidding").hidden = !show;
    if (!show) { pickN = pickS = null; return; }
    const opts = G.bid_options.map((o) => `${o[0]}:${o[1]}`);
    const nums = [...new Set(G.bid_options.filter((o) => o[0]).map((o) => o[0]))];
    const numBox = $("bid-nums"); numBox.innerHTML = "";
    for (const n of nums) {
      const b = el("button", pickN === n ? "on" : "", bidLabel(n));
      b.onclick = () => { pickN = n; renderBidding(G); };
      numBox.append(b);
    }
    const suitBox = $("bid-suits"); suitBox.innerHTML = "";
    for (const s of "SHDC") {
      const b = el("button", `suit${SUITS[s][2] ? " red" : ""}${pickS === s ? " on" : ""}`, SUITS[s][0]);
      b.append(el("small", null, SUITS[s][1]));
      b.onclick = () => { pickS = s; renderBidding(G); };
      suitBox.append(b);
    }
    $("bid-go").disabled = !(pickN && pickS && opts.includes(`${pickN}:${pickS}`));
    $("bid-pass").hidden = !opts.includes("0:null");
  }
  $("bid-go").onclick = () => { if (pickN && pickS) { haptic("medium"); send({ t: "bid", n: pickN, suit: pickS }); } };
  $("bid-pass").onclick = () => { haptic(); send({ t: "bid", n: 0, suit: null }); };
  $("bound").onclick = () => { haptic("heavy"); send({ t: "bound" }); };
  $("over-close").onclick = () => { send({ t: "leave" }); setTimeout(() => { if (tg) tg.close(); }, 150); };
  $("again").onclick = () => { haptic("medium"); send({ t: "again" }); };
  $("eye").onclick = () => { renderWatchers(); $("watchers").hidden = false; };
  $("watch-close").onclick = () => { $("watchers").hidden = true; };
  $("watchers").onclick = (e) => { if (e.target === $("watchers")) $("watchers").hidden = true; };

  function renderMe() {
    const box = $("me-line"); box.innerHTML = "";
    const me = st.me || {};
    if (!me.name) return;
    if (me.photo) { const i = el("img"); i.src = me.photo; i.alt = ""; box.append(i); }
    box.append(el("span", null, st.you == null ? `داخل باسم ${me.name} • تتفرج` : `داخل باسم ${me.name}`));
  }
  function renderEye() { $("eye-n").textContent = (st.watchers || []).length; if (!$("watchers").hidden) renderWatchers(); }
  function renderWatchers() {
    const list = $("watch-list"); list.innerHTML = "";
    const w = st.watchers || [];
    if (!w.length) { list.append(el("div", "empty", "ما في احد يتفرج الحين")); return; }
    for (const p of w) { const row = el("div", "who"); row.append(avatar(p), el("span", null, p.name)); list.append(row); }
  }

  function showResult(L) {
    const team = teamName(L.team);
    let text;
    if (L.why === "burn") text = `انحرق الجوكر 🔥\n${team} +${L.points}`;
    else if (L.game) text = `${L.why === "made" ? "لارنس ناجح" : "انكسر اللارنس"}\n${team} فاز باللعبه`;
    else text = `${L.why === "made" ? "تم الطلب ✅" : "انكسر الطلب ❌"}\n${team} +${L.points}`;
    toast(text, 3200);
  }
  function showOver(G) {
    $("over").hidden = false;
    const mine = myTeam() === G.winner;
    $("over-text").textContent = myTeam() < 0 ? `فاز ${teamName(G.winner)}` : (mine ? "فزتوا! 🎉" : "خسرتوا هالمره");
    $("over-score").textContent = `${teamName(0)} ${G.scores[0]} - ${G.scores[1]} ${teamName(1)}`;
    const q = st.series || [0, 0];
    $("over-series").textContent = `القيم بهالغرفه ↤︎ ${teamName(0)} ${q[0]} - ${q[1]} ${teamName(1)}`;
    $("again").hidden = st.you == null;
  }

  connect();
})();
