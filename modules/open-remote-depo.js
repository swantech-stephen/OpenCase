// Function Module: Remote depositions (#716). Discovery → Depose by video or phone: pick a deposition (or name the
// witness), set the terms, track the other side's answer, draft the stipulation or the motion, and tick off the day's
// checklist.
window.rdEsc = function rdEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.rdOpts = function rdOpts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff" };
};
window.remoteDepoSelected = window.remoteDepoSelected || "";

window.draftRemoteDepo = function draftRemoteDepo(id, kind = "stipulation") {
  const d = RemoteDepo.find(caseData, id);
  if (!d) return null;
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), o = rdOpts();
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const motion = kind === "motion";
  const heading = motion ? "MOTION FOR LEAVE TO TAKE DEPOSITION BY REMOTE MEANS" : "STIPULATION FOR REMOTE DEPOSITION";
  const title = `${motion ? "Motion for remote deposition" : "Stipulation for remote deposition"}: ${d.deponent}`;
  const body = motion ? RemoteDepo.motionHtml(caseData, d, o) : RemoteDepo.stipulationHtml(caseData, d, o);
  createDraft(motion ? "motion" : "letter", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${body}${chrome.signatureBlock(ctx)}${motion ? chrome.certificateOfService(ctx, heading) : ""}`));
  saveCaseState();
  return { title };
};

window.renderRemoteDepo = function renderRemoteDepo(wrap) {
  const R = RemoteDepo, all = R.list(caseData), e = rdEsc, o = rdOpts();
  if (!all.some(d => d.id === remoteDepoSelected)) remoteDepoSelected = all.length ? all[all.length - 1].id : "";
  const d = R.find(caseData, remoteDepoSelected);
  const linked = new Set(all.map(x => x.noticeId).filter(Boolean));
  const free = (Array.isArray(caseData.depoNotices) ? caseData.depoNotices : []).filter(n => !linked.has(n.id) && n.status !== "Cancelled");
  const sel = (k, label, opts) => `<label>${label} <select class="field-input" data-rd="${k}">${Object.entries(opts).map(([key, t]) => `<option value="${key}"${d[k] === key ? " selected" : ""}>${e(t)}</option>`).join("")}</select></label>`;
  const inp = (k, label, type = "text", ph = "") => `<label>${label} <input type="${type}" class="field-input" data-rd="${k}" value="${e(d[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  wrap.innerHTML = `
    <p class="field-hint">A deposition can be taken by video or phone if both sides agree in writing or the court orders it (${e(R.rule(o.law))}). It saves travel and the cost of a room.</p>
    <div class="rd-pick">
      ${all.length ? `<label>Deposition <select class="field-input" data-rd-select>${all.map(x => `<option value="${e(x.id)}"${x.id === remoteDepoSelected ? " selected" : ""}>${e(x.deponent)}${x.date ? ` (${e(x.date)})` : ""}</option>`).join("")}</select></label>` : ""}
      ${free.length ? `<label>From Take a deposition <select class="field-input" data-rd-from><option value="">Choose…</option>${free.map(n => `<option value="${e(n.id)}">${e(n.deponent)}${n.date ? ` (${e(n.date)})` : ""}</option>`).join("")}</select></label>` : ""}
      <label>Or name the witness <span class="rd-add"><input class="field-input" data-rd-new placeholder="Who is being deposed"><button type="button" class="btn btn-small" data-rd-add>Add</button></span></label>
    </div>
    ${d ? `
    <div class="rd-fields">
      ${inp("date", "Date", "date")}${inp("time", "Start time", "time")}
      ${inp("timeZone", "Time zone", "text", "e.g. Eastern")}${sel("platform", "Platform", R.PLATFORMS)}
      ${sel("exhibits", "Exhibits", R.EXHIBITS)}${sel("officer", "Court reporter (officer)", R.OFFICER)}
      ${sel("recording", "Recording", R.RECORDING)}${inp("interpreter", "Interpreter (language)", "text", "Leave blank if none")}
      <label class="rd-wide">Others who may attend <input class="field-input" data-rd="attendees" value="${e(d.attendees)}" placeholder="e.g. one representative of each party, a videographer"></label>
    </div>
    <h4>The other side's answer</h4>
    <div class="rd-fields">
      ${sel("agreement", "Agreement", R.AGREEMENT)}${inp("askedOn", "Asked on", "date")}
      ${d.agreement === "refused" ? `${inp("motionFiledOn", "Motion filed on", "date")}${sel("outcome", "Ruling", R.OUTCOMES)}` : ""}
    </div>
    ${R.warnings(caseData, d, o).map(t => `<p class="field-hint rd-warn">${e(t)}</p>`).join("")}
    <div class="rd-actions">
      <button type="button" class="btn btn-primary" data-rd-draft="stipulation">Draft the stipulation</button>
      <button type="button" class="btn" data-rd-draft="motion">Draft the motion</button>
      <button type="button" class="btn btn-small" data-rd-remove>Remove</button>
    </div>
    <h4>The day of the deposition</h4>
    <ul class="rd-day">${R.DAY.map(x => `<li><label><input type="checkbox" data-rd-done="${x.key}"${d.done.includes(x.key) ? " checked" : ""}> <span>${e(x.text)}</span></label></li>`).join("")}</ul>` : `<p class="field-hint">Add a deposition to start.</p>`}`;
};

window.openRemoteDepo = async function openRemoteDepo() {
  const wrap = document.createElement("div");
  wrap.className = "remote-depo";
  const draw = () => renderRemoteDepo(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.hasAttribute("data-rd-select")) remoteDepoSelected = t.value;
    else if (t.hasAttribute("data-rd-from")) { if (!t.value) return; const r = RemoteDepo.add(caseData, { noticeId: t.value }); if (r.depo) remoteDepoSelected = r.depo.id; }
    else if (t.dataset.rdDone) RemoteDepo.toggleDone(caseData, remoteDepoSelected, t.dataset.rdDone, t.checked);
    else if (t.dataset.rd) RemoteDepo.edit(caseData, remoteDepoSelected, { [t.dataset.rd]: t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-rd-add")) {
      const r = RemoteDepo.add(caseData, { deponent: wrap.querySelector("[data-rd-new]").value });
      if (r.error) return notify(r.error, "error");
      remoteDepoSelected = r.depo.id;
    } else if (btn.hasAttribute("data-rd-remove")) RemoteDepo.remove(caseData, remoteDepoSelected);
    else if (btn.dataset.rdDraft) { const r = draftRemoteDepo(remoteDepoSelected, btn.dataset.rdDraft); if (r) notify(`Drafted: ${r.title}`, "success"); return; }
    else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Depose by video or phone", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
