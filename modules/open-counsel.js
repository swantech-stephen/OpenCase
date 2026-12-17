// Function Module: Who represents whom (#632). Drafts our notice of appearance, substitution or withdrawal, records
// the other side's new lawyer, and once a change is filed updates the filer, signature block and service list.

window.counselToday = function counselToday() { return DiscoveryResponse.todayIso(); };

/** Drafts our notice and records it as drafted. Returns { entry, draft }. */
window.draftCounselNotice = function draftCounselNotice(fields) {
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const entry = Counsel.record(caseData, { ...fields, side: "ours" }, { status: "drafted" });
  const law = (ctx.jurisdiction && ctx.jurisdiction.id) || "US";
  const t = Counsel.title(entry);
  let n = 0;
  const paras = Counsel.noticeParagraphs(entry, { party: ctx.activeParty, role: ctx.activeRole || "Plaintiff", law });
  const html = `<div data-template="counsel-notice" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}
    ${paras.map(p => `<p style="text-indent: 36pt; margin: 10pt 0;">${paras.length > 1 ? `<strong>${++n}.</strong> ` : ""}${p}</p>`).join("")}
    ${entry.effective ? `<p style="text-indent: 36pt;">Effective ${esc(DiscoveryResponse.formatDate(entry.effective))}.</p>` : ""}
    ${chrome.signatureBlock(ctx)}
    ${entry.kind === "appearance" ? "" : `<p style="margin-top: 24pt;"><strong>CONSENT</strong></p><p>I consent to this ${entry.kind === "withdrawal" ? "withdrawal" : "substitution"}.</p><p>______________________________<br>${esc(ctx.activeParty || ctx.activeRole)}</p>`}
    ${chrome.certificateOfService(ctx, t)}
  </div>`;
  const before = (caseData.drafts || []).length;
  createDraft("counsel-notice", Counsel.KINDS[entry.kind] + (entry.proSe && entry.kind === "appearance" ? " (pro se)" : ""), html);
  const draft = (caseData.drafts || []).length > before ? caseData.drafts[0] : null;
  if (draft) entry.draftId = draft.id;
  saveCaseState();
  return { entry, draft };
};

/** Records the other side's new lawyer (or that they now represent themselves), updates service and logs it */
window.recordTheirCounsel = function recordTheirCounsel(fields) {
  const entry = Counsel.record(caseData, { ...fields, side: "theirs" });
  const who = entry.proSe ? "they now represent themselves" : `${entry.name}${entry.firm ? ` (${entry.firm})` : ""} now represents them`;
  Correspondence.add(caseData, { date: entry.effective || counselToday(), type: "received", method: "Letter", with: entry.proSe ? "Opposing party" : entry.name,
    topic: "Change of counsel", summary: `${Counsel.KINDS[entry.kind]}: ${who}${entry.prior ? `, in place of ${entry.prior}` : ""}.` });
  saveCaseState();
  return entry;
};

const counselLine = (e, you) => e.proSe ? (you ? "Representing yourself" : "Representing themselves") : [e.name, e.firm].filter(Boolean).join(", ") || "Not set";

