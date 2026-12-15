// Function Module: Import a mailbox (issue #365). Reads an mbox (Google Takeout, Thunderbird, Apple Mail export) or
// a folder of .eml files in the browser, a chunk at a time so a large mailbox doesn't have to fit in memory; picks
// the likely conversations from the case's people, dates and words (mailbox-import.js); subagents in the shared
// pool then name the emails that relate to the case, with a reason, or the person lists them all without AI.
// Nothing is added on its own: each ticked email becomes an exhibit through the same path as a single .eml
// (headers as metadata, attachments as linked exhibits), duplicates already in the case are skipped by hash, and
// emails that may be privileged are flagged before and after.

window.mailboxImport = null; // { files, emails, convs, profile, suggestions, running, done, jobs, failed, notes, stopped, adding, reading }

const mbEsc = v => String(v == null ? "" : v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const mbWhen = at => { const s = String(at || ""); const z = s.match(/([+-]\d{2}:\d{2})$/); return s.replace("T", " ").slice(0, 16) + (z ? ` (UTC${z[1]})` : ""); };
const MB_CHUNK = 16 * 1024 * 1024;
const MB_TEXT = 20000; // characters of each email kept while choosing

window.openMailboxImport = async function openMailboxImport() {
  if (window.mailboxImport && (window.mailboxImport.running || window.mailboxImport.reading)) { showMailboxPanel(); return; }
  const box = document.createElement("div");
  box.className = "mailbox-pick";
  box.innerHTML = `
    <p class="muted">Pick a mailbox file or a folder of saved emails. OpenCase reads it on this computer; nothing is uploaded anywhere. You then choose the conversations to look through, and tick the emails to add as evidence.</p>
    <label>Mailbox or email files <input type="file" data-files multiple accept=".mbox,.mbx,.eml,.txt,message/rfc822,application/mbox"></label>
    <label>Or a folder of .eml files <input type="file" data-folder webkitdirectory multiple></label>
    <details><summary>Where to get a mailbox file</summary><ul>
      <li><strong>Gmail:</strong> Google Takeout → deselect all → tick <strong>Mail</strong> → export. The download has an <code>.mbox</code> file.</li>
      <li><strong>Thunderbird:</strong> each folder is an mbox file in your profile's <code>Mail</code> folder (no extension), or use the ImportExportTools add-on to export <code>.eml</code> files.</li>
      <li><strong>Apple Mail:</strong> Mailbox → Export Mailbox… gives a folder with an <code>mbox</code> file in it.</li>
      <li><strong>Outlook:</strong> drag the emails to a folder to save them as <code>.msg</code>, or forward them to a Gmail account and use Takeout.</li></ul></details>`;
  const choice = await openDialog({ title: "Import a mailbox", content: box, actions: [{ label: "Cancel", value: "cancel" }, { label: "Read it", value: "read", variant: "primary" }] });
  if (choice !== "read") return;
  const files = [...box.querySelector("[data-files]").files, ...box.querySelector("[data-folder]").files]
    .filter(f => /\.(mbox|mbx|eml|msg|txt)$/i.test(f.name) || !/\.[a-z0-9]{1,5}$/i.test(f.name));
  if (!files.length) { notify("Choose a mailbox file or a folder of .eml files first.", "info"); return; }
  const state = await readMailbox(files);
  if (state && state.emails.length) return chooseMailboxScope(state);
};

/** Reads every email in the files: an mbox is scanned in chunks for where each message starts */
window.readMailbox = async function readMailbox(files) {
  const state = window.mailboxImport = { files, emails: [], convs: [], suggestions: [], reading: true, read: 0, failed: 0, notes: [], running: false, done: 0, jobs: 0, stopped: false };
  showMailboxPanel();
  const add = async (file, start, end) => {
    try {
      const bytes = new Uint8Array(await file.slice(start, end).arrayBuffer());
      if (/\.msg$/i.test(file.name)) {
        const e = EmailFiles.parse(file.name, bytes);
        state.emails.push({ from: e.from, to: e.to, cc: e.cc, date: e.date, local: e.local || "", subject: e.subject, text: String(e.text || "").slice(0, MB_TEXT), attachments: (e.attachments || []).map(a => a.name), messageId: "", references: [], inReplyTo: "", file, start, end, msg: true });
      } else {
        const e = MailboxImport.readEmail(bytes, { file, start, end });
        e.text = String(e.text || "").slice(0, MB_TEXT);
        state.emails.push(e);
      }
    } catch (err) { state.failed++; if (state.notes.length < 20) state.notes.push(`${file.name}: ${err.message}`); }
    state.read++;
    if (state.read % 200 === 0) { renderMailboxPanel(); await new Promise(r => setTimeout(r)); }
  };
  for (const file of files) {
    const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
    if (!MailboxImport.isMbox(head)) { await add(file, 0, file.size); continue; }
    const starts = new Set();
    for (let pos = 0; pos < file.size; pos += MB_CHUNK) {
      const from = Math.max(0, pos - 4);
      const bytes = new Uint8Array(await file.slice(from, Math.min(file.size, pos + MB_CHUNK)).arrayBuffer());
      const prev = from ? new Uint8Array(await file.slice(from - 1, from).arrayBuffer())[0] : 10;
      MailboxImport.messageStarts(bytes, from, prev).forEach(s => starts.add(s));
    }
    const list = [...starts].sort((a, b) => a - b);
    for (let i = 0; i < list.length; i++) await add(file, list[i], list[i + 1] || file.size);
  }
  const { emails, dropped } = MailboxImport.dedupe(state.emails);
  state.emails = emails;
  state.dropped = dropped;
  state.convs = MailboxImport.threads(emails);
  state.reading = false;
  renderMailboxPanel();
  if (!emails.length) notify("No emails were found in what you picked.", "info");
  return state;
};

async function chooseMailboxScope(state) {
  const profile = MailboxImport.caseProfile(caseData);
  const box = document.createElement("div");
  box.className = "mailbox-scope";
  const render = () => {
    const p = { ...profile, from: box.querySelector("[data-from]").value, to: box.querySelector("[data-to]").value,
      keywords: profile.keywords.concat(String(box.querySelector("[data-words]").value || "").split(/[,;]/).map(s => s.trim().toLowerCase()).filter(Boolean)) };
    const all = box.querySelector("[data-all]").checked;
    const ranked = MailboxImport.rank(p, state.convs, { all });
    const shown = ranked.slice(0, 400);
    box.querySelector(".mailbox-threads").innerHTML = shown.length ? shown.map(t => `
      <label><input type="checkbox" data-thread="${mbEsc(t.id)}" ${t.picked ? "checked" : ""}> <strong>${mbEsc(t.subject)}</strong>
      <span class="muted">${t.count} email${t.count === 1 ? "" : "s"} · ${mbEsc(String(t.first).slice(0, 10))} – ${mbEsc(String(t.last).slice(0, 10))}${t.why ? ` · ${mbEsc(t.why)}` : ""}</span></label>`).join("")
      + (ranked.length > shown.length ? `<p class="muted">Showing the first ${shown.length} of ${ranked.length}. Narrow the dates or words to see others.</p>` : "")
      : `<p class="muted">No conversation in this range ${all ? "" : "is with the case's people or mentions the case. Tick <strong>Show every conversation</strong> to choose others"}.</p>`;
    return p;
  };
  box.innerHTML = `
    <p class="muted">${state.emails.length} email${state.emails.length === 1 ? "" : "s"} in ${state.convs.length} conversation${state.convs.length === 1 ? "" : "s"}${state.dropped ? ` (${state.dropped} repeated cop${state.dropped === 1 ? "y" : "ies"} skipped)` : ""}${state.failed ? `, ${state.failed} couldn't be read` : ""}. The likeliest conversations are ticked: those with the case's people (names, a/k/a names and email addresses under People) or that mention the case.</p>
    <fieldset><legend>Dates</legend><label>From <input type="date" data-from value="${mbEsc(profile.from)}"></label> <label>To <input type="date" data-to value="${mbEsc(profile.to)}"></label>
      <p class="field-hint">Set from the chronology, with 45 days either side. Clear both to look at everything.</p></fieldset>
    <label>Also look for these words (optional, comma-separated) <input type="text" data-words placeholder="invoice, deposit, lease"></label>
    <fieldset><legend>Conversations</legend><label><input type="checkbox" data-all> Show every conversation</label>
      <p class="field-hint"><button type="button" class="btn btn-sm" data-tickall>Tick all shown</button> <button type="button" class="btn btn-sm" data-ticknone>Untick all</button></p>
      <div class="mailbox-threads"></div></fieldset>`;
  box.addEventListener("input", e => { if (e.target.matches("[data-words]")) render(); });
  box.addEventListener("change", e => { if (e.target.matches("[data-all], [data-from], [data-to]")) render(); });
  box.addEventListener("click", e => {
    if (e.target.matches("[data-tickall], [data-ticknone]")) box.querySelectorAll("[data-thread]").forEach(el => { el.checked = e.target.matches("[data-tickall]"); });
  });
  render();
  const choice = await openDialog({ title: "Which conversations to look through", content: box, actions: [
    { label: "Cancel", value: "cancel" }, { label: "List them, no AI", value: "list" }, { label: "Search with AI", value: "ai", variant: "primary" }] });
  if (choice !== "list" && choice !== "ai") return;
  const ticked = new Set([...box.querySelectorAll("[data-thread]:checked")].map(el => el.dataset.thread));
  const p = render();
  const convs = state.convs.filter(t => ticked.has(t.id));
  if (!convs.length) { notify("No conversation ticked.", "info"); return; }
  return runMailboxSearch(convs, p, { ai: choice === "ai" });
}

/** Subagents (one per batch of emails) name the relevant ones; without AI every email in range is listed, unticked */
window.runMailboxSearch = async function runMailboxSearch(convs, profile, { ai = true } = {}) {
  const state = window.mailboxImport;
  if (!state) return null;
  const counsel = (caseData.people || []).filter(p => p && !p.proposed && /counsel|attorney|lawyer/i.test(String(p.role || "")));
  const withHint = x => ({ ...x, privilege: MailboxImport.privilegeHint(x.e, counsel) });
  Object.assign(state, { profile, suggestions: [], running: true, done: 0, jobs: 0, failed: 0, notes: [], stopped: false, order: convs.map(t => t.id), subjects: Object.fromEntries(convs.map(t => [t.id, t.subject])) });
  const batches = MailboxImport.batchesOf(profile, convs);
  if (!ai) {
    state.suggestions = batches.flat().map(x => withHint({ ...x, reason: "", strength: "listed", checked: false }));
    state.running = false;
    showMailboxPanel();
    return state;
  }
  if (!aiAvailable) { state.running = false; notify("Connect an AI model in AI settings first, or choose List them, no AI.", "error"); return null; }
  const jobs = batches.map(batch => {
    state.jobs++;
    return agentPool.run(async ctx => {
      if (state.stopped) return;
      try {
        const reply = await streamFetchJSON({ model: MODEL_NAME, messages: MailboxImport.batchMessages(profile, batch), temperature: 0.1, response_format: MailboxImport.SCHEMA },
          `Reading emails ${batch[0].n}–${batch[batch.length - 1].n}`, { signal: ctx.signal });
        MailboxImport.normalizePicks(reply, batch).forEach(x => state.suggestions.push(withHint({ ...x, checked: x.strength === "strong" })));
      } catch (err) { if (!state.stopped) { state.failed++; state.notes.push(`Emails ${batch[0].n}–${batch[batch.length - 1].n}: ${err.message}`); } }
      state.done++; renderMailboxPanel();
    }, { label: `Mailbox · emails ${batch[0].n}–${batch[batch.length - 1].n}`, group: "mailbox-import", onStop: () => { state.stopped = true; } });
  });
  showMailboxPanel();
  await Promise.allSettled(jobs);
  state.running = false;
  renderMailboxPanel();
  notify(`Mailbox search finished: ${state.suggestions.length} email${state.suggestions.length === 1 ? "" : "s"} to look at.`, "success");
  return state;
};

const mbSorted = s => {
  const rank = new Map((s.order || []).map((id, i) => [id, i]));
  return s.suggestions.map((x, i) => ({ x, i })).sort((a, b) => (rank.get(a.x.thread) ?? 1e9) - (rank.get(b.x.thread) ?? 1e9) || String(a.x.e.date).localeCompare(String(b.x.e.date)));
};

window.showMailboxPanel = function showMailboxPanel() {
  let panel = document.getElementById("mailboxPanel");
  if (!panel) {
    panel = document.createElement("section");
    panel.id = "mailboxPanel";
    panel.className = "phone-search-panel mailbox-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Import a mailbox");
    document.body.appendChild(panel);
  }
  panel.hidden = false;
  renderMailboxPanel();
};

window.closeMailboxPanel = function closeMailboxPanel() {
  const panel = document.getElementById("mailboxPanel");
  if (panel) panel.hidden = true;
};

window.renderMailboxPanel = function renderMailboxPanel() {
  const panel = document.getElementById("mailboxPanel");
  const s = window.mailboxImport;
  if (!panel || panel.hidden || !s) return;
  const picked = s.suggestions.filter(x => x.checked).length;
  let lastThread = null;
  const rows = mbSorted(s).map(({ x, i }) => {
    const head = x.thread !== lastThread ? `<h4 class="mailbox-thread">${mbEsc((s.subjects || {})[x.thread] || "(no subject)")} <button type="button" class="btn btn-sm" onclick="mailboxTickThread('${mbEsc(x.thread)}')">Tick this conversation</button></h4>` : "";
    lastThread = x.thread;
    return `${head}<div class="phone-search-item mailbox-item ${x.strength}">
      <label><input type="checkbox" ${x.checked ? "checked" : ""} onchange="mailboxTick(${i}, this.checked)"> <span class="muted">${mbEsc(mbWhen(x.e.local || x.e.date))}</span> <strong>${mbEsc(x.e.from)}</strong> → ${mbEsc(x.e.to)}${x.strength !== "listed" ? ` · <span class="phone-search-strength">${mbEsc(x.strength)}</span>` : ""}</label>
      <p><strong>${mbEsc(x.e.subject || "(no subject)")}</strong>${x.e.attachments.length ? ` <span class="muted">· ${x.e.attachments.length} attachment${x.e.attachments.length === 1 ? "" : "s"}</span>` : ""}</p>
      ${x.reason ? `<p>${mbEsc(x.reason)}</p>` : ""}
      ${x.privilege ? `<p class="mailbox-privilege" role="note">May be privileged: ${mbEsc(x.privilege)}. Check before producing it.</p>` : ""}
      <details><summary>Read it</summary><pre class="mailbox-body">${mbEsc(String(x.e.text || "").slice(0, 4000))}</pre></details></div>`;
  }).join("");
  panel.innerHTML = `
    <header class="phone-search-head"><h2>Import a mailbox</h2>
      <button type="button" class="btn btn-sm" onclick="closeMailboxPanel()" aria-label="Close">✕</button></header>
    <p class="phone-search-progress" aria-live="polite">${s.reading ? `Reading… ${s.read} email${s.read === 1 ? "" : "s"}` : s.running ? `Searching… ${s.done} of ${s.jobs} done <button type="button" class="btn btn-sm" onclick="stopMailboxSearch()">Stop</button>` : s.jobs ? `Done: ${s.jobs} search${s.jobs === 1 ? "" : "es"}` : `${s.emails.length} emails read`}${s.failed ? ` · ${s.failed} failed` : ""}</p>
    ${s.failed ? `<details class="phone-search-errors"><summary>What failed</summary><ul>${s.notes.slice(0, 20).map(n => `<li>${mbEsc(n)}</li>`).join("")}</ul></details>` : ""}
    ${s.reading ? "" : `<p class="field-hint">Suggestions only: tick what to keep${s.jobs ? "; strong ones start ticked" : ""}. Each email becomes an exhibit with its original .eml file; its attachments become exhibits linked to it. Emails already in the case are skipped.</p>
    ${!s.running && !s.suggestions.length && s.order ? `<p class="muted">Nothing found. <button type="button" class="btn btn-sm" onclick="chooseMailboxAgain()">Choose other conversations</button></p>` : ""}
    ${rows}
    <footer class="phone-search-foot">${s.order ? `<button type="button" class="btn" onclick="chooseMailboxAgain()">Choose other conversations</button> ` : ""}<button type="button" class="btn btn-primary" ${picked && !s.adding ? "" : "disabled"} onclick="addMailboxPicks()">${s.adding ? "Adding…" : `Add ${picked} to the case`}</button></footer>`}`;
};

window.chooseMailboxAgain = function chooseMailboxAgain() {
  const s = window.mailboxImport;
  if (s && !s.running && !s.reading) chooseMailboxScope(s);
};

window.mailboxTick = function mailboxTick(i, on) {
  const s = window.mailboxImport; if (!s || !s.suggestions[i]) return;
  s.suggestions[i].checked = !!on;
  renderMailboxPanel();
};

window.mailboxTickThread = function mailboxTickThread(thread) {
  const s = window.mailboxImport; if (!s) return;
  const list = s.suggestions.filter(x => x.thread === thread);
  const on = !list.every(x => x.checked);
  list.forEach(x => { x.checked = on; });
  renderMailboxPanel();
};

window.stopMailboxSearch = function stopMailboxSearch() {
  const s = window.mailboxImport; if (!s) return;
  s.stopped = true;
  if (agentPool.stopGroup) agentPool.stopGroup("mailbox-import");
  renderMailboxPanel();
};

/** Adds the ticked emails, a conversation at a time and oldest first, each through the .eml upload path */
window.addMailboxPicks = async function addMailboxPicks({ only } = {}) {
  const s = window.mailboxImport; if (!s || s.adding) return [];
  s.adding = true; renderMailboxPanel();
  const added = []; let skipped = 0;
  try {
    if (typeof recordUndoPoint === "function") recordUndoPoint("Import a mailbox");
    for (const { x } of mbSorted(s).filter(({ x }) => x.checked && (!only || only.includes(x)))) {
      const e = x.e;
      const raw = new Uint8Array(await e.file.slice(e.start, e.end).arrayBuffer());
      const bytes = e.msg ? raw : MailboxImport.isMbox(raw) ? MailboxImport.toEml(raw) : raw;
      const t = Date.parse(e.date);
      const name = e.msg ? e.file.name : MailboxImport.fileName(e);
      const file = new File([bytes], name, { type: e.msg ? "application/vnd.ms-outlook" : "message/rfc822", lastModified: Number.isFinite(t) ? t : Date.now() });
      // Already in the case: the same file (by checksum) or the same email (Message-ID, or sender, date and text)
      const key = MailboxImport.keyOf(e);
      let sha = null;
      try { sha = await sha256Hex(file); } catch { /* the server hashes it */ }
      if ((sha && DuplicateFiles.findByHash(caseData, sha)) || CaseDocs.exhibits(caseData).some(ex => ex.mailboxSource && ex.mailboxSource.key === key)) { skipped++; x.checked = false; x.added = true; continue; }
      const before = CaseDocs.exhibits(caseData).length;
      await processEmailFile(file, "exhibits");
      const ex = CaseDocs.exhibits(caseData)[before];
      if (!ex) continue;
      ex.mailboxSource = { mailbox: e.file.name, key, reason: x.reason || "", at: new Date().toISOString() };
      if (x.reason && !ex.relevance) ex.relevance = x.reason;
      x.added = true;
      added.push(ex);
    }
    reindexExhibits();
    saveCaseState();
    renderAll();
    s.suggestions = s.suggestions.filter(x => !x.added);
    const flagged = added.length ? PrivilegeScreen.unreviewed(caseData, added) : [];
    notify([
      added.length ? `Added ${added.length} email${added.length === 1 ? "" : "s"} (${added.map(e => e.id).join(", ")}).` : "Nothing new was added.",
      skipped ? `${skipped} ${skipped === 1 ? "was" : "were"} already in the case.` : "",
      flagged.length ? `${flagged.length} may be privileged: use Privilege check before producing them.` : ""
    ].filter(Boolean).join(" "), added.length ? "success" : "info");
  } finally {
    s.adding = false;
    renderMailboxPanel();
  }
  return added;
};
