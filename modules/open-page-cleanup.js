// Function Module: Clean up bad scans (#633). Turns, straightens, crops and raises the contrast of a page picture on a
// canvas in this browser, reads the cleaned copy again, and leaves it beside the page to compare and take or leave.
// The original picture and text stay on the page so a cleanup can be undone. Logic: page-cleanup.js.

const pcLoadImage = (url) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error("The page picture couldn't be opened."));
  img.src = url;
});

const pcCanvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

/**
 * A cleaned copy of a page picture: { imageBase64, plan, steps }. imageBase64 is null when there's nothing to fix.
 * opts: rotate (0/90/180/270), deskew (degrees, or false), crop (false), contrast (false) override the guesses.
 */
window.cleanPageImage = async function cleanPageImage(dataUrl, opts = {}) {
  const img = await pcLoadImage(dataUrl);
  const W = img.naturalWidth, H = img.naturalHeight;
  if (!W || !H) throw new Error("The page picture is empty.");
  // Guess at a small size: quick, and enough to see lines of text
  const k = Math.min(1, 900 / Math.max(W, H));
  const a = pcCanvas(W * k, H * k);
  const actx = a.getContext("2d", { willReadFrequently: true });
  actx.fillStyle = "#fff";
  actx.fillRect(0, 0, a.width, a.height);
  actx.drawImage(img, 0, 0, a.width, a.height);
  const g = PageCleanup.gray(actx.getImageData(0, 0, a.width, a.height).data, a.width, a.height);
  const plan = PageCleanup.plan(g, a.width, a.height, opts);
  const steps = PageCleanup.describe(plan);
  if (PageCleanup.isEmpty(plan)) return { imageBase64: null, plan, steps };

  // 1. Quarter turns
  const q = plan.rotate % 180 !== 0;
  let c = pcCanvas(q ? H : W, q ? W : H);
  let ctx = c.getContext("2d");
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(plan.rotate * Math.PI / 180);
  ctx.drawImage(img, -W / 2, -H / 2);

  // 2. Straighten: turn back by the tilt, on white
  if (plan.deskew) {
    const rad = -plan.deskew * Math.PI / 180;
    const cw = Math.abs(c.width * Math.cos(rad)) + Math.abs(c.height * Math.sin(rad));
    const ch = Math.abs(c.width * Math.sin(rad)) + Math.abs(c.height * Math.cos(rad));
    const out = pcCanvas(cw, ch);
    const octx = out.getContext("2d");
    octx.fillStyle = "#fff";
    octx.fillRect(0, 0, out.width, out.height);
    octx.translate(out.width / 2, out.height / 2);
    octx.rotate(rad);
    octx.drawImage(c, -c.width / 2, -c.height / 2);
    c = out;
  }

  // 3. Crop to the paper (measured after straightening)
  if (plan.crop) {
    const { x, y, w, h } = plan.crop;
    const cut = pcCanvas(w * c.width, h * c.height);
    cut.getContext("2d").drawImage(c, x * c.width, y * c.height, cut.width, cut.height, 0, 0, cut.width, cut.height);
    c = cut;
  }

  // 4. Contrast
  if (plan.levels) {
    ctx = c.getContext("2d", { willReadFrequently: true });
    const data = ctx.getImageData(0, 0, c.width, c.height);
    PageCleanup.applyLevels(data.data, plan.levels);
    ctx.putImageData(data, 0, 0);
  }
  return { imageBase64: c.toDataURL("image/jpeg", 0.92), plan, steps };
};

/** Reads a cleaned picture: with the image-reading model when asked (and set up), otherwise OCR in this browser */
async function pcRead(imageBase64, page, { reader = "ocr", outside = false, label = "page" } = {}) {
  if (reader === "model" && window.aiAvailable) {
    const run = () => streamFetchJSON({
      model: MODEL_NAME, temperature: 0, messages: OcrQuality.buildMessages({ imageBase64, rawText: page.rawText }),
      response_format: { type: "json_schema", json_schema: { name: "page_text", strict: true, schema: OcrQuality.SCHEMA } }
    }, `Reading cleaned ${label}`);
    const reply = await (window.agentPool ? agentPool.run(run, { label: `Read cleaned ${label}`, group: "reread", outside }) : run());
    return { text: String(reply && reply.text || "").trim(), reader: typeof activeAiModel === "function" ? activeAiModel() : "model" };
  }
  return { text: await ocrImageText(imageBase64), reader: "OCR" };
}

