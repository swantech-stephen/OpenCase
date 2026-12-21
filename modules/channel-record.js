// Page script: Record a loop (#1265), for the channel window (channel.html) and the TV link. Paints one pass of the
// channel onto a 1280x720 canvas (the same words, numbers and pictures as the screen) and records it as a WebM video
// with MediaRecorder. Not imported in modules/index.js; the window loads it after case-channel.js.
(function () {
  const W = 1280, H = 720, FPS = 30;
  const C = { bg: "#0e1116", text: "#eef1f5", soft: "#c9d1dc", dim: "#aab3c0", blue: "#7fb2ff", red: "#e5484d", box: "#171c24", line: "#232a35", page: "#fbfaf6", ink: "#1c2430" };
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  function font(ctx, size, weight = 400, family = FONT) { ctx.font = `${weight} ${size}px ${family}`; }
  function lines(ctx, text, max, limit) { return CaseChannel.wrapLines(text, max, t => ctx.measureText(t).width, limit); }
  function write(ctx, text, x, y, { size = 28, weight = 400, color = C.text, max = W - 2 * x, limit = 4, gap = 1.35, align = "left" } = {}) {
    font(ctx, size, weight); ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = "alphabetic";
    const out = lines(ctx, text, max, limit);
    out.forEach((l, i) => ctx.fillText(l, x, y + i * size * gap));
    ctx.textAlign = "left";
    return y + out.length * size * gap;
  }
  function round(ctx, x, y, w, h, r, fill) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); ctx.fillStyle = fill; ctx.fill(); }

  function loadImage(src) {
    return new Promise(res => {
      if (!src) return res(null);
      const img = new Image();
      img.onload = () => res(img); img.onerror = () => res(null);
      img.src = src;
    });
  }

  /** Paints one frame: item at time t (seconds into it) of a frame lasting seconds */
  function paint(ctx, { prog, item, index, count, t, seconds, images, ui }) {
    const tr = w => (ui && ui[w]) || w;
    ctx.globalAlpha = 1;
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    // the bar along the top
    font(ctx, 22, 400); ctx.fillStyle = C.red; ctx.fillText("●", 40, 52);
    write(ctx, prog.title || "This case", 70, 52, { size: 22, weight: 600, max: 900, limit: 1 });
    ctx.globalAlpha = Math.min(1, t / 0.5);
    const seg = item.seg, card = item.card;
    if (item.guide) {
      write(ctx, tr("On the channel").toUpperCase(), 100, 150, { size: 22, weight: 600, color: C.blue });
      write(ctx, prog.title || "This case", 100, 210, { size: 46, weight: 700, limit: 1 });
      const rows = (prog.segments || []).slice(0, 12);
      rows.forEach((s, i) => {
        const col = rows.length > 6 ? (i < Math.ceil(rows.length / 2) ? 0 : 1) : 0;
        const row = rows.length > 6 ? i % Math.ceil(rows.length / 2) : i;
        write(ctx, s.title, 100 + col * 560, 290 + row * 58, { size: 30, max: 520, limit: 1, color: i === 0 ? C.blue : C.text });
      });
    } else if (!card) {
      write(ctx, tr("Now").toUpperCase(), W / 2, 270, { size: 24, weight: 600, color: C.blue, align: "center" });
      write(ctx, seg.title, W / 2, 350, { size: 72, weight: 700, max: 1100, limit: 1, align: "center" });
      write(ctx, seg.lead || "", W / 2, 420, { size: 32, color: C.soft, max: 1000, limit: 3, align: "center" });
    } else {
      const img = card.image ? images.get(card.image) : null;
      let x = 100, max = W - 200;
      if (img || card.text) {
        const bw = 540, bh = 470, bx = 70, by = 110;
        if (img) {
          const k = Math.min(bw / img.width, bh / img.height), w = img.width * k, h = img.height * k;
          ctx.drawImage(img, bx + (bw - w) / 2, by + (bh - h) / 2, w, h);
        } else {
          round(ctx, bx, by, bw, bh, 8, C.page);
          ctx.save(); ctx.beginPath(); ctx.rect(bx + 24, by + 24, bw - 48, bh - 48); ctx.clip();
          const rows = String(card.text).split("\n").flatMap(r => { font(ctx, 17, 400, "ui-monospace, monospace"); return lines(ctx, r, bw - 48, 3).concat(r.trim() ? [] : [""]); });
          font(ctx, 17, 400, "ui-monospace, monospace"); ctx.fillStyle = C.ink;
          rows.slice(0, 22).forEach((r, i) => ctx.fillText(r, bx + 24, by + 46 + i * 22));
          ctx.restore();
        }
        x = 660; max = W - x - 60;
      }
      let y = write(ctx, card.heading || "", x, 170, { size: 44, weight: 700, max, limit: 3, gap: 1.2 }) + 14;
      if (card.countdown) {
        const p = CaseChannel.countdownParts(card.countdown.to);
        if (p) {
          const parts = [[p.days, tr("days")], [p.hours, tr("hours")], [p.minutes, tr("minutes")]];
          parts.forEach(([n, label], i) => {
            round(ctx, x + i * 170, y, 150, 110, 10, C.box);
            write(ctx, String(n), x + i * 170 + 75, y + 62, { size: 48, weight: 700, align: "center", max: 140, limit: 1 });
            write(ctx, label, x + i * 170 + 75, y + 94, { size: 18, color: C.dim, align: "center", max: 140, limit: 1 });
          });
          y += 140;
        }
      }
      for (const l of card.lines || []) {
        if (y > H - 190) break;
        y = write(ctx, l, x, y + 20, { size: 28, color: C.soft, max, limit: 3 }) - 6;
      }
      if (card.big && y < H - 220) {
        const n = Math.min(4, card.big.length), w = Math.min(260, (max - (n - 1) * 16) / n);
        card.big.slice(0, 4).forEach((b, i) => {
          round(ctx, x + i * (w + 16), y + 20, w, 116, 10, C.box);
          write(ctx, b.label, x + i * (w + 16) + 18, y + 52, { size: 18, color: C.dim, max: w - 30, limit: 1 });
          write(ctx, String(b.value), x + i * (w + 16) + 18, y + 108, { size: 42, weight: 700, max: w - 30, limit: 1 });
        });
      }
      // Know your case (#1280): the question, then the answer once its seconds have passed
      if (card.quiz && y < H - 200) {
        if (t >= card.quiz.after) {
          round(ctx, x, y + 24, max, 96, 10, "#16243a");
          write(ctx, `${tr("Answer")}: ${card.quiz.answer}`, x + 24, y + 84, { size: 36, weight: 700, max: max - 48, limit: 1 });
        } else write(ctx, tr("Think of the answer…"), x, y + 60, { size: 26, color: C.dim, max, limit: 1 });
      }
      // Proof check (#1279): one row per element, its mark in a colored box
      if (card.meter) {
        const tint = { admitted: "#1d4d32", supported: "#1c3a5c", disputed: "#5c3a12", none: "#4a1d24" };
        let my = Math.max(y + 16, 300);
        for (const m of card.meter) {
          if (my > H - 150) break;
          round(ctx, x, my, 190, 44, 8, tint[m.status] || C.box);
          write(ctx, m.mark || m.status, x + 95, my + 29, { size: 18, weight: 600, align: "center", max: 180, limit: 1 });
          write(ctx, m.text, x + 210, my + 22, { size: 22, weight: 600, max: max - 210, limit: 1 });
          if (m.by) write(ctx, m.by, x + 210, my + 44, { size: 15, color: C.dim, max: max - 210, limit: 1 });
          my += 56;
        }
      }
      if (card.forecast) {
        const n = card.forecast.length, w = (W - 200 - (n - 1) * 12) / n;
        card.forecast.forEach((f, i) => {
          const fx = 100 + i * (w + 12);
          round(ctx, fx, 400, w, 150, 10, f.count ? "#16243a" : C.box);
          write(ctx, f.label, fx + 14, 432, { size: 20, weight: 600, max: w - 24, limit: 1 });
          write(ctx, f.count ? String(f.count) : "–", fx + 14, 500, { size: 42, weight: 700, max: w - 24, limit: 1 });
          write(ctx, (f.titles || [])[0] || "", fx + 14, 534, { size: 15, color: C.dim, max: w - 24, limit: 1 });
        });
      }
    }
    // the lower third and the progress bar
    ctx.globalAlpha = 1;
    font(ctx, 22, 600); ctx.fillStyle = C.blue;
    const label = item.guide ? tr("On the channel") : seg.title;
    ctx.fillText(label, 40, H - 60);
    let lx = 40 + ctx.measureText(label).width + 18;
    font(ctx, 20, 400); ctx.fillStyle = C.soft;
    if (card) { const of = `${item.cardIndex + 1} ${prog.lang === "es" ? "de" : "of"} ${seg.cards.length}`; ctx.fillText(of, lx, H - 60); lx += ctx.measureText(of).width + 18; }
    if (card && card.source) { ctx.fillStyle = C.dim; ctx.fillText(`${tr("Source")}: ${card.source}`.slice(0, 90), lx, H - 60); }
    font(ctx, 16, 400); ctx.fillStyle = C.dim; ctx.textAlign = "right";
    ctx.fillText(`${index + 1} / ${count}`, W - 40, H - 60); ctx.textAlign = "left";
    round(ctx, 40, H - 36, W - 80, 4, 2, C.line);
    round(ctx, 40, H - 36, (W - 80) * Math.min(1, t / seconds), 4, 2, C.blue);
  }

  function mimeType() {
    if (typeof MediaRecorder === "undefined") return null;
    for (const m of ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]) if (MediaRecorder.isTypeSupported(m)) return m;
    return null;
  }

  /**
   * Records one pass of prog. Resolves with { blob, seconds, frames } once done or stopped (stop() keeps what was
   * recorded so far). onFrame(i, n, canvas) is told as each card starts.
   */
  function record(prog, { maxSeconds = 900, onFrame = () => {}, canvas = document.createElement("canvas") } = {}) {
    const type = mimeType();
    if (!type || !canvas.captureStream) return { done: Promise.reject(new Error("This browser can't record video. Chrome, Edge and Firefox can.")), stop() {} };
    const plan = CaseChannel.recordPlan(CaseChannel.playlist(prog), { maxSeconds });
    if (!plan.frames.length) return { done: Promise.reject(new Error("Nothing to record yet.")), stop() {} };
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");
    const stream = canvas.captureStream(FPS);
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 2500000 });
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    let timer = null, stopped = false, at = 0, shown = -1;
    const done = (async () => {
      const images = new Map();
      await Promise.all(plan.frames.map(f => f.item.card && f.item.card.image).filter(Boolean).map(async src => images.set(src, await loadImage(src))));
      const ended = new Promise(res => { rec.onstop = res; });
      rec.start(1000);
      const t0 = performance.now();
      await new Promise(res => {
        const step = () => {
          if (stopped) return res();
          const now = (performance.now() - t0) / 1000;
          while (at < plan.frames.length && now >= plan.frames[at].at + plan.frames[at].seconds) at++;
          if (at >= plan.frames.length) return res();
          const f = plan.frames[at];
          if (at !== shown) { shown = at; onFrame(at, plan.frames.length, canvas); }
          paint(ctx, { prog, item: f.item, index: at, count: plan.frames.length, t: now - f.at, seconds: f.seconds, images, ui: prog.ui });
          const track = stream.getVideoTracks()[0];
          if (track && track.requestFrame) track.requestFrame();
        };
        step();
        // setInterval, not requestAnimationFrame: the recording keeps going if the window is behind another one
        timer = setInterval(step, 1000 / FPS);
      });
      clearInterval(timer);
      rec.stop();
      await ended;
      stream.getTracks().forEach(tr => tr.stop());
      const seconds = Math.round((performance.now() - t0) / 1000);
      return { blob: new Blob(chunks, { type: "video/webm" }), seconds, frames: Math.min(plan.frames.length, at + 1) };
    })();
    return { done, stop() { stopped = true; }, seconds: plan.seconds, count: plan.frames.length };
  }

  window.ChannelRecord = { record, paint, W, H };
})();
