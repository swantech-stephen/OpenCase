// Function Module: Their privilege log (#615). Read the other side's privilege log (pasted, a CSV or text file, a
// PDF, or a document already in the case), check every entry, draft a deficiency letter for the flagged ones and
// track the reply. Logic: their-privilege-log.js.

/** A document's text, page by page */
const tplDocText = doc => (Array.isArray(doc && doc.pages) ? doc.pages : []).map(p => String((p && (p.rawText || p.text || p.ocrText)) || "")).join("\n");

/** A file's text: CSV and text as they are, a PDF's text layer, page by page */
window.readPrivilegeLogFile = async function readPrivilegeLogFile(file) {
  if (/pdf$/i.test(file.type || "") || /\.pdf$/i.test(file.name || "")) {
    if (typeof pdfjsLib === "undefined") throw new Error("The PDF reader isn't loaded.");
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const parts = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const content = await (await pdf.getPage(n)).getTextContent();
      // Rebuild lines from the text runs, keeping wide gaps as column breaks
      const lines = new Map();
      content.items.forEach(it => {
        const y = Math.round(it.transform[5]);
        if (!lines.has(y)) lines.set(y, []);
        lines.get(y).push({ x: it.transform[4], s: it.str, w: it.width || 0 });
      });
      [...lines.entries()].sort((a, b) => b[0] - a[0]).forEach(([, runs]) => {
        runs.sort((a, b) => a.x - b.x);
        let line = "", end = null;
        runs.forEach(r => { line += end != null && r.x - end > 12 ? `   ${r.s}` : (end != null && r.x - end > 1 ? ` ${r.s}` : r.s); end = r.x + r.w; });
        parts.push(line);
      });
    }
    return parts.join("\n");
  }
  return await file.text();
};

/**
 * Reads a log's text: the table reader first; the model when it finds no table (or `ai: "always"`), in chunks
 * through the shared pool. Saves the entries. { entries, usedAI, error? }
 */
window.readTheirPrivilegeLog = async function readTheirPrivilegeLog(text, { source = "", ai = "auto", outside = false } = {}) {
  const t = String(text || "");
  if (t.trim().length < 20) return { entries: [], usedAI: false, error: "There's no log text to read." };
  let entries = ai === "always" ? [] : TheirPrivilegeLog.parseTable(t).entries;
  let usedAI = false;
  if (!entries.length && ai !== "never") {
    if (!window.aiAvailable) return { entries: [], usedAI: false, error: "No table with a header row was found, and AI isn't set up to read it another way. Paste it as a table (one row per line, with a header) or turn on AI." };
    usedAI = true;
    const parts = TheirPrivilegeLog.chunks(t);
    const read = part => () => streamFetchJSON({
      model: MODEL_NAME, temperature: 0, messages: TheirPrivilegeLog.buildMessages(part),
      response_format: { type: "json_schema", json_schema: { name: "privilege_log", strict: true, schema: TheirPrivilegeLog.SCHEMA } }
    }, "Reading their privilege log");
    const results = await Promise.all(parts.map((part, i) => {
      const run = read(part);
      const job = window.agentPool ? agentPool.run(run, { label: `Privilege log, part ${i + 1} of ${parts.length}`, group: "their-privilege-log", outside }) : run();
      return Promise.resolve(job).then(reply => TheirPrivilegeLog.normalize(reply, part), () => []);
    }));
    entries = results.flat();
  }
  if (!entries.length) return { entries: [], usedAI, error: "No entries could be read from the log." };
  holdCaseHistory?.("Read their privilege log");
  TheirPrivilegeLog.save(caseData, entries, { source });
  saveCaseState();
  return { entries: TheirPrivilegeLog.review(caseData), usedAI };
};

const tplLaw = () => { try { return Jurisdictions.forCase(caseData).id === "GA" ? "GA" : "US"; } catch { return "US"; } };

