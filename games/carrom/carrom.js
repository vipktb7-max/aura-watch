// «كيرم» board: plywood, pockets, the pieces; your baseline at the bottom. On your turn: slide the striker along
// your line, then pull back from it like a slingshot (direction and power) and let go. The server runs the shot;
// everyone watches the same frames.
(function () {
  "use strict";
  const A = window.Aura;
  const { $, el } = A;
  const NS = "http://www.w3.org/2000/svg";
  const COLORS = ["#f4ead2", "#2a2522"];
  let G0 = null, playing = null, shownAnim = 0, aim = null;

  function svg(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.append(e);
    return e;
  }
  const geo = () => (A.st && A.st.game && A.st.game.geo) || { half: 37, pocket_r: 2.25, piece_r: 1.59, striker_r: 2.06, base_y: 26.3, base_half: 23 };

  function board(G) {
    const b = $("board"); b.innerHTML = "";
    const g = geo(), H = g.half;
    const defs = svg("defs", {}, b);
    const ply = svg("linearGradient", { id: "ply", x1: 0, y1: 0, x2: 1, y2: 1 }, defs);
    svg("stop", { offset: 0, "stop-color": "#f3dcb0" }, ply);
    svg("stop", { offset: 1, "stop-color": "#e2c08a" }, ply);
    const iv = svg("radialGradient", { id: "ivory" }, defs);
    svg("stop", { offset: 0, "stop-color": "#ffffff" }, iv);
    svg("stop", { offset: 1, "stop-color": "#d8e4ff" }, iv);
    svg("rect", { x: -H - 6, y: -H - 6, width: 2 * H + 12, height: 2 * H + 12, rx: 3, class: "frame" }, b);
    const world = svg("g", { id: "world", transform: `rotate(${-90 * ((G && G.you_side) || 0)})` }, b);
    svg("rect", { x: -H, y: -H, width: 2 * H, height: 2 * H, class: "ply" }, world);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      svg("circle", { cx: sx * (H - g.pocket_r), cy: sy * (H - g.pocket_r), r: g.pocket_r, class: "pocket" }, world);
      svg("line", { x1: sx * (H - 10), y1: sy * (H - 10), x2: sx * (H - 4.5), y2: sy * (H - 4.5), class: "mark" }, world);
    }
    svg("circle", { cx: 0, cy: 0, r: 8.5, class: "mark" }, world);
    svg("use", { href: "#aura-emblem", x: -7.5, y: -5, width: 15, height: 10, class: "board-emblem carrom-emblem",
      transform: `rotate(${90 * ((G && G.you_side) || 0)})` }, world);           // upright for whoever looks

    for (let s = 0; s < 4; s++) {                                      // the four baselines with their end circles
      const gl = svg("g", { transform: `rotate(${90 * s})` }, world);
      for (const dy of [-1.6, 1.6]) svg("line", { x1: -g.base_half, y1: g.base_y + dy, x2: g.base_half, y2: g.base_y + dy, class: "mark" }, gl);
      for (const sx of [-1, 1]) svg("circle", { cx: sx * g.base_half, cy: g.base_y, r: 1.6, class: "mark-fill" }, gl);
    }
    svg("g", { id: "pieces" }, world);
    svg("g", { id: "aimg" }, b);
  }

  function drawPieces(list, striker) {
    const g = geo(), box = $("pieces"); if (!box) return;
    box.innerHTML = "";
    for (const p of list) {
      if (p.in) continue;
      const pr = g.piece_r * (p.s == null ? 1 : p.s);
      const c = svg("circle", { cx: p.x, cy: p.y, r: pr, class: `piece ${p.k}`, "data-id": p.id }, box);
      svg("circle", { cx: p.x, cy: p.y, r: pr * 0.62, class: "ring-in" }, box);
      c.dataset.id = p.id;
    }
    if (striker) svg("circle", { cx: striker[0], cy: striker[1], r: g.striker_r, class: "striker", id: "striker-w" }, box);
  }

  // ---------------------------------------------------------------- playing back a shot's frames
  function animate(G) {
    const an = G.anim;
    if (!an || an.id === shownAnim) return false;
    shownAnim = an.id;
    if (playing) cancelAnimationFrame(playing);
    const pos = {};
    for (const k in an.start) pos[k] = an.start[k].slice();
    pos["-1"] = an.striker.slice();
    const kinds = {}; for (const p of G.pieces) kinds[p.id] = p.k;
    const snaps = [Object.assign({}, pos)];                          // every position at each of the server's frames
    for (const fr of an.frames) {
      const s = Object.assign({}, snaps[snaps.length - 1]);
      for (const [id, x, y] of fr) { if (x === null) delete s[id]; else s[id] = [x, y]; }
      snaps.push(s);
    }
    const GAP = 1000 / 30;
    let t0 = null, lastFrame = -1;
    const step = (t) => {
      if (t0 === null) t0 = t;
      const e = (t - t0) / GAP, i = Math.floor(e), a = e - i;
      if (i >= snaps.length - 1) { playing = null; render(A.st); return; }
      const now = snaps[i], next = snaps[i + 1], at = {};
      if (i !== lastFrame) {                                          // the sounds of this frame: the hit, a pocket
        if (lastFrame < 0) A.sfx("strike");
        for (let f = Math.max(0, lastFrame) + 1; f <= i; f++) {
          for (const k in snaps[f - 1]) if (!(k in snaps[f]) && k !== "-1") A.sfx("pocket");
        }
        lastFrame = i;
      }
      const sink = {};
      for (const k in now) {
        const p = now[k], q = next[k];
        if (q) { at[k] = [p[0] + (q[0] - p[0]) * a, p[1] + (q[1] - p[1]) * a]; continue; }
        const c = geo().half - geo().pocket_r;                         // going in: toward its pocket, shrinking
        const px = p[0] < 0 ? -c : c, py = p[1] < 0 ? -c : c;
        at[k] = [p[0] + (px - p[0]) * a, p[1] + (py - p[1]) * a]; sink[k] = 1 - 0.8 * a;
      }
      const list = Object.keys(at).filter((k) => k !== "-1").map((k) => ({ id: +k, k: kinds[k], x: at[k][0], y: at[k][1], in: false, s: sink[k] }));
      drawPieces(list, at["-1"]);
      playing = requestAnimationFrame(step);
    };
    playing = requestAnimationFrame(step);
    return true;
  }

  // ---------------------------------------------------------------- aiming (your own frame = the screen)
  function myTurn() { const st = A.st, G = st && st.game; return !!(G && G.turn === st.you && G.phase === "play" && !playing); }
  function strikerPos() { const g = geo(); return [(+$("place").value / 100) * g.base_half, g.base_y]; }
  function toSvg(e) {
    const b = $("board"), pt = b.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    return pt.matrixTransform(b.getScreenCTM().inverse());
  }
  function drawAim() {
    const box = $("aimg"); box.innerHTML = "";
    if (!myTurn()) return;
    const [sx, sy] = strikerPos();
    svg("circle", { cx: sx, cy: sy, r: geo().striker_r, class: "striker" }, box);
    if (aim) {
      const dx = sx - aim.x, dy = sy - aim.y, len = Math.hypot(dx, dy) || 1;
      const pw = Math.min(1, len / 30);
      guide(box, sx, sy, dx / len, dy / len);
      const g = geo(), rr = g.striker_r + 1.6, circ = 2 * Math.PI * rr;
      svg("circle", { cx: sx, cy: sy, r: rr, class: "power-bg" }, box);
      const ring = svg("circle", { cx: sx, cy: sy, r: rr, class: "power", transform: `rotate(-90 ${sx} ${sy})` }, box);
      ring.style.strokeDasharray = `${circ * pw} ${circ}`;
      ring.style.stroke = `hsl(${120 - 120 * pw} 85% 55%)`;
      svg("line", { x1: sx, y1: sy, x2: aim.x, y2: aim.y, class: "pullline" }, box);
      $("contract").textContent = `القوه ${Math.round(pw * 100)}%`;
    }
  }
  // the pieces as you see them (your baseline at the bottom)
  function seenPieces() {
    const G = A.st && A.st.game; if (!G) return [];
    const t = (-90 * (G.you_side || 0)) * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    return G.pieces.filter((p) => !p.in).map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c }));
  }
  // like the carrom games: a dashed line to the first piece (a ghost striker where they touch) and that piece's
  // path; or to the cushion and the bounce off it
  function guide(box, sx, sy, ux, uy) {
    const g = geo(), R = g.striker_r + g.piece_r, lim = g.half - g.striker_r;
    let best = Infinity, hit = null;
    for (const p of seenPieces()) {
      const ox = p.x - sx, oy = p.y - sy, t = ox * ux + oy * uy;
      if (t <= 0) continue;
      const perp2 = ox * ox + oy * oy - t * t;
      if (perp2 >= R * R) continue;
      const th = t - Math.sqrt(R * R - perp2);
      if (th < best) { best = th; hit = p; }
    }
    const tx = ux > 0 ? (lim - sx) / ux : ux < 0 ? (-lim - sx) / ux : Infinity;
    const ty = uy > 0 ? (lim - sy) / uy : uy < 0 ? (-lim - sy) / uy : Infinity;
    const wall = Math.min(tx, ty);
    if (hit && best < wall) {
      const gx = sx + ux * best, gy = sy + uy * best;
      svg("line", { x1: sx, y1: sy, x2: gx, y2: gy, class: "aimline" }, box);
      svg("circle", { cx: gx, cy: gy, r: g.striker_r, class: "ghost" }, box);
      const vx = hit.x - gx, vy = hit.y - gy, vl = Math.hypot(vx, vy) || 1;
      svg("line", { x1: hit.x, y1: hit.y, x2: hit.x + vx / vl * 16, y2: hit.y + vy / vl * 16, class: "pathline" }, box);
      svg("circle", { cx: hit.x, cy: hit.y, r: g.piece_r + 0.5, class: "target" }, box);
    } else if (isFinite(wall)) {
      const wx = sx + ux * wall, wy = sy + uy * wall;
      svg("line", { x1: sx, y1: sy, x2: wx, y2: wy, class: "aimline" }, box);
      const bx = tx < ty ? -ux : ux, by = tx < ty ? uy : -uy;              // the bounce off that cushion
      svg("line", { x1: wx, y1: wy, x2: wx + bx * 18, y2: wy + by * 18, class: "aimline faint" }, box);
    }
  }

  $("board").addEventListener("pointerdown", (e) => { if (!myTurn()) return; aim = toSvg(e); $("board").setPointerCapture(e.pointerId); drawAim(); });
  $("board").addEventListener("pointermove", (e) => { if (!aim) return; aim = toSvg(e); drawAim(); });
  $("board").addEventListener("pointerup", () => {
    if (!aim || !myTurn()) { aim = null; return; }
    const [sx, sy] = strikerPos();
    const dx = sx - aim.x, dy = sy - aim.y, len = Math.hypot(dx, dy);
    aim = null;
    if (len < 2) return drawAim();
    A.haptic("heavy");
    A.send({ t: "shot", place: +$("place").value / 100, angle: Math.atan2(dx, -dy), power: Math.min(1, len / 30) });
  });
  $("place").addEventListener("input", drawAim);

  function chips(st) {
    // before the game: seat 1 at the bottom, seat 2 facing it, 3 and 4 at the sides; during it: by board side
    const G = st.game, POS = ["bottom", "left", "top", "right"], LOBBY = ["bottom", "top", "left", "right"];
    document.querySelectorAll(".chip").forEach((c) => { c.innerHTML = ""; c.className = "chip"; });
    for (let seat = 0; seat < 4; seat++) {
      const p = st.seats[seat];
      let pos = LOBBY[seat];
      if (G) {
        const side = G.sides[String(seat)];
        if (side === undefined) continue;
        pos = POS[((side - G.you_side) % 4 + 4) % 4];
      }
      const box = document.querySelector(`.chip[data-pos="${pos}"]`);
      if (!p) {
        if (!G) {
          const b = el("button", "sit", `كرسي ${seat + 1}`);
          b.onclick = () => { A.haptic(); A.send({ t: "sit", seat }); };
          box.append(b);
        }
        continue;
      }
      const av = A.avatar(p);
      if (G && G.turn === seat && G.phase !== "over") { box.classList.add("turn"); av.append(A.ring()); }
      const dot = el("span", "dot"); dot.style.background = COLORS[seat % 2];
      box.append(av, dot, el("span", "name", (seat === st.you ? "انت" : p.name) + (p.ai ? " • AI" : "")));
    }
  }

  function render(st) {
    const G = st.game;
    if (G && G.you_side !== G0) { G0 = G.you_side; board(G); }
    if (!$("pieces")) board(G);
    chips(st);
    if (!G) {
      drawPieces([], null);
      $("contract").textContent = "بانتظار اللاعبين";
      $("center-note").textContent = st.you == null ? "اختار كرسي • ثنين (كرسي 1 و2) او اربعه" : "";
      $("aim").hidden = true;
      return;
    }
    $("center-note").textContent = "";
    if (!animate(G) && !playing) drawPieces(G.pieces, null);
    const mine = G.turn === st.you && G.phase === "play";
    if (mine && !render._mine) { A.sfx("turn"); A.haptic("light"); }
    render._mine = mine;
    $("aim").hidden = !mine;
    const q = G.queen === "pending" ? (mine ? " • سجّل بعد الملكه!" : " • لازم يسجل بعد الملكه") : "";
    if (!aim) $("contract").textContent = `${mine ? "دورك" : "الدور"} • على اللوح ${G.on_board}${q}`;
    drawAim();
    if (G.last && G.last.note && G.last.note.length && G.anim && G.anim.id !== render._noted) {
      render._noted = G.anim.id; setTimeout(() => A.toast(G.last.note.join("\n"), 2200), 1200);
      setTimeout(() => A.sfx(G.last.foul ? "failed" : G.last.note.some((x) => x.indexOf("👑") >= 0) ? "made" : "chat"), 1200);
    }
  }

  A.start({
    render,
    phrases: ["السلام عليكم", "هلا والله", "يلا يلا", "العب بسرعه", "كفو يا شريك", "كفو", "ضربه حلوه",
              "وش ذا اللعب", "حظ اوفر", "هاردلك", "مبروك", "نعيدها؟", "صبر صبر", "ههههه", "توكلنا على الله",
              "الله يعين", "لعبه حلوه", "اسف", "ما قصرت", "تبطي!"],
    result: (L) => { if (L && L.stake) A.toast(`خلص اللوح • كل فريق حط ${L.stake}
لين تخلص فلوس واحد`, 3200); },
  });
})();