/** True when the page's text came from reading the picture (so a cleaner picture should be read again) */
const pcTextFromPicture = (page) => {
  const t = String(page.rawText || "").trim();
  if (!t) return true;
  if (/ocr|reread|cleanup/i.test(String(page.textSource || "")) || page.ocr) return true;
  return OcrQuality.pageScore(page).score < OcrQuality.POOR;
};

/**
 * Cleans one page and reads it again. The cleaned copy waits beside the page (`accept: true` takes it straight
 * away). Returns { suggestion, accepted, steps } or { error } or { clean: true } when there's nothing to fix.
 */
window.cleanUpPage = async function cleanUpPage(doc, pageNumber, { accept = false, reader = "ocr", reread = true, outside = false, ...opts } = {}) {
  const page = doc && doc.pages && doc.pages[pageNumber - 1];
  if (!page) return { error: `There's no page ${pageNumber}.` };
  if (page.media) return { error: `Page ${pageNumber} is a recording, not a picture.` };
  if (!/^data:image\//.test(String(page.imageBase64 || ""))) return { error: `Page ${pageNumber} has no picture to clean up.` };
  const label = `${doc.id || doc.name || "document"}, Pg ${pageNumber}`;
  let cleaned;
  try {
    cleaned = await cleanPageImage(page.imageBase64, opts);
  } catch (err) {
    return { error: err.message || String(err) };
  }
  if (!cleaned.imageBase64) return { clean: true, steps: [] };
  let text = null, by = "";
  if (reread && pcTextFromPicture(page)) {
    try {
      const r = await pcRead(cleaned.imageBase64, page, { reader, outside, label });
      text = r.text || null;
      by = r.reader;
    } catch (err) {
      // The cleaned picture is still worth offering without new text
      by = "";
    }
  }
  const suggestion = PageCleanup.suggest(page, { imageBase64: cleaned.imageBase64, text, steps: cleaned.steps, reader: by });
  let accepted = false;
  if (accept) { holdCaseHistory?.(`Clean up ${label}`); accepted = PageCleanup.accept(page); }
  saveCaseState();
  return { suggestion, accepted, steps: cleaned.steps };
};

/** Cleans every poorly read page (or those of one document), a few at a time */
window.cleanUpPoorPages = async function cleanUpPoorPages({ doc = null, pages = null, accept = false, reader = "ocr", outside = false } = {}) {
  let list = OcrQuality.poorPages(caseData, { doc }).filter(p => !p.doc.pages[p.page - 1].cleanupSuggestion && !p.doc.pages[p.page - 1].cleanupOriginal);
  if (pages && pages.length) list = list.filter(p => pages.includes(p.page));
  const results = [];
  // OCR in the browser is one worker; models go through the shared pool anyway
  for (const p of list) results.push({ label: p.label, page: p.page, ...(await cleanUpPage(p.doc, p.page, { accept, reader, outside })) });
  renderAll?.();
  return results;
};

/** Take, leave or undo a cleanup: "use", "keep", "undo" */
window.settleCleanup = function settleCleanup(doc, pageNumber, choice) {
  const page = doc && doc.pages && doc.pages[pageNumber - 1];
  if (!page) return false;
  const label = `${doc.id || doc.name || "document"}, Pg ${pageNumber}`;
  holdCaseHistory?.(`${choice === "undo" ? "Put back the original of" : "Clean up"} ${label}`);
  const ok = choice === "use" ? PageCleanup.accept(page) : choice === "keep" ? PageCleanup.dismiss(page) : choice === "undo" ? PageCleanup.undo(page) : false;
  if (ok) { saveCaseState(); renderAll?.(); }
  return ok;
};

/** The window for one page: before and after, the steps (each can be turned off), and the old and new text */
window.openPageCleanup = function openPageCleanup(doc, pageNumber) {
  const page = doc && doc.pages && doc.pages[pageNumber - 1];
  if (!page) return Promise.resolve(null);
  const label = `${doc.id || doc.name || "Document"}, Pg ${pageNumber}`;
  const box = document.createElement("div");
  box.className = "pcl-box";
  box.id = "pageCleanupBox";
  const opts = { rotate: null, deskew: true, crop: true, contrast: true, model: false };
  const readOnly = !!window.isSharedReadOnly;
  let busy = false, note = "";

  const draw = () => {
    const s = page.cleanupSuggestion;
    const orig = page.cleanupOriginal;
    const before = orig ? orig.imageBase64 : page.imageBase64;
    const after = s ? s.imageBase64 : orig ? page.imageBase64 : "";
    box.innerHTML = `
      <p class="field-hint">Done in this browser on a copy. The original picture and text stay with the page, so you can put them back.</p>
      <fieldset class="pcl-opts"${readOnly || orig ? " disabled" : ""}>
        <legend class="sr-only">Steps</legend>
        <span class="pcl-turn">Turn <button type="button" class="btn-action" data-pcl-turn="-90" aria-label="Turn a quarter turn left">⟲</button><button type="button" class="btn-action" data-pcl-turn="90" aria-label="Turn a quarter turn right">⟳</button><span class="field-hint">${opts.rotate == null ? "auto" : `${opts.rotate}°`}</span></span>
        <label><input type="checkbox" data-pcl-opt="deskew"${opts.deskew ? " checked" : ""}> Straighten</label>
        <label><input type="checkbox" data-pcl-opt="crop"${opts.crop ? " checked" : ""}> Crop to the page</label>
        <label><input type="checkbox" data-pcl-opt="contrast"${opts.contrast ? " checked" : ""}> Raise contrast</label>
        ${window.aiAvailable ? `<label title="A model that can read images; otherwise OCR in this browser"><input type="checkbox" data-pcl-opt="model"${opts.model ? " checked" : ""}> Read with the AI model</label>` : ""}
        <button type="button" class="btn-action btn-primary" data-pcl-run>${s ? "Clean up again" : "Clean up and re-read"}</button>
      </fieldset>
      <p class="field-hint" id="pclStatus" role="status">${esc(busy ? "Cleaning up and reading…" : note)}</p>
      <div class="pcl-compare">
        <figure><figcaption>${orig ? "Original" : "Now"}</figcaption><img alt="${esc(label)} before" src="${before}"></figure>
        ${after ? `<figure><figcaption>${s ? "Cleaned up" : "In use now"}${(s || page.cleanedUp)?.steps?.length ? `: ${esc((s || page.cleanedUp).steps.join(", "))}` : ""}</figcaption><img alt="${esc(label)} cleaned up" src="${after}"></figure>` : ""}
      </div>
      ${s && s.text ? `<div class="pcl-compare pcl-text">
        <div><div class="pcl-cap">Text now</div><pre>${esc(page.rawText || "(no text)")}</pre></div>
        <div><div class="pcl-cap">Read again${s.reader ? ` by ${esc(s.reader)}` : ""}</div><pre>${esc(s.text)}</pre></div>
      </div>` : ""}
      ${!readOnly && s ? `<div class="pcl-row"><button type="button" class="btn-action btn-primary" data-pcl-do="use">Use the cleaned page</button><button type="button" class="btn-action" data-pcl-do="keep">Keep the original</button></div>` : ""}
      ${!readOnly && orig ? `<div class="pcl-row"><button type="button" class="btn-action" data-pcl-do="undo">Put the original back</button></div>` : ""}`;
  };

  const run = async () => {
    busy = true; note = ""; draw();
    const out = await cleanUpPage(doc, pageNumber, { rotate: opts.rotate == null ? undefined : opts.rotate, deskew: opts.deskew ? undefined : false, crop: opts.crop ? undefined : false, contrast: opts.contrast ? undefined : false, reader: opts.model ? "model" : "ocr" });
    busy = false;
    note = out.error ? out.error : out.clean ? "This page already looks clean. Turn it, or change the steps, and try again." : `${out.steps.join(", ")}.`;
    draw();
  };

  box.addEventListener("click", async (e) => {
    const t = e.target;
    if (busy) return;
    if (t.closest("[data-pcl-turn]")) {
      opts.rotate = (((opts.rotate || 0) + Number(t.closest("[data-pcl-turn]").dataset.pclTurn)) % 360 + 360) % 360;
      return run();
    }
    if (t.closest("[data-pcl-run]")) return run();
    const act = t.closest("[data-pcl-do]");
    if (act) { settleCleanup(doc, pageNumber, act.dataset.pclDo); note = ""; draw(); }
  });
  box.addEventListener("change", (e) => {
    const o = e.target.closest("[data-pcl-opt]");
    if (o) opts[o.dataset.pclOpt] = o.checked;
  });
  draw();
  return openDialog({ title: `Clean up ${label}`, content: box, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
