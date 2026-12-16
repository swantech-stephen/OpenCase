// Function Module: openHearingRequests, draftHearingRequest, draftHearingNotice, setHearingDate
// Ask for a hearing on a motion, then give notice once the court sets it. The logic is in hearing-requests.js.

const hearingReqStyle = "font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2;";
const hrRole = () => ((caseData.partyRole || "PLAINTIFF") === "DEFENDANT" ? "Defendant" : "Plaintiff");
const hrSign = ctx => `<p style="margin-top: 24pt;">Respectfully submitted,<br><br>____________________________________<br>${[].concat(docSignerLines(ctx) || []).join("<br>")}</p>`;

/** Drafts the Request for Oral Hearing; returns the draft */
window.draftHearingRequest = function draftHearingRequest(id) {
  const r = HearingRequests.find(caseData, id);
  if (!r) return null;
  const ctx = getDocumentContext();
  const title = "Request for Oral Hearing";
  const html = `<div data-template="hearing-request" style="${hearingReqStyle}">${docCaption(ctx, title.toUpperCase())}<h2 style="text-align: center; font-size: 12pt;">${esc(title.toUpperCase())}</h2>${HearingRequests.requestHtml(caseData, r, { fmt: d => DiscoveryResponse.formatDate(d), we: ctx.activeParty || "", role: hrRole() })}${hrSign(ctx)}${docCertificateOfService(ctx, title)}</div>`;
  createDraft("hearing-request", `${title}: ${r.motion}`, html);
  return caseData.drafts[0];
};

/** Drafts the Notice of Hearing once the date is set; returns the draft or null */
window.draftHearingNotice = function draftHearingNotice(id) {
  const r = HearingRequests.find(caseData, id);
  if (!r || !r.setDate) return null;
  const ctx = getDocumentContext();
  const title = "Notice of Hearing";
  const html = `<div data-template="hearing-notice" style="${hearingReqStyle}">${docCaption(ctx, title.toUpperCase())}<h2 style="text-align: center; font-size: 12pt;">${esc(title.toUpperCase())}</h2>${HearingRequests.noticeHtml(caseData, r, { fmt: d => DiscoveryResponse.formatDate(d) })}${hrSign(ctx)}${docCertificateOfService(ctx, title)}</div>`;
  createDraft("hearing-notice", `${title}: ${r.motion}`, html);
  return caseData.drafts[0];
};

