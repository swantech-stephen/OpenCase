// Scanner, a companion app (issue #1135), served at /companion/companion-scanner.js for companion.html. Take a
// photo of each page (or pick them), put them in order, say what it is, and save: the pages wait on this phone
// until they're sent, then wait in SuperSuit, which cleans them up and makes one PDF when the person accepts it.
// Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  box.innerHTML = `
    <div class="sc-row">
      <label class="phone-upload-button phone-upload-primary">Photograph a page<input type="file" id="scCamera" accept="image/*" capture="environment" hidden></label>
      <label class="phone-upload-button">Pick photos<input type="file" id="scPick" accept="image/*" multiple hidden></label>
    </div>
    <ol id="scPages" class="sc-pages" aria-label="Pages"></ol>
    <label class="sc-field">What is it? <select id="scKind"><option value="">Choose (optional)</option>${CompanionApps.SCAN_KINDS.map(([k, label]) => `<option value="${k}">${label}</option>`).join("")}</select></label>
    <label class="sc-field">Name it (optional) <input type="text" id="scTitle" maxlength="200" placeholder="Letter from the landlord, court notice, bill…"></label>
    <label class="sc-field">Note (optional) <textarea id="scNote" rows="2" placeholder="When it came, how, anything to remember"></textarea></label>
    <button type="button" id="scSave" class="phone-upload-button phone-upload-primary sc-save" disabled>Save scan</button>`;
  const $ = id => document.getElementById(id);
  let pages = [];   // { blob, url }

  // A page photo at most 2400 pixels on its long side, as JPEG: plenty to read, and quick to send on a weak signal
  async function shrink(file) {
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
      if (k === 1 && file.type === "image/jpeg") return file;
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85));
      return blob || file;
    } catch { return file; }   // a format this browser can't draw (some HEIC): send it as it is
  }

  function draw() {
    const ol = $("scPages");
    ol.innerHTML = "";
    pages.forEach((p, i) => {
      const li = document.createElement("li");
      li.innerHTML = `<img alt="Page ${i + 1}"><span class="sc-num">${i + 1}</span><button type="button" class="sc-del" aria-label="Remove page ${i + 1}">×</button>${i ? `<button type="button" class="sc-left" aria-label="Move page ${i + 1} earlier">‹</button>` : ""}`;
      li.querySelector("img").src = p.url;
      li.querySelector(".sc-del").onclick = () => { URL.revokeObjectURL(p.url); pages.splice(i, 1); draw(); };
      const left = li.querySelector(".sc-left");
      if (left) left.onclick = () => { [pages[i - 1], pages[i]] = [pages[i], pages[i - 1]]; draw(); };
      ol.appendChild(li);
    });
    $("scSave").disabled = !pages.length;
    $("scSave").textContent = pages.length ? `Save scan (${pages.length} page${pages.length === 1 ? "" : "s"})` : "Save scan";
  }

  async function add(files) {
    for (const f of files) {
      if (pages.length >= 60) { Companion.status("60 pages at most in one scan. Save this one, then start the next."); break; }
      const blob = await shrink(f);
      pages.push({ blob, url: URL.createObjectURL(blob) });
    }
    draw();
  }
  ["scCamera", "scPick"].forEach(id => $(id).addEventListener("change", async ev => { const files = [...ev.target.files]; ev.target.value = ""; await add(files); }));

  $("scSave").addEventListener("click", async () => {
    if (!pages.length) return;
    $("scSave").disabled = true;
    const readAs = $("scKind").value, kindName = (CompanionApps.SCAN_KINDS.find(k => k[0] === readAs) || [])[1] || "";
    const title = $("scTitle").value.trim() || kindName, text = $("scNote").value.trim();
    const files = pages.map((p, i) => new File([p.blob], `Page ${i + 1}.${p.blob.type === "image/jpeg" ? "jpg" : (p.blob.type.split("/")[1] || "jpg")}`, { type: p.blob.type || "image/jpeg" }));
    const n = pages.length;
    pages.forEach(p => URL.revokeObjectURL(p.url));
    pages = []; $("scTitle").value = ""; $("scNote").value = ""; $("scKind").value = ""; draw();
    await Companion.save({ kind: "scan", title: title || `Scan, ${n} page${n === 1 ? "" : "s"}`, text, meta: { pages: n, ...(readAs ? { readAs } : {}) } }, files);
  });
  draw();
})();
