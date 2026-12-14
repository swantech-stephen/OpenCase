// Visual exhibits (issue #276): draws VisualExhibits slides on a 1280×720 canvas, and saves them as a PDF (one page
// per slide) or a video (each slide animates in, about 3 seconds each). openVisualExhibits() is the dialog.
const VE_W = 1280, VE_H = 720;
const VE_VIDEO_TYPES = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];

window.loadVisualSlideImages = async function loadVisualSlideImages(slides) {
  const urls = new Set();
  for (const s of slides) for (const p of [s.page, s.left, s.right]) if (p && p.image) urls.add(p.image);
  const map = new Map();
  await Promise.all([...urls].map(url => new Promise(done => {
    const img = new Image();
    img.onload = () => { map.set(url, img); done(); };
    img.onerror = () => done();
    img.src = url;
  })));
  return map;
};

function veText(ctx, lines, x, y, lineHeight) {
  lines.forEach((line, i) => ctx.fillText(line, x, y + i * lineHeight));
  return y + lines.length * lineHeight;
}

// A cited page fitted into a box, with its label underneath; its text when it has no image
function vePage(ctx, page, images, x, y, w, h) {
  ctx.fillStyle = "#f3f4f6";
  ctx.fillRect(x, y, w, h);
  const img = page && page.image && images.get(page.image);
  if (img) {
    const s = Math.min((w - 20) / img.width, (h - 50) / img.height);
    const iw = img.width * s, ih = img.height * s;
    ctx.drawImage(img, x + (w - iw) / 2, y + 10 + (h - 50 - ih) / 2, iw, ih);
  } else if (page) {
    ctx.fillStyle = "#374151";
    ctx.font = "18px Georgia, serif";
    veText(ctx, VisualExhibits.wrap(page.text || "(no image of this page)", Math.floor(w / 10)).slice(0, Math.floor((h - 60) / 24)), x + 16, y + 34, 24);
  }
  if (page) {
    ctx.fillStyle = "#111827";
    ctx.font = "bold 18px system-ui, sans-serif";
    ctx.fillText(page.label, x + 12, y + h - 14);
  }
}

