// Function Module: Before you sue (#668). Case → Before you sue: notices and affidavits: which may apply, the dates,
// the notice letter, and proof it was sent.
window.psEsc = function psEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.psOpenId = "";

/** Drafts the notice letter; returns { title } or { error } */
window.draftPresuitNotice = function draftPresuitNotice(id) {
  const n = PresuitNotices.find(caseData, id);
  if (!n) return { error: `No notice ${id}.` };
  if (n.rule === "expert-affidavit") return { error: "The expert writes and signs the affidavit; there's no letter to draft." };
  const ctx = getDocumentContext();
  const html = PresuitNotices.noticeHtml(caseData, id, { claimant: ctx.plaintiff || ctx.activeParty || "", address: (caseData.caseInfo && caseData.caseInfo.filerAddress) || "" });
  const title = `${PresuitNotices.RULES[n.rule].label}${n.recipient ? ` (${n.recipient})` : ""}`;
  createDraft("presuit-notice", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderPresuitNotices = function renderPresuitNotices(wrap) {
  const fmt = d => (d ? DiscoveryResponse.formatDate(d) || d : "");
  const sugg = PresuitNotices.suggestions(caseData).filter(s => !PresuitNotices.list(caseData).some(n => n.rule === s.rule));
  const field = (n, k, label, type = "text", extra = "") => `<label>${label} <input class="field-input" type="${type}" data-ps="${k}" value="${psEsc(n[k] || "")}"${extra}></label>`;
  wrap.innerHTML = `
    <p class="field-hint">Some claims are lost unless a written notice went out before suit, within a set time, or an expert's affidavit is filed with the complaint. Claims against a city, county, the State or the federal government usually need one.</p>
    ${sugg.length ? `<section class="ps-sugg"><h4>May apply to this case</h4>${sugg.map(s => `<p><strong>${psEsc(PresuitNotices.RULES[s.rule].label)}</strong> <span class="muted">${psEsc(s.why)}</span> <button type="button" class="btn btn-sm" data-ps-add="${s.rule}">Add</button></p>`).join("")}</section>` : ""}
    <ul class="ps-list">${PresuitNotices.list(caseData).map(n => {
      const r = PresuitNotices.RULES[n.rule], d = PresuitNotices.dates(n), aff = n.rule === "expert-affidavit";
      return `<li class="ps-item" data-id="${psEsc(n.id)}"><details${psOpenId === n.id ? " open" : ""}><summary><strong>${psEsc(r.label)}</strong> <span class="muted">${psEsc(r.cite)}</span>${n.done ? " · done" : d.noticeBy && !n.sentOn ? ` · notice by ${psEsc(fmt(d.noticeBy))}` : ""}</summary>
        <p class="field-hint">${psEsc(r.howToSend)}${r.waitNote ? ` ${psEsc(r.waitNote)}` : ""}</p>
        ${aff ? "" : `<div class="ps-fields">
          ${field(n, "incidentOn", "Date of the incident", "date")}${field(n, "recipient", "Sent to")}
          ${field(n, "place", "Place")}${field(n, "amount", "Amount claimed ($)", "number", ' min="0" step="0.01"')}
          ${field(n, "sentOn", "Sent on", "date")}${field(n, "method", "How sent")}
          ${field(n, "receivedOn", "Received on", "date")}${field(n, "deniedOn", "Denied on", "date")}
        </div>
        <label>What happened and the injury or loss (${psEsc(r.content)}) <textarea class="field-input" rows="3" data-ps="injury">${psEsc(n.injury)}</textarea></label>
        <p class="ps-dates">${[d.noticeBy && `Notice by ${fmt(d.noticeBy)}`, d.suitFrom && `suit from ${fmt(d.suitFrom)}`, d.suitBy && `suit by ${fmt(d.suitBy)}`].filter(Boolean).map(psEsc).join(" · ")}</p>`}
        <label class="ps-check"><input type="checkbox" data-ps="done"${n.done ? " checked" : ""}> ${aff ? "Affidavit obtained" : "Done"}</label>
        ${PresuitNotices.missing(n).map(m => `<p class="field-hint ps-missing">${psEsc(m)}</p>`).join("")}
        ${aff ? "" : `<div class="ps-actions"><button type="button" class="btn btn-sm btn-primary" data-ps-draft>Draft the notice</button></div>`}
      </details></li>`;
    }).join("") || `<li class="muted">None added.</li>`}</ul>
    <div class="ps-add"><select class="field-input" data-ps-rule aria-label="Which notice">${Object.entries(PresuitNotices.RULES).map(([k, r]) => `<option value="${k}">${psEsc(r.label)}</option>`).join("")}</select><button type="button" class="btn" data-ps-add-picked>Add</button></div>
    <p class="field-hint">${psEsc(PresuitNotices.NOTE)} Rules here: Georgia, the federal government, and claims against a government in ${psEsc(Object.keys(PresuitNotices.BY_STATE).join(", "))}. The case's jurisdiction picks which apply.</p>`;
};

window.openPresuitNotices = async function openPresuitNotices() {
  const wrap = document.createElement("div");
  wrap.className = "presuit-notices";
  const draw = () => renderPresuitNotices(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const k = ev.target.dataset.ps, id = ev.target.closest(".ps-item")?.dataset.id;
    if (!k || !id) return;
    psOpenId = id;
    PresuitNotices.edit(caseData, id, { [k]: ev.target.type === "checkbox" ? ev.target.checked : ev.target.value });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    const rule = btn.dataset.psAdd || (btn.hasAttribute("data-ps-add-picked") ? wrap.querySelector("[data-ps-rule]").value : "");
    if (rule) {
      const out = PresuitNotices.add(caseData, { rule });
      if (out.error) { notify(out.error, "error"); return; }
      psOpenId = out.notice.id;
    } else if (btn.hasAttribute("data-ps-draft")) {
      const out = draftPresuitNotice(btn.closest(".ps-item").dataset.id);
      notify(out.error || `Drafted ${out.title}.`, out.error ? "error" : "success");
    } else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Before you sue: notices and affidavits", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
