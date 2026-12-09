// Aura games: what every table shares. The connection to the games server, who you are (Telegram), the
// watchers' eye, the score bar («لنا / لهم» + «قيم»), the end screen with «نعيدها», notices and toasts, the sounds
// (made in the browser, no files), spoken lines, the quick chat (emoji + ready phrases), push-to-talk voice, and
// «انهاء الجلسه» (the room ends when most of the table presses it).
// A game page calls Aura.start({ render(st), name }) and draws its own table.
(function () {
  "use strict";
  const tg = window.Telegram && window.Telegram.WebApp;
  const qs = new URLSearchParams(location.search);

  // the Aura emblem printed on every table (the logo over its name), drawn once and used anywhere with
  // <use href="#aura-emblem">: on the felt of the card games and in the middle of the boards
  (function emblem() {
    const NS = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(NS, "svg");
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("style", "position:absolute;width:0;height:0;overflow:hidden");
    s.innerHTML =
      '<symbol id="aura-emblem" viewBox="0 0 120 80">' +
      '<g transform="translate(36 2)" stroke-linejoin="round" stroke-width="2.2" fill="currentColor" stroke="currentColor">' +
      '<path d="M3.5 37 L24 3.5 L28.8 11.3 L13.2 37 Z" opacity=".7"/>' +
      '<path d="M24 3.5 L44.5 37 L34.8 37 L19.2 11.3 Z"/>' +
      '<path d="M39.5 2 L40.4 4.6 L43 5.5 L40.4 6.4 L39.5 9 L38.6 6.4 L36 5.5 L38.6 4.6 Z" stroke="none"/></g>' +
      '<path d="M22 50.5 H98" stroke="currentColor" stroke-width=".8" opacity=".55"/>' +
      '<text x="60" y="72" text-anchor="middle" fill="currentColor" ' +
      'style="font:600 22px Outfit,system-ui,sans-serif;letter-spacing:5px">AURA</text></symbol>';
    (document.body || document.documentElement).prepend(s);
  })();
  const $ = (id) => document.getElementById(id);
  // a drag on the table (aiming in carrom, a card, the board) must not pull the game closed: Telegram's swipe-down
  // to close is turned off while a game is open (Bot API 7.7+)
  if (tg) { try { if (tg.disableVerticalSwipes) tg.disableVerticalSwipes(); } catch (e) { /* old Telegram */ } }
  // the page follows the height really seen (Telegram's visible area, or the window), on every phone, tablet and computer
  function sizePage() {
    const v = tg && tg.viewportStableHeight > 100 ? tg.viewportStableHeight : 0;
    const h = Math.round(v ? Math.min(v, window.innerHeight) : window.innerHeight);
    if (h > 100) document.documentElement.style.setProperty("--app-h", `${h}px`);
  }
  sizePage();
  window.addEventListener("resize", sizePage);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", sizePage);
  if (tg) { try { tg.onEvent("viewportChanged", sizePage); } catch (e) { /* old Telegram */ } }
  if (tg) { tg.ready(); tg.expand(); try { tg.setHeaderColor("#0b0d18"); tg.setBackgroundColor("#0b0d18"); } catch (e) { /* old */ } }

  // «g-<room>»: the room (an old button's «_…» tail is ignored); the games server's fixed address comes from
  // servers.js (written from GAMES_URL when the page is published)
  const startParam = (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) || "";
  const body = startParam.indexOf("g-") === 0 ? startParam.slice(2) : "";
  const cut = body.indexOf("_");
  const roomId = (cut > 0 ? body.slice(0, cut) : body) || qs.get("room") || "";
  const fixed = (window.AURA_SERVERS && window.AURA_SERVERS.games) || "";
  const server = qs.get("api") || fixed || location.host;
  const init = (tg && tg.initData) || "";
  const guest = qs.get("guest") || "";

  const A = { st: null, offset: 0, tg };
  let ws = null, retry = 800, toastTimer = null, lastHand = -1, game = null, slowTimer = null;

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
  // the verb agrees with who did it: v(seat, "فاز", "فزت") («انت فاز» is wrong Arabic)
  const v = (seat, he, you) => (A.st && seat === A.st.you ? you : he);
  // a team did it: «فزنا» / «فازوا», or «فريق ١ فاز» for someone watching
  const teamDid = (t, us, them, one) => (myTeam() < 0 ? `${teamName(t)} ${one}` : t === myTeam() ? us : them);
  function avatar(p, cls) {
    const a = el("div", cls || "avatar", p.photo ? "" : ((p.name || "?").trim().charAt(0) || "?"));
    if (p.photo) a.style.backgroundImage = `url("${String(p.photo).replace(/["\\\s]/g, "")}")`;
    if (p.tier) a.classList.add(`tier-${p.tier}`);                    // the frame of his level
    if (p.lv) a.append(el("b", "lv", String(p.lv)));
    if (p.ai) a.classList.add("ai");                                  // he left: the bot plays his seat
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
  (function frame() {
    const st = A.st;
    if (st && rings.length) {
      const total = (st.turn_time || 30) * 1000;
      const left = Math.max(0, st.deadline * 1000 - (Date.now() + A.offset)) / total;
      rings = rings.filter(([c]) => c.isConnected);
      for (const [c, len] of rings) c.style.strokeDashoffset = String(len * (1 - Math.min(1, left)));
    }
    requestAnimationFrame(frame);
  })();

  // ---------------------------------------------------------------- sounds (synthesised) and spoken lines
  let ac = null, muted = false;
  try { muted = localStorage.getItem("aura-mute") === "1"; } catch (e) { /* private mode */ }
  function audio() {
    if (!ac) { const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return null; ac = new Ctx(); }
    if (ac.state === "suspended") ac.resume();
    return ac;
  }
  document.addEventListener("pointerdown", () => audio(), { once: true });       // phones start audio on a touch
  // every sound goes through one quiet, warm output: lower volume and the sharp highs cut, so nothing is harsh
  let bus = null;
  function out() {
    if (!bus) {
      const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3200; lp.Q.value = 0.5;
      const g = ac.createGain(); g.gain.value = 0.6;
      lp.connect(g).connect(ac.destination); bus = lp;
    }
    return bus;
  }
  function tone(f, t0, dur, type, vol, f2) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || "sine"; o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(out()); o.start(t0); o.stop(t0 + dur + 0.03);
  }
  // a plucked note: a quick start and a long soft fade (oud, kalimba, wood, glass all start from this)
  function pluck(f, t0, dur, vol, type, over, overVol) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || "sine"; o.frequency.setValueAtTime(f, t0);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(out()); o.start(t0); o.stop(t0 + dur + 0.03);
    if (over) pluck(f * over, t0, dur * 0.35, vol * (overVol || 0.25), "sine");
  }
  function noise(t0, dur, vol, freq, q, f2) {
    const n = Math.floor(ac.sampleRate * dur), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    const src = ac.createBufferSource(); src.buffer = b;
    const f = ac.createBiquadFilter(); f.type = "bandpass"; f.frequency.setValueAtTime(freq, t0); f.Q.value = q || 1;
    if (f2) f.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    const g = ac.createGain(); g.gain.value = vol;
    src.connect(f).connect(g).connect(out()); src.start(t0);
  }
  // each game sounds like itself, all of them soft: the base set below fills what a game doesn't change
  const oud = (f, t, v) => pluck(f, t, 0.5, v || 0.09, "triangle", 2, 0.3);
  const kal = (f, t, v) => pluck(f, t, 0.7, v || 0.08, "sine", 4.02, 0.18);            // kalimba / glass
  const wood = (f, t, v) => { pluck(f, t, 0.09, v || 0.12, "sine", 2.4, 0.4); noise(t, 0.02, 0.08, f * 3, 2); };
  const pop = (f, t, v, up) => tone(f, t, 0.09, "sine", v || 0.08, f * (up || 1.6));
  const felt = (t, v) => noise(t, 0.1, v || 0.3, 1500, 0.5);
  const arp = (fn, notes, t, gap, v) => notes.forEach((f, i) => fn(f, t + i * gap, v));
  const THEMES = {
    hokm: {                                                  // cards on a majlis carpet: felt and soft bells
      card: (t) => felt(t), deal: (t) => { for (let i = 0; i < 5; i++) felt(t + i * 0.07, 0.18); },
      trick: (t) => noise(t, 0.22, 0.22, 1100, 0.4, 600),
      turn: (t) => { kal(587, t, 0.06); kal(880, t + 0.09, 0.05); },
      bid: (t) => wood(392, t), pass: (t) => wood(294, t, 0.08), chat: (t) => kal(988, t, 0.04),
      made: (t) => arp(kal, [523, 659, 784], t, 0.1, 0.07), failed: (t) => arp(kal, [440, 349], t, 0.16, 0.06),
      reveal: (t) => arp(kal, [392, 494, 587, 784], t, 0.11, 0.06),
    },
    baloot: {                                                // the oud
      card: (t) => felt(t, 0.26), deal: (t) => { for (let i = 0; i < 5; i++) felt(t + i * 0.07, 0.16); },
      trick: (t) => { oud(330, t, 0.06); oud(440, t + 0.08, 0.05); },
      turn: (t) => { oud(440, t, 0.07); oud(660, t + 0.1, 0.05); },
      bid: (t) => oud(494, t), pass: (t) => oud(370, t, 0.06), chat: (t) => oud(740, t, 0.04),
      made: (t) => arp(oud, [440, 554, 659], t, 0.12, 0.07), failed: (t) => arp(oud, [392, 330, 294], t, 0.15, 0.06),
    },
    jackaroo: {                                              // wooden board and marbles
      card: (t) => { wood(700, t, 0.1); wood(1050, t + 0.05, 0.05); },
      turn: (t) => { wood(520, t, 0.09); wood(780, t + 0.1, 0.07); },
      burn: (t) => { wood(160, t, 0.16); noise(t, 0.25, 0.15, 400, 0.6, 150); },
      pass: (t) => wood(330, t, 0.08), chat: (t) => wood(900, t, 0.05),
      made: (t) => arp(wood, [523, 659, 784], t, 0.09, 0.09), failed: (t) => arp(wood, [392, 294], t, 0.14, 0.09),
    },
    carrom: {                                                // the real board: soft clacks and a low thud
      strike: (t) => { noise(t, 0.05, 0.45, 800, 1.2); pluck(300, t, 0.08, 0.08, "triangle"); },
      pocket: (t) => { pluck(150, t, 0.25, 0.14, "sine"); noise(t, 0.1, 0.18, 500, 0.8); },
      turn: (t) => wood(440, t, 0.09), chat: (t) => wood(660, t, 0.06),
      made: (t) => arp(wood, [440, 554, 659], t, 0.1, 0.09), failed: (t) => wood(220, t, 0.12),
    },
    khalis: {                                                // light and bubbly
      card: (t) => pop(420, t), deal: (t) => { for (let i = 0; i < 5; i++) pop(500 + i * 40, t + i * 0.06, 0.04); },
      turn: (t) => { pop(600, t, 0.06); pop(800, t + 0.09, 0.05); },
      bid: (t) => arp((f, tt, v) => pop(f, tt, v), [520, 660, 820], t, 0.07, 0.06),
      pass: (t) => pop(480, t, 0.06, 0.6), failed: (t) => { pop(440, t, 0.07, 0.6); pop(330, t + 0.12, 0.07, 0.6); },
      made: (t) => arp((f, tt, v) => pop(f, tt, v), [520, 660, 820, 1040], t, 0.08, 0.06), chat: (t) => pop(900, t, 0.04),
    },
    huroof: {                                                // glass and kalimba, and a quiet clock
      card: (t) => kal(784, t), bid: (t) => kal(659, t, 0.06), turn: (t) => { kal(523, t, 0.06); kal(784, t + 0.1, 0.05); },
      deal: (t) => arp(kal, [659, 784, 988], t, 0.07, 0.04), chat: (t) => kal(1046, t, 0.04),
      made: (t) => arp(kal, [523, 659, 784, 1046], t, 0.1, 0.07), failed: (t) => arp(kal, [392, 330], t, 0.16, 0.07),
      tick: (t) => { noise(t, 0.025, 0.22, 2600, 3); pluck(1300, t, 0.03, 0.025, "sine"); },
      tock: (t) => { noise(t, 0.03, 0.3, 1800, 3); pluck(880, t, 0.06, 0.05, "sine"); },
    },
    khamsa: {                                                // cards on felt, chips clicking onto the board
      card: (t) => { felt(t, 0.24); wood(880, t + 0.04, 0.06); },
      place: (t) => { wood(620, t, 0.1); wood(930, t + 0.05, 0.05); },
      remove: (t) => { wood(300, t, 0.1); noise(t, 0.12, 0.18, 900, 0.8); },
      turn: (t) => { wood(523, t, 0.09); wood(784, t + 0.1, 0.07); },
      pass: (t) => wood(330, t, 0.08), chat: (t) => wood(900, t, 0.05),
      made: (t) => arp(wood, [523, 659, 784, 1046], t, 0.09, 0.09), failed: (t) => arp(wood, [392, 294], t, 0.14, 0.09),
    },
    gin: {                                                   // cards on felt
      card: (t) => { felt(t, 0.24); wood(880, t + 0.04, 0.06); },
      turn: (t) => { wood(523, t, 0.09); wood(784, t + 0.1, 0.07); },
      pass: (t) => wood(330, t, 0.08), chat: (t) => wood(900, t, 0.05),
      made: (t) => arp(wood, [523, 659, 784, 1046], t, 0.09, 0.09), failed: (t) => arp(wood, [392, 294], t, 0.14, 0.09),
    },
    chess: {                                                 // wooden pieces on a wooden board
      move: (t) => { wood(420, t, 0.12); noise(t, 0.04, 0.2, 1400, 1.5); },
      capture: (t) => { wood(300, t, 0.14); wood(520, t + 0.05, 0.08); noise(t, 0.06, 0.28, 900, 1.2); },
      check: (t) => { wood(660, t, 0.1); wood(990, t + 0.08, 0.08); },
      castle: (t) => { wood(420, t, 0.1); wood(460, t + 0.12, 0.1); },
      turn: (t) => wood(523, t, 0.06), chat: (t) => wood(900, t, 0.05), pass: (t) => wood(330, t, 0.08),
      made: (t) => arp(wood, [523, 659, 784, 1046], t, 0.09, 0.09), failed: (t) => arp(wood, [392, 294], t, 0.14, 0.09),
      tick: (t) => { noise(t, 0.025, 0.22, 2600, 3); pluck(1300, t, 0.03, 0.025, "sine"); },
    },
    rasm: {                                                  // pencil and paper: soft marimba, a light scratch
      deal: (t) => { noise(t, 0.18, 0.12, 2200, 0.7, 900); kal(587, t + 0.1, 0.05); },
      turn: (t) => { wood(523, t, 0.09); wood(784, t + 0.1, 0.07); }, chat: (t) => wood(880, t, 0.04),
      made: (t) => arp(kal, [587, 740, 880, 1175], t, 0.09, 0.07), pass: (t) => wood(330, t, 0.08),
      failed: (t) => arp(kal, [440, 370], t, 0.16, 0.06),
      tick: (t) => { noise(t, 0.025, 0.22, 2600, 3); pluck(1300, t, 0.03, 0.025, "sine"); },
      tock: (t) => { noise(t, 0.03, 0.3, 1800, 3); pluck(880, t, 0.06, 0.05, "sine"); },
    },
  };
  const GAME = (location.pathname.match(/\/(hokm|baloot|jackaroo|carrom|khalis|huroof|rasm|khamsa|gin|chess)\//) || [])[1] || "hokm";
  const SFX = {
    card: (t) => { noise(t, 0.08, 0.7, 2400, 0.7); tone(180, t, 0.05, "sine", 0.06); },
    deal: (t) => { for (let i = 0; i < 6; i++) noise(t + i * 0.055, 0.05, 0.35, 3200, 0.9); },
    trick: (t) => { tone(660, t, 0.18, "triangle", 0.1); tone(990, t + 0.09, 0.26, "triangle", 0.09); },
    turn: (t) => { tone(1046, t, 0.14, "sine", 0.09); tone(1568, t + 0.07, 0.18, "sine", 0.05); },
    bid: (t) => tone(520, t, 0.12, "triangle", 0.09, 780),
    pass: (t) => tone(420, t, 0.12, "sine", 0.06, 300),
    chat: (t) => tone(880, t, 0.09, "sine", 0.08, 1320),
    reveal: (t) => { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, t + i * 0.08, 0.5, "triangle", 0.11)); noise(t + 0.35, 0.7, 0.1, 7000, 0.6); },
    made: (t) => { tone(784, t, 0.2, "triangle", 0.12); tone(1046, t + 0.12, 0.4, "triangle", 0.12); },
    failed: (t) => { tone(330, t, 0.25, "sine", 0.1); tone(262, t + 0.16, 0.4, "sine", 0.1); },
    burn: (t) => { noise(t, 0.7, 0.3, 1600, 0.6, 160); pluck(140, t, 0.5, 0.1, "sine"); },
    strike: (t) => { noise(t, 0.06, 0.9, 900, 1.2); tone(320, t, 0.08, "triangle", 0.12, 180); },
    pocket: (t) => { tone(190, t, 0.22, "sine", 0.2, 90); noise(t, 0.12, 0.4, 600, 0.8); },
    win: (t) => arp(kal, [523, 659, 784, 1046, 1318], t, 0.13, 0.07),
    lose: (t) => arp(kal, [392, 349, 311, 262], t, 0.18, 0.06),
  };
  function sfx(name) {
    const play = THEMES[GAME][name] || SFX[name];
    if (muted || !play) return;
    const a = audio(); if (!a || a.state !== "running") return;
    try { play(a.currentTime + 0.01); } catch (e) { /* no audio */ }
  }
  // a short line on screen («فلان سار ستة», «دبل»): it shows a moment and goes; several wait their turn
  const sayBar = el("div", null); sayBar.id = "saybar"; sayBar.hidden = true;
  document.getElementById("app").append(sayBar);
  const sayQueue = [];
  let saying = false;
  function say(text) {
    if (!A.ready || !text) return;
    if (sayQueue.length < 4) sayQueue.push(String(text));
    if (!saying) nextSay();
  }
  function nextSay() {
    const t = sayQueue.shift();
    if (t == null) { saying = false; sayBar.hidden = true; return; }
    saying = true;
    sayBar.textContent = t; sayBar.hidden = false;
    sayBar.classList.remove("in"); void sayBar.offsetWidth; sayBar.classList.add("in");
    setTimeout(nextSay, 1700);
  }

  // ---------------------------------------------------------------- quick chat, voice, «انهاء الجلسه»
  const EMOJIS = ["😂", "🤣", "😎", "😏", "🔥", "👏", "💪", "🙏", "😡", "😭", "😱", "🤔", "🥱", "😴", "❤️", "👍",
                  "👎", "🤝", "🎉", "🙄", "😅", "🤫", "👀", "💯"];
  const PHRASES = ["يلا يلا", "العب بسرعه", "كفو", "حظ اوفر", "مبروك", "هاردلك", "نعيدها؟", "شغل نظيف", "ركز",
                   "صبر صبر", "ههههه", "توكلنا"];
  const phrases = () => (game && game.phrases) || PHRASES;
  const fx = el("div", null); fx.id = "fx";
  const endbar = el("div", null); endbar.id = "endbar"; endbar.hidden = true;
  const chat = el("section", null); chat.id = "chat"; chat.hidden = true;
  document.getElementById("app").append(fx, endbar, chat);
  chat.onclick = (e) => { if (e.target === chat) chat.hidden = true; };
  let chatTab = "p";                                                 // the section he was on last time stays
  try { chatTab = localStorage.getItem("aura-chat-tab") === "e" ? "e" : "p"; } catch (e) { /* private mode */ }
  function openChat(tab) {
    chatTab = tab;
    try { localStorage.setItem("aura-chat-tab", tab); } catch (e) { /* private mode */ }
    chat.innerHTML = "";
    const box = el("div", "sheet chat");
    const tabs = el("div", "tabs");                                  // two real sections: a switch on top
    for (const [k, icon, name] of [["e", "😀", "ايموجي"], ["p", "💬", "كلام جاهز"]]) {
      const b = el("button", k === tab ? "on" : "");
      b.append(el("span", "ti", icon), el("span", null, name));
      b.onclick = () => { haptic(); openChat(k); };
      tabs.append(b);
    }
    const panel = el("div", "panel");
    panel.append(el("div", "panel-title", tab === "e" ? "اختار ايموجي" : "اختار جمله"));
    const grid = el("div", tab === "e" ? "grid emojis" : "grid phrases");
    (tab === "e" ? EMOJIS : phrases()).forEach((x, i) => {
      const b = el("button", null, x);
      b.onclick = () => { haptic(); send({ t: "chat", k: tab, i }); chat.hidden = true; };
      grid.append(b);
    });
    panel.append(grid);
    box.append(el("div", "sheet-title", "الشات"), tabs, panel);
    chat.append(box); chat.hidden = false;
  }
  function bubble(seat, text, kind, name) {
    const anchor = A.seatAnchor && A.seatAnchor(seat);
    const app = $("app").getBoundingClientRect();
    const b = el("div", `fx-bubble ${kind}`);
    if (anchor && anchor.isConnected && anchor.getBoundingClientRect().width) {
      const r = anchor.getBoundingClientRect();
      b.style.left = `${r.left - app.left + r.width / 2}px`; b.style.top = `${r.top - app.top - 4}px`;
      b.textContent = text;
    } else {
      b.style.left = "50%"; b.style.top = "96px"; b.textContent = kind === "emoji" ? text : `${name}: ${text}`;
    }
    fx.append(b); setTimeout(() => b.remove(), kind === "emoji" ? 2300 : 2800);
  }
  function onChat(m) {
    const list = m.k === "e" ? EMOJIS : phrases();
    if (list[m.i] == null) return;
    sfx("chat");
    bubble(m.seat, list[m.i], m.k === "e" ? "emoji" : "phrase", m.name);
  }
  function onVoice(m) {
    if (muted) return;
    try { const au = new Audio(`data:${m.mime};base64,${m.a}`); au.play().catch(() => {}); } catch (e) { return; }
    bubble(m.seat, "🔊", "voice", m.name);
  }
  // the mic: tap 🎤 to talk, tap again to send (10 seconds at most). Permission is asked once: the microphone
  // stays ready while the game is open and is let go when the page is closed or hidden.
  let rec = null, stream = null, asking = false, recStart = 0, recTimer = null;
  function release() {
    if (rec && rec.state === "recording") rec.stop();
    if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) release(); });
  window.addEventListener("pagehide", release);
  async function micTap(e) {
    e.preventDefault();
    if (rec) return micStop();
    if (asking || !A.st || A.st.you == null) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      return toast("المايك ما يشتغل بهالجهاز", 1800);
    }
    if (!stream || !stream.getTracks().some((t) => t.readyState === "live")) {
      asking = true;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (err) {
        stream = null; asking = false;
        return toast("ما قدرت اشغل المايك\nاسمح للتلقرام يستخدم المايك", 2400);
      }
      asking = false;
    }
    const types = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"];
    const mime = types.find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || "";
    const chunks = [];
    try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 24000 } : undefined); } catch (err) {
      rec = null; return toast("المايك ما يشتغل بهالجهاز", 1800);
    }
    rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
    rec.onstop = () => {
      const type = ((rec && rec.mimeType) || mime || "audio/webm").split(";")[0];
      rec = null; micBtn.classList.remove("on"); micBtn.textContent = "🎤";
      if (Date.now() - recStart < 450 || !chunks.length) return;
      const blob = new Blob(chunks, { type });
      if (blob.size > 220000) return toast("المقطع طويل", 1500);
      const fr = new FileReader();
      fr.onload = () => send({ t: "voice", a: String(fr.result).split(",")[1] || "", mime: type });
      fr.readAsDataURL(blob);
    };
    rec.start(); recStart = Date.now(); micBtn.classList.add("on"); micBtn.textContent = "⏺"; haptic("medium");
    recTimer = setTimeout(micStop, 10000);
  }
  function micStop() {
    clearTimeout(recTimer);
    if (rec && rec.state === "recording") { rec.stop(); haptic("light"); }
  }
  function askEnd() {
    const e = (A.st && A.st.end) || {};
    const go = () => { haptic("medium"); send({ t: "end" }); };
    if (e.mine) return go();                                        // pressed again: he takes his vote back
    const q = "تبي تنهي الجلسه؟ تنتهي اذا وافق اكثر اللاعبين";
    if (tg && tg.showConfirm) { try { return tg.showConfirm(q, (ok) => { if (ok) go(); }); } catch (err) { /* old */ } }
    if (window.confirm(q)) go();
  }
  // two or three people: the empty seats go to the AI (one alone can't)
  const fillBtn = el("button", "primary", ""); fillBtn.id = "fill"; fillBtn.hidden = true;
  document.getElementById("app").append(fillBtn);
  // «كمل بـ AI» asks how strong the AI should be first
  const LEVELS = [["beginner", "لاعب مبتدئ"], ["normal", "لاعب عادي"], ["pro", "لاعب محترف"], ["legend", "لاعب اسطوري"]];
  const levelBox = el("section", null); levelBox.id = "levels"; levelBox.hidden = true;
  const levelSheet = el("div", "sheet");
  levelSheet.append(el("div", "sheet-title", "اختار مستوى الـ AI"));
  for (const [k, name] of LEVELS) {
    const b = el("button", "level-pick", name);
    b.onclick = () => { haptic("medium"); levelBox.hidden = true; send({ t: "fill", level: k }); };
    levelSheet.append(b);
  }
  const levelCancel = el("button", "ghost wide", "الغاء");
  levelCancel.onclick = () => { levelBox.hidden = true; };
  levelSheet.append(levelCancel); levelBox.append(levelSheet);
  levelBox.onclick = (e) => { if (e.target === levelBox) levelBox.hidden = true; };
  document.getElementById("app").append(levelBox);
  fillBtn.onclick = () => { haptic(); levelBox.hidden = false; };
  function renderFill() {
    const st = A.st, empty = (st.seats || []).filter((x) => !x).length;
    fillBtn.hidden = !st.can_fill;
    fillBtn.textContent = `🤖 كمل بـ AI ( ${empty} ${empty === 1 ? "كرسي" : "كراسي"} )`;
  }
  const dock = el("div", null); dock.id = "dock";
  const mkBtn = (icon, label) => { const b = el("button", "dk", icon); b.setAttribute("aria-label", label); dock.append(b); return b; };
  const chatBtn = mkBtn("💬", "شات"), micBtn = mkBtn("🎤", "مايك"), soundBtn = mkBtn(muted ? "🔇" : "🔊", "الصوت");
  const endBtn = mkBtn("⏻", "انهاء الجلسه");
  chatBtn.onclick = () => openChat(chatTab);
  micBtn.addEventListener("click", micTap);
  soundBtn.onclick = () => {
    muted = !muted; soundBtn.textContent = muted ? "🔇" : "🔊";
    try { localStorage.setItem("aura-mute", muted ? "1" : "0"); } catch (e) { /* private mode */ }
    if (!muted) { audio(); setTimeout(() => sfx("turn"), 60); }
  };
  endBtn.onclick = askEnd;
  function renderDock() {
    const st = A.st, seated = st.you != null && !st.closed;
    chatBtn.hidden = micBtn.hidden = endBtn.hidden = !seated;
    const e = st.end || { votes: 0, need: 1 };
    endBtn.classList.toggle("on", !!e.mine);
    endbar.hidden = !(e.votes > 0 && !st.closed);
    endbar.textContent = `⏻ طلب انهاء الجلسه ${e.votes}/${e.need}` + (st.you == null ? "" : e.mine ? " • وافقت" : " • اضغط ⏻ لو توافق");
  }

  // ---------------------------------------------------------------- the frame around every table
  const seatName = (i) => (i === A.st.you ? "انت" : ((A.st.seats[i] || {}).name || "لاعب"));
  // each for himself («solo»): you on one side, whoever leads among the others on the other
  function renderSoloBar() {
    const st = A.st, G = st.game, sc = (G && G.scores) || [], q = st.series || [];
    const me = st.you, mineSeat = me == null ? 0 : me;
    const lead = sc.map((v, i) => [v, i]).filter((x) => x[1] !== mineSeat).sort((a, b) => b[0] - a[0])[0];
    $("tn0").textContent = seatName(mineSeat); $("s0").textContent = sc[mineSeat] || 0; $("q0").textContent = q[mineSeat] || 0;
    $("tn1").textContent = lead ? seatName(lead[1]) : "—"; $("s1").textContent = lead ? lead[0] : 0;
    $("q1").textContent = lead ? (q[lead[1]] || 0) : 0;
    document.querySelector(".team.t0").classList.toggle("mine", me != null);
    document.querySelector(".team.t1").classList.remove("mine");
  }
  function renderBar() {
    const st = A.st, G = st.game;
    if (st.solo) return renderSoloBar();
    const scores = (G && G.scores) || [0, 0];
    $("s0").textContent = scores[0]; $("s1").textContent = scores[1];
    for (const t of [0, 1]) {
      document.querySelector(`.team.t${t}`).classList.toggle("mine", myTeam() === t);
      $(`tn${t}`).textContent = teamName(t);
      $(`q${t}`).textContent = (st.series || [0, 0])[t];
    }
  }
  function renderMe() {
    const line = $("me-line");
    let box = $("me-who");
    if (!box) { line.innerHTML = ""; box = el("span", null); box.id = "me-who"; line.append(box, dock); }
    box.innerHTML = "";
    renderDock();
    const me = A.st.me || {};
    if (!me.name) return;
    if (me.photo) { const i = el("img"); i.src = me.photo; i.alt = ""; box.append(i); }
    box.append(el("span", "me-name", A.st.you == null ? `${me.name} • تتفرج` : me.name));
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
    let b = $("start");
    if (!b) {                                                         // a page without its own: one floats here
      b = el("button", "primary", ""); b.id = "start"; b.hidden = true;
      $("app").append(b); b.classList.add("float-start");
      b.onclick = () => { haptic("medium"); send({ t: "start" }); };
    }
    const n = (A.st.seats || []).filter(Boolean).length;
    b.hidden = !A.st.can_start;
    b.textContent = `ابدأ • ${n === 2 ? "ثنين" : `${n} لاعبين`}`;
  }
  let overSound = "";
  function renderOver() {
    const st = A.st, G = st.game;
    $("over").hidden = true;
    if (G && G.phase === "over" && st.solo) {
      $("over").hidden = false;
      const mine = G.winner === st.you, q = st.series || [], draw = G.winner == null;
      $("over-text").textContent = draw ? "تعادل 🤝" : mine ? "فزت! 🎉" : `فاز ${seatName(G.winner)}`;
      $("over-score").textContent = game.overLine ? game.overLine(st) : G.scores.map((v, i) => `${seatName(i)} ${v}`).join(" • ");
      $("over-series").textContent = `الفوز بهالغرفه ↤︎ ${G.scores.map((v, i) => `${seatName(i)} ${q[i] || 0}`).join(" • ")}`;
      $("again").hidden = st.you == null || st.closed;
      const key = `${st.room}.${q.join("-")}`;
      if (A.ready && key !== overSound) sfx(st.you == null || mine ? "win" : draw ? "pass" : "lose");
      overSound = key;
    } else if (G && G.phase === "over") {
      $("over").hidden = false;
      const mine = myTeam() === G.winner, draw = G.winner == null;
      $("over-text").textContent = draw ? "تعادل 🤝" : myTeam() < 0 ? `فاز ${teamName(G.winner)}` : (mine ? "فزتوا! 🎉" : "خسرتوا هالمره");
      $("over-score").textContent = `${teamName(0)} ${G.scores[0]} - ${G.scores[1]} ${teamName(1)}`;
      const q = st.series || [0, 0];
      $("over-series").textContent = `القيم بهالغرفه ↤︎ ${teamName(0)} ${q[0]} - ${q[1]} ${teamName(1)}`;
      $("again").hidden = st.you == null || st.closed;
      const key = `${st.room}.${q.join("-")}`;
      if (A.ready && key !== overSound) sfx(draw ? "pass" : myTeam() < 0 || mine ? "win" : "lose");
      overSound = key;
    } else if (st.closed) {
      $("over").hidden = false; $("over-text").textContent = st.ended ? "انهيتوا الجلسه" : "انتهت اللعبه";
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
    const NAMES = { hokm: "حكم", baloot: "بلوت", jackaroo: "جاكارو", carrom: "كيرم", khalis: "اونو", huroof: "سمّي", rasm: "ارسم", khamsa: "خمسه", gin: "هاند", chess: "شطرنج" };
    for (const k in c.per_game) per.append(el("span", null, `${NAMES[k] || k} ${c.per_game[k].w}/${c.per_game[k].g}`));
    const close = el("button", "ghost wide", "تم"); close.onclick = () => { sheet.hidden = true; };
    box.append(el("div", "sheet-title", "حسابي بالالعاب"), head, bar, stats, el("div", "sub", "الاوسمه"), badges,
               el("div", "sub", "فوزك بكل لعبه ( فوز / لعب )"), per, close);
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
    renderBar(); renderMe(); renderStart(); renderFill(); renderReward();
    $("eye-n").textContent = (st.watchers || []).length;
    if (!$("watchers").hidden) renderWatchers();
    game.render(st);
    const G = st.game;
    if (G && G.hand_no != null && G.hand_no !== lastHand) {
      if (lastHand >= 0 && G.last && game.result) game.result(G.last);
      lastHand = G.hand_no;
    }
    renderOver();
    A.ready = true;
  }

  function connect() {
    if (!roomId) return notice("افتح اللعبه من زر «العب» في القروب");
    const proto = location.protocol === "https:" ? "wss" : "ws";
    let url = `${proto}://${server}/ws?room=${encodeURIComponent(roomId)}&init=${encodeURIComponent(init)}`;
    if (guest) url += `&guest=${encodeURIComponent(guest)}`;
    ws = new WebSocket(url);
    // never a silent empty table: say we're connecting, and say so plainly if the server doesn't answer
    if (!A.st) notice("لحظه، يتصل بالسيرفر…");
    clearTimeout(slowTimer);
    slowTimer = setTimeout(() => { if (!A.st) notice("الاتصال بطيء… تأكد من النت، او سكر اللعبه وافتحها مره ثانيه"); }, 9000);
    ws.onopen = () => { retry = 800; send({ t: "ping" }); };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === "pong") { A.offset = m.now * 1000 - Date.now(); return; }
      if (m.t === "error") {
        if (m.why === "room" || m.why === "auth") {
          ws.onclose = null;
          return notice(m.why === "room" ? "هذي اللعبه انتهت" : "افتح اللعبه من زر البوت في القروب");
        }
        if (game && game.error) game.error(m);
        return toast(m.why, 1800);
      }
      if (m.t === "state") { if (!$("notice").hidden) notice(""); clearTimeout(slowTimer); A.st = m; A.busy = false; render(); }
      if (m.t === "profile") showProfile(m);
      if (m.t === "chat") onChat(m);
      if (m.t === "voice") onVoice(m);
      if ((m.t === "ink" || m.t === "ink_all") && game && game.message) game.message(m);   // «ارسم»: the drawing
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

  // the big reveal in the middle of the screen (a buy, a trump): it shows, then fades
  function reveal(label, inner, by, ms) {
    const ov = el("div", "reveal"), card = el("div", "rv-card");
    card.innerHTML = `<div class="rv-label">${label}</div>${inner}`;
    if (by) card.append(el("div", "rv-by", by));
    ov.append(card); $("app").append(ov);
    sfx("reveal"); haptic("heavy");
    setTimeout(() => { ov.classList.add("fade"); setTimeout(() => ov.remove(), 520); }, ms || 1900);
    return ov;
  }

  Object.assign(A, { $, el, send, haptic, toast, notice, you, myTeam, teamName, v, teamDid, avatar, ring, start, sfx, say, reveal,
                     rerender: () => A.st && render() });
  window.Aura = A;
})();
