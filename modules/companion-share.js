// Share to SuperSuit, a companion app (issue #1136), served at /companion/companion-share.js for companion.html.
// Once it's on the home screen it shows in the phone's Share sheet (Android): a screenshot, photo, PDF, link or
// some text shared from Messages, Mail, a browser or social media lands here, kept on the phone (companion-sw.js
// stores it, even with no signal). This page asks only for a note, then sends it to SuperSuit's inbox. On an iPhone
// (no share sheet for web apps) the same page takes picked files and pasted links or text.
// Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent);
  box.innerHTML = `
    <p id="shGot" class="sh-got" hidden></p>
    <p id="shRetry" class="phone-upload-note" hidden>That share couldn't be kept yet: open this app once with signal (it sets itself up to work offline), then share again.</p>
    <ul id="shFiles" class="sh-files" aria-label="Shared files"></ul>
    <div class="sc-row">
      <label class="phone-upload-button">Pick files<input type="file" id="shPick" multiple hidden accept="image/*,application/pdf,video/*,audio/*,text/plain"></label>
    </div>
    <label class="sc-field">Link (optional) <input type="url" id="shUrl" inputmode="url" placeholder="https://…"></label>
    <label class="sc-field">Text or what it shows (optional) <textarea id="shText" rows="3" placeholder="Paste a message, or say what this is"></textarea></label>
    <label class="sc-field">Note (optional) <input type="text" id="shNote" maxlength="200" placeholder="Why it matters, who sent it"></label>
    <button type="button" id="shSave" class="phone-upload-button phone-upload-primary sc-save" disabled>Send to SuperSuit</button>
    <p class="phone-upload-note">${isIos
      ? "On an iPhone: take a screenshot or save the file, then use Pick files here. For a link or a message, copy it and paste it above."
      : "Add this app to your home screen, then use Share in any app and pick “Share to SuperSuit”."}</p>`;
  const $ = id => document.getElementById(id);
  const dbName = `opencase-share-${Companion.token}`;
  let files = [];      // { name, type, blob, url }
  let pendingIds = []; // shares the service worker kept, cleared once they're saved

  function db() {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName, 1);
      open.onupgradeneeded = () => open.result.createObjectStore("shared", { keyPath: "id", autoIncrement: true });
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
  }
  async function takeShared() {
    const d = await db();
    const all = await new Promise(resolve => { const r = d.transaction("shared").objectStore("shared").getAll(); r.onsuccess = () => resolve(r.result || []); r.onerror = () => resolve([]); });
    d.close();
    return all;
  }
  async function forget(ids) {
    if (!ids.length) return;
    const d = await db();
    await new Promise(resolve => { const tx = d.transaction("shared", "readwrite"); ids.forEach(id => tx.objectStore("shared").delete(id)); tx.oncomplete = resolve; tx.onerror = resolve; });
    d.close();
  }

  function draw() {
    const ul = $("shFiles");
    ul.innerHTML = "";
    files.forEach((f, i) => {
      const li = document.createElement("li");
      const isImg = /^image\//.test(f.type);
      li.innerHTML = `${isImg ? "<img alt=\"\">" : `<span class="sh-kind">${f.type.split("/")[1] || "file"}</span>`}<span class="sh-name"></span><button type="button" class="sc-del" aria-label="Remove">×</button>`;
      if (isImg) li.querySelector("img").src = f.url;
      li.querySelector(".sh-name").textContent = f.name;
      li.querySelector(".sc-del").onclick = () => { URL.revokeObjectURL(f.url); files.splice(i, 1); draw(); };
      ul.appendChild(li);
    });
    $("shSave").disabled = !files.length && !$("shUrl").value.trim() && !$("shText").value.trim();
  }
  function addFiles(list) {
    for (const f of list) {
      if (files.length >= 20) { Companion.status("20 files at most at once. Send these, then share the rest."); break; }
      const type = f.type || "application/octet-stream";
      files.push({ name: f.name || `Shared ${files.length + 1}`, type, blob: f.blob || f, url: URL.createObjectURL(f.blob || f) });
    }
    draw();
  }

  $("shPick").addEventListener("change", ev => { const list = [...ev.target.files]; ev.target.value = ""; addFiles(list); });
  ["shUrl", "shText"].forEach(id => $(id).addEventListener("input", draw));

  $("shSave").addEventListener("click", async () => {
    $("shSave").disabled = true;
    const note = $("shNote").value.trim();
    const url = $("shUrl").value.trim();
    const text = $("shText").value.trim();
    const sent = files.map(f => new File([f.blob], f.name, { type: f.type }));
    const title = note || (sent.length === 1 ? sent[0].name : sent.length ? `${sent.length} shared files` : url ? "Shared link" : "Shared text");
    const ids = pendingIds;
    files.forEach(f => URL.revokeObjectURL(f.url));
    files = []; pendingIds = [];
    $("shUrl").value = ""; $("shText").value = ""; $("shNote").value = ""; $("shGot").hidden = true;
    draw();
    // Let go of the kept share once it's in the phone's outbox (not after the upload, so closing the app mid-send
    // doesn't offer it again); until then it stays where the Share button left it
    await Companion.save({ kind: "share", title, text, meta: { url, from: ids.length ? "share" : "picked" } }, sent, { kept: () => forget(ids) });
  });

  // What the phone's Share button left for us
  (async () => {
    const params = new URLSearchParams(location.search);
    if (params.get("shared") === "0") $("shRetry").hidden = false;
    if (params.has("shared")) history.replaceState(null, "", location.pathname);
    const shared = await takeShared().catch(() => []);
    if (!shared.length) return;
    pendingIds = shared.map(s => s.id);
    const links = [], texts = [];
    for (const s of shared) {
      const parts = CompanionApps.sharedParts(s);
      if (parts.url) links.push(parts.url);
      if (parts.text) texts.push(parts.text);
      if (parts.title && !s.files.length && !parts.text) texts.push(parts.title);
      addFiles(s.files.map(f => ({ name: f.name, type: f.type, blob: f.blob })));
    }
    $("shUrl").value = links[0] || "";
    $("shText").value = [...texts, ...links.slice(1)].join("\n");
    $("shGot").textContent = "Shared with SuperSuit. Add a note if you like, then send.";
    $("shGot").hidden = false;
    draw();
    $("shNote").focus();
  })();

  draw();
})();