/** Drafts the deficiency letter for the flagged entries: { draft, count, error? } */
window.draftPrivilegeLogLetter = function draftPrivilegeLogLetter({ respondBy = "" } = {}) {
  const list = TheirPrivilegeLog.flagged(caseData);
  if (!list.length) return { error: "No open flagged entries in their privilege log." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const html = `<div data-template="privilege-log-letter" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    <p>${esc(new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }))}</p>
    <p>Re: ${esc(`${caseData.caseInfo?.plaintiff || "Plaintiff"} v. ${caseData.caseInfo?.defendant || "Defendant"}`)}${caseData.caseInfo?.caseNumber ? `, Case No. ${esc(caseData.caseInfo.caseNumber)}` : ""}: your privilege log</p>
    <p>Dear ${esc(ctx.opposingCounsel?.name || ctx.opposingCounselName || "Counsel")}:</p>
    ${TheirPrivilegeLog.letterHtml(caseData, { law: tplLaw(), respondBy })}
    <p>Sincerely,</p>${chrome.signatureBlock(ctx)}</div>`;
  createDraft("privilege-log-letter", "Letter: Privilege Log Deficiencies", html);
  saveCaseState();
  return { draft: caseData.drafts[0], count: list.length };
};

const tplToday = () => new Date().toISOString().slice(0, 10);
const tplPlus = (iso, days) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };

