// Function Module: openDepoNotices, draftDepoNotice (taking a deposition). The logic is in depo-notices.js.

/** The Notice of Deposition, as a draft; returns it */
window.draftDepoNotice = function draftDepoNotice(id) {
  const n = DepoNotices.find(caseData, id);
  if (!n) return null;
  const ctx = getDocumentContext();
  const role = (caseData.partyRole || "PLAINTIFF") === "DEFENDANT" ? "Defendant" : "Plaintiff";
  const title = n.kind === "organization" ? "NOTICE OF DEPOSITION OF ORGANIZATION" : "NOTICE OF DEPOSITION";
  const body = DepoNotices.noticeHtml(caseData, n, { fmt: d => DiscoveryResponse.formatDate(d), role, we: ctx.activeParty || "" });
  const sign = `<p style="margin-top: 24pt;">____________________________________<br>${[].concat(docSignerLines(ctx) || []).join("<br>")}</p>`;
  createDraft("depo-notice", `Notice of deposition: ${n.deponent}`,
    `<div data-template="depo-notice" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2;">${docCaption(ctx, title)}<h2 style="text-align: center; font-size: 12pt;">${title}</h2>${body}${sign}${docCertificateOfService(ctx, title)}</div>`);
  return caseData.drafts[0];
};

window.openDepoNotices = function openDepoNotices() {
  const content = document.createElement("div");
  content.className = "depo-notices";
  const done = openDialog({ title: "Take a deposition", content, actions: [{ label: "Close", value: null }] });
  const fmt = d => DiscoveryResponse.formatDate(d);
  let kind = "party", error = "";

  const render = () => {
    const today = DiscoveryResponse.todayIso();
    const rows = DepoNotices.list(caseData);
    const r = DepoNotices.rules(caseData);
    const people = People.kept(caseData).filter(p => p.role !== "Counsel");
    content.innerHTML = `
      <p class="dn-intro">A deposition is questioning under oath, outside court, recorded by a court reporter. You serve a written notice on every party${r.notice ? ` (${esc(r.notice)})` : ""}; someone outside the case also needs a subpoena. You arrange and pay for the reporter.</p>
      ${rows.length ? `<ul class="dn-list">${rows.map(n => `<li data-dn-id="${esc(n.id)}">
        <div><strong>${esc(n.deponent)}</strong> <span class="dn-meta">${esc(DepoNotices.KINDS[n.kind].label.toLowerCase())}${n.date ? ` · ${esc(fmt(n.date))}${n.time ? ` ${esc(n.time)}` : ""}` : ""}${n.remote ? " · remote" : n.place ? ` · ${esc(n.place)}` : ""}</span></div>
        <ul class="dn-check">${DepoNotices.checklist(caseData, n, { today }).map(c => `<li class="${c.ok ? "ok" : "todo"}"><span aria-hidden="true">${c.ok ? "✓" : "•"}</span> ${esc(c.text)}</li>`).join("")}</ul>
        <div class="dn-row-actions">
          <label>Reporter <input data-dn-reporter value="${esc(n.reporter)}" placeholder="Name or firm"></label>
          <label>Notice served <input type="date" data-dn-served value="${esc(n.servedOn)}"></label>
          <label>Status <select data-dn-status>${DepoNotices.STATUSES.map(s => `<option${s === n.status ? " selected" : ""}>${esc(s)}</option>`).join("")}</select></label>
          <button type="button" class="btn btn-small" data-dn-draft>Draft the notice</button>
          ${n.kind === "nonparty" && typeof openSubpoenas === "function" ? `<button type="button" class="btn btn-small" data-dn-subpoena>Subpoenas</button>` : ""}
          <button type="button" class="btn btn-small" data-dn-remove>Remove</button>
        </div></li>`).join("")}</ul>` : ""}
      <fieldset class="dn-form"><legend>New deposition</legend>
        <label>Who <input data-dn-deponent list="dnPeople" placeholder="Name of the person or organization"><datalist id="dnPeople">${people.map(p => `<option value="${esc(p.name)}">`).join("")}</datalist></label>
        <label>Who they are <select data-dn-kind>${Object.entries(DepoNotices.KINDS).map(([k, v]) => `<option value="${k}"${k === kind ? " selected" : ""}>${esc(v.label)}</option>`).join("")}</select></label>
        <p class="field-hint">${esc(DepoNotices.KINDS[kind].explain)}</p>
        ${kind === "organization" ? `<label>Topics, one per line <textarea data-dn-topics rows="3"></textarea></label>` : ""}
        <div class="dn-two"><label>Date <input type="date" data-dn-date></label><label>Time <input type="time" data-dn-time value="10:00"></label></div>
        <label><input type="checkbox" data-dn-remote> By video (remote)</label>
        <label>Place or video link <input data-dn-place></label>
        <label>Recorded by <select data-dn-method>${Object.entries(DepoNotices.METHODS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select></label>
        <label>Documents to bring, one per line (optional) <textarea data-dn-documents rows="2"></textarea></label>
        ${error ? `<p class="notice-error" role="alert">${esc(error)}</p>` : ""}
        <button type="button" class="btn btn-primary" data-dn-add>Add deposition</button>
      </fieldset>`;
  };
  render();

  const val = sel => { const el = content.querySelector(sel); return el ? (el.type === "checkbox" ? el.checked : el.value) : ""; };
  content.addEventListener("change", ev => {
    if (ev.target.matches("[data-dn-kind]")) { kind = ev.target.value; const who = val("[data-dn-deponent]"); render(); content.querySelector("[data-dn-deponent]").value = who; return; }
    const li = ev.target.closest("[data-dn-id]");
    if (!li) return;
    const id = li.dataset.dnId;
    if (ev.target.matches("[data-dn-reporter]")) DepoNotices.edit(caseData, id, { reporter: ev.target.value });
    else if (ev.target.matches("[data-dn-served]")) DepoNotices.edit(caseData, id, { servedOn: ev.target.value });
    else if (ev.target.matches("[data-dn-status]")) {
      const { notice } = DepoNotices.edit(caseData, id, { status: ev.target.value });
      if (notice.status === "Noticed" && DepoNotices.toCalendar(caseData, notice)) { renderAll?.(); notify?.("Added to the calendar."); }
    } else return;
    saveCaseState(); render();
  });
  content.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.matches("[data-dn-add]")) {
      const res = DepoNotices.add(caseData, { deponent: val("[data-dn-deponent]"), kind, topics: val("[data-dn-topics]"), date: val("[data-dn-date]"), time: val("[data-dn-time]"),
        remote: val("[data-dn-remote]"), place: val("[data-dn-place]"), method: val("[data-dn-method]"), documents: val("[data-dn-documents]") });
      error = res.error || "";
      if (!res.error) { saveCaseState(); notify?.("Deposition added. Work down its checklist, then draft the notice."); }
      render(); return;
    }
    const li = btn.closest("[data-dn-id]");
    if (!li) return;
    const id = li.dataset.dnId;
    if (btn.matches("[data-dn-draft]")) { draftDepoNotice(id); saveCaseState(); renderAll?.(); notify?.("Notice of deposition added to your drafts."); }
    else if (btn.matches("[data-dn-subpoena]")) openSubpoenas();
    else if (btn.matches("[data-dn-remove]")) { DepoNotices.remove(caseData, id); saveCaseState(); render(); }
  });
  return done;
};
