// Function Module: Search a phone. Reads an iPhone backup or a USB-connected Android phone through the server
// (phone-backup.js, android-adb.js), then subagents in the shared pool sift its texts and photos against the case
// (phone-triage.js). Nothing is added on its own: the person ticks the suggestions to keep, and each becomes an
// exhibit with its original file, checksum and a custody note saying where on the phone it came from.

window.phoneSearch = null; // { source, scan, profile, conversations, media, threads, suggestions: [], photos: [], others: [], running, done, failed }

const psEsc = v => String(v == null ? "" : v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const psDay = at => String(at || "").slice(0, 10);
const psWhen = at => String(at || "").replace("T", " ").slice(0, 16);

async function psFetch(url, opts = {}) {
  const res = await fetch(url, opts);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  return body;
}

/** The name the phone's owner goes by in the case: our party */
function psOwnerName() {
  const info = caseData.caseInfo || {};
  const ours = caseData.partyRole === "DEFENDANT" ? info.defendant : info.plaintiff;
  return PhoneTriage.aliasParts(ours)[0] || "Me";
}

window.openPhoneSearch = async function openPhoneSearch() {
  if (window.phoneSearch && window.phoneSearch.running) { showPhoneSearchPanel(); return; }
  let sources;
  try { sources = await psFetch("/api/phone/sources"); }
  catch (err) { notify(`Couldn't look for phones: ${err.message}`, "error"); return; }
  const box = document.createElement("div");
  box.className = "phone-search-pick";
  const iphone = sources.iphone || [], android = (sources.android && sources.android.devices) || [];
  const opt = (kind, id, label, detail, disabled) => `<label class="phone-search-source"><input type="radio" name="psSource" value="${kind}:${psEsc(id)}" ${disabled ? "disabled" : ""}> <strong>${psEsc(label)}</strong> <span class="muted">${psEsc(detail)}</span></label>`;
  box.innerHTML = `
    <p class="muted">OpenCase reads the phone on this computer and changes nothing on it. Subagents then look through its texts and photos for anything about the case, and you tick what to add as evidence.</p>
    <fieldset><legend>iPhone</legend>
      ${iphone.length ? iphone.map(b => opt("iphone", b.id, b.name, `backup of ${b.date ? b.date.slice(0, 10) : "unknown date"}${b.ios ? `, iOS ${b.ios}` : ""}${b.encrypted ? " · encrypted, can't be read" : ""}`, b.encrypted)).join("") : ""}
      <details ${iphone.length ? "" : "open"}><summary>${iphone.length ? "Make a newer backup" : "No iPhone backup on this computer yet"}</summary>
        <ol><li>Plug the iPhone into this computer and tap <strong>Trust</strong> on the phone.</li>
        <li>Open the <strong>Apple Devices</strong> app (Windows) or <strong>Finder</strong> (Mac). Select the phone.</li>
        <li>Choose <strong>Back up all of the data on your iPhone to this computer</strong>, leave <strong>Encrypt local backup</strong> unticked, and press <strong>Back Up Now</strong>.</li>
        <li>When it finishes, press <strong>Look again</strong> here.</li></ol></details>
    </fieldset>
    <fieldset><legend>Android</legend>
      ${android.length ? android.map(d => opt("android", d.serial, d.model || d.serial, d.state === "device" ? "connected by USB" : d.state === "unauthorized" ? "tap Allow on the phone's USB debugging prompt" : d.state, d.state !== "device")).join("") : ""}
      <details ${android.length ? "" : "open"}><summary>${sources.android && sources.android.adb ? (android.length ? "Connecting help" : "No Android phone connected") : "Set up Android once"}</summary>
        <ol>${sources.android && sources.android.adb ? "" : `<li>Install Google's free <strong>SDK Platform-Tools</strong> (it includes <code>adb</code>) and unzip it to <code>C:\\platform-tools</code>, or put it on your PATH.</li>`}
        <li>On the phone: Settings → About phone → tap <strong>Build number</strong> seven times. Then Settings → System → Developer options → turn on <strong>USB debugging</strong>.</li>
        <li>Plug the phone in, unlock it and tap <strong>Allow</strong>. Then press <strong>Look again</strong>.</li>
        <li>Texts: if Android doesn't let this computer read them, export them with the free <strong>SMS Backup &amp; Restore</strong> app and use Evidence → Import messages.</li></ol></details>
    </fieldset>`;
  const first = box.querySelector("input[name=psSource]:not([disabled])");
  if (first) first.checked = true;
  const choice = await openDialog({ title: "Search a phone", content: box, actions: [{ label: "Cancel", value: "cancel" }, { label: "Look again", value: "again" }, { label: "Read the phone", value: "read", variant: "primary" }] });
  if (choice === "again") return openPhoneSearch();
  if (choice !== "read") return;
  const picked = box.querySelector("input[name=psSource]:checked");
  if (!picked) { notify("Choose an iPhone backup or a connected Android phone first.", "info"); return; }
  const [kind, ...rest] = picked.value.split(":");
  await readPhone(kind, rest.join(":"));
};

async function readPhone(kind, id) {
  notify("Reading the phone. A large phone can take a few minutes…", "info");
  let scan;
  try { scan = await psFetch("/api/phone/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, id, me: psOwnerName() }) }); }
  catch (err) { notify(`Couldn't read the phone: ${err.message}`, "error"); return; }
  if (scan.note) notify(scan.note, "info");
  await choosePhoneScope(scan);
}

async function choosePhoneScope(scan) {
  const profile = PhoneTriage.caseProfile(caseData, { me: psOwnerName() });
  const box = document.createElement("div");
  box.className = "phone-search-scope";
  const render = () => {
    const opts = { from: box.querySelector("[data-from]").value, to: box.querySelector("[data-to]").value };
    const p = { ...profile, ...opts, keywords: profile.keywords.concat(String(box.querySelector("[data-words]").value || "").split(/[,;]/).map(s => s.trim().toLowerCase()).filter(Boolean)) };
    const all = box.querySelector("[data-allthreads]").checked;
    const threads = PhoneTriage.rankThreads(p, scan.conversations, { all });
    const { images, others } = PhoneTriage.pickMedia(p, scan.media);
    box.querySelector(".phone-search-threads").innerHTML = threads.length ? threads.map(t => `
      <label><input type="checkbox" data-thread="${psEsc(t.id)}" ${t.picked ? "checked" : ""}> <strong>${psEsc(t.title)}</strong>
      <span class="muted">${t.messages} message${t.messages === 1 ? "" : "s"} in range · ${psDay(t.first)} – ${psDay(t.last)}${t.why ? ` · ${psEsc(t.why)}` : ""}</span></label>`).join("")
      : `<p class="muted">No conversation in this range ${all ? "" : "is with the case's people or mentions the case. Tick <strong>Show every conversation</strong> to choose others"}.</p>`;
    box.querySelector("[data-photocount]").textContent = `${images.length} photo${images.length === 1 ? "" : "s"} in range${others.length ? `, plus ${others.length} other file${others.length === 1 ? "" : "s"} (videos, recordings, PDFs) listed for you to look at` : ""}`;
    return { profile: p, images, others };
  };
  box.innerHTML = `
    <p class="muted">${psEsc(scan.source.name)}: ${scan.conversations.length} conversation${scan.conversations.length === 1 ? "" : "s"}, ${scan.media.length} photo${scan.media.length === 1 ? "" : "s"} and file${scan.media.length === 1 ? "" : "s"}. The likeliest conversations are ticked: those with the case's people (names, a/k/a names and numbers) or that mention the case.</p>
    <fieldset><legend>Dates</legend><label>From <input type="date" data-from value="${psEsc(profile.from)}"></label> <label>To <input type="date" data-to value="${psEsc(profile.to)}"></label>
      <p class="field-hint">Set from the chronology, with ${45} days either side. Clear both to search everything.</p></fieldset>
    <label>Also look for these words (optional, comma-separated) <input type="text" data-words placeholder="truck, deposit, Venmo"></label>
    <fieldset><legend>Conversations</legend><label><input type="checkbox" data-allthreads> Show every conversation</label><div class="phone-search-threads"></div></fieldset>
    <fieldset><legend>Photos</legend><label><input type="checkbox" data-photos checked> Look at the photos too <span class="muted" data-photocount></span></label>
      <p class="field-hint">Needs an AI model that can see images. Photos are shrunk on this computer before the AI sees them.</p></fieldset>`;
  box.addEventListener("input", e => { if (!e.target.matches("[data-thread], [data-photos]")) render(); });
  box.addEventListener("change", e => { if (e.target.matches("[data-allthreads], [data-from], [data-to]")) render(); });
  render();
  const choice = await openDialog({ title: "What to search", content: box, actions: [{ label: "Cancel", value: "cancel" }, { label: "Search", value: "go", variant: "primary" }] });
  if (choice !== "go") return;
  const { profile: p, images, others } = render();
  // render() redrew the list, so read the ticks after it from what the person left ticked before
  const ticked = new Set([...box.querySelectorAll("[data-thread]:checked")].map(el => el.dataset.thread));
  const threads = scan.conversations.filter(c => ticked.has(c.id));
  const photos = box.querySelector("[data-photos]").checked ? images : [];
  if (!threads.length && !photos.length) { notify("Nothing ticked to search.", "info"); return; }
  return runPhoneSearch(scan, p, threads, photos, others);
}

/** Runs the subagents (one per batch of messages, one per few photos) and collects their suggestions */
window.runPhoneSearch = async function runPhoneSearch(scan, profile, threads, photos, others = []) {
  if (!aiAvailable) { notify("Connect an AI model in AI settings first.", "error"); return null; }
  const state = window.phoneSearch = { source: scan.source, scan, profile, suggestions: [], photos: [], others: others.map(m => ({ ...m, checked: false })), running: true, done: 0, failed: 0, jobs: 0, stopped: false, notes: [] };
  const jobs = [];
  for (const conv of threads) {
    for (const batch of PhoneTriage.batchesOf(profile, conv)) {
      state.jobs++;
      jobs.push(agentPool.run(async ctx => {
        if (state.stopped) return;
        try {
          const reply = await streamFetchJSON({ model: MODEL_NAME, messages: PhoneTriage.messageBatchMessages(profile, conv, batch), temperature: 0.1, response_format: PhoneTriage.RANGE_SCHEMA },
            `Searching ${conv.title} (messages ${batch[0].index + 1}–${batch[batch.length - 1].index + 1})`, { signal: ctx.signal });
          for (const r of PhoneTriage.normalizeRanges(reply, batch)) state.suggestions.push({ convId: conv.id, title: conv.title, ...r, checked: r.strength === "strong" });
        } catch (err) { if (!state.stopped) { state.failed++; state.notes.push(`${conv.title}: ${err.message}`); } }
        state.done++; renderPhoneSearchPanel();
      }, { label: `Phone · ${conv.title} ${batch[0].index + 1}–${batch[batch.length - 1].index + 1}`, group: "phone-search", onStop: () => { state.stopped = true; } }));
    }
  }
  for (const group of PhoneTriage.chunk(photos, PhoneTriage.IMAGES_PER_CALL)) {
    state.jobs++;
    jobs.push(agentPool.run(async ctx => {
      if (state.stopped) return;
      try {
        const images = (await Promise.all(group.map(async m => ({ ...m, dataUrl: await psThumb(scan.scanId, m) })))).filter(m => m.dataUrl);
        if (images.length) {
          const reply = await streamFetchJSON({ model: MODEL_NAME, messages: PhoneTriage.imageMessages(profile, images), temperature: 0.1, response_format: PhoneTriage.IMAGE_SCHEMA },
            `Looking at ${images.length} photo${images.length === 1 ? "" : "s"} from ${psDay(images[0].at) || "the phone"}`, { signal: ctx.signal });
          for (const r of PhoneTriage.normalizePhotos(reply, images)) {
            const m = images.find(x => x.id === r.id);
            state.photos.push({ ...m, ...r, checked: r.strength === "strong" });
          }
        }
      } catch (err) { if (!state.stopped) { state.failed++; state.notes.push(`Photos: ${err.message}`); } }
      state.done++; renderPhoneSearchPanel();
    }, { label: `Phone · ${group.length} photos`, group: "phone-search", onStop: () => { state.stopped = true; } }));
  }
  showPhoneSearchPanel();
  await Promise.allSettled(jobs);
  state.running = false;
  state.suggestions.sort((a, b) => a.title.localeCompare(b.title) || a.from - b.from);
  renderPhoneSearchPanel();
  notify(`Phone search finished: ${state.suggestions.length} message run${state.suggestions.length === 1 ? "" : "s"} and ${state.photos.length} photo${state.photos.length === 1 ? "" : "s"} to look at.`, "success");
  return state;
};

/** A small JPEG of a phone photo for the AI and the list (HEIC is converted by the server) */
async function psThumb(scanId, m, max = 1024) {
  try {
    const res = await fetch(`/api/phone/scan/${scanId}/media/${encodeURIComponent(m.id)}?preview=1`);
    if (!res.ok) return null;
    const bmp = await createImageBitmap(await res.blob());
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.72);
  } catch { return null; }
}

