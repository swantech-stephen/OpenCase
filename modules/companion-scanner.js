// Scanner, a companion app (issue #1135), served at /companion/companion-scanner.js for companion.html. Take a
// photo of each page (or pick them), put them in order, say what it is, and save: the pages wait on this phone
// until they're sent, then wait in SuperSuit, which cleans them up and makes one PDF when the person accepts it.
// Quick scan (#1248): the live camera view outlines the paper (DocEdges, /companion/doc-edges.js), snaps it when it
// holds still, flattens it, and asks for the next one: a pile of receipts or mail in one go.
// Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  box.innerHTML = `
    <div class="sc-row">
      <button type="button" id="scQuickBtn" class="phone-upload-button phone-upload-primary">Quick scan</button>
      <label class="phone-upload-button">Photograph a page<input type="file" id="scCamera" accept="image/*" capture="environment" hidden></label>
      <label class="phone-upload-button">Pick photos<input type="file" id="scPick" accept="image/*" multiple hidden></label>
    </div>
    <ol id="scPages" class="sc-pages" aria-label="Pages"></ol>
    <label class="sc-field">What is it? <select id="scKind"><option value="">Choose (optional)</option>${CompanionApps.SCAN_KINDS.map(([k, label]) => `<option value="${k}">${label}</option>`).join("")}</select></label>
    <label class="sc-field">Name it (optional) <input type="text" id="scTitle" maxlength="200" placeholder="Letter from the landlord, court notice, bill…"></label>
    <label class="sc-field">Note (optional) <textarea id="scNote" rows="2" placeholder="When it came, how, anything to remember"></textarea></label>
    <button type="button" id="scSave" class="phone-upload-button phone-upload-primary sc-save" disabled>Save scan</button>
    <section id="scQuick" class="sc-quick" hidden aria-label="Quick scan">
      <div class="sc-q-top">
        <select id="scQKind" aria-label="What are they?"><option value="">What are they? (optional)</option>${CompanionApps.SCAN_KINDS.map(([k, label]) => `<option value="${k}">${label}</option>`).join("")}</select>
        <select id="scQMode" aria-label="How to keep them"><option value="each">One per paper</option><option value="pages">All one document</option></select>
      </div>
      <div class="sc-q-stage" id="scQStage"><video id="scQVideo" playsinline muted autoplay></video><canvas id="scQLines"></canvas><div class="sc-q-flash" id="scQFlash"></div></div>
      <p id="scQHint" class="sc-q-hint" role="status" aria-live="polite">Starting the camera…</p>
      <div class="sc-q-bottom">
        <span id="scQCount" class="sc-q-count">0 saved</span>
        <button type="button" id="scQSnap" class="sc-q-snap" aria-label="Take it now"></button>
        <button type="button" id="scQDone" class="phone-upload-button">Done</button>
      </div>
      <div id="scQStrip" class="sc-q-strip" aria-label="Just scanned"></div>
    </section>`;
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
  // ---- Quick scan (#1248) ----
  const quick = { stream: null, timer: 0, tracker: null, found: null, n: 0, chain: Promise.resolve(), small: null };
  const canQuick = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.DocEdges);

  function fitStage() {
    const v = $("scQVideo"), st = $("scQStage"), c = $("scQLines");
    if (!v.videoWidth) return;
    const ar = v.videoWidth / v.videoHeight, maxH = Math.max(200, window.innerHeight * 0.62), maxW = st.parentElement.clientWidth;
    const w = Math.min(maxW, maxH * ar);
    st.style.width = `${Math.round(w)}px`; st.style.height = `${Math.round(w / ar)}px`;
    c.width = Math.round(w); c.height = Math.round(w / ar);
  }

  function outline(found, state) {
    const c = $("scQLines"), g = c.getContext("2d");
    g.clearRect(0, 0, c.width, c.height);
    if (!found) return;
    g.beginPath();
    found.corners.forEach(([x, y], i) => (i ? g.lineTo(x * c.width, y * c.height) : g.moveTo(x * c.width, y * c.height)));
    g.closePath();
    g.lineWidth = 4;
    g.strokeStyle = state === "taken" ? "#2e9d5b" : state === "holding" ? "#f2b632" : "#3b82f6";
    g.fillStyle = state === "taken" ? "rgba(46,157,91,0.18)" : "rgba(59,130,246,0.12)";
    g.fill(); g.stroke();
  }

  function look() {
    const v = $("scQVideo");
    if (!quick.stream || !v.videoWidth) return;
    const k = 160 / Math.max(v.videoWidth, v.videoHeight), w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k);
    if (!quick.small) quick.small = document.createElement("canvas");
    const c = quick.small; if (c.width !== w) { c.width = w; c.height = h; }
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(v, 0, 0, w, h);
    const found = DocEdges.detect(DocEdges.gray(g.getImageData(0, 0, w, h).data, w, h), w, h);
    const r = quick.tracker.step(found, performance.now());
    quick.found = found;
    outline(found, r.state);
    $("scQHint").textContent = r.hint;
    if (r.snap) snap(found);
  }

  /** The paper pulled flat from a full-size frame, as JPEG; with no paper found, the whole frame */
  async function grab(found) {
    const v = $("scQVideo"), W = v.videoWidth, H = v.videoHeight;
    const full = document.createElement("canvas"); full.width = W; full.height = H;
    const fg = full.getContext("2d", { willReadFrequently: true }); fg.drawImage(v, 0, 0, W, H);
    let out = full;
    if (found) {
      const px = found.corners.map(([x, y]) => [x * W, y * H]), size = DocEdges.size(px, 2000);
      const flat = DocEdges.warp(fg.getImageData(0, 0, W, H).data, W, H, px, size.w, size.h);
      if (flat) { out = document.createElement("canvas"); out.width = size.w; out.height = size.h; out.getContext("2d").putImageData(new ImageData(flat, size.w, size.h), 0, 0); }
    }
    return new Promise(r => out.toBlob(r, "image/jpeg", 0.85));
  }

  async function snap(found) {
    const fl = $("scQFlash"); fl.classList.remove("is-on"); void fl.offsetWidth; fl.classList.add("is-on");
    if (navigator.vibrate) navigator.vibrate(40);
    const blob = await grab(found);
    if (!blob) return;
    quick.n++;
    const url = URL.createObjectURL(blob), img = document.createElement("img");
    img.src = url; img.alt = `Scan ${quick.n}`;
    $("scQStrip").prepend(img);
    while ($("scQStrip").children.length > 6) $("scQStrip").lastChild.remove();
    if ($("scQMode").value === "pages") {
      if (pages.length >= 60) { $("scQHint").textContent = "60 pages at most in one scan. Tap Done and save this one."; return; }
      pages.push({ blob, url: URL.createObjectURL(blob) }); draw();
      $("scQCount").textContent = `${pages.length} page${pages.length === 1 ? "" : "s"}`;
      return;
    }
    $("scQCount").textContent = `${quick.n} saved`;
    const readAs = $("scQKind").value, kindName = (CompanionApps.SCAN_KINDS.find(k => k[0] === readAs) || [])[1] || "Scan", n = quick.n;
    const file = new File([blob], "Page 1.jpg", { type: "image/jpeg" });
    quick.chain = quick.chain.then(() => Companion.save({ kind: "scan", title: `${kindName}, quick scan ${n}`, text: "", meta: { pages: 1, quick: "yes", ...(readAs ? { readAs } : {}) } }, [file])).catch(() => {});
  }

  function stopQuick() {
    clearInterval(quick.timer); quick.timer = 0;
    if (quick.stream) quick.stream.getTracks().forEach(t => t.stop());
    quick.stream = null;
    $("scQVideo").srcObject = null;
  }

  async function startQuick() {
    if (!canQuick()) {
      Companion.status(window.isSecureContext === false ? "Quick scan needs the camera, which this phone only allows on an https address. Use Photograph a page, or set up https on the computer (see below)." : "This browser can't show the camera here. Use Photograph a page.");
      return;
    }
    $("scQuick").hidden = false; document.body.classList.add("sc-quick-open");
    $("scQKind").value = $("scKind").value;
    quick.tracker = DocEdges.tracker(); quick.n = 0;
    $("scQCount").textContent = $("scQMode").value === "pages" ? `${pages.length} page${pages.length === 1 ? "" : "s"}` : "0 saved";
    $("scQHint").textContent = "Starting the camera…";
    try {
      quick.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
    } catch (e) {
      $("scQHint").textContent = "The camera didn't start (it may be blocked for this page). Tap Done and use Photograph a page.";
      return;
    }
    const v = $("scQVideo");
    v.srcObject = quick.stream;
    await new Promise(r => (v.readyState >= 1 ? r() : v.addEventListener("loadedmetadata", r, { once: true })));
    try { await v.play(); } catch {}
    fitStage();
    quick.timer = setInterval(look, 120);
  }

  $("scQuickBtn").addEventListener("click", startQuick);
  $("scQSnap").addEventListener("click", () => { if (!quick.stream) return; quick.tracker.took(quick.found); snap(quick.found); });
  $("scQDone").addEventListener("click", () => { stopQuick(); $("scQuick").hidden = true; document.body.classList.remove("sc-quick-open"); $("scQStrip").innerHTML = ""; });
  $("scQMode").addEventListener("change", () => { $("scQCount").textContent = $("scQMode").value === "pages" ? `${pages.length} page${pages.length === 1 ? "" : "s"}` : `${quick.n} saved`; });
  window.addEventListener("resize", fitStage);
  document.addEventListener("visibilitychange", () => { if (document.hidden && quick.stream) { stopQuick(); $("scQHint").textContent = "Paused. Tap Done, then Quick scan to start again."; } });
  draw();
})();
