// Aura games: what every table shares. The connection to the games server, who you are (Telegram), the
// watchers' eye, the score bar («لنا / لهم» + «قيم»), the end screen with «نعيدها», notices and toasts.
// A game page calls Aura.start({ render(st), name }) and draws its own table.
(function () {
  "use strict";
  const tg = window.Telegram && window.Telegram.WebApp;
  const qs = new URLSearchParams(location.search);
  const $ = (id) => document.getElementById(id);
  if (tg) { tg.ready(); tg.expand(); try { tg.setHeaderColor("#0b0d18"); tg.setBackgroundColor("#0b0d18"); } catch (e) { /* old */ } }

  // «g-<room>_<tunnel>»: the room, and today's address of the games server (free Cloudflare tunnel)
  const startParam = (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) || "";
  const body = startParam.indexOf("g-") === 0 ? startParam.slice(2) : "";
  const cut = body.indexOf("_");
  const roomId = (cut > 0 ? body.slice(0, cut) : body) || qs.get("room") || "";
  const tunnel = cut > 0 ? body.slice(cut + 1) : "";
  // a fixed address (servers.js, written from GAMES_URL when the page is published) beats the free tunnel's
  const fixed = (window.AURA_SERVERS && window.AURA_SERVERS.games) || "";
  const server = qs.get("api") || (tunnel ? `${tunnel}.trycloudflare.com` : (fixed || location.host));
  const init = (tg && tg.initData) || "";
  const guest = qs.get("guest") || "";

  const A = { st: null, offset: 0, tg };
  let ws = null, retry = 800, toastTimer = null, lastHand = -1, game = null;

  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function notice(t) { $("notice-text").textContent = t; $("notice").hidden = !t; }
  function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
  function haptic(kind) { try { tg && tg.HapticFeedback && tg.HapticFeedback.impactOccurred(kind || "light"); } catch (e) { /* none */ } }
  function toast(text, ms) {
    const t = $("toast"); t.textContent = text; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms || 2600);
  }
  const you = () => (A.st && A.st.you != null ? A.st.you : 0);
  const myTeam = () => (A.st && A.st.you != null ? A.st.you % 2 : -1);
  const teamName = (t) => (myTeam() < 0 ? (t === 0 ? "فريق ١" : "فريق ٢") : (t === myTeam() ? "لنا" : "لهم"));
  function avatar(p, cls) {
    const a = el("div", cls || "avatar", p.photo ? "" : ((p.name || "?").trim().charAt(0) || "?"));
    if (p.photo) a.style.backgroundImage = `url("${String(p.photo).replace(/["\\\s]/g, "")}")`;
    if (p.tier) a.classList.add(`tier-${p.tier}`);                    // the frame of his level
    if (p.lv) a.append(el("b", "lv", String(p.lv)));
    return a;
  }
  // a timer ring around whoever must move (the server's deadline, corrected for the phone's clock)
  let rings = [];
  function ring() {
    const svgNS = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(svgNS, "svg"); s.setAttribute("class", "ring"); s.setAttribute("viewBox", "0 0 58 58");
    const c = document.createElementNS(svgNS, "circle"); c.setAttribute("cx", "29"); c.setAttribute("cy", "29"); c.setAttribute("r", "26");
    const len = 2 * Math.PI * 26; c.style.strokeDasharray = String(len);
    s.append(c); rings.push([c, len]);
    return s;
  }
  setInterval(() => {
    const st = A.st; if (!st) return;
    const total = (st.turn_time || 30) * 1000;
    const left = Math.max(0, st.deadline * 1000 - (Date.now() + A.offset)) / total;
    rings = rings.filter(([c]) => c.isConnected);
    for (const [c, len] of rings) c.style.strokeDashoffset = String(len * (1 - Math.min(1, left)));
  }, 250);

  // ---------------------------------------------------------------- the frame around every table
  function renderBar() {
    const st = A.st, G = st.game;
    const scores = (G && G.scores) || [0, 0];
    $("s0").textContent = scores[0]; $("s1").textContent = scores[1];
    for (const t of [0, 1]) {
      document.querySelector(`.team.t${t}`).classList.toggle("mine", myTeam() === t);
      $(`tn${t}`).textContent = teamName(t);
      $(`q${t}`).textContent = (st.series || [0, 0])[t];
    }
  }
  function renderMe() {
    const box = $("me-line"); box.innerHTML = "";
    const me = A.st.me || {};
    if (!me.name) return;
    if (me.photo) { const i = el("img"); i.src = me.photo; i.alt = ""; box.append(i); }
    box.append(el("span", null, A.st.you == null ? `داخل باسم ${me.name} • تتفرج` : `داخل باسم ${me.name}`));
    const lv = A.st.you != null && A.st.levels && A.st.levels[String(A.st.you)];
    const b = el("button", "prof-btn", lv ? `مستوى ${lv.level} • حسابي` : "حسابي");
    b.onclick = () => send({ t: "profile" });
    box.append(b);
  }
  function renderWatchers() {
    const list = $("watch-list"); list.innerHTML = "";
    const w = A.st.watchers || [];
    if (!w.length) { list.append(el("div", "empty", "ما في احد يتفرج الحين")); return; }
    for (const p of w) { const row = el("div", "who"); row.append(avatar(p), el("span", null, p.name)); list.append(row); }
  }
  function renderStart() {
    const b = $("start"); if (!b) return;
    b.hidden = !A.st.can_start;
  }
  function renderOver() {
    const st = A.st, G = st.game;
    $("over").hidden = true;
    if (G && G.phase === "over") {
      $("over").hidden = false;
      const mine = myTeam() === G.winner;
      $("over-text").textContent = myTeam() < 0 ? `فاز ${teamName(G.winner)}` : (mine ? "فزتوا! 🎉" : "خسرتوا هالمره");
      $("over-score").textContent = `${teamName(0)} ${G.scores[0]} - ${G.scores[1]} ${teamName(1)}`;
      const q = st.series || [0, 0];
      $("over-series").textContent = `القيم بهالغرفه ↤︎ ${teamName(0)} ${q[0]} - ${q[1]} ${teamName(1)}`;
      $("again").hidden = st.you == null || st.closed;
    } else if (st.closed) {
      $("over").hidden = false; $("over-text").textContent = "انتهت اللعبه";
      $("over-score").textContent = ""; $("over-series").textContent = ""; $("again").hidden = true;
    }
  }
  // ---------------------------------------------------------------- the player's account (one for every game)
  const sheet = el("section", null); sheet.id = "profile"; sheet.hidden = true;
  document.getElementById("app").append(sheet);
  sheet.onclick = (e) => { if (e.target === sheet) sheet.hidden = true; };
  function showProfile(c) {
    sheet.innerHTML = "";
    const box = el("div", "sheet prof");
    const me = (A.st && A.st.me) || {};
    const head = el("div", "prof-head");
    head.append(avatar({ name: c.name || me.name, photo: me.photo, tier: c.tier, lv: c.level }, "avatar big"));
    const who = el("div");
    who.append(el("div", "prof-name", c.name || me.name || ""), el("div", "prof-title", `${c.title} • اطار ${c.tier_name}`));
    head.append(who);
    const bar = el("div", "xpbar"); const fill = el("i"); fill.style.width = `${Math.round(100 * c.into / c.need)}%`; bar.append(fill);
    const stats = el("div", "prof-stats", `المستوى ${c.level} • ${c.into}/${c.need} XP • فوز ${c.wins} من ${c.games}${c.streak > 1 ? ` • 🔥${c.streak}` : ""}`);
    const badges = el("div", "badges");
    if (!c.badges.length) badges.append(el("span", "empty", "ما عندك اوسمه للحين • فز واجمعها"));
    for (const [icon, name] of c.badges) { const b = el("span", "badge", icon); b.title = name; b.append(el("small", null, name)); badges.append(b); }
    const per = el("div", "per-game");
    const NAMES = { hokm: "حكم", baloot: "بلوت", jackaroo: "جاكارو", carrom: "كيرم", ludo: "لودو" };
    for (const k in c.per_game) per.append(el("span", null, `${NAMES[k] || k} ${c.per_game[k].w}/${c.per_game[k].g}`));
    const close = el("button", "ghost wide", "تم"); close.onclick = () => { sheet.hidden = true; };
    box.append(el("div", "sheet-title", "حسابي بالالعاب"), head, bar, stats, el("div", "sub", "الاوسمه"), badges,
               el("div", "sub", "فوز من لعب بكل لعبه"), per, close);
    sheet.append(box); sheet.hidden = false;
  }
  let rewarded = "";
  function renderReward() {
    const r = A.st.reward, G = A.st.game;
    if (!r || !G) return;
    const key = `${A.st.room}.${(A.st.series || []).join("-")}`;
    if (key === rewarded) return;
    rewarded = key;
    let t = `+${r.xp} XP${r.up ? `\n⬆️ صرت مستوى ${r.level}!` : ""}`;
    for (const [icon, name] of r.badges || []) t += `\n${icon} وسام يديد: ${name}`;
    setTimeout(() => toast(t, 4200), 900);
  }

  function render() {
    const st = A.st;
    for (const k in (st.levels || {})) {                               // each seat's level and frame
      const s = st.seats[+k]; if (s) { s.lv = st.levels[k].level; s.tier = st.levels[k].tier; }
    }
    renderBar(); renderMe(); renderStart(); renderReward();
    $("eye-n").textContent = (st.watchers || []).length;
    if (!$("watchers").hidden) renderWatchers();
    game.render(st);
    const G = st.game;
    if (G && G.hand_no != null && G.hand_no !== lastHand) {
      if (lastHand >= 0 && G.last && game.result) game.result(G.last);
      lastHand = G.hand_no;
    }
    renderOver();
  }

  function connect() {
    if (!roomId) return notice("افتح اللعبه من زر «العب» في القروب");
    const proto = (tunnel || location.protocol === "https:") ? "wss" : "ws";
    let url = `${proto}://${server}/ws?room=${encodeURIComponent(roomId)}&init=${encodeURIComponent(init)}`;
    if (guest) url += `&guest=${encodeURIComponent(guest)}`;
    ws = new WebSocket(url);
    ws.onopen = () => { retry = 800; notice(""); send({ t: "ping" }); };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === "pong") { A.offset = m.now * 1000 - Date.now(); return; }
      if (m.t === "error") {
        if (m.why === "room" || m.why === "auth") {
          ws.onclose = null;
          return notice(m.why === "room" ? "هذي اللعبه انتهت" : "افتح اللعبه من زر البوت في القروب");
        }
        return toast(m.why, 1800);
      }
      if (m.t === "state") { A.st = m; A.busy = false; render(); }
      if (m.t === "profile") showProfile(m);
    };
    ws.onclose = () => { notice("انقطع الاتصال… يرجع بروحه"); setTimeout(connect, retry); retry = Math.min(retry * 2, 8000); };
  }

  function start(g) {
    game = g;
    $("again").onclick = () => { haptic("medium"); send({ t: "again" }); };
    $("over-close").onclick = () => { send({ t: "leave" }); setTimeout(() => { if (tg) tg.close(); }, 150); };
    $("eye").onclick = () => { renderWatchers(); $("watchers").hidden = false; };
    $("watch-close").onclick = () => { $("watchers").hidden = true; };
    $("watchers").onclick = (e) => { if (e.target === $("watchers")) $("watchers").hidden = true; };
    if ($("start")) $("start").onclick = () => { haptic("medium"); send({ t: "start" }); };
    connect();
  }

  Object.assign(A, { $, el, send, haptic, toast, notice, you, myTeam, teamName, avatar, ring, start });
  window.Aura = A;
})();
