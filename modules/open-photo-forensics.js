// Function Module: openPhotoForensics and captureVideoFrame (issue #216)
/**
 * "Check photo" from the page viewer: reads the photo's full metadata (from the original file when it was kept),
 * lists warnings (dates that disagree, editing software, stripped metadata), draws an error level analysis
 * overlay, offers reverse image search links and saves the findings on the exhibit with the tool versions.
 * Nothing leaves the browser: the reverse search links open the search sites, where you add the image yourself.
 */
const FORENSICS_ELA_QUALITY = 0.9;
const FORENSICS_MAX_SIDE = 1600;

function forensicsLoadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("the image couldn't be read"));
    img.src = src;
  });
}

async function forensicsFileOf(page) {
  if (page.original?.id) {
    const res = await fetch(`${ORIGINALS_URL}/${encodeURIComponent(page.original.id)}`).catch(() => null);
    if (res && res.ok) return { blob: await res.blob(), fromOriginal: true, name: page.original.name || page.sourceFile || "" };
  }
  if (page.imageBase64) return { blob: await (await fetch(page.imageBase64)).blob(), fromOriginal: false, name: page.sourceFile || "" };
  return null;
}

/** Error level analysis of an image URL: { canvas, mean } */
async function forensicsEla(src) {
  const img = await forensicsLoadImage(src);
  const ratio = Math.min(1, FORENSICS_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * ratio)), h = Math.max(1, Math.round(img.naturalHeight * ratio));
  const draw = (source) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d").drawImage(source, 0, 0, w, h);
    return c;
  };
  const first = draw(img);
  const resaved = await forensicsLoadImage(first.toDataURL("image/jpeg", FORENSICS_ELA_QUALITY));
  const a = first.getContext("2d").getImageData(0, 0, w, h).data;
  const b = draw(resaved).getContext("2d").getImageData(0, 0, w, h).data;
  const { pixels, mean } = PhotoForensics.elaDiff(a, b);
  const out = document.createElement("canvas");
  out.width = w; out.height = h;
  out.className = "pf-ela";
  out.getContext("2d").putImageData(new ImageData(pixels, w, h), 0, 0);
  return { canvas: out, mean };
}

function forensicsValue(v) {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v) || ArrayBuffer.isView(v)) return Array.from(v).slice(0, 16).join(", ");
  if (typeof v === "object") return JSON.stringify(v).slice(0, 200);
  return String(v).slice(0, 200);
}

