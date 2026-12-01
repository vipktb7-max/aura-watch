// Aura games: what every table shares. The connection to the games server, who you are (Telegram), the
// watchers' eye, the score bar («لنا / لهم» + «قيم»), the end screen with «نعيدها», notices and toasts, the sounds
// (made in the browser, no files), spoken lines, the quick chat (emoji + ready phrases), push-to-talk voice, and
// «انهاء الجلسه» (the room ends when most of the table presses it).
// A game page calls Aura.start({ render(st), name }) and draws its own table.
(function () {
  "use strict";
  const tg = window.Telegram && window.Telegram.WebApp;
  const qs = new URLSearchParams(location.search);
  const $ = (id) => document.getElementById(id);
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
  function tone(f, t0, dur, type, vol, f2) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || "sine"; o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function noise(t0, dur, vol, freq, q, f2) {
    const n = Math.floor(ac.sampleRate * dur), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    const src = ac.createBufferSource(); src.buffer = b;
    const f = ac.createBiquadFilter(); f.type = "bandpass"; f.frequency.setValueAtTime(freq, t0); f.Q.value = q || 1;
    if (f2) f.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    const g = ac.createGain(); g.gain.value = vol;
    src.connect(f).connect(g).connect(ac.destination); src.start(t0);
  }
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
    burn: (t) => { noise(t, 0.9, 0.6, 2200, 0.6, 160); tone(220, t, 0.7, "sawtooth", 0.04, 70); },
    strike: (t) => { noise(t, 0.06, 0.9, 900, 1.2); tone(320, t, 0.08, "triangle", 0.12, 180); },
    pocket: (t) => { tone(190, t, 0.22, "sine", 0.2, 90); noise(t, 0.12, 0.4, 600, 0.8); },
    win: (t) => { [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone(f, t + i * 0.11, 0.55, "triangle", 0.12)); },
    lose: (t) => { [392, 349, 311, 262].forEach((f, i) => tone(f, t + i * 0.17, 0.45, "sine", 0.11)); },
  };
  function sfx(name) {
    if (muted || !SFX[name]) return;
    const a = audio(); if (!a || a.state !== "running") return;
    try { SFX[name](a.currentTime + 0.01); } catch (e) { /* no audio */ }
  }
  let voice = null;
  function pickVoice() { try { voice = speechSynthesis.getVoices().find((v) => /^ar/i.test(v.lang)) || null; } catch (e) { voice = null; } }
  if (window.speechSynthesis) { pickVoice(); try { speechSynthesis.onvoiceschanged = pickVoice; } catch (e) { /* old */ } }
  // the voice is Arabic: names written in English are read the Arabic way («Ahmed» → «احمد»)
  const NAMES = {
    ahmed: "احمد", ahmad: "احمد", mohammed: "محمد", mohamed: "محمد", muhammad: "محمد", mohammad: "محمد", mohd: "محمد",
    ali: "علي", omar: "عمر", umar: "عمر", khalid: "خالد", khaled: "خالد", abdullah: "عبدالله", abdulla: "عبدالله",
    salem: "سالم", salim: "سالم", fahad: "فهد", fahd: "فهد", noura: "نوره", nora: "نوره", sara: "ساره", sarah: "ساره",
    fatima: "فاطمه", fatma: "فاطمه", hamad: "حمد", saeed: "سعيد", said: "سعيد", rashid: "راشد", rashed: "راشد",
    sultan: "سلطان", mansour: "منصور", nasser: "ناصر", naser: "ناصر", yousef: "يوسف", yusuf: "يوسف", youssef: "يوسف",
    ibrahim: "ابراهيم", hassan: "حسن", hasan: "حسن", hussain: "حسين", hussein: "حسين", majid: "ماجد", faisal: "فيصل",
    turki: "تركي", bader: "بدر", badr: "بدر", nawaf: "نواف", mishal: "مشعل", meshal: "مشعل", hamdan: "حمدان",
    zayed: "زايد", mariam: "مريم", maryam: "مريم", aisha: "عائشه", ayesha: "عائشه", hessa: "حصه", shamma: "شما",
    maitha: "ميثا", reem: "ريم", latifa: "لطيفه", mona: "منى", noor: "نور", nour: "نور", layla: "ليلى", laila: "ليلى",
    dana: "دانه", jassim: "جاسم", jasim: "جاسم", mubarak: "مبارك", obaid: "عبيد", saif: "سيف", talal: "طلال",
    waleed: "وليد", walid: "وليد", ziad: "زياد", adel: "عادل", tariq: "طارق", tarek: "طارق", hamza: "حمزه",
    bilal: "بلال", abdulrahman: "عبدالرحمن", abdulaziz: "عبدالعزيز", saud: "سعود", mishari: "مشاري", hamed: "حامد",
    khalifa: "خليفه", humaid: "حميد", amna: "آمنه", alya: "عليا", shaikha: "شيخه", moza: "موزه", asma: "اسماء",
    yasser: "ياسر", yaser: "ياسر", ammar: "عمار", anas: "انس", ayman: "ايمن", karim: "كريم", kareem: "كريم",
    sami: "سامي", samir: "سمير", hadi: "هادي", fares: "فارس", faris: "فارس", mazen: "مازن", rakan: "راكان",
    bot: "بوت", aura: "اورا", king: "كنق", boss: "بوس",
  };
  const PAIRS = [["sh", "ش"], ["kh", "خ"], ["gh", "غ"], ["th", "ث"], ["dh", "ذ"], ["ch", "تش"], ["ph", "ف"], ["ou", "و"],
                 ["oo", "و"], ["ee", "ي"], ["aa", "ا"], ["ai", "اي"], ["ay", "اي"], ["ei", "اي"], ["ck", "ك"], ["qu", "كو"]];
  const ONE = { a: "ا", b: "ب", c: "ك", d: "د", e: "ي", f: "ف", g: "ق", h: "ه", i: "ي", j: "ج", k: "ك", l: "ل", m: "م", n: "ن",
                o: "و", p: "ب", q: "ق", r: "ر", s: "س", t: "ت", u: "و", v: "ف", w: "و", x: "كس", y: "ي", z: "ز" };
  function arabicWord(word) {
    const w = word.toLowerCase();
    if (NAMES[w]) return NAMES[w];
    let out = "";
    for (let i = 0; i < w.length;) {
      const two = w.slice(i, i + 2), pair = PAIRS.find((p) => p[0] === two);
      if (pair) { out += pair[1]; i += 2; continue; }
      const ch = w[i], first = i === 0, last = i === w.length - 1, vowel = "aeiou".includes(ch);
      if (first && vowel) out += ch === "o" || ch === "u" ? "او" : ch === "i" ? "اي" : "ا";
      else if (ch === "e" && !last) out += "";                       // «Salem» → سالم: a short e isn't written
      else if (ch === "e" && last && i > 0 && !"aeiou".includes(w[i - 1])) out += "";
      else if (vowel && i > 0 && w[i - 1] === ch) out += "";        // doubled vowels once
      else out += ONE[ch] || "";
      i += 1;
    }
    return out || word;
  }
  const arabic = (text) => String(text).replace(/[A-Za-z]+/g, arabicWord).replace(/[^\p{L}\p{N}\s،.]/gu, " ");
  function speak(text) {
    if (muted || !A.ready || !window.speechSynthesis) return;
    try {
      const u = new SpeechSynthesisUtterance(arabic(text));
      u.lang = voice ? voice.lang : "ar-SA"; if (voice) u.voice = voice; u.rate = 1.05;
      speechSynthesis.speak(u);
    } catch (e) { /* none */ }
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
  fillBtn.onclick = () => { haptic("medium"); send({ t: "fill" }); };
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
    if (muted && window.speechSynthesis) speechSynthesis.cancel();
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
    const b = $("start"); if (!b) return;
    b.hidden = !A.st.can_start;
  }
  let overSound = "";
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
      const key = `${st.room}.${q.join("-")}`;
      if (A.ready && key !== overSound) sfx(myTeam() < 0 || mine ? "win" : "lose");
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
    const NAMES = { hokm: "حكم", baloot: "بلوت", jackaroo: "جاكارو", carrom: "كيرم" };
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
      if (m.t === "chat") onChat(m);
      if (m.t === "voice") onVoice(m);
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

  Object.assign(A, { $, el, send, haptic, toast, notice, you, myTeam, teamName, avatar, ring, start, sfx, speak, arabic, reveal,
                     rerender: () => A.st && render() });
  window.Aura = A;
})();
