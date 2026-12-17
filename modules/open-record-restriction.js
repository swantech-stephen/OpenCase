// Function Module: Clear a record (#807). Each arrest or case, the state checklist and waiting periods, requests and
// letters. Logic in record-restriction.js.
window.rrEsc = function rrEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the request to a prosecutor or agency ("request"), the petition outline ("petition") or a background check
 *  dispute ("background"); returns { title } or { error } */
window.draftRecordDoc = function draftRecordDoc(which = "request", { to = "" } = {}) {
  const R = RecordRestriction, t = R.read(caseData);
  if (!t.records.length) return { error: "Add an arrest or case first." };
  const [kind, title, html] = which === "request" ? ["letter", `Record clearing request${to ? ` to ${to}` : ""}`, R.requestHtml(caseData, { to })]
    : which === "petition" ? ["motion", "Outline: petition to clear a record", R.petitionOutlineHtml(caseData)]
    : which === "background" ? ["letter", `Background check dispute${to ? ` to ${to}` : ""}`, R.backgroundDisputeHtml(caseData, { company: to })] : [];
  if (!title) return { error: "Document is request, petition or background." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderRecordRestriction = function renderRecordRestriction(wrap) {
  const R = RecordRestriction, e = rrEsc, t = R.read(caseData), rv = R.review(caseData);
  const opts = (map, cur) => Object.entries(map).map(([k, l]) => `<option value="${k}"${cur === k ? " selected" : ""}>${e(l)}</option>`).join("");
  wrap.innerHTML = `
    <p class="field-hint">List every arrest or case, even ones that were dropped. The court, prosecutor or agency decides what can be cleared; the notes below are starting points to check.</p>
    <div class="rr-grid">
      <label>State <select class="field-input" data-rr="state"><option value="">Choose…</option>${Object.entries(R.STATES).map(([k, s]) => `<option value="${k}"${t.state === k ? " selected" : ""}>${e(s.name)}</option>`).join("")}</select></label>
      <label>Full name <input class="field-input" data-rr="name" value="${e(t.name)}"></label>
      <label>Other names used <input class="field-input" data-rr="otherNames" value="${e(t.otherNames)}"></label>
      <label>Date of birth <input type="date" class="field-input" data-rr="dob" value="${e(t.dob)}"></label></div>
    <h3 class="rr-h">Arrests and cases</h3>
    <ul class="rr-list">${t.records.map(r => { const x = rv.find(v => v.id === r.id); return `<li class="rr-item">
      <div><strong>${e(r.charge)}</strong> <span class="rr-meta">${e(R.LEVELS[r.level])}${r.caseNumber ? ` · ${e(r.caseNumber)}` : ""}${r.agency ? ` · ${e(r.agency)}` : ""}${r.arrestOn ? ` · arrested ${e(r.arrestOn)}` : ""}</span></div>
      <div class="rr-row"><label>Outcome <select class="field-input" data-rr-rec="${e(r.id)}:outcome">${opts(R.OUTCOMES, r.outcome)}</select></label>
        <label>Decided <input type="date" class="field-input" data-rr-rec="${e(r.id)}:dispositionOn" value="${e(r.dispositionOn)}"></label>
        ${r.outcome === "convicted" ? `<label>Sentence finished <input type="date" class="field-input" data-rr-rec="${e(r.id)}:sentenceDoneOn" value="${e(r.sentenceDoneOn)}"></label>` : ""}
        <button type="button" class="btn btn-small" data-rr-del="records:${e(r.id)}">Remove</button></div>
      <p class="rr-note">${e(x.note)}${x.earliest ? ` <strong>${x.ready ? `Waiting period appears met (${e(x.earliest)}).` : `Earliest date to check: ${e(x.earliest)}.`}</strong>` : ""}</p></li>`; }).join("") || '<li class="field-hint">Nothing listed yet.</li>'}</ul>
    <div class="rr-add" data-rr-add="record"><input class="field-input" name="charge" placeholder="Charge"><input class="field-input" name="caseNumber" placeholder="Case number"><input class="field-input" name="agency" placeholder="Arresting agency">
      <input type="date" class="field-input" name="arrestOn" title="Arrest date"><select class="field-input" name="level">${opts(R.LEVELS, "misdemeanor")}</select><select class="field-input" name="outcome">${opts(R.OUTCOMES, "dismissed")}</select>
      <button type="button" class="btn" data-rr-go="record">Add</button></div>
    <h3 class="rr-h">Requests and petitions</h3>
    <ul class="rr-list">${t.requests.map(q => `<li class="rr-item rr-row"><strong>${e(R.KINDS[q.kind])}</strong> <span class="rr-meta">${q.to ? e(q.to) : ""}${q.recordId ? ` · ${e((t.records.find(r => r.id === q.recordId) || {}).charge || q.recordId)}` : ""}${q.sentOn ? ` · sent ${e(q.sentOn)}` : ""}</span>
      <select class="field-input" data-rr-req="${e(q.id)}">${opts(R.STATUS, q.status)}</select><button type="button" class="btn btn-small" data-rr-del="requests:${e(q.id)}">Remove</button></li>`).join("") || '<li class="field-hint">None yet.</li>'}</ul>
    <div class="rr-add" data-rr-add="request"><select class="field-input" name="kind">${opts(R.KINDS, "agency")}</select><select class="field-input" name="recordId"><option value="">All records</option>${t.records.map(r => `<option value="${e(r.id)}">${e(r.charge)}</option>`).join("")}</select>
      <input class="field-input" name="to" placeholder="Sent to"><input type="date" class="field-input" name="sentOn" title="Sent on"><button type="button" class="btn" data-rr-go="request">Add</button></div>
    <div class="rr-actions">
      <label>To <input class="field-input" data-rr-to placeholder="Office, court or company"></label>
      <button type="button" class="btn btn-primary" data-rr-doc="request">Draft: request to prosecutor or agency</button>
      <button type="button" class="btn" data-rr-doc="petition">Draft: petition outline</button>
      <button type="button" class="btn" data-rr-doc="background">Draft: background check dispute</button>
    </div>
    <div class="rr-warn">${R.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <p class="field-hint">Laws change often and have many exceptions; check the current law and the court's forms. Information, not legal advice.</p>`;
};

window.openRecordRestriction = async function openRecordRestriction() {
  const R = RecordRestriction, wrap = document.createElement("div");
  wrap.className = "record-restriction";
  const draw = () => renderRecordRestriction(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.rr) done(R.set(caseData, { [x.dataset.rr]: x.value }));
    else if (x.dataset.rrRec) { const [id, k] = x.dataset.rrRec.split(":"); done(R.updateRecord(caseData, id, { [k]: x.value })); }
    else if (x.dataset.rrReq) done(R.updateRequest(caseData, x.dataset.rrReq, { status: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.rrDoc) { const r = draftRecordDoc(b.dataset.rrDoc, { to: wrap.querySelector("[data-rr-to]").value.trim() }); return r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    if (b.dataset.rrDel) { const [list, id] = b.dataset.rrDel.split(":"); R.remove(caseData, list, id); return done(); }
    if (b.dataset.rrGo) {
      const row = wrap.querySelector(`[data-rr-add="${b.dataset.rrGo}"]`), v = n => (row.querySelector(`[name="${n}"]`) || {}).value || "";
      done(b.dataset.rrGo === "record" ? R.addRecord(caseData, { charge: v("charge"), caseNumber: v("caseNumber"), agency: v("agency"), arrestOn: v("arrestOn"), level: v("level"), outcome: v("outcome") })
        : R.addRequest(caseData, { kind: v("kind"), recordId: v("recordId"), to: v("to"), sentOn: v("sentOn") }));
    }
  });
  await openDialog({ title: "Clear a record", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