/** The window */
window.openTheirPrivilegeLog = function openTheirPrivilegeLog() {
  const box = document.createElement("div");
  box.className = "tpl-box";
  box.id = "theirPrivilegeLogBox";
  const docs = CaseDocs.all(caseData).filter(d => tplDocText(d).trim());
  box.innerHTML = `
    <p class="field-hint">The other side's privilege log: the documents they withheld as privileged. Each entry is checked for what a log usually has to show. A reading aid, not legal advice.</p>
    <details class="tpl-source"${TheirPrivilegeLog.state(caseData).entries.length ? "" : " open"}>
      <summary>Read a log</summary>
      <label class="field-label" for="tplText">Paste the log (a table, one row per line)</label>
      <textarea id="tplText" class="field-input" rows="6" placeholder="Log No.&#9;Date&#9;Author&#9;Recipients&#9;Description&#9;Privilege"></textarea>
      <div class="tpl-row">
        <label class="btn-action tpl-file">Choose a file (PDF, CSV, text)<input type="file" id="tplFile" accept=".pdf,.csv,.tsv,.txt,text/*,application/pdf" hidden></label>
        ${docs.length ? `<select id="tplDoc" class="field-input" aria-label="A document in the case"><option value="">…or a document in the case</option>${docs.map((d, i) => `<option value="${i}">${esc(d.id || d.name || `Document ${i + 1}`)}</option>`).join("")}</select>` : ""}
        <button type="button" class="btn-action btn-primary" data-tpl-read>Read the log</button>
      </div>
      <p class="field-hint" id="tplStatus" role="status"></p>
    </details>
    <div class="tpl-row"><label class="field-label" for="tplCounsel">Their lawyer was involved from</label><input type="date" id="tplCounsel" class="field-input" value="${esc(TheirPrivilegeLog.state(caseData).counselFrom || "")}"></div>
    <div id="tplEntries"></div>`;
  let source = "";
  const draw = () => {
    const rows = TheirPrivilegeLog.review(caseData);
    const st = TheirPrivilegeLog.letterStatus(caseData, { today: tplToday() });
    const open = rows.filter(r => r.flags.length && !r.resolved).length;
    box.querySelector("#tplEntries").innerHTML = rows.length ? `
      <p class="tpl-summary"><strong>${rows.length}</strong> entr${rows.length === 1 ? "y" : "ies"}; <strong>${open}</strong> flagged${st.state !== "none" ? ` · letter sent ${esc(st.sentAt)}, reply ${st.state === "overdue" ? `<span class="tpl-overdue">overdue since ${esc(st.dueAt)}</span>` : `due ${esc(st.dueAt)}`}` : ""}</p>
      <ol class="tpl-list">${rows.map(r => `
        <li class="tpl-entry${r.flags.length ? " is-flagged" : ""}${r.resolved ? " is-resolved" : ""}" data-tpl-entry="${r.index}">
          <div class="tpl-head"><strong>Entry ${esc(r.n)}</strong> <span>${esc([r.date, r.type, r.privilege].filter(Boolean).join(" · "))}</span></div>
          <div class="field-hint">${esc(r.author || "no author")} → ${esc(r.recipients || "no recipients")}</div>
          ${r.description ? `<div class="tpl-desc">${esc(r.description)}</div>` : ""}
          ${r.flags.map(f => `<p class="tpl-flag">${esc(f.text)}</p>`).join("")}
          ${r.flags.length ? `<label class="tpl-resolved"><input type="checkbox" data-tpl-resolve="${r.index}"${r.resolved ? " checked" : ""}> Resolved</label>` : ""}
        </li>`).join("")}</ol>` : `<p>No log read yet.</p>`;
    const dlg = box.closest(".app-dialog");
    dlg?.querySelectorAll('button[value="letter"], button[value="sent"]').forEach(b => { b.disabled = !open; });
  };
  const status = t => { box.querySelector("#tplStatus").textContent = t; };
  box.querySelector("#tplFile").addEventListener("change", async e => {
    const f = e.target.files[0];
    if (!f) return;
    try { box.querySelector("#tplText").value = await readPrivilegeLogFile(f); source = f.name; status(`Read ${f.name}.`); } catch (err) { status(err.message); }
  });
  box.querySelector("#tplDoc")?.addEventListener("change", e => {
    const d = docs[Number(e.target.value)];
    if (!d) return;
    box.querySelector("#tplText").value = tplDocText(d);
    source = d.id || d.name || "";
  });
  box.addEventListener("click", async e => {
    if (!e.target.closest("[data-tpl-read]")) return;
    const btn = e.target.closest("[data-tpl-read]");
    btn.disabled = true; status("Reading…");
    const out = await readTheirPrivilegeLog(box.querySelector("#tplText").value, { source: source || "Pasted log" });
    btn.disabled = false;
    status(out.error || `Read ${out.entries.length} entries${out.usedAI ? " with AI (check them against the log)" : ""}.`);
    if (!out.error) { box.querySelector(".tpl-source").open = false; draw(); }
  });
  box.addEventListener("change", e => {
    const cb = e.target.closest("[data-tpl-resolve]");
    if (cb) { TheirPrivilegeLog.state(caseData).entries[Number(cb.dataset.tplResolve)].resolved = cb.checked; saveCaseState(); draw(); return; }
    if (e.target.id === "tplCounsel") { TheirPrivilegeLog.state(caseData).counselFrom = e.target.value; saveCaseState(); draw(); }
  });
  const done = openDialog({ title: "Their privilege log", content: withRuleSourceNote(box), actions: [
    { label: "Draft a deficiency letter", value: "letter" },
    { label: "I sent the letter today", value: "sent" },
    { label: "Close", value: "close", variant: "primary" }
  ] });
  draw();
  return Promise.resolve(done).then(v => {
    if (v === "letter") {
      const out = draftPrivilegeLogLetter({ respondBy: new Date(`${tplPlus(tplToday(), 14)}T12:00:00`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) });
      if (out.error) notify(out.error, "error");
      else notify(`Drafted a letter about ${out.count} entr${out.count === 1 ? "y" : "ies"}. It's in Drafts; read and edit it before sending.`);
    } else if (v === "sent") {
      const l = TheirPrivilegeLog.recordLetter(caseData, { sentAt: tplToday(), dueAt: tplPlus(tplToday(), 14), with: (() => { const c = getDocumentContext(); return c.opposingCounsel?.name || c.opposingCounselName || ""; })() });
      saveCaseState(); renderAll?.();
      notify(`Logged in Correspondence; a reply is due ${l.dueAt}.`);
    }
    return v;
  });
};
