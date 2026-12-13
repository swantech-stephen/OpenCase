// Function Module: recordClip, makeClip, downloadClipFiles, clipControls (issue #277)
// Clip a recording: play the stored original from the start time to the end time into a canvas (the video, or a
// plain card for audio), draw the transcript's captions over it, and record that with the sound. The clip is added
// as a new exhibit with a certificate (source file, checksums, start and end); see av-clip.js for the pure part.

const CLIP_TYPES = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];

function clipWait(el, event) {
  return new Promise((resolve, reject) => {
    const ok = () => { el.removeEventListener("error", bad); resolve(); };
    const bad = () => { el.removeEventListener(event, ok); reject(new Error("The recording couldn't be read.")); };
    el.addEventListener(event, ok, { once: true });
    el.addEventListener("error", bad, { once: true });
  });
}

function drawClipFrame(ctx, el, { W, H, video, label, caption }) {
  ctx.fillStyle = "#111";
  ctx.fillRect(0, 0, W, H);
  if (video) {
    try { ctx.drawImage(el, 0, 0, W, H); } catch (e) { /* no frame yet */ }
  } else {
    ctx.fillStyle = "#eee";
    ctx.font = `600 ${Math.round(H / 14)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(label.title, W / 2, H * 0.38);
  }
  // Where in the source this frame is, top left
  ctx.font = `${Math.round(H / 28)}px monospace`;
  ctx.textAlign = "left";
  const tag = `${label.id} · ${AvClip.clock(el.currentTime)}`;
  const tw = ctx.measureText(tag).width;
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(10, 10, tw + 16, H / 20);
  ctx.fillStyle = "#fff";
  ctx.fillText(tag, 18, 10 + H / 28);
  if (!caption) return;
  // The caption, wrapped, on a dark band at the bottom
  const size = Math.round(H / 20);
  ctx.font = `${size}px sans-serif`;
  const words = caption.split(/\s+/), lines = [];
  let line = "";
  words.forEach(w => {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > W * 0.88 && line) { lines.push(line); line = w; } else line = next;
  });
  if (line) lines.push(line);
  const shown = lines.slice(-3);
  const boxH = shown.length * size * 1.3 + size * 0.6;
  ctx.fillStyle = "rgba(0,0,0,0.72)";
  ctx.fillRect(0, H - boxH, W, boxH);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  shown.forEach((l, i) => ctx.fillText(l, W / 2, H - boxH + size * 1.1 + i * size * 1.3));
}

/** Records part of a recording page, with captions drawn in. Resolves with a Blob (WebM). */
window.recordClip = async function recordClip(page, { start, end, captions = [], label = { id: "", title: "" }, onProgress, signal } = {}) {
  const url = mediaPlaybackUrl(page);
  if (!url) throw new Error("The original recording isn't available to clip.");
  if (typeof MediaRecorder === "undefined") throw new Error("This browser can't record clips.");
  const mimeType = CLIP_TYPES.find(t => MediaRecorder.isTypeSupported(t)) || "";
  const video = page.media && page.media.kind === "video";
  const el = document.createElement(video ? "video" : "audio");
  el.preload = "auto";
  el.playsInline = true;
  el.src = url;
  await clipWait(el, "loadedmetadata");
  const scale = video && el.videoWidth ? Math.min(1, 1280 / el.videoWidth) : 1;
  const W = video && el.videoWidth ? Math.round(el.videoWidth * scale / 2) * 2 : 1280;
  const H = video && el.videoHeight ? Math.round(el.videoHeight * scale / 2) * 2 : 720;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  // The sound goes to the recorder only, not the speakers
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  const dest = ac.createMediaStreamDestination();
  ac.createMediaElementSource(el).connect(dest);
  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(resolve => { rec.onstop = resolve; });

  el.currentTime = start;
  await clipWait(el, "seeked");
  const draw = () => drawClipFrame(ctx, el, { W, H, video, label, caption: AvClip.captionAt(captions, el.currentTime - start) });
  draw();
  let timer = null;
  try {
    await ac.resume();
    rec.start(250);
    await el.play();
    await new Promise((resolve, reject) => {
      timer = setInterval(() => {
        draw();
        if (onProgress) onProgress(Math.min(1, (el.currentTime - start) / (end - start)));
        if (signal && signal.aborted) return reject(new Error("Stopped."));
        if (el.currentTime >= end || el.ended) resolve();
      }, 33);
    });
  } finally {
    clearInterval(timer);
    el.pause();
    if (rec.state !== "inactive") rec.stop();
    await stopped;
    stream.getTracks().forEach(t => t.stop());
    ac.close().catch(() => {});
    el.removeAttribute("src");
    el.load();
  }
  return new Blob(chunks, { type: (mimeType || "video/webm").split(";")[0] });
};

// Clip files made in this visit, for the download buttons (the clip itself is also kept as the exhibit's original)
const clipFiles = new Map();

/**
 * Makes a clip of a recording exhibit and adds it as a new exhibit, with its captions as the new exhibit's
 * transcript and the certificate saved on it. Resolves with { exhibit, certificate, captions, fileName }.
 */
window.makeClip = async function makeClip(exhibit, { pageIndex = 0, start, end, captions = true, onProgress, signal } = {}) {
  const page = exhibit && exhibit.pages ? exhibit.pages[pageIndex] : null;
  if (!page || !page.media) throw new Error(`${exhibit ? exhibit.id : "That exhibit"} isn't a recording.`);
  const r = AvClip.range(start, end, page.media.duration);
  if (r.error) throw new Error(r.error);
  const caps = captions && page.transcript ? AvClip.captions(page.transcript, r.start, r.end) : [];
  const blob = await recordClip(page, {
    start: r.start, end: r.end, captions: caps, onProgress, signal,
    label: { id: exhibit.id, title: exhibit.description || page.media.name || exhibit.id }
  });
  if (!blob.size) throw new Error("The clip came out empty. Play the recording once in the viewer, then try again.");
  const name = AvClip.fileName(exhibit.id, r.start, r.end);
  const file = new File([blob], name, { type: blob.type });

  const before = new Set(CaseDocs.exhibits(caseData));
  targetAppendExhibitIndex = null;
  window._currentPdfGroup = null;
  const original = await processUploadedFile(file, "exhibits");
  const added = CaseDocs.exhibits(caseData).find(x => !before.has(x));
  if (!added) throw new Error("The clip was made but couldn't be added as an exhibit.");

  const src = AvClip.source({
    exhibitId: exhibit.id, fileName: page.original ? page.original.name : page.sourceFile || "",
    sha256: page.original ? page.original.sha256 || "" : "", start: r.start, end: r.end, captioned: caps.length > 0
  });
  added.description = `Clip of ${exhibit.id}, ${AvClip.clock(r.start)}–${AvClip.clock(r.end)}${exhibit.description ? `: ${exhibit.description}` : ""}`;
  const cert = AvClip.certificate(src, { clipName: name, clipSha256: original ? original.sha256 || "" : "", clipExhibitId: added.id });
  added.clipOf = { ...src, certificate: cert };
  const clipPage = added.pages[0];
  if (caps.length && clipPage) {
    const t = page.transcript;
    clipPage.transcript = {
      segments: caps.map(c => ({ start: c.from, end: c.to, text: c.text, speaker: "" })), speakers: {},
      language: t.language || "", model: t.model || "", engine: t.engine || "", createdAt: t.createdAt || "", edited: !!t.edited
    };
    clipPage.rawText = Transcript.toText(clipPage.transcript);
  }
  clipFiles.set(added, { blob, name, srt: AvClip.toSrt(caps) });
  saveCaseState();
  renderAll();
  return { exhibit: added, certificate: cert, captions: caps.length, fileName: name };
};

function clipDownload(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Downloads a clip exhibit's files: "clip", "certificate" or "captions" */
window.downloadClipFiles = async function downloadClipFiles(clipExhibit, what) {
  const kept = clipFiles.get(clipExhibit);
  const base = (kept ? kept.name : `${clipExhibit.id} clip`).replace(/\.\w+$/, "");
  if (what === "certificate") return clipDownload(new Blob([clipExhibit.clipOf.certificate], { type: "text/plain;charset=utf-8" }), `${base} certificate.txt`);
  if (what === "captions") {
    const p = clipExhibit.pages[0];
    const srt = kept ? kept.srt : AvClip.toSrt(p && p.transcript ? p.transcript.segments.map(s => ({ from: s.start, to: s.end, text: s.text })) : []);
    return clipDownload(new Blob([srt], { type: "text/plain;charset=utf-8" }), `${base}.srt`);
  }
  if (kept) return clipDownload(kept.blob, kept.name);
  const url = mediaPlaybackUrl(clipExhibit.pages[0]);
  if (url) { const res = await fetch(url); return clipDownload(await res.blob(), `${base}.webm`); }
};

/** The clip row under a recording in the page viewer */
window.clipControls = function clipControls({ page, player, exhibit }) {
  const box = document.createElement("div");
  box.className = "pv-clip";
  const id = `pvClip${Date.now()}`;
  box.innerHTML = `
    <span class="pv-clip-title">Clip</span>
    <label for="${id}s">From</label><input id="${id}s" class="field-input pv-clip-time" data-clip-start value="0:00" aria-label="Clip start">
    <button type="button" class="btn btn-small" data-clip-here="start" title="Use where the player is now">Here</button>
    <label for="${id}e">to</label><input id="${id}e" class="field-input pv-clip-time" data-clip-end value="${AvClip.clock(Math.min(30, page.media.duration || 30))}" aria-label="Clip end">
    <button type="button" class="btn btn-small" data-clip-here="end" title="Use where the player is now">Here</button>
    ${page.transcript ? `<label class="pv-clip-caps"><input type="checkbox" data-clip-caps checked> Captions</label>` : ""}
    <button type="button" class="btn" data-clip-make>Make clip</button>
    <span class="pv-clip-note" role="status" data-clip-note></span>`;
  const note = box.querySelector("[data-clip-note]");
  box.querySelectorAll("[data-clip-here]").forEach(b => b.addEventListener("click", () => {
    box.querySelector(b.dataset.clipHere === "start" ? "[data-clip-start]" : "[data-clip-end]").value = AvClip.clock(player.currentTime || 0);
  }));
  box.querySelector("[data-clip-make]").addEventListener("click", async e => {
    const start = AvClip.parseClock(box.querySelector("[data-clip-start]").value);
    const end = AvClip.parseClock(box.querySelector("[data-clip-end]").value);
    const r = AvClip.range(start, end, page.media.duration);
    if (r.error) { note.textContent = r.error; return; }
    e.target.disabled = true;
    player.pause();
    try {
      const caps = box.querySelector("[data-clip-caps]");
      const out = await makeClip(exhibit, { pageIndex: exhibit.pages.indexOf(page), start: r.start, end: r.end, captions: !caps || caps.checked,
        onProgress: f => { note.textContent = `Recording the clip… ${Math.round(f * 100)}% (it plays through once, silently)`; } });
      note.innerHTML = "";
      note.append(`Added as ${out.exhibit.id}${out.captions ? ` with ${out.captions} caption${out.captions === 1 ? "" : "s"}` : ""}. `);
      [["clip", "Download clip"], ["certificate", "Certificate"], ["captions", "Captions (.srt)"]].forEach(([what, text]) => {
        if (what === "captions" && !out.captions) return;
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn btn-small";
        b.textContent = text;
        b.addEventListener("click", () => downloadClipFiles(out.exhibit, what));
        note.append(b, " ");
      });
    } catch (err) {
      note.textContent = `Couldn't make the clip: ${err.message}`;
    } finally { e.target.disabled = false; }
  });
  return box;
};
