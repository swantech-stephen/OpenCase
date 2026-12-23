// Function Module: openPeople (issue #126)
// Case → People: who is in the case (parties, witnesses, counsel, experts), where each is mentioned, proposals from
// the case details and the agent to keep or drop, and a witness list.
window.openPeople = async function openPeople() {
  const wrap = document.createElement("div");
  wrap.className = "people";
  const roleOptions = sel => People.ROLES.map(r => `<option${r === sel ? " selected" : ""}>${esc(r)}</option>`).join("");
  const where = p => {
    const m = People.mentions(caseData, p);
    const parts = [
      m.exhibits.length ? `${m.exhibits.map(e => `${e.label}${e.pages.length ? ` (p. ${e.pages.join(", ")})` : ""}`).join(", ")}` : "",
      m.events.length ? `${m.events.length} chronology fact${m.events.length === 1 ? "" : "s"}` : "",
      m.discovery.length ? m.discovery.map(d => d.label).join(", ") : ""
    ].filter(Boolean);
    return parts.length ? `Mentioned in ${parts.join("; ")}` : "Not mentioned anywhere yet";
  };
  const row = p => `
    <div class="people-row${p.proposed ? " is-proposed" : ""}" data-person="${esc(p.id)}">
      <input class="field-input" data-field="name" value="${esc(p.name)}" aria-label="Name">
      <select class="field-input" data-field="role" aria-label="Role">${roleOptions(p.role)}</select>
      <input class="field-input" data-field="organization" value="${esc(p.organization)}" placeholder="Organization" aria-label="Organization">
      <input class="field-input" data-field="contact" value="${esc(p.contact)}" placeholder="Contact" aria-label="Contact">
      <input class="field-input" data-field="aliases" value="${esc((p.aliases || []).join("; "))}" placeholder="Also called (; between)" aria-label="Also called">
      <span class="people-buttons">${p.proposed ? `<button type="button" class="btn-action" data-keep="${esc(p.id)}">Keep</button>` : `<button type="button" class="btn-action" data-statement="${esc(p.id)}" title="Interview notes and a declaration they can sign">Statement</button><button type="button" class="btn-action" data-practice="${esc(p.id)}" title="Practice this person's deposition">Practice depo</button><button type="button" class="btn-action" data-accounts="${esc(p.id)}" title="Check public sites for accounts under their usernames or email">Accounts${(p.onlineChecks || []).length ? ` (${OnlineAccounts.hits(p).length})` : ""}</button><button type="button" class="btn-action" data-research="${esc(p.id)}" title="Look up court cases, business filings and other public records">Research${(p.records || []).length ? ` (${p.records.length})` : ""}</button>`}<button type="button" class="btn-action" data-drop="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">✕</button></span>
      <input class="field-input people-notes" data-field="notes" value="${esc(p.notes)}" placeholder="What they know (used in the witness list)" aria-label="What they know">
      <span class="people-where muted">${esc(where(p))}</span>
    </div>`;
  const draw = () => {
    const all = People.list(caseData);
    const kept = all.filter(p => !p.proposed), proposed = all.filter(p => p.proposed);
    wrap.innerHTML = `
      ${kept.map(row).join("") || `<p class="muted">No one listed yet. Add people, or suggest them from the case details. In Agent mode, the agent can propose the people the documents mention.</p>`}
      <div class="people-actions">
        <button type="button" class="btn" data-add>Add a person</button>
        <button type="button" class="btn" data-suggest>Suggest from case details</button>
      </div>
      ${proposed.length ? `<h3 class="people-heading">Proposed: keep the ones that belong</h3>${proposed.map(row).join("")}` : ""}`;
  };
  draw();

  const personOf = el => People.list(caseData).find(p => p.id === el.closest("[data-person]")?.dataset.person);
  wrap.addEventListener("change", ev => {
    const p = personOf(ev.target);
    const field = ev.target.dataset.field;
    if (!p || !field) return;
    p[field] = field === "aliases" ? ev.target.value.split(";").map(s => s.trim()).filter(Boolean) : ev.target.value.trim();
    saveCaseState();
    // Only this person's "mentioned in" line can change: redrawing would replace the field being typed in
    ev.target.closest("[data-person]").querySelector(".people-where").textContent = where(p);
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.dataset.practice) { openDepoPractice(btn.dataset.practice); return; }
    if (btn.dataset.statement) { openWitnessStatement(btn.dataset.statement); return; }
    if (btn.dataset.research) { openPublicRecords(btn.dataset.research).then(draw); return; }
    if (btn.dataset.accounts) { openOnlineAccounts(btn.dataset.accounts).then(draw); return; }
    if (btn.dataset.keep) { const p = People.list(caseData).find(x => x.id === btn.dataset.keep); if (p) p.proposed = false; }
    else if (btn.dataset.drop) caseData.people = People.list(caseData).filter(x => x.id !== btn.dataset.drop);
    else if (btn.hasAttribute("data-add")) caseData.people.push({ id: `per-${Date.now().toString(36)}`, name: "", role: "Witness", organization: "", contact: "", aliases: [], notes: "", proposed: false });
    else if (btn.hasAttribute("data-suggest")) {
      const found = People.fromCaseInfo(caseData);
      found.forEach(f => People.add(caseData, { ...f, proposed: true }));
      notify(found.length ? `Proposed ${found.length} from the case details. Keep the ones that belong.` : "Everyone named in the case details is listed already.", "info");
    } else return;
    saveCaseState();
    draw();
  });

  const choice = await openDialog({
    title: "People",
    content: wrap,
    actions: window.screenDialect === "records" ? [{ label: "Close", value: "close", variant: "primary" }] : [{ label: "Close", value: "close" }, { label: "Make witness list", value: "witnesses", variant: "primary" }]
  });
  caseData.people = People.list(caseData).filter(p => p.name.trim());
  saveCaseState();
  renderAll();
  if (choice === "witnesses") makeWitnessList();
};

/** The witness list as a captioned draft */
window.makeWitnessList = function makeWitnessList() {
  if (!People.kept(caseData).some(p => ["Party", "Witness", "Expert"].includes(p.role))) {
    notify("List the parties, witnesses or experts first (Case → People).", "info");
    return;
  }
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = `${String(ctx.activeRole || "Plaintiff").toUpperCase()}'S WITNESS LIST`;
  const html = `<div data-template="witness-list" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    <p style="text-indent: 36pt;">${esc(ctx.activeParty || ctx.activeRole || "Plaintiff")} identifies the following persons it may call as witnesses at trial, and reserves the right to call any witness listed by any other party and any rebuttal or impeachment witness.</p>
    ${People.witnessListHtml(caseData)}
    ${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, title)}
  </div>`;
  createDraft("witness-list", "Witness List", html);
};