/** Draws one slide; t (0–1) is how far its entrance animation has got. */
window.drawVisualSlide = function drawVisualSlide(ctx, slide, images, t = 1) {
  const ease = 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, VE_W, VE_H);
  ctx.globalAlpha = ease;
  ctx.textBaseline = "alphabetic";
  if (slide.type === "title") {
    ctx.fillStyle = "#1e3a5f";
    ctx.fillRect(0, 0, VE_W, VE_H);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 56px Georgia, serif";
    ctx.textAlign = "center";
    veText(ctx, VisualExhibits.wrap(slide.title, 36), VE_W / 2, 320 - 30 * (1 - ease), 66);
    ctx.font = "26px system-ui, sans-serif";
    ctx.fillText(slide.subtitle, VE_W / 2, 470);
  } else if (slide.type === "fact") {
    // Timeline bar across the top: a dot per event, this one filled
    const n = slide.dates.length, x0 = 100, x1 = VE_W - 100, yBar = 70;
    ctx.strokeStyle = "#9ca3af"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x0, yBar); ctx.lineTo(x1, yBar); ctx.stroke();
    slide.dates.forEach((d, k) => {
      const x = n === 1 ? (x0 + x1) / 2 : x0 + (x1 - x0) * k / (n - 1);
      const on = k === slide.step;
      ctx.fillStyle = on ? "#b91c1c" : k < slide.step ? "#1e3a5f" : "#d1d5db";
      ctx.beginPath(); ctx.arc(x, yBar, on ? 12 : 8, 0, Math.PI * 2); ctx.fill();
      if (on || n <= 8) {
        ctx.fillStyle = on ? "#b91c1c" : "#4b5563";
        ctx.font = `${on ? "bold " : ""}15px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(d, x, yBar + 34);
      }
    });
    ctx.textAlign = "left";
    const slideIn = 40 * (1 - ease);
    ctx.fillStyle = "#b91c1c";
    ctx.font = "bold 38px Georgia, serif";
    ctx.fillText(slide.date || "Undated", 70 - slideIn, 170);
    ctx.fillStyle = "#111827";
    ctx.font = "28px Georgia, serif";
    const hasPage = Boolean(slide.page);
    let y = veText(ctx, VisualExhibits.wrap(slide.text, hasPage ? 34 : 70).slice(0, 12), 70 - slideIn, 225, 40);
    if (slide.source) {
      ctx.fillStyle = "#4b5563";
      ctx.font = "italic 18px system-ui, sans-serif";
      veText(ctx, VisualExhibits.wrap(`Source: ${slide.source}`, hasPage ? 55 : 110).slice(0, 2), 70 - slideIn, Math.min(y + 20, 660), 24);
    }
    if (hasPage) vePage(ctx, slide.page, images, 700 + slideIn, 130, 520, 550);
  } else if (slide.type === "compare") {
    ctx.fillStyle = "#1e3a5f";
    ctx.font = "bold 30px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("Side by side", VE_W / 2, 56);
    ctx.textAlign = "left";
    vePage(ctx, slide.left, images, 40 - 40 * (1 - ease), 80, 590, 610);
    vePage(ctx, slide.right, images, 650 + 40 * (1 - ease), 80, 590, 610);
  }
  ctx.restore();
};

function veCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = VE_W; canvas.height = VE_H;
  return canvas;
}

window.visualExhibitPdf = async function visualExhibitPdf(slides) {
  const images = await loadVisualSlideImages(slides);
  const canvas = veCanvas(), ctx = canvas.getContext("2d");
  const jpegs = [];
  for (const s of slides) {
    drawVisualSlide(ctx, s, images, 1);
    const blob = await new Promise(r => canvas.toBlob(r, "image/jpeg", 0.92));
    jpegs.push({ bytes: new Uint8Array(await blob.arrayBuffer()), width: VE_W, height: VE_H });
  }
  return new Blob([VisualExhibits.imagesPdf(jpegs)], { type: "application/pdf" });
};

window.visualExhibitVideo = async function visualExhibitVideo(slides, { seconds = 3, onProgress, signal } = {}) {
  if (typeof MediaRecorder === "undefined") throw new Error("This browser can't record video.");
  const images = await loadVisualSlideImages(slides);
  const canvas = veCanvas(), ctx = canvas.getContext("2d");
  const mimeType = VE_VIDEO_TYPES.find(t => MediaRecorder.isTypeSupported(t)) || "";
  drawVisualSlide(ctx, slides[0], images, 0);
  const rec = new MediaRecorder(canvas.captureStream(30), mimeType ? { mimeType } : undefined);
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(r => { rec.onstop = r; });
  rec.start(250);
  const total = slides.length * seconds * 1000;
  const start = performance.now();
  await new Promise(done => {
    const frame = () => {
      const elapsed = performance.now() - start;
      if (elapsed >= total || (signal && signal.aborted)) return done();
      const k = Math.min(slides.length - 1, Math.floor(elapsed / (seconds * 1000)));
      drawVisualSlide(ctx, slides[k], images, (elapsed - k * seconds * 1000) / 700);
      if (onProgress) onProgress(elapsed / total);
      setTimeout(frame, 33); // timers keep running when the tab isn't painting, unlike requestAnimationFrame
    };
    frame();
  });
  rec.stop();
  await stopped;
  if (signal && signal.aborted) throw new Error("Stopped.");
  return new Blob(chunks, { type: (mimeType || "video/webm").split(";")[0] });
};

function veDownload(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/**
 * Builds the demonstrative and downloads it. facts: chronology indices; comparisons: [[tagA, tagB], …];
 * format: "pdf" or "video". Returns { slides, fileName, size }.
 */
window.makeVisualExhibit = async function makeVisualExhibit({ facts = [], comparisons = [], format = "pdf", title = "", onProgress, signal } = {}) {
  const slides = VisualExhibits.slides(caseData, { facts, comparisons, title });
  if (slides.length < 2) throw new Error("Pick at least one chronology event or comparison.");
  const blob = format === "video"
    ? await visualExhibitVideo(slides, { onProgress, signal })
    : await visualExhibitPdf(slides);
  const fileName = VisualExhibits.fileName(caseData, format === "video" ? "webm" : "pdf");
  veDownload(blob, fileName);
  return { slides: slides.length, fileName, size: blob.size };
};

window.openVisualExhibits = function openVisualExhibits() {
  const timeline = caseData.timeline || [];
  const tags = [...new Set(timeline.flatMap(t => VisualExhibits.tagsOf(t.event)))];
  const content = document.createElement("div");
  content.className = "visual-exhibits";
  content.innerHTML = `
    <p class="ve-intro">Pick the events to show. Each becomes a slide with its date, what happened and the page it cites, on a timeline. Add side-by-side comparisons of two pages. Save it as a PDF to hand up, or a video to play at a hearing.</p>
    <label class="ve-title">Title <input type="text" data-ve-title value="${esc(VisualExhibits.caseTitle(caseData))}"></label>
    <div class="ve-facts" data-ve-facts>${timeline.length ? timeline.map((t, i) => `
      <label class="ve-fact"><input type="checkbox" value="${i}"> <span class="ve-date">${esc(t.date || "Undated")}</span> ${esc(VisualExhibits.stripTags(t.event).slice(0, 140))}</label>`).join("") : "<p>Your chronology is empty.</p>"}
    </div>
    <div class="ve-compare">
      <strong>Side by side</strong>
      <div data-ve-pairs></div>
      <button type="button" class="btn" data-ve-add-pair ${tags.length < 2 ? "disabled" : ""}>Add a comparison</button>
    </div>
    <div class="ve-preview">
      <canvas width="${VE_W}" height="${VE_H}" data-ve-canvas></canvas>
      <div class="ve-nav"><button type="button" class="btn" data-ve-prev aria-label="Previous slide">‹</button><span data-ve-count></span><button type="button" class="btn" data-ve-next aria-label="Next slide">›</button><button type="button" class="btn" data-ve-play>Play</button></div>
    </div>
    <div class="ve-actions"><button type="button" class="btn btn-primary" data-ve-pdf>Download PDF</button><button type="button" class="btn" data-ve-video>Download video</button></div>
    <div class="ve-status" data-ve-status></div>`;
  const opts = tags.map(t => `<option>${esc(t)}</option>`).join("");
  const pairs = content.querySelector("[data-ve-pairs]");
  content.querySelector("[data-ve-add-pair]").addEventListener("click", () => {
    const row = document.createElement("div");
    row.className = "ve-pair";
    row.innerHTML = `<select data-ve-a>${opts}</select> vs <select data-ve-b>${opts}</select> <button type="button" class="btn" aria-label="Remove comparison">✕</button>`;
    row.querySelector("[data-ve-b]").selectedIndex = Math.min(1, tags.length - 1);
    row.querySelector("button").addEventListener("click", () => { row.remove(); refresh(); });
    row.addEventListener("change", refresh);
    pairs.append(row);
    refresh();
  });
  const choice = () => ({
    facts: [...content.querySelectorAll("[data-ve-facts] input:checked")].map(c => Number(c.value)),
    comparisons: [...pairs.querySelectorAll(".ve-pair")].map(r => [r.querySelector("[data-ve-a]").value, r.querySelector("[data-ve-b]").value]),
    title: content.querySelector("[data-ve-title]").value
  });
  const canvas = content.querySelector("[data-ve-canvas]"), ctx = canvas.getContext("2d");
  let slides = [], images = new Map(), at = 0, anim = 0, playing = 0;
  const show = (k, animate = true) => {
    at = Math.max(0, Math.min(slides.length - 1, k));
    content.querySelector("[data-ve-count]").textContent = `${at + 1} / ${slides.length}`;
    cancelAnimationFrame(anim);
    const t0 = performance.now();
    const step = () => {
      const t = animate ? (performance.now() - t0) / 700 : 1;
      drawVisualSlide(ctx, slides[at], images, t);
      if (t < 1) anim = requestAnimationFrame(step);
    };
    step();
  };
  const refresh = async () => {
    slides = VisualExhibits.slides(caseData, choice());
    images = await loadVisualSlideImages(slides);
    show(Math.min(at, slides.length - 1), false);
  };
  content.querySelector("[data-ve-facts]").addEventListener("change", refresh);
  content.querySelector("[data-ve-title]").addEventListener("input", refresh);
  content.querySelector("[data-ve-prev]").addEventListener("click", () => show(at - 1));
  content.querySelector("[data-ve-next]").addEventListener("click", () => show(at + 1));
  content.querySelector("[data-ve-play]").addEventListener("click", e => {
    if (playing) { clearInterval(playing); playing = 0; e.target.textContent = "Play"; return; }
    e.target.textContent = "Pause";
    show(0);
    playing = setInterval(() => {
      if (at >= slides.length - 1) { clearInterval(playing); playing = 0; e.target.textContent = "Play"; return; }
      show(at + 1);
    }, 3000);
  });
  const status = content.querySelector("[data-ve-status]");
  const run = format => async e => {
    e.target.disabled = true;
    status.textContent = format === "video" ? "Recording the video…" : "Making the PDF…";
    try {
      const out = await makeVisualExhibit({ ...choice(), format, onProgress: p => { status.textContent = `Recording the video… ${Math.round(p * 100)}%`; } });
      status.textContent = `Saved ${out.fileName} (${out.slides} slides).`;
    } catch (err) {
      status.textContent = err.message;
    } finally { e.target.disabled = false; }
  };
  content.querySelector("[data-ve-pdf]").addEventListener("click", run("pdf"));
  content.querySelector("[data-ve-video]").addEventListener("click", run("video"));
  refresh();
  return openDialog({ title: "Visual exhibits", content, actions: [{ label: "Close", value: null }] })
    .finally(() => { if (playing) clearInterval(playing); cancelAnimationFrame(anim); });
};
