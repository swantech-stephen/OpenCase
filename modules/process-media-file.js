// Function Module: probeMediaFile, mediaPlaybackUrl, processMediaFile
// Audio and video exhibits (issue #3). A recording becomes one exhibit page whose image is a slip sheet
// (a still from the video, or a sound icon, with the file details), so thumbnails, the binder and the AI all
// keep working; the page viewer plays the recording itself. See media-exhibit.js for the page shape.

// Probes are cached per File, because the metadata reader and the importer both ask about the same file
const mediaProbes = new WeakMap();
// Playback addresses for recordings added in this visit, so they play before (or without) a stored original
const mediaPlaybackUrls = new WeakMap();

/**
 * Reads a recording's length and picture size in the browser, and grabs a still from a video.
 * Resolves with { kind, duration, width, height, poster (canvas or null), url, playable }; never rejects.
 */
window.probeMediaFile = function probeMediaFile(file) {
  if (mediaProbes.has(file)) return mediaProbes.get(file);
  const kind = MediaExhibit.kindOf(file.name, file.type) || "audio";
  const probe = new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(kind === "video" ? "video" : "audio");
    el.preload = "metadata";
    el.muted = true;
    el.playsInline = true;
    const result = { kind, duration: null, width: null, height: null, poster: null, url, playable: false };
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      el.removeAttribute("src");
      el.load();
      resolve(result);
    };
    const timer = setTimeout(finish, 15000);

    el.addEventListener("error", finish, { once: true });
    el.addEventListener("loadedmetadata", () => {
      result.playable = true;
      result.duration = Number.isFinite(el.duration) ? el.duration : null;
      if (kind !== "video" || !el.videoWidth) return finish();
      result.width = el.videoWidth;
      result.height = el.videoHeight;
      // A frame a little way in is more telling than the first one, which is often black
      const at = result.duration ? Math.min(1, result.duration / 10) : 0;
      el.addEventListener("seeked", () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = el.videoWidth;
          canvas.height = el.videoHeight;
          canvas.getContext("2d").drawImage(el, 0, 0);
          result.poster = canvas;
        } catch (err) { /* no still; the slip sheet uses the icon instead */ }
        finish();
      }, { once: true });
      el.currentTime = at || 0.001;
    }, { once: true });
    el.src = url;
  });
  mediaProbes.set(file, probe);
  return probe;
}

/** Where the page viewer can play a recording page from, or "" when it can't */
window.mediaPlaybackUrl = function mediaPlaybackUrl(page) {
  if (!page?.media) return "";
  const local = mediaPlaybackUrls.get(page);
  if (local) return local;
  return page.original?.id ? `${ORIGINALS_URL}/${encodeURIComponent(page.original.id)}?inline=1` : "";
}

/** Letter-size slip sheet (150 dpi) as a JPEG data URL: black on white like every other page */
function drawMediaSlipSheet(media, poster, sha256) {
  const W = 1275, H = 1650, M = 110;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 4;
  ctx.strokeRect(M / 2, M / 2, W - M, H - M);

  // Picture area: the video still, or a sound icon for audio
  const boxW = W - 2 * M, boxH = 760, boxY = M + 40;
  if (poster) {
    const scale = Math.min(boxW / poster.width, boxH / poster.height);
    const w = poster.width * scale, h = poster.height * scale;
    const x = (W - w) / 2, y = boxY + (boxH - h) / 2;
    ctx.drawImage(poster, x, y, w, h);
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    // Play mark, so the page reads as a video at a glance
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.beginPath();
    ctx.arc(W / 2, y + h / 2, 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(W / 2 - 24, y + h / 2 - 38);
    ctx.lineTo(W / 2 - 24, y + h / 2 + 38);
    ctx.lineTo(W / 2 + 40, y + h / 2);
    ctx.closePath();
    ctx.fill();
  } else {
    const cx = W / 2, cy = boxY + boxH / 2;
    ctx.fillStyle = "#000000";
    // Speaker
    ctx.fillRect(cx - 230, cy - 55, 70, 110);
    ctx.beginPath();
    ctx.moveTo(cx - 160, cy - 55);
    ctx.lineTo(cx - 70, cy - 140);
    ctx.lineTo(cx - 70, cy + 140);
    ctx.lineTo(cx - 160, cy + 55);
    ctx.closePath();
    ctx.fill();
    // Sound waves
    ctx.lineWidth = 18;
    ctx.lineCap = "round";
    [80, 150, 220].forEach(r => {
      ctx.beginPath();
      ctx.arc(cx - 60, cy, r, -Math.PI / 4, Math.PI / 4);
      ctx.stroke();
    });
  }

  // Text lines, wrapped to the page width
  let y = boxY + boxH + 110;
  const fonts = {
    title: ["bold 64px Georgia, 'Times New Roman', serif", 84],
    file: ["bold 40px Georgia, 'Times New Roman', serif", 58],
    detail: ["32px Georgia, 'Times New Roman', serif", 48],
    note: ["italic 30px Georgia, 'Times New Roman', serif", 44]
  };
  ctx.fillStyle = "#000000";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  for (const line of MediaExhibit.slipSheetLines(media, sha256)) {
    const [font, lineHeight] = fonts[line.role] || fonts.detail;
    ctx.font = font;
    if (line.role === "note") y += 30;
    const words = line.text.split(/(\s+|(?<=[_\-.]))/).filter(Boolean);
    let current = "";
    const flush = () => { if (current.trim()) { ctx.fillText(current.trim(), W / 2, y); y += lineHeight; } current = ""; };
    for (const word of words) {
      if (ctx.measureText(current + word).width > W - 2 * M - 40 && current.trim()) flush();
      current += word;
    }
    flush();
  }
  return canvas.toDataURL("image/jpeg", 0.85);
}

/** Adds an audio or video file as an exhibit page (exhibits and discovery uploads) */
window.processMediaFile = async function processMediaFile(file, mode) {
  logAI("Recording", `Reading ${file.name}...`);
  const probe = await probeMediaFile(file);
  const original = originalRefs.get(file);
  const media = {
    kind: probe.kind,
    type: file.type || original?.type || "",
    name: file.name,
    size: file.size,
    duration: probe.duration,
    width: probe.width,
    height: probe.height
  };
  if (!probe.playable) {
    notify(`${file.name} was added, but this browser can't play it, so its length and picture weren't read. The original is still kept.`, "error");
  }

  const page = {
    sourceFile: file.name,
    imageBase64: drawMediaSlipSheet(media, probe.poster, original?.sha256),
    rawText: "",
    media
  };
  if (probe.playable) mediaPlaybackUrls.set(page, probe.url);
  else URL.revokeObjectURL(probe.url);
  await attachPageToExhibitGroup(file, page, mode);
}
