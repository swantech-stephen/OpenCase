// Function Module: Traffic ticket (#854). The citation, the court date, the choices, how the speed was measured,
// evidence of the scene, a missed date, the license, and drafts. Logic in traffic-ticket.js.
window.trfEsc = function trfEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the not-guilty plea ("plea"), the records request ("records"), the motion to reset ("reset") or the trial outline ("outline") */
window.draftTrafficDoc = function draftTrafficDoc(which = "plea") {
  const T = TrafficTicket;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "plea" ? ["motion", "Plea of not guilty and request for trial", T.notGuiltyPleaHtml(caseData, { name })]
    : which === "records" ? ["motion", "Request for discovery: traffic ticket", T.recordsRequestHtml(caseData, { name })]
    : which === "reset" ? ["motion", "Motion to reset court date", T.resetMotionHtml(caseData, { name })]
    : which === "outline" ? ["brief", "Traffic trial outline", T.trialOutlineHtml(caseData)] : [];
  if (!title) return { error: "Document is plea, records, reset or outline." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderTrafficTicket = function renderTrafficTicket(wrap) {
  const T = TrafficTicket, e = trfEsc, t = T.read(caseData);
  const val = k => (k === "fine" ? (t.fine ? (t.fine / 100).toFixed(2) : "") : ["points", "speed", "limit"].includes(k) ? (t[k] || "") : t[k]);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-trf="${k}" value="${e(val(k))}"></label>`;
  const sel = (k, label, map) => `<label>${label} <select class="field-input" data-trf="${k}"><option value="">—</option>${Object.entries(map).map(([v, l]) => `<option value="${v}"${t[k] === v ? " selected" : ""}>${e(typeof l === "string" ? l : l.label)}</option>`).join("")}</select></label>`;
  const due = t.pleaFiledOn ? "" : (t.answerBy || t.courtDate);
  wrap.innerHTML = `
    ${due ? `<p class="trf-due">Respond to the ticket by ${e(due)}</p>` : ""}
    <div class="trf-grid">
      ${inp("number", "Citation number")}${inp("issuedOn", "Ticket date", "date")}${inp("offense", "Offense (as written)")}${inp("statute", "Statute or code section")}
      ${inp("court", "Court")}${inp("county", "County or city")}${inp("fine", "Fine ($)", "num")}${inp("points", "Points", "num")}
      ${inp("officer", "Officer")}${inp("agency", "Police agency")}
      ${inp("answerBy", "Answer by", "date")}${inp("courtDate", "Court date", "date")}</div>
    <label class="trf-check"><input type="checkbox" data-trf="cdl"${t.cdl ? " checked" : ""}> I have a commercial driver's license (CDL)</label>
    <h4>Your choices</h4>
    <ul class="trf-options">${T.options(caseData).map(o => `<li class="${o.picked ? "trf-picked" : ""}"><label><input type="radio" name="trf-choice" data-trf="choice" value="${o.id}"${o.picked ? " checked" : ""}> <strong>${e(o.label)}</strong></label><span>${e(o.detail)}</span></li>`).join("")}</ul>
    <h4>How the officer measured it</h4>
    <div class="trf-grid">${sel("method", "Method", T.METHODS)}${inp("speed", "Speed on the ticket (mph)", "num")}${inp("limit", "Speed limit (mph)", "num")}</div>
    <h4>Evidence</h4>
    <ul class="trf-list">${t.evidence.map(x => `<li><span><strong>${e(T.EVIDENCE[x.kind])}:</strong> ${e(x.note)}</span><button type="button" class="btn btn-sm" data-trf-remove="${e(x.id)}" aria-label="Remove ${e(x.note)}">Remove</button></li>`).join("") || '<li class="field-hint">None yet. Photos of the signs and the road, a diagram, dashcam video, witnesses.</li>'}</ul>
    <div class="trf-add">
      <select class="field-input" data-new="kind" aria-label="Kind of evidence">${Object.entries(T.EVIDENCE).map(([k, l]) => `<option value="${k}">${e(l)}</option>`).join("")}</select>
      <input class="field-input trf-span" data-new="note" placeholder="What it shows" aria-label="What it shows">
      <button type="button" class="btn" data-trf-add>Add</button></div>
    <h4>Dates and the license</h4>
    <div class="trf-grid">
      ${inp("pleaFiledOn", "Plea filed", "date")}${inp("recordsAskedOn", "Records asked for", "date")}${inp("trialOn", "Trial date", "date")}${inp("missedOn", "Missed a court date on", "date")}
      ${t.missedOn ? inp("missedReason", "Why you missed it") : ""}
      ${sel("licenseStatus", "License", T.LICENSE)}${t.licenseStatus && t.licenseStatus !== "valid" ? sel("licenseReason", "Why", T.REASONS) : ""}</div>
    <div class="trf-actions">
      <button type="button" class="btn btn-primary" data-trf-doc="plea">Draft: not guilty plea</button>
      <button type="button" class="btn" data-trf-doc="records">Draft: ask for the officer's records</button>
      <button type="button" class="btn" data-trf-doc="outline">Draft: trial outline</button>
      ${t.missedOn || (due && due < new Date().toISOString().slice(0, 10)) ? '<button type="button" class="btn" data-trf-doc="reset">Draft: motion to reset court date</button>' : ""}
      <button type="button" class="btn-link" data-trf-open="courtdebt">Can't pay, or license suspended? Court fines and fees</button>
    </div>
    <div class="trf-warn">${T.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openTrafficTicket = async function openTrafficTicket() {
  const T = TrafficTicket, wrap = document.createElement("div");
  wrap.className = "traffic-ticket";
  const draw = () => renderTrafficTicket(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.trf) done(T.set(caseData, { [x.dataset.trf]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.trfAdd !== undefined) { const f = {}; wrap.querySelectorAll(".trf-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(T.addEvidence(caseData, f)); }
    else if (b.dataset.trfRemove) { T.removeEvidence(caseData, b.dataset.trfRemove); done({}); }
    else if (b.dataset.trfDoc) { const r = draftTrafficDoc(b.dataset.trfDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.trfOpen === "courtdebt") { wrap.closest("dialog")?.close(); openCourtDebt?.(); }
  });
  await openDialog({ title: "Traffic ticket", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
