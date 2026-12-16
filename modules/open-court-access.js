// Function Module: openCourtAccess, draftCourtAccessRequest (issue #492)
// Interpreter and accessibility requests: who needs what, for which hearing, and the request to the court.

window.draftCourtAccessRequest = function draftCourtAccessRequest(id) {
  const r = CourtAccess.list(caseData).find(x => x.id === id);
  if (!r) return null;
  const ctx = getDocumentContext();
  const body = CourtAccess.letterHtml(caseData, r, { fmt: d => DiscoveryResponse.formatDate(d), we: ctx.activeParty || "" });
  const sign = typeof docSignerLines === "function" ? `<p>${[].concat(docSignerLines(ctx) || []).join("<br>")}</p>` : "";
  const k = CourtAccess.kindOf(r.kind);
  createDraft("court-access", `Request for ${k ? k.label.toLowerCase() : "accommodation"}: ${r.who}`, `${body}${sign}`);
  return caseData.drafts[0];
};

window.openCourtAccess = function openCourtAccess() {
  const content = document.createElement("div");
  content.className = "court-access";
  const done = openDialog({ title: "Interpreter and accessibility requests", content, actions: [{ label: "Close", value: null }] });
  const today = DiscoveryResponse.todayIso();
  const ctx = getDocumentContext();
  const me = ctx.activeParty || "Me";
  let kind = "interpreter", error = "";

  const render = () => {
    const hearings = HearingPrep.hearings(caseData, { today });
    const people = People.kept(caseData).filter(p => p.role !== "Counsel" && p.role !== "Organization");
    const k = CourtAccess.kindOf(kind);
    const rows = CourtAccess.list(caseData);
    content.innerHTML = `
      <p class="ca-intro">Ask the court ahead of time for an interpreter or an accommodation, for you or for a witness. Courts need time to arrange it. Whether a request is granted is up to the court.</p>
      ${rows.length ? `<ul class="ca-list">${rows.map(r => `<li data-ca-id="${esc(r.id)}">
        <div><strong>${esc(CourtAccess.kindOf(r.kind).label)}</strong>${r.detail ? `: ${esc(r.detail)}` : ""} <span class="ca-who">for ${esc(r.who)}</span>${r.date ? ` <span class="ca-date">· ${esc(DiscoveryResponse.formatDate(r.date))}</span>` : ""}</div>
        <div class="ca-row-actions">
          <select data-ca-status aria-label="Status">${CourtAccess.STATUSES.map(s => `<option${s === r.status ? " selected" : ""}>${esc(s)}</option>`).join("")}</select>
          <button type="button" class="btn btn-small" data-ca-draft>Draft the request</button>
          <button type="button" class="btn btn-small" data-ca-remove aria-label="Remove">Remove</button>
        </div></li>`).join("")}</ul>` : ""}
      <fieldset class="ca-form"><legend>New request</legend>
        <label>Who needs it <select data-ca-who><option value="">${esc(me)} (me)</option>${people.map(p => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(String(p.role).toLowerCase())})</option>`).join("")}</select></label>
        <label>What's needed <select data-ca-kind>${CourtAccess.KINDS.map(x => `<option value="${x.id}"${x.id === kind ? " selected" : ""}>${esc(x.label)}</option>`).join("")}</select></label>
        <p class="field-hint">${esc(k.explain)}</p>
        <label>${esc(k.detailLabel)} <input type="text" data-ca-detail${kind === "interpreter" ? ' placeholder="e.g. Spanish (Mexican)"' : ""}></label>
        <label>For <select data-ca-hearing><option value="">All hearings and trial</option>${hearings.map((h, i) => `<option value="${i}">${esc(DiscoveryResponse.formatDate(h.date))}: ${esc(h.title)}</option>`).join("")}</select></label>
        <label>Notes <input type="text" data-ca-notes placeholder="Anything the coordinator should know"></label>
        ${error ? `<p class="notice-error" role="alert">${esc(error)}</p>` : ""}
        <button type="button" class="btn btn-primary" data-ca-add>Add request</button>
      </fieldset>`;
    content.dataset.hearings = JSON.stringify(hearings.map(h => ({ key: h.key, date: h.date })));
  };
  render();

  content.addEventListener("change", e => {
    if (e.target.matches("[data-ca-kind]")) { kind = e.target.value; error = ""; render(); return; }
    if (e.target.matches("[data-ca-status]")) {
      const id = e.target.closest("[data-ca-id]").dataset.caId;
      CourtAccess.update(caseData, id, { status: e.target.value, today });
      saveCaseState();
    }
  });
  content.addEventListener("click", e => {
    const row = e.target.closest("[data-ca-id]");
    if (row && e.target.closest("[data-ca-draft]")) { draftCourtAccessRequest(row.dataset.caId); return; }
    if (row && e.target.closest("[data-ca-remove]")) { CourtAccess.remove(caseData, row.dataset.caId); saveCaseState(); render(); return; }
    if (!e.target.closest("[data-ca-add]")) return;
    const personId = content.querySelector("[data-ca-who]").value;
    const person = personId ? People.list(caseData).find(p => p.id === personId) : null;
    const hearings = JSON.parse(content.dataset.hearings || "[]");
    const h = hearings[Number(content.querySelector("[data-ca-hearing]").value)] || null;
    const res = CourtAccess.add(caseData, {
      who: person ? person.name : me, personId: person ? person.id : "", kind,
      detail: content.querySelector("[data-ca-detail]").value, notes: content.querySelector("[data-ca-notes]").value,
      hearingKey: h ? h.key : "", date: h ? h.date : ""
    });
    if (res.error) { error = res.error; render(); return; }
    error = "";
    saveCaseState();
    render();
    notify("Request added. Draft it, then send it to the court's ADA or interpreter coordinator.");
  });
  return done;
};
