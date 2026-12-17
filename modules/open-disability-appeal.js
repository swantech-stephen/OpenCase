// Function Module: Disability appeal (#813). Decisions and appeal deadlines, medical sources, the hearing and drafts.
// Logic in disability-appeal.js.
window.daEsc = function daEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a records request (which = "records", target = source id), the evidence letter ("evidence") or the hearing
 *  outline ("outline"); returns { title } or { error } */
window.draftDisabilityDoc = function draftDisabilityDoc(which, target) {
  const D = DisabilityAppeal, t = D.read(caseData);
  let kind = "letter", title = "", html = "";
  if (which === "records") {
    const s = t.sources.find(x => x.id === target);
    if (!s) return { error: "Pick a doctor, clinic or hospital." };
    title = `Medical records request to ${s.name}`; html = D.recordsRequestHtml(caseData, target);
  } else if (which === "evidence") {
    if (!t.sources.length) return { error: "Add a medical source first." };
    title = "Evidence for the disability hearing"; html = D.evidenceLetterHtml(caseData);
  } else if (which === "outline") {
    kind = "brief"; title = "Disability hearing outline"; html = D.hearingOutlineHtml(caseData);
  } else return { error: "Document is records, evidence or outline." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderDisabilityAppeal = function renderDisabilityAppeal(wrap) {
  const D = DisabilityAppeal, e = daEsc, t = D.read(caseData), ap = D.appeals(caseData), ev = D.evidenceDue(caseData);
  const opts = (map, cur, f = x => x) => Object.entries(map).map(([k, l]) => `<option value="${k}"${cur === k ? " selected" : ""}>${e(f(l))}</option>`).join("");
  const fl = (k, label, type = "text") => `<label>${e(label)} <input type="${type}" class="field-input" data-da="${k}" value="${e(t[k])}"></label>`;
  const ta = (k, label, ph) => `<label class="da-wide">${e(label)} <textarea class="field-input" rows="2" data-da="${k}" placeholder="${e(ph)}">${e(t[k])}</textarea></label>`;
  wrap.innerHTML = `
    <p class="field-hint">Each denial has 60 days to appeal, counted from when you got the notice (presumed 5 days after its date). Appeal on time, then build the medical record.</p>
    ${ap.filter(a => !a.appealedOn && a.due).map(a => `<p class="da-total">Next: <strong>${e(a.label)}</strong> (${e(a.form)}) by <strong>${e(a.due)}</strong></p>`).join("")}${ev ? `<p class="da-total">Hearing ${e(t.hearingOn)} · send all evidence by <strong>${e(ev)}</strong></p>` : ""}
    <div class="da-grid">${fl("claimant", "Your name")}${fl("claimNumber", "Claim number")}
      <label>Program <select class="field-input" data-da="program">${opts(D.PROGRAMS, t.program)}</select></label>
      ${fl("onsetOn", "Unable to work since", "date")}${fl("lastInsuredOn", "Date last insured (SSDI)", "date")}${fl("hearingOn", "Hearing date", "date")}
      <label class="da-wide">Hearing office <input class="field-input" data-da="office" value="${e(t.office)}"></label></div>
    <h3 class="da-h">Decisions</h3>
    <ul class="da-list">${t.decisions.map(d => { const a = ap.find(x => x.id === d.id); return `<li class="da-item"><div><strong>${e(D.LEVELS[d.level].label)}</strong> <span class="da-meta">${e(D.DECISIONS[d.decision])}${d.noticeOn ? ` · notice ${e(d.noticeOn)}` : ""}${a && a.due ? ` · appeal by ${e(a.due)}` : ""}</span></div>
      <div class="da-row">${a ? `<label>Appealed on <input type="date" class="field-input" data-da-d="${e(d.id)}:appealedOn" value="${e(d.appealedOn)}"></label>` : ""}<label>Received on <input type="date" class="field-input" data-da-d="${e(d.id)}:receivedOn" value="${e(d.receivedOn)}"></label><button type="button" class="btn btn-small" data-da-del="decisions:${e(d.id)}">Remove</button></div></li>`; }).join("") || '<li class="field-hint">Add the denial notice.</li>'}</ul>
    <div class="da-add" data-da-add="decision"><select class="field-input" name="level">${opts(D.LEVELS, "initial", l => l.label)}</select><select class="field-input" name="decision">${opts(D.DECISIONS, "denied")}</select><input type="date" class="field-input" name="noticeOn" title="Date on the notice"><button type="button" class="btn" data-da-go="decision">Add decision</button></div>
    <h3 class="da-h">Doctors, clinics and hospitals</h3>
    <ul class="da-list">${t.sources.map(s => `<li class="da-item"><div><strong>${e(s.name)}</strong> <span class="da-meta">${e(D.SOURCE_KINDS[s.kind])}${s.treats ? ` · ${e(s.treats)}` : ""}${s.from ? ` · since ${e(s.from)}` : ""}</span></div>
      <div class="da-row">${[["requestedOn", "Asked"], ["receivedOn", "Received"], ["submittedOn", "Sent to SSA"]].map(([f, l]) => `<label>${e(l)} <input type="date" class="field-input" data-da-s="${e(s.id)}:${f}" value="${e(s[f])}"></label>`).join("")}
      <button type="button" class="btn btn-small" data-da-doc="records:${e(s.id)}">Draft request</button><button type="button" class="btn btn-small" data-da-del="sources:${e(s.id)}">Remove</button></div></li>`).join("") || '<li class="field-hint">None listed yet.</li>'}</ul>
    <div class="da-add" data-da-add="source"><input class="field-input" name="name" placeholder="Name"><select class="field-input" name="kind">${opts(D.SOURCE_KINDS, "doctor")}</select><input class="field-input" name="treats" placeholder="Treats you for"><input type="date" class="field-input" name="from" title="Since"><button type="button" class="btn" data-da-go="source">Add</button></div>
    <h3 class="da-h">For the hearing</h3>
    <div class="da-grid">${ta("conditions", "Conditions and limits", "Each condition and how it limits you")}${ta("workHistory", "Work in the last 5 years", "Jobs, what they required, why you stopped")}${ta("dailyLife", "A typical day", "Chores, help you need, bad days")}</div>
    <div class="da-actions"><button type="button" class="btn btn-primary" data-da-doc="outline">Draft: hearing outline</button><button type="button" class="btn" data-da-doc="evidence">Draft: evidence letter</button></div>
    <div class="da-warn">${D.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <p class="field-hint">Use SSA's forms to appeal (online at ssa.gov or at an office). Information, not legal advice.</p>`;
};

window.openDisabilityAppeal = async function openDisabilityAppeal() {
  const D = DisabilityAppeal, wrap = document.createElement("div");
  wrap.className = "disability-appeal";
  const draw = () => renderDisabilityAppeal(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.da) done(D.set(caseData, { [x.dataset.da]: x.value }));
    else if (x.dataset.daD) { const [id, f] = x.dataset.daD.split(":"); done(D.updateDecision(caseData, id, { [f]: x.value })); }
    else if (x.dataset.daS) { const [id, f] = x.dataset.daS.split(":"); done(D.updateSource(caseData, id, { [f]: x.value })); }
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.daDoc) { const [w, target] = b.dataset.daDoc.split(":"); const r = draftDisabilityDoc(w, target); return r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    if (b.dataset.daDel) { const [list, id] = b.dataset.daDel.split(":"); D.remove(caseData, list, id); return done(); }
    if (b.dataset.daGo) {
      const row = wrap.querySelector(`[data-da-add="${b.dataset.daGo}"]`), v = n => row.querySelector(`[name="${n}"]`).value;
      done(b.dataset.daGo === "decision" ? D.addDecision(caseData, { level: v("level"), decision: v("decision"), noticeOn: v("noticeOn") }) : D.addSource(caseData, { name: v("name"), kind: v("kind"), treats: v("treats"), from: v("from") }));
    }
  });
  await openDialog({ title: "Disability appeal", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
