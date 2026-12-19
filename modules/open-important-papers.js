// Function Module: Important papers (#1090). Where the deeds, titles, wills and IDs are: whose, where the original is
// kept, a scan, an expiration date and who knows. Logic in important-papers.js.
window.ipEsc = function ipEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the "If something happens to me" list of where every paper is */
window.draftImportantPapersDoc = function draftImportantPapersDoc() {
  const owner = getDocumentContext?.().activeParty?.name || "";
  createDraft("letter", "Where my important papers are", `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${ImportantPapers.printoutHtml(caseData, { owner })}</div>`);
  saveCaseState();
  return { title: "Where my important papers are" };
};

/** Files a scan as an exhibit tagged important-papers and links it to paper `id` */
window.addImportantPaperScan = async function addImportantPaperScan(id, files) {
  const P = ImportantPapers;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) CaseDocs.addTag(caseData, ex, P.TAG);
  if (added[0]) P.update(caseData, id, { exhibitUid: journalExhibitUid(added[0]) });
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderImportantPapers = function renderImportantPapers(wrap) {
  const P = ImportantPapers, e = ipEsc, list = P.read(caseData), A = P.analysis(caseData);
  const kinds = v => Object.entries(P.KINDS).map(([k, x]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(x.label)}</option>`).join("");
  const places = [...new Set(list.map(x => x.where).filter(Boolean))];
  wrap.innerHTML = `
    <p class="ip-lead">Where the papers that are hard to replace are kept, and who knows. Only the last four characters of any number are kept.</p>
    <ul class="ip-list">${list.map(x => `<li class="${A.expired.includes(x.id) || A.renewNow.includes(x.id) ? "ip-due" : ""}">
      <div class="ip-main"><strong>${e(x.label || P.KINDS[x.kind].label)}</strong>${x.whose ? ` · ${e(x.whose)}` : ""}${x.last4 ? ` · ending ${e(x.last4)}` : ""}${x.expires ? ` · expires ${e(x.expires)}` : ""}
        ${x.exhibitUid ? ` · <span class="ip-scan">scan: ${e(journalExhibitLabel?.(x.exhibitUid) || "(removed)")}</span>` : ""}</div>
      <div class="ip-row"><label>Kept at <input class="field-input" data-ip="${e(x.id)}" data-k="where" value="${e(x.where)}" list="ipPlaces" aria-label="Where ${e(x.id)} is kept"></label>
        <label>Knows where <input class="field-input" data-ip="${e(x.id)}" data-k="tellWho" value="${e(x.tellWho)}" aria-label="Who knows where ${e(x.id)} is"></label>
        <label class="btn btn-sm">${x.exhibitUid ? "Replace scan" : "Add scan"}<input type="file" hidden class="ip-file" data-ip-scan="${e(x.id)}" aria-label="Scan of ${e(x.id)}"></label>
        <button type="button" class="btn btn-sm" data-ip-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div></li>`).join("") || `<li class="ip-empty">None yet.</li>`}</ul>
    <datalist id="ipPlaces">${places.map(p => `<option value="${e(p)}">`).join("")}</datalist>
    <div class="ip-add"><select class="field-input" id="ipKind" aria-label="Kind of paper">${kinds("birth")}</select><input class="field-input" id="ipWhose" placeholder="Whose" aria-label="Whose"><input class="field-input" id="ipWhere" placeholder="Where the original is" list="ipPlaces" aria-label="Where the original is"><input class="field-input" id="ipLast4" placeholder="Last 4 of number" aria-label="Last four of the number" maxlength="24"><label class="ip-mini">Expires <input type="date" class="field-input" id="ipExpires" aria-label="Expires"></label><button type="button" class="btn btn-sm" data-ip-act="add">Add paper</button></div>
    ${list.length ? `<p class="ip-total">${A.count} paper${A.count === 1 ? "" : "s"} · ${A.scanned} scanned${A.people.length ? ` · ${e(A.people.join(", "))}` : ""}</p>` : ""}
    <div class="ip-actions"><button type="button" class="btn btn-primary" data-ip-doc="printout"${list.length ? "" : " disabled"}>Draft: where my papers are</button><button type="button" class="btn-link" data-ip-open="deadlines">Deadlines</button><button type="button" class="btn-link" data-ip-open="renewals">Dates and renewals</button></div>
    <div class="ip-warn">${P.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openImportantPapers = async function openImportantPapers() {
  const P = ImportantPapers, wrap = document.createElement("div");
  wrap.className = "important-papers";
  const draw = () => renderImportantPapers(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.dataset.ipScan) { const n = await addImportantPaperScan(x.dataset.ipScan, x.files); notify(n ? "Scan added." : "No file added.", "info"); draw(); return; }
    if (x.dataset.ip) done(P.update(caseData, x.dataset.ip, { [x.dataset.k]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const v = id => wrap.querySelector(`#${id}`).value;
    if (b.dataset.ipAct === "add") done(P.add(caseData, { kind: v("ipKind"), whose: v("ipWhose"), where: v("ipWhere"), number: v("ipLast4"), expires: v("ipExpires") }));
    else if (b.dataset.ipDel) done(P.remove(caseData, b.dataset.ipDel));
    else if (b.dataset.ipDoc) { const r = draftImportantPapersDoc(); notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.ipOpen) { wrap.closest("dialog")?.close(); ({ deadlines: () => openDeadlines?.(), renewals: () => openRenewals?.() })[b.dataset.ipOpen]?.(); }
  });
  await openDialog({ title: "Important papers", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