/** Records the date the court set and puts it on the court calendar */
window.setHearingDate = function setHearingDate(id, fields) {
  const out = HearingRequests.setHearing(caseData, id, fields);
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

window.openHearingRequests = function openHearingRequests() {
  const content = document.createElement("div");
  content.className = "hearing-requests";
  const fmt = d => DiscoveryResponse.formatDate(d);
  let error = "";
  const render = () => {
    const today = DiscoveryResponse.todayIso();
    const rule = HearingRequests.rule(caseData);
    const rows = HearingRequests.list(caseData);
    const motions = HearingRequests.motions(caseData);
    content.innerHTML = `
      <p class="hr-intro">Want to argue a motion in person? Ask the court for a hearing, and once it sets a date, give every party notice and get ready. ${esc(rule.note)} Whether to hold a hearing is up to the court.</p>
      ${rows.length ? `<ul class="hr-list">${rows.map(r => {
        const checks = HearingRequests.checklist(caseData, r, { now: today });
        return `<li data-hr-id="${esc(r.id)}">
          <div><strong>${esc(r.motion)}</strong> <span class="hr-status">${esc(r.status)}${r.setDate ? ` · ${esc(fmt(r.setDate))}${r.setTime ? ` ${esc(r.setTime)}` : ""}` : ""}</span></div>
          <ul class="hr-checks">${checks.map(c => `<li class="${c.ok ? "hr-ok" : c.late ? "hr-late" : "hr-todo"}">${c.ok ? "✓" : c.late ? "!" : "○"} ${esc(c.text)}</li>`).join("")}</ul>
          <div class="hr-row-actions">
            <label>Motion filed <input type="date" data-hr-field="filedOn" value="${esc(r.filedOn)}"></label>
            <label>Request filed <input type="date" data-hr-field="requestedOn" value="${esc(r.requestedOn)}"></label>
            ${r.setDate ? `<label>Notice served <input type="date" data-hr-field="noticeServedOn" value="${esc(r.noticeServedOn)}"></label>` : ""}
            <label>Status <select data-hr-status aria-label="Status">${HearingRequests.STATUSES.map(s => `<option${s === r.status ? " selected" : ""}>${esc(s)}</option>`).join("")}</select></label>
          </div>
          <div class="hr-row-actions">
            <button type="button" class="btn btn-small" data-hr-request>Draft the request</button>
            ${r.setDate ? `<button type="button" class="btn btn-small" data-hr-notice>Draft the notice of hearing</button><button type="button" class="btn btn-small" data-hr-prep>Hearing prep</button>` : ""}
            <button type="button" class="btn btn-small" data-hr-remove>Remove</button>
          </div>
          <fieldset class="hr-set"><legend>${r.setDate ? "Hearing moved?" : "The court set a date"}</legend>
            <label>Date <input type="date" data-hr-date value="${esc(r.setDate)}"></label>
            <label>Time <input type="time" data-hr-time value="${esc(r.setTime)}"></label>
            <label>Where <input data-hr-where value="${esc(r.location)}" placeholder="Courtroom, or video link"></label>
            <button type="button" class="btn btn-small btn-primary" data-hr-set>Save and add to calendar</button>
          </fieldset>
        </li>`;
      }).join("")}</ul>` : ""}
      <fieldset class="hr-form"><legend>New request</legend>
        <label>Motion <input class="field-input" data-hr-motion list="hr-motions" placeholder="Motion to Compel Discovery"></label>
        <datalist id="hr-motions">${motions.map(m => `<option value="${esc(m)}"></option>`).join("")}</datalist>
        <label>Motion filed on (if filed) <input class="field-input" type="date" data-hr-filed></label>
        <label>Why a hearing would help (optional) <textarea class="field-input" rows="2" data-hr-reason placeholder="the facts are disputed and the judge may have questions about the records"></textarea></label>
        ${error ? `<p class="hr-error" role="alert">${esc(error)}</p>` : ""}
        <button type="button" class="btn btn-primary" data-hr-add>Add</button>
      </fieldset>`;
  };
  content.addEventListener("change", ev => {
    const li = ev.target.closest("[data-hr-id]");
    if (!li) return;
    const id = li.dataset.hrId;
    if (ev.target.matches("[data-hr-field]")) HearingRequests.update(caseData, id, { [ev.target.dataset.hrField]: ev.target.value });
    else if (ev.target.matches("[data-hr-status]")) HearingRequests.update(caseData, id, { status: ev.target.value });
    else return;
    saveCaseState(); render();
  });
  content.addEventListener("click", ev => {
    const li = ev.target.closest("[data-hr-id]");
    const id = li && li.dataset.hrId;
    if (ev.target.closest("[data-hr-add]")) {
      const q = s => content.querySelector(s).value;
      const out = HearingRequests.add(caseData, { motion: q("[data-hr-motion]"), filedOn: q("[data-hr-filed]"), reason: q("[data-hr-reason]") });
      error = out.error || "";
      if (!out.error) saveCaseState();
      return render();
    }
    if (!id) return;
    if (ev.target.closest("[data-hr-request]")) { draftHearingRequest(id); return notify("Drafted the request for a hearing.", "info"); }
    if (ev.target.closest("[data-hr-notice]")) { draftHearingNotice(id); return notify("Drafted the notice of hearing.", "info"); }
    if (ev.target.closest("[data-hr-prep]")) return openHearingPrep?.();
    if (ev.target.closest("[data-hr-remove]")) { HearingRequests.remove(caseData, id); saveCaseState(); return render(); }
    if (ev.target.closest("[data-hr-set]")) {
      const out = setHearingDate(id, { date: li.querySelector("[data-hr-date]").value, time: li.querySelector("[data-hr-time]").value, location: li.querySelector("[data-hr-where]").value });
      if (out.error) return notify(out.error, "error");
      notify("Hearing added to the court calendar.", "info");
      return render();
    }
  });
  render();
  return openDialog({ title: "Ask for a hearing", content, actions: [{ label: "Close", value: null }] });
};