window.showPhoneSearchPanel = function showPhoneSearchPanel() {
  let panel = document.getElementById("phoneSearchPanel");
  if (!panel) {
    panel = document.createElement("section");
    panel.id = "phoneSearchPanel";
    panel.className = "phone-search-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Search a phone");
    document.body.appendChild(panel);
  }
  panel.hidden = false;
  renderPhoneSearchPanel();
};

window.closePhoneSearchPanel = function closePhoneSearchPanel() {
  const panel = document.getElementById("phoneSearchPanel");
  if (panel) panel.hidden = true;
};

function psMessagesHtml(conv, from, to) {
  return (conv.messages || []).slice(from - 1, to).map((m, i) => `<div class="phone-search-msg"><span class="muted">#${from + i} ${psEsc(psWhen(m.at))}</span> <strong>${psEsc(m.sender)}:</strong> ${psEsc(m.text)}${(m.attachments || []).length ? ` <span class="muted">[${psEsc(m.attachments.join(", "))}]</span>` : ""}</div>`).join("");
}

window.renderPhoneSearchPanel = function renderPhoneSearchPanel() {
  const panel = document.getElementById("phoneSearchPanel");
  const s = window.phoneSearch;
  if (!panel || panel.hidden || !s) return;
  const convOf = id => s.scan.conversations.find(c => c.id === id);
  const picked = s.suggestions.filter(x => x.checked).length + s.photos.filter(x => x.checked).length + s.others.filter(x => x.checked).length;
  panel.innerHTML = `
    <header class="phone-search-head"><h2>Search a phone · ${psEsc(s.source.name)}</h2>
      <button type="button" class="btn btn-sm" onclick="closePhoneSearchPanel()" aria-label="Close">✕</button></header>
    <p class="phone-search-progress" aria-live="polite">${s.running ? `Searching… ${s.done} of ${s.jobs} done` : `Done: ${s.jobs} search${s.jobs === 1 ? "" : "es"}`}${s.failed ? ` · ${s.failed} failed` : ""}${s.running ? ` <button type="button" class="btn btn-sm" onclick="stopPhoneSearch()">Stop</button>` : ""}</p>
    ${s.failed ? `<details class="phone-search-errors"><summary>What failed</summary><ul>${s.notes.slice(0, 20).map(n => `<li>${psEsc(n)}</li>`).join("")}</ul></details>` : ""}
    <p class="field-hint">Suggestions only: tick what to keep. Strong ones start ticked. Each becomes an exhibit with its original file and a note of where on the phone it came from.</p>
    <h3>Messages (${s.suggestions.length})</h3>
    ${s.suggestions.length ? s.suggestions.map((x, i) => { const conv = convOf(x.convId); return `
      <div class="phone-search-item ${x.strength}">
        <label><input type="checkbox" ${x.checked ? "checked" : ""} onchange="phoneSearchTick('suggestions', ${i}, this.checked)"> <strong>${psEsc(x.title)}</strong> · messages ${x.from}${x.to !== x.from ? `–${x.to}` : ""} · <span class="phone-search-strength">${x.strength}</span></label>
        <p>${psEsc(x.reason)}</p>
        <details><summary>Read them</summary>${conv ? psMessagesHtml(conv, x.from, x.to) : ""}</details>
      </div>`; }).join("") : `<p class="muted">${s.running ? "None yet." : "None found."}</p>`}
    <h3>Photos (${s.photos.length})</h3>
    <div class="phone-search-photos">${s.photos.map((x, i) => `
      <label class="phone-search-photo ${x.strength}"><input type="checkbox" ${x.checked ? "checked" : ""} onchange="phoneSearchTick('photos', ${i}, this.checked)">
        <img src="${x.dataUrl}" alt="${psEsc(x.name)}" loading="lazy"><span><strong>${psEsc(x.name)}</strong> <span class="muted">${psEsc(psWhen(x.at))} · ${psEsc(x.strength)}</span><br>${psEsc(x.reason)}</span></label>`).join("") || `<p class="muted">${s.running ? "None yet." : "None found."}</p>`}</div>
    ${s.others.length ? `<details><summary>Other files in the date range (${s.others.length}): videos, recordings and PDFs aren't looked at by the AI</summary>${s.others.slice(0, 300).map((x, i) => `
      <label class="phone-search-other"><input type="checkbox" ${x.checked ? "checked" : ""} onchange="phoneSearchTick('others', ${i}, this.checked)"> ${psEsc(x.name)} <span class="muted">${psEsc(psWhen(x.at))} · ${psEsc(x.source)} · <a href="/api/phone/scan/${s.scan.scanId}/media/${encodeURIComponent(x.id)}" target="_blank" rel="noopener">open</a></span></label>`).join("")}</details>` : ""}
    <footer class="phone-search-foot"><button type="button" class="btn btn-primary" ${picked && !s.adding ? "" : "disabled"} onclick="addPhoneSearchPicks()">${s.adding ? "Adding…" : `Add ${picked} to the case`}</button></footer>`;
};

window.phoneSearchTick = function phoneSearchTick(list, i, on) {
  const s = window.phoneSearch; if (!s || !s[list] || !s[list][i]) return;
  s[list][i].checked = !!on;
  renderPhoneSearchPanel();
};

window.stopPhoneSearch = function stopPhoneSearch() {
  const s = window.phoneSearch; if (!s) return;
  s.stopped = true;
  if (agentPool.stopGroup) agentPool.stopGroup("phone-search");
  renderPhoneSearchPanel();
};

async function psFile(scanId, m) {
  const res = await fetch(`/api/phone/scan/${scanId}/media/${encodeURIComponent(m.id)}`);
  if (!res.ok) throw new Error(`couldn't read ${m.name}`);
  const blob = await res.blob();
  const t = Date.parse(m.at);
  return new File([blob], m.name, { type: m.type || blob.type, lastModified: Number.isFinite(t) ? t : Date.now() });
}