window.renderCounsel = function renderCounsel(box) {
  const hist = (caseData.counselHistory || []).slice().reverse();
  const ours = Counsel.current(caseData, "ours");
  const theirs = Counsel.current(caseData, "theirs");
  const side = box.dataset.side || "ours";
  const f = JSON.parse(box.dataset.form || "{}");
  const v = k => esc(f[k] || "");
  box.innerHTML = `
    <div class="counsel-now">
      <div><span>You</span><strong>${esc(counselLine(ours, true))}</strong></div>
      <div><span>The other side</span><strong>${esc(counselLine(theirs))}</strong></div>
    </div>
    <div class="counsel-form">
      <div class="counsel-side" role="radiogroup" aria-label="Whose representation changed">
        <label><input type="radio" name="counselSide" value="ours"${side === "ours" ? " checked" : ""}> Ours (draft a notice)</label>
        <label><input type="radio" name="counselSide" value="theirs"${side === "theirs" ? " checked" : ""}> Theirs (record their notice)</label>
      </div>
      <label class="field-label" for="counselKind">What changed</label>
      <select id="counselKind" class="field-input">${Object.entries(Counsel.KINDS).map(([k, l]) => `<option value="${k}"${f.kind === k ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>
      <label class="counsel-prose"><input type="checkbox" id="counselProSe"${f.proSe ? " checked" : ""}> ${side === "ours" ? "I'll represent myself (pro se)" : "They now represent themselves"}</label>
      <div class="counsel-grid">
        <input class="field-input" id="counselName" placeholder="Lawyer's name" aria-label="Lawyer's name" value="${v("name")}">
        <input class="field-input" id="counselBar" placeholder="Bar number" aria-label="Bar number" value="${v("bar")}">
        <input class="field-input" id="counselFirm" placeholder="Firm" aria-label="Firm" value="${v("firm")}">
        <input class="field-input" id="counselAddress" placeholder="Mailing address" aria-label="Mailing address" value="${v("address")}">
        <input class="field-input" id="counselPhone" placeholder="Phone" aria-label="Phone" value="${v("phone")}">
        <input class="field-input" id="counselEmail" placeholder="Email" aria-label="Email" value="${v("email")}">
        <label class="counsel-date">Effective <input type="date" class="field-input" id="counselDate" value="${v("effective")}"></label>
      </div>
      <button type="button" class="btn btn-primary" data-counsel-do="${side === "ours" ? "draft" : "record"}">${side === "ours" ? "Draft the notice" : "Record it and update who we serve"}</button>
    </div>
    <h3 class="counsel-title">History</h3>
    ${hist.length ? `<ul class="counsel-hist">${hist.map(e => `<li class="counsel-entry is-${esc(e.status)}" data-counsel-id="${esc(e.id)}">
        <strong>${e.side === "ours" ? "Ours" : "Theirs"}: ${esc(Counsel.KINDS[e.kind])}</strong> ${esc(counselLine(e))}${e.prior ? ` <span class="counsel-muted">in place of ${esc(e.prior)}</span>` : ""}
        ${e.effective ? `<span class="counsel-muted">${esc(e.effective)}</span>` : ""}
        ${e.status === "drafted" ? `<span class="counsel-muted">Drafted, not filed yet</span> <button type="button" class="btn btn-small btn-primary" data-counsel-do="filed">Mark filed and update the case</button>` : `<span class="counsel-muted">Filed</span>`}
        <button type="button" class="btn btn-small" data-counsel-do="remove">Remove</button></li>`).join("")}</ul>` : `<p class="counsel-muted">No changes recorded yet.</p>`}`;
};

window.openCounsel = async function openCounsel() {
  const box = document.createElement("div");
  box.id = "counselBox";
  box.className = "counsel";
  const read = () => ({ kind: box.querySelector("#counselKind").value, proSe: box.querySelector("#counselProSe").checked,
    name: box.querySelector("#counselName").value, bar: box.querySelector("#counselBar").value, firm: box.querySelector("#counselFirm").value,
    address: box.querySelector("#counselAddress").value, phone: box.querySelector("#counselPhone").value, email: box.querySelector("#counselEmail").value,
    effective: box.querySelector("#counselDate").value });
  box.addEventListener("change", ev => {
    if (ev.target.name === "counselSide" || ev.target.id === "counselProSe") {
      box.dataset.form = JSON.stringify(read());
      if (ev.target.name === "counselSide") box.dataset.side = ev.target.value;
      renderCounsel(box);
    }
  });
  box.addEventListener("click", ev => {
    const b = ev.target.closest("[data-counsel-do]");
    if (!b) return;
    const act = b.dataset.counselDo;
    const id = b.closest("[data-counsel-id]")?.dataset.counselId;
    if (act === "draft" || act === "record") {
      const fields = read();
      if (!fields.proSe && fields.kind !== "withdrawal" && !fields.name.trim()) { notify("Add the lawyer's name, or tick that they represent themselves.", "error"); return; }
      if (act === "draft") { draftCounselNotice(fields); notify("Drafted the notice. Once it's filed, mark it filed here to update your signature block and contact details.", "success"); }
      else { recordTheirCounsel(fields); notify("Recorded. Certificates of service now go to the new contact, and it's logged in Correspondence and conferences.", "success"); }
      box.dataset.form = "{}";
    }
    if (act === "filed") { Counsel.markFiled(caseData, id, { date: counselToday() }); saveCaseState(); renderAll?.(); notify("Updated your filer details and signature block.", "success"); }
    if (act === "remove") { Counsel.remove(caseData, id); saveCaseState(); }
    renderCounsel(box);
  });
  const done = openDialog({ title: "Who represents whom", content: box, actions: [{ label: "Close", value: "close" }] });
  renderCounsel(box);
  await done;
};
