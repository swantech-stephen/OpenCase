// Function Module: Custody and authentication (issue #223) — an exhibit's chain of custody, a checksum check of its
// originals, a custody report, and draft declarations to authenticate it.

/** Every stored file of an exhibit that has a checksum: its originals and its web capture files */
window.custodyFiles = function custodyFiles(ex) {
  const files = Custody.originalsOf(ex).filter(o => o.sha256).map(o => ({ id: o.id, name: o.name, sha256: o.sha256 }));
  ((ex.capture && ex.capture.files) || []).forEach(f => { if (f.originalId && f.sha256 && !files.some(x => x.id === f.originalId)) files.push({ id: f.originalId, name: f.name, sha256: f.sha256 }); });
  return files;
};

/** Downloads each stored file again, recomputes its SHA-256 and records whether it still matches */
window.checkCustodyHashes = async function checkCustodyHashes(ex) {
  const results = [];
  for (const f of custodyFiles(ex)) {
    let sha256 = "";
    try {
      const res = await fetch(`${ORIGINALS_URL}/${encodeURIComponent(f.id)}`, { credentials: "same-origin" });
      if (res.ok) sha256 = await sha256Hex(await res.blob());
    } catch {}
    results.push(Custody.recordCheck(ex, { original: f, sha256 }));
  }
  saveCaseState();
  return results;
};

window.custodyReport = function custodyReport(exhibits) {
  const ctx = getDocumentContext();
  const title = exhibits.length === 1 ? `Chain of Custody Report: ${exhibits[0].id}` : "Chain of Custody Report";
  const html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 1.5; color: #000; padding: 20px;">
      ${docCourtHeader(ctx)}
      ${docCaption(ctx)}
      ${docTitleBlock(title.toUpperCase())}
      <p>This report lists, for each exhibit, when each file was received, how it was collected, the SHA-256 hash value recorded for it, each later check of that value, and each time it was produced. Times are UTC. A SHA-256 hash value is a digital fingerprint: if a file changes at all, its value changes.</p>
      ${Custody.reportHtml(caseData, exhibits)}
      <p style="margin-top:18pt">Prepared on ${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)} from the records kept in OpenCase.</p>
    </div>`;
  createDraft("custody_report", title, html);
};

window.custodyDeclaration = function custodyDeclaration(ex, kind) {
  const ctx = getDocumentContext();
  const d = Custody.declaration(caseData, ex, kind);
  const line = '<span style="display:inline-block;min-width:3in;border-bottom:1px solid #000">&nbsp;</span>';
  const html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; padding: 20px;">
      ${docCourtHeader(ctx)}
      ${docCaption(ctx)}
      ${docTitleBlock(`${d.title.toUpperCase()} (${esc(ex.id).toUpperCase()})`)}
      ${d.paragraphs.map((p, i) => `<p style="text-indent: 36pt; margin: 12pt 0;"><strong>${i + 1}.</strong> ${esc(p)}</p>`).join("")}
      <p style="text-indent: 36pt; margin: 12pt 0;">${esc(d.sworn)}</p>
      <p style="margin-top: 24pt; line-height: 1.6;">Executed on [DATE] at [CITY, STATE].<br><br>${line}<br>[YOUR FULL NAME]</p>
      ${d.notary ? `<p style="margin-top: 24pt; line-height: 1.6;">Sworn to and subscribed before me this ____ day of ____________, 20__.<br><br>${line}<br>Notary Public<br>My commission expires: ____________</p>` : ""}
    </div>`;
  createDraft("authentication_declaration", `${d.title} (${ex.id})`, html);
};

window.openCustody = function openCustody(startKey) {
  const exhibits = CaseDocs.exhibits(caseData);
  if (!exhibits.length) return notify("Add evidence first: there are no exhibits yet.", "info");
  let current = exhibits.find(ex => ProductionExport.keyOf(ex) === startKey) || exhibits[0];
  const content = document.createElement("div");
  content.className = "custody";
  const when = v => (v ? `${v.slice(0, 10)} ${v.slice(11, 16)}` : "");
  const draw = () => {
    const ev = Custody.events(caseData, current);
    const files = custodyFiles(current);
    const kind = Custody.suggestedKind(current);
    content.innerHTML = `
      <label class="custody-pick">Exhibit <select class="custody-exhibit">${exhibits.map(ex => `<option value="${esc(ProductionExport.keyOf(ex))}"${ex === current ? " selected" : ""}>${esc(ex.id)}${ex.userDescription ? ` — ${esc(ex.userDescription.slice(0, 60))}` : ""}</option>`).join("")}</select></label>
      <h5>Chain of custody</h5>
      ${ev.length ? `<ol class="custody-log">${ev.map(e => `<li class="${/DOES NOT MATCH/.test(e.what) ? "is-bad" : ""}"><time>${esc(when(e.at))}</time><strong>${esc(e.what)}</strong>${e.detail ? `<span>${esc(e.detail)}</span>` : ""}${e.sha256 ? `<code title="SHA-256">${esc(e.sha256)}</code>` : ""}</li>`).join("")}</ol>`
        : `<p class="muted">No history is recorded for this exhibit: no original file was kept. Attach the original file to start its chain of custody.</p>`}
      <div class="custody-actions">
        <button type="button" class="btn btn-small" data-act="check"${files.length ? "" : " disabled"}>Check checksums</button>
        <button type="button" class="btn btn-small" data-act="report">Custody report</button>
        <button type="button" class="btn btn-small btn-ghost" data-act="report-all">Report for all exhibits</button>
      </div>
      <h5>Authenticate it</h5>
      <div class="custody-decl">
        <select class="custody-kind">${Object.entries(Custody.KINDS).map(([k, v]) => `<option value="${k}"${k === kind ? " selected" : ""}>${esc(v.title)}: ${esc(v.about)}</option>`).join("")}</select>
        <button type="button" class="btn btn-small btn-primary" data-act="declaration">Draft declaration</button>
      </div>
      <p class="muted custody-note">The draft is filled in from the exhibit's records. Complete the bracketed parts, check the rule cited for your court, and sign it only if every statement is true.</p>`;
  };
  content.addEventListener("change", e => {
    if (!e.target.classList.contains("custody-exhibit")) return;
    current = exhibits.find(ex => ProductionExport.keyOf(ex) === e.target.value) || current;
    draw();
  });
  content.addEventListener("click", async e => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const act = b.dataset.act;
    if (act === "check") {
      b.disabled = true; b.textContent = "Checking…";
      const res = await checkCustodyHashes(current);
      const bad = res.filter(r => !r.ok).length;
      notify(bad ? `${bad} of ${res.length} file${res.length === 1 ? "" : "s"} no longer match${bad === 1 ? "es" : ""} the checksum recorded when ${res.length === 1 ? "it" : "they"} came in.` : `All ${res.length} file${res.length === 1 ? "" : "s"} unchanged.`, bad ? "error" : "success");
      return draw();
    }
    document.querySelectorAll("dialog.app-dialog[open]").forEach(d => { if (d.contains(content)) d.close(); });
    if (act === "report") custodyReport([current]);
    if (act === "report-all") custodyReport(exhibits);
    if (act === "declaration") custodyDeclaration(current, content.querySelector(".custody-kind").value);
  });
  draw();
  return openDialog({ title: "Custody and authentication", content, actions: [{ label: "Close", value: null }] });
};