/** Adds what the person ticked: message runs as message exhibits, photos and files as exhibits, each with custody */
window.addPhoneSearchPicks = async function addPhoneSearchPicks({ only } = {}) {
  const s = window.phoneSearch; if (!s || s.adding) return [];
  s.adding = true; renderPhoneSearchPanel();
  const added = [];
  const where = PhoneTriage.custodyNote(s.source, {});
  const at = new Date().toISOString();
  const stamp = (ex, extra) => { ex.phoneSource = { at, where: where.replace(/, by OpenCase.*$/, ""), ...extra }; };
  try {
    if (typeof recordUndoPoint === "function") recordUndoPoint("Search a phone");
    for (const x of s.suggestions.filter(x => x.checked && (!only || only.includes(x)))) {
      const conv = s.scan.conversations.find(c => c.id === x.convId);
      if (!conv) continue;
      const part = PhoneTriage.sliceConversation(conv, x.from, x.to);
      const media = new Map();
      for (const m of part.messages) for (const id of m.attachmentIds || []) {
        const item = id && s.scan.media.find(y => y.id === id);
        if (item && item.size < 25 * 1024 * 1024 && !media.has(item.name)) { try { media.set(item.name, await psFile(s.scan.scanId, item)); } catch { /* listed by name only */ } }
      }
      const file = new File([JSON.stringify({ source: s.source, conversation: conv.title, participants: conv.participants, handles: conv.handles, from: x.from, to: x.to, messages: part.messages.map(({ attachmentIds: _a, ...m }) => m) }, null, 2)],
        `${conv.title.replace(/[^\w -]+/g, "").trim().slice(0, 60) || "messages"} ${x.from}-${x.to}.json`, { type: "application/json" });
      const original = await storeOriginal(file);
      const ex = await addMessageExhibit(part, { file, original, media });
      if (!ex) continue;
      ex.messageImport.kind = s.source.kind === "iphone" ? "iPhone" : "Android";
      stamp(ex, { reason: x.reason, sha256: original ? original.sha256 : "" });
      added.push(ex);
    }
    for (const m of [...s.photos, ...s.others].filter(x => x.checked && (!only || only.includes(x)))) {
      let file;
      try { file = await psFile(s.scan.scanId, m); } catch (err) { notify(`${m.name}: ${err.message}`, "error"); continue; }
      const before = CaseDocs.exhibits(caseData).length;
      let original = null;
      if (/^image\/hei[cf]$/.test(m.type)) {
        // Keep the HEIC as the original; the pages are made from the JPEG the server converts it to
        original = await storeOriginal(file);
        const jpg = await fetch(`/api/phone/scan/${s.scan.scanId}/media/${encodeURIComponent(m.id)}?preview=1`).then(r => (r.ok ? r.blob() : null)).catch(() => null);
        if (!jpg) { notify(`${m.name}: couldn't convert the HEIC photo.`, "error"); continue; }
        await processImageFile(new File([jpg], m.name.replace(/\.hei[cf]$/i, ".jpg"), { type: "image/jpeg", lastModified: file.lastModified }), "exhibits");
      } else original = await processUploadedFile(file, "exhibits");
      const ex = CaseDocs.exhibits(caseData)[before];
      if (!ex) continue;
      if (original) ex.pages.forEach(p => { p.original = { ...original }; });
      if (m.reason && !ex.relevance) ex.relevance = m.reason;
      stamp(ex, { path: m.path || "", reason: m.reason || "", sha256: original ? original.sha256 : "" });
      added.push(ex);
    }
    reindexExhibits();
    saveCaseState();
    renderAll();
    s.suggestions = s.suggestions.filter(x => !x.checked);
    s.photos = s.photos.filter(x => !x.checked);
    s.others.forEach(x => { x.checked = false; });
    notify(added.length ? `Added ${added.map(e => e.id).join(", ")} from the phone.` : "Nothing was added.", added.length ? "success" : "info");
  } finally {
    s.adding = false;
    renderPhoneSearchPanel();
  }
  return added;
};