window.openPhotoForensics = async function openPhotoForensics(exhibit, pageIndex, label = "Exhibit") {
  const page = exhibit?.pages?.[pageIndex];
  if (!page) return;
  const box = document.createElement("div");
  box.className = "photo-forensics";
  box.innerHTML = `<p class="pf-status" role="status">Reading the photo…</p>`;
  const done = openDialog({
    title: `Check photo: ${label}, Pg ${pageIndex + 1}`,
    content: box,
    actions: [{ label: "Close", value: "close" }]
  });

  let raw = {}, fields = {}, file = null, sha = "";
  try {
    file = await forensicsFileOf(page);
    if (file && window.exifr) {
      raw = (await exifr.parse(file.blob, { tiff: true, exif: true, gps: true, xmp: true, iptc: true, ifd1: false, icc: false, mergeOutput: true, translateKeys: true, translateValues: false, reviveValues: false, sanitize: true, silentErrors: true })) || {};
      fields = ExhibitMetadata.normalizeImage(raw);
    }
    if (file) sha = (await sha256Hex(file.blob)) || "";
  } catch (err) {
    console.warn("Photo check: metadata", err);
  }
  // A page made from an upload is re-encoded and has no metadata; use what was read when the file came in
  if (!Object.keys(fields).length) {
    const records = Array.isArray(exhibit.metadata) ? exhibit.metadata : [];
    const rec = records.find(r => r?.file?.name && r.file.name === page.sourceFile) || records.find(r => r?.fields);
    if (rec?.fields) fields = rec.fields;
  }
  const fileName = file?.name || page.sourceFile || "";
  const meta = (Array.isArray(exhibit.metadata) ? exhibit.metadata : []).find(r => r?.file?.name === fileName);
  const found = PhotoForensics.warnings(fields, { fileName, fileModified: meta?.file?.lastModified || null });

  let ela = null;
  try {
    const src = file?.blob ? URL.createObjectURL(file.blob) : page.imageBase64;
    ela = await forensicsEla(src).catch(() => (page.imageBase64 && src !== page.imageBase64 ? forensicsEla(page.imageBase64) : null));
    if (file?.blob) URL.revokeObjectURL(src);
  } catch (err) {
    console.warn("Photo check: ELA", err);
  }

  const rows = Object.entries(raw).filter(([, v]) => v !== undefined && v !== "" && !(v instanceof Uint8Array && v.length > 64));
  const tableRows = (rows.length ? rows.map(([k, v]) => [k, forensicsValue(v)]) : Object.entries(fields).map(([k, v]) => [k, forensicsValue(v)]));
  const levelName = { high: "Warning", medium: "Check", info: "Note" };
  box.innerHTML = `
    <p class="pf-source">${esc(fileName || "This page")}${file?.fromOriginal ? " (original file)" : " (page image: the original wasn't kept, so the metadata is what was read on upload)"}${sha ? `<br><span class="pf-hash">SHA-256 ${esc(sha)}</span>` : ""}</p>
    <h3>Findings</h3>
    <ul class="pf-warnings">${found.length ? found.map(w => `<li class="pf-${w.level}" data-kind="${esc(w.kind)}"><strong>${levelName[w.level]}:</strong> ${esc(w.text)}</li>`).join("") : `<li class="pf-info">No warnings from the metadata.</li>`}</ul>
    <h3>Error level analysis</h3>
    <div class="pf-ela-wrap"></div>
    <p class="pf-caveat">${esc(PhotoForensics.ELA_CAVEAT)}</p>
    <h3>Reverse image search</h3>
    <p class="pf-links">${PhotoForensics.searchLinks().map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.name)}</a>`).join(" · ")}</p>
    <p class="pf-hint">Each opens the search site; nothing is uploaded unless you add the image there yourself.</p>
    <details class="pf-meta"><summary>All metadata (${tableRows.length} field${tableRows.length === 1 ? "" : "s"})</summary>
      <table><tbody>${tableRows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</tbody></table>
    </details>
    <p class="pf-actions"><button type="button" class="btn btn-primary" data-pf="save">Save findings to the exhibit</button> <span class="pf-saved" role="status"></span></p>`;
  const wrap = box.querySelector(".pf-ela-wrap");
  if (ela) {
    wrap.append(ela.canvas);
    wrap.insertAdjacentHTML("beforeend", `<p class="pf-ela-mean">Re-saved at JPEG quality ${FORENSICS_ELA_QUALITY}; mean difference ${ela.mean.toFixed(2)}. Brighter areas changed more.</p>`);
  } else {
    wrap.textContent = "Error level analysis couldn't run on this image.";
  }
  box.querySelector('[data-pf="save"]').addEventListener("click", () => {
    PhotoForensics.record(exhibit, {
      page: pageIndex, file: fileName, sha256: sha, warnings: found,
      ela: ela ? { quality: FORENSICS_ELA_QUALITY, mean: ela.mean } : null,
      versions: { exifr: window.exifr?.version || "7.1.3", browser: navigator.userAgent.split(" ").pop() }
    });
    saveCaseState();
    box.querySelector(".pf-saved").textContent = "Saved. The findings are kept on the exhibit.";
  });
  return done;
};

/** Adds the current frame of a playing video as a new page of its exhibit, captioned with the time. Returns the page. */
window.captureVideoFrame = function captureVideoFrame(exhibit, player, sourcePage) {
  if (!exhibit || !player || !player.videoWidth) return null;
  const ratio = Math.min(1, FORENSICS_MAX_SIDE / Math.max(player.videoWidth, player.videoHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(player.videoWidth * ratio);
  c.height = Math.round(player.videoHeight * ratio);
  c.getContext("2d").drawImage(player, 0, 0, c.width, c.height);
  const name = sourcePage?.media?.name || sourcePage?.sourceFile || "";
  const page = {
    sourceFile: name,
    imageBase64: c.toDataURL("image/jpeg", 0.92),
    rawText: PhotoForensics.frameCaption(player.currentTime, name),
    frameOf: { file: name, time: Math.round(player.currentTime * 100) / 100 }
  };
  exhibit.pages.push(page);
  saveCaseState();
  return page;
};
