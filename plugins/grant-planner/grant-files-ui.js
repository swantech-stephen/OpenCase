// Grant planner plugin: a grant's files in the page. Upload the notice, quotes or letters (they're filed as case
// documents tagged "Grant", so search, the viewer and the agent's document tools see them too), or pick documents
// already in the case; each is read into suggestions to accept. The panel (grant-planner-ui.js) and the
// grant_planner tool both call these.
(function () {
  const G = GrantPlanner, F = GrantFiles;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const uidOf = doc => doc.uid || (doc.uid = `ex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  const allDocs = () => { try { return (CaseDocs.entries(caseData) || []).map(e => e.doc); } catch { return []; } };
  const labelOf = doc => (doc ? doc.id || doc.title || doc.name || "Document" : "(removed)");
  const docByUid = uid => allDocs().find(d => d.uid === uid) || null;

  /** Finds a case document by its uid, its label ("Exhibit 4") or words of its name */
  window.findGrantDoc = function findGrantDoc(ref) {
    const r = String(ref || "").trim().toLowerCase();
    if (!r) return null;
    const docs = allDocs();
    return docs.find(d => d.uid === ref) || docs.find(d => String(d.id || "").toLowerCase() === r)
      || docs.find(d => `${d.id || ""} ${d.title || ""} ${d.name || ""}`.toLowerCase().includes(r)) || null;
  };
  window.grantDocLabel = uid => labelOf(docByUid(uid));

  /** Attaches a case document to a grant, guessing its role from its text when none is given */
  window.attachGrantDoc = function attachGrantDoc(grantRef, doc, role = "") {
    const g = G.findGrant(caseData, grantRef);
    if (!g || !doc) return null;
    const text = (doc.pages || []).slice(0, 3).map(F.pageText).join("\n");
    try { CaseDocs.addTag(caseData, doc, "Grant"); } catch { /* tags are a nicety */ }
    return F.attach(g, uidOf(doc), role || F.guessRole(doc.name || doc.title, text));
  };

  /** Uploads files to the case and attaches them to the grant; reads notices and quotes right away */
  window.addGrantFiles = async function addGrantFiles(grantRef, files, { read = true, onProgress = () => {} } = {}) {
    const g = G.findGrant(caseData, grantRef);
    if (!g || !files || !files.length) return { added: 0 };
    const before = new Set(allDocs().map(uidOf));
    await handleFiles([...files], "exhibits");
    const added = allDocs().filter(d => !before.has(uidOf(d)));
    const attached = added.map(d => attachGrantDoc(g.id, d));
    saveCaseState();
    const readings = [];
    if (read) for (const a of attached.filter(x => x && (x.role === "notice" || x.role === "quote"))) {
      onProgress(`Reading ${labelOf(docByUid(a.uid))}…`);
      readings.push(await readGrantFile(g.id, a.uid));
    }
    return { added: added.length, readings };
  };

  /** Asks the model about one piece of a file; null when there's no AI or the request fails */
  async function askModel(schema, messages, label, outside) {
    if (typeof streamFetchJSON !== "function" || !window.aiAvailable) return null;
    const ask = () => streamFetchJSON({ model: MODEL_NAME, temperature: 0.1, response_format: schema, messages }, label);
    try { return window.agentPool ? await agentPool.run(() => ask(), { label, group: "grant-planner", outside }) : await ask(); }
    catch { return null; }
  }

  /** Reads a grant's file into suggestions kept on the grant (grant.pending) until accepted or dismissed.
   *  Notices give details, sections, requirements, scoring and costs; quotes give budget lines. */
  window.readGrantFile = async function readGrantFile(grantRef, uid, { outside = false, ai = true } = {}) {
    const g = G.findGrant(caseData, grantRef);
    const doc = docByUid(uid);
    const link = g && F.docsOf(g).find(d => d.uid === uid);
    if (!g || !doc || !link) return { error: "That file isn't attached to this grant." };
    const pages = doc.pages || [];
    if (!pages.some(p => F.pageText(p))) return { error: `${labelOf(doc)} has no text yet. If it's a scan, run OCR on it first.` };
    const label = labelOf(doc);
    const pieces = F.chunks(pages, 9000).slice(0, 12);
    let via = "scan", out;
    if (link.role === "quote") {
      const replies = ai ? (await Promise.all(pieces.map(c => askModel(F.QUOTE_SCHEMA, F.quoteMessages(c), `Read quote ${label}`, outside)))).filter(Boolean) : [];
      let q = F.cleanQuote(replies);
      if (q.items.length) via = "AI"; else q = { vendor: "", items: F.scanQuote(pages) };
      q.items.forEach(i => { i.quote = label; });
      out = { kind: "quote", uid, label, via, items: q.items, vendor: q.vendor };
    } else {
      const replies = ai ? (await Promise.all(pieces.map(c => askModel(F.NOTICE_SCHEMA, F.noticeMessages(c), `Read notice ${label}`, outside)))).filter(Boolean) : [];
      let reading = F.mergeNotice(replies);
      if (replies.length) via = "AI";
      // The plain scan fills what the model left out, and is all there is without AI
      for (const f of F.noticeFromScan(pages).fields) if (!reading.fields.some(x => x.field === f.field)) reading.fields.push(f);
      out = { kind: "notice", uid, label, via, reading };
    }
    link.read = true;
    g.pending = out;
    saveCaseState();
    return out;
  };

  /** Accepts a reading: picked lists what to keep (see GrantFiles.applyNotice), or "all" */
  window.acceptGrantReading = function acceptGrantReading(grantRef, picked = "all") {
    const g = G.findGrant(caseData, grantRef);
    const p = g && g.pending;
    if (!p) return { error: "There's nothing waiting to be accepted for this grant." };
    let text;
    if (p.kind === "quote") {
      const idx = picked === "all" ? p.items.map((_, i) => i) : (picked.items || []);
      const items = p.items.filter((_, i) => idx.includes(i));
      items.forEach(i => G.addItem(caseData, g.id, { ...i, vendor: i.vendor || p.vendor }));
      text = `Added ${items.length} budget line${items.length === 1 ? "" : "s"} from ${p.label}.`;
    } else {
      text = F.changedText(F.applyNotice(g, p.reading, picked, { docLabel: p.label }));
    }
    delete g.pending;
    saveCaseState();
    try { renderDeadlines(); } catch { /* not on this page */ }
    return { ok: true, text };
  };

  window.dismissGrantReading = function dismissGrantReading(grantRef) {
    const g = G.findGrant(caseData, grantRef);
    if (g) { delete g.pending; saveCaseState(); }
  };

  const FIELD_LABELS = { funder: "Funder", program: "Program", deadline: "Deadline", cap: "Cap", matchType: "Match type", match: "Match", indirectRate: "Indirect rate (%)" };
  const showValue = (f) => f.field === "cap" ? G.money(f.value) : f.field === "matchType" ? (G.MATCH_TYPES.find(m => m.id === f.value) || {}).label || f.value : f.value;

  /** The Files part of a grant, and the reading waiting to be accepted */
  window.grantFilesHtml = function grantFilesHtml(g) {
    const docs = F.docsOf(g);
    const attachedSet = new Set(docs.map(d => d.uid));
    const others = allDocs().filter(d => !attachedSet.has(d.uid));
    const rows = docs.map(d => `<li data-file="${esc(d.uid)}">
        <span class="gp-file-name">${esc(labelOf(docByUid(d.uid)))}${docByUid(d.uid) && docByUid(d.uid).name && docByUid(d.uid).name !== docByUid(d.uid).id ? ` <span class="muted">${esc(docByUid(d.uid).name)}</span>` : ""}</span>
        <select class="field-input gp-role" aria-label="What this file is">${F.ROLES.map(r => `<option value="${r.id}"${r.id === d.role ? " selected" : ""}>${esc(r.label)}</option>`).join("")}</select>
        <button type="button" class="btn btn-small${d.role === "notice" || d.role === "quote" ? " btn-primary" : ""}" data-gp="read-file">${d.read ? "Read again" : "Read it"}</button>
        <button type="button" class="btn btn-small" data-gp="detach-file" aria-label="Take this file off the grant">✕</button></li>`).join("");
    return `<h4>Files</h4>
      <p class="field-hint">Add the funder's notice (guidelines), quotes and letters. Reading the notice fills in the deadline, cap, match, sections, requirements and scoring for you to accept; reading a quote suggests budget lines.</p>
      ${docs.length ? `<ul class="gp-files">${rows}</ul>` : ""}
      <div class="gp-row">
        <label class="btn btn-small">Add files<input type="file" multiple hidden class="gp-file-input" accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg,.heic,.xlsx,.csv" aria-label="Add files to this grant"></label>
        ${others.length ? `<select class="field-input gp-attach" aria-label="Use a document already in the case"><option value="">Use a document already in the case…</option>${others.map(d => `<option value="${esc(uidOf(d))}">${esc(labelOf(d))}${d.name && d.name !== d.id ? ` – ${esc(d.name)}` : ""}</option>`).join("")}</select>` : ""}
        <span class="gp-file-status muted" role="status"></span>
      </div>
      ${g.pending ? pendingHtml(g.pending) : ""}`;
  };

  function pendingHtml(p) {
    const box = (list, i, text, src) => `<li><label><input type="checkbox" data-pick="${list}" data-i="${i}" checked> ${text}${src ? ` <span class="muted">p. ${esc(src)}</span>` : ""}</label></li>`;
    if (p.kind === "quote") {
      return `<div class="gp-pending" role="region" aria-label="Suggested budget lines">
        <p><strong>From ${esc(p.label)}</strong>${p.vendor ? ` (${esc(p.vendor)})` : ""} <span class="muted">· read by ${p.via === "AI" ? "AI" : "a plain scan of the text"}. Check what's right before adding.</span></p>
        ${p.items.length ? `<ul class="gp-picks">${p.items.map((it, i) => box("items", i, `${esc(it.description)}: ${it.qty} × ${G.money(it.unitCost)} <span class="muted">(${esc((G.CATEGORIES.find(c => c.id === it.category) || {}).label || it.category)})</span>`, it.page)).join("")}</ul>` : `<p class="muted">No priced lines found. Add them by hand.</p>`}
        <div class="gp-row">${p.items.length ? `<button type="button" class="btn btn-small btn-primary" data-gp="accept">Add checked lines</button>` : ""}<button type="button" class="btn btn-small" data-gp="dismiss">Dismiss</button></div></div>`;
    }
    const r = p.reading;
    const sec = [
      ["fields", "Details", r.fields.map((f, i) => box("fields", i, `${esc(FIELD_LABELS[f.field] || f.field)}: <strong>${esc(showValue(f))}</strong>${f.quote ? ` <span class="muted">"${esc(f.quote)}"</span>` : ""}`, f.page))],
      ["sections", "Sections the application needs", r.sections.map((s, i) => box("sections", i, `${esc(s.title)}${s.limit ? ` <span class="muted">(${esc(s.limit)})</span>` : ""}`, s.page))],
      ["requirements", "Must do or attach", r.requirements.map((q, i) => box("requirements", i, esc(q.text), q.page))],
      ["scoring", "How it's scored", r.scoring.map((s, i) => box("scoring", i, `${esc(s.criterion)}${s.points ? `: ${s.points} points` : ""}`, s.page))],
      ["eligibility", "Who can apply", r.eligibility.map((e, i) => box("eligibility", i, esc(e.text), e.page))],
      ["allowed", "Costs allowed", r.allowed.map((a, i) => box("allowed", i, esc(a)))],
      ["unallowed", "Costs not allowed", r.unallowed.map((a, i) => box("unallowed", i, esc(a)))]
    ].filter(x => x[2].length);
    return `<div class="gp-pending" role="region" aria-label="What the notice says">
      <p><strong>From ${esc(p.label)}</strong> <span class="muted">· read by ${p.via === "AI" ? "AI" : "a plain scan of the text (turn on AI to also find sections, requirements and scoring)"}. Check each against the page before adding.</span></p>
      ${sec.length ? sec.map(([, t, items]) => `<h5>${esc(t)}</h5><ul class="gp-picks">${items.join("")}</ul>`).join("") : `<p class="muted">Nothing found. Is this the right file?</p>`}
      <div class="gp-row">${sec.length ? `<button type="button" class="btn btn-small btn-primary" data-gp="accept">Add checked</button>` : ""}<button type="button" class="btn btn-small" data-gp="dismiss">Dismiss</button></div></div>`;
  }

  /** What's checked in a reading box, in acceptGrantReading's shape */
  window.grantPicks = function grantPicks(box, grant) {
    const picked = { fields: [], sections: [], requirements: [], scoring: [], eligibility: [], allowed: [], unallowed: [], items: [] };
    box.querySelectorAll("input[data-pick]:checked").forEach(i => picked[i.dataset.pick].push(Number(i.dataset.i)));
    if (grant.pending && grant.pending.kind === "notice") picked.fields = picked.fields.map(i => grant.pending.reading.fields[i].field);
    return picked;
  };

  /** Sections and requirements from the notice, to work through */
  window.grantWorkHtml = function grantWorkHtml(g) {
    const secs = g.sections || [], reqs = g.requirements || [], score = g.scoring || [];
    if (!secs.length && !reqs.length && !score.length) return "";
    const words = t => String(t || "").split(/\s+/).filter(Boolean).length;
    return `<h4>The application</h4>
      ${secs.length ? `<ul class="gp-sections">${secs.map(x => `<li data-section="${esc(x.id)}">
        <details><summary><span class="gp-sec-title">${esc(x.title)}</span><span class="gp-sec-words muted"> · ${words(x.text)} word${words(x.text) === 1 ? "" : "s"} written${x.limit ? ` (limit: ${esc(x.limit)})` : ""}</span></summary>
          <textarea class="field-input" rows="6" data-sec="text" aria-label="${esc(x.title)}" placeholder="Write this section here, or ask the agent to draft it">${esc(x.text)}</textarea>
          <div class="gp-row"><button type="button" class="btn btn-small" data-gp="draft-section" data-requires-ai>Ask the agent to draft it</button>${x.source ? `<span class="muted">From ${esc(x.source)}</span>` : ""}</div>
        </details>
        <select class="field-input gp-sec-status" data-sec="status" aria-label="Status of ${esc(x.title)}"><option value="todo"${x.status === "todo" ? " selected" : ""}>To do</option><option value="drafted"${x.status === "drafted" ? " selected" : ""}>Drafted</option><option value="done"${x.status === "done" ? " selected" : ""}>Done</option></select></li>`).join("")}</ul>` : ""}
      ${reqs.length ? `<h5>Must do or attach</h5><ul class="gp-reqs">${reqs.map(r => `<li data-req="${esc(r.id)}"><label><input type="checkbox" data-req-done${r.done ? " checked" : ""}> ${esc(r.text)}</label>${r.source ? ` <span class="muted">${esc(r.source)}</span>` : ""}</li>`).join("")}</ul>` : ""}
      ${score.length ? `<h5>How it's scored</h5><ul class="gp-score">${score.map(x => `<li>${esc(x.criterion)}${x.points ? ` <strong>${x.points} pts</strong>` : ""}</li>`).join("")}</ul>` : ""}`;
  };
})();
