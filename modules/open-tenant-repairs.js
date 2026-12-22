// Function Module: Tenant repairs (#805). Each problem with photos, the written requests, an inspection, the
// state's remedies to check and letters. Logic in tenant-repairs.js.

/** Drafts the repair request (which = "request") or the inspection request ("inspection"); returns { title } or { error } */
window.draftTenantLetter = function draftTenantLetter(which = "request") {
  const T = TenantRepairs, t = T.read(caseData);
  if (!t.problems.some(p => !p.fixedOn)) return { error: "Add a problem that isn't fixed first." };
  const me = getDocumentContext().activeParty || "";
  const [title, html] = which === "request" ? [`Repair request to ${t.landlord || "landlord"}`, T.requestHtml(caseData, { me })] : which === "inspection" ? ["Housing code inspection request", T.inspectionHtml(caseData, { me })] : [];
  if (!title) return { error: "Letter is request or inspection." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderTenantRepairs = function renderTenantRepairs(wrap) {
  const T = TenantRepairs, e = esc, t = T.read(caseData), st = T.status(caseData), tl = T.timeline(caseData);
  const exhibits = (caseData.exhibits || []).map((x, i) => ({ id: String(x.id || i), label: `${x.label || x.number || `Exhibit ${i + 1}`}${x.title ? `: ${x.title}` : ""}` }));
  const fl = (k, label, attrs = "") => `<label>${e(label)} <input class="field-input" data-tr="${k}" value="${e(t[k])}" ${attrs}></label>`;
  wrap.innerHTML = `
    <p class="field-hint">List each problem with dated photos, ask in writing and keep copies. A city or county housing inspection can back you up. Log problems, reports and each visit from your phone with the <button type="button" class="btn-link" data-tr-phone>Repairs phone app</button>.</p>
    <div class="tr-grid">${fl("landlord", "Landlord or manager")}${fl("property", "Rental address")}
      <label class="tr-wide">Landlord's address <input class="field-input" data-tr="landlordAddress" value="${e(t.landlordAddress)}"></label>
      <label>State <select class="field-input" data-tr="state"><option value="">Choose…</option>${Object.entries(T.STATES).map(([k, s]) => `<option value="${k}"${t.state === k ? " selected" : ""}>${e(s.name)}</option>`).join("")}</select></label>
      <label>Days to fix <input class="field-input" data-tr="noticeDays" inputmode="numeric" value="${e(t.noticeDays || "")}" placeholder="${(T.STATES[t.state] || T.STATES.US).noticeDays}"></label>
      <label class="tr-check"><input type="checkbox" data-tr-flag="rentCurrent"${t.rentCurrent ? " checked" : ""}> Rent is paid up</label></div>
    <h3 class="tr-h">Problems</h3>
    <ul class="tr-list">${t.problems.map(p => { const s = st.find(x => x.id === p.id); return `<li class="tr-item tr-${e(p.severity)}${p.fixedOn ? " tr-fixed" : ""}">
      <strong>${p.room ? `${e(p.room)}: ` : ""}${e(p.what)}</strong> <span class="tr-meta">${e(T.SEVERITY[p.severity].split(" (")[0])}${p.startedOn ? ` · since ${e(p.startedOn)}` : ""}${p.fixedOn ? ` · fixed ${e(p.fixedOn)}` : s && s.fixBy ? ` · fix by ${e(s.fixBy)}` : " · not asked in writing"}</span>
      ${exhibits.length ? `<label>Photos <select class="field-input" multiple size="2" data-tr-ex="${e(p.id)}">${exhibits.map(x => `<option value="${e(x.id)}"${p.exhibitIds.includes(x.id) ? " selected" : ""}>${e(x.label)}</option>`).join("")}</select></label>` : ""}
      ${(() => { const h = tl.find(x => x.id === p.id); return h && h.daysOpen != null ? `<span class="tr-days${h.open ? " tr-days-open" : ""}">${h.open ? `Open ${h.daysOpen} day${h.daysOpen === 1 ? "" : "s"}` : `Took ${h.daysOpen} day${h.daysOpen === 1 ? "" : "s"}`} since it was ${e(h.since)}${h.since === "reported" ? ` (${e(h.firstReported)})` : ""}</span>` : ""; })()}
      ${(p.visits || []).length ? `<ul class="tr-visits">${p.visits.map(v => `<li class="tr-visit tr-visit-${e(v.result)}"><strong>${e(v.on)}</strong> ${e(T.VISIT[v.result])}${v.note ? ` · ${e(v.note)}` : ""}${v.exhibitIds.length ? ` · ${v.exhibitIds.length} photo${v.exhibitIds.length === 1 ? "" : "s"}` : ""}${v.source === "phone" ? ' <span class="tr-phone">phone</span>' : ""}</li>`).join("")}</ul>` : ""}
      <span class="tr-visit-add" data-tr-visit-row="${e(p.id)}"><input type="date" class="field-input" name="on" aria-label="Visit day"><select class="field-input" name="result" aria-label="Result">${Object.entries(T.VISIT).map(([k, l]) => `<option value="${k}">${e(l)}</option>`).join("")}</select><input class="field-input" name="note" placeholder="What you saw" aria-label="Visit note"><button type="button" class="btn btn-small" data-tr-visit="${e(p.id)}">Log a visit</button></span>
      <label>Fixed on <input type="date" class="field-input" data-tr-fixed="${e(p.id)}" value="${e(p.fixedOn)}"></label>
      <button type="button" class="btn btn-small" data-tr-del="problems:${e(p.id)}">Remove</button></li>`; }).join("") || '<li class="field-hint">No problems listed yet.</li>'}</ul>
    <div class="tr-add" data-tr-add="problem"><input class="field-input" name="room" placeholder="Room"><input class="field-input" name="what" placeholder="What's wrong"><input type="date" class="field-input" name="startedOn" title="Since">
      <select class="field-input" name="severity" aria-label="How serious">${Object.entries(T.SEVERITY).map(([k, l]) => `<option value="${k}"${k === "serious" ? " selected" : ""}>${e(l.split(" (")[0])}</option>`).join("")}</select><button type="button" class="btn" data-tr-go="problem">Add problem</button></div>
    <h3 class="tr-h">Requests to the landlord</h3>
    <ul class="tr-list">${t.requests.map(r => `<li class="tr-item"><strong>${e(r.on)}</strong> <span class="tr-meta">${e(T.HOW[r.how])} · ${r.problemIds.map(id => e((t.problems.find(p => p.id === id) || { what: id }).what)).join(", ")}</span>${r.answer ? ` <em>${e(r.answer)}</em>` : ""}<button type="button" class="btn btn-small" data-tr-del="requests:${e(r.id)}">Remove</button></li>`).join("") || '<li class="field-hint">No requests yet.</li>'}</ul>
    <div class="tr-add" data-tr-add="request"><input type="date" class="field-input" name="on" aria-label="Date you asked"><select class="field-input" name="how" aria-label="How you asked">${Object.entries(T.HOW).map(([k, l]) => `<option value="${k}">${e(l)}</option>`).join("")}</select><input class="field-input" name="answer" placeholder="Their answer, if any"><button type="button" class="btn" data-tr-go="request">Add request</button></div>
    <h3 class="tr-h">Inspection and notices</h3>
    <div class="tr-grid">${fl("inspectionOn", "Inspected on", 'type="date"')}${fl("inspectionResult", "Inspector's findings")}${fl("noticeToVacateOn", "Notice to vacate received", 'type="date"')}</div>
    <div class="tr-actions">
      <button type="button" class="btn btn-primary" data-tr-letter="request">Draft: repair request</button>
      <button type="button" class="btn" data-tr-letter="inspection">Draft: ask for an inspection</button>
      ${t.noticeToVacateOn ? '<button type="button" class="btn" onclick="openEviction?.()">Eviction defense</button>' : ""}
    </div>
    <div class="tr-warn">${T.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <p class="field-hint">Remedies and their steps differ by state and city; check the current law before acting. Information, not legal advice.</p>`;
};

window.openTenantRepairs = async function openTenantRepairs() {
  const T = TenantRepairs, wrap = document.createElement("div");
  wrap.className = "tenant-repairs";
  const draw = () => renderTenantRepairs(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.tr) done(T.set(caseData, { [x.dataset.tr]: x.value }));
    else if (x.dataset.trFlag) done(T.set(caseData, { [x.dataset.trFlag]: x.checked }));
    else if (x.dataset.trFixed) done(T.updateProblem(caseData, x.dataset.trFixed, { fixedOn: x.value }));
    else if (x.dataset.trEx) done(T.updateProblem(caseData, x.dataset.trEx, { exhibitIds: [...x.selectedOptions].map(o => o.value) }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-tr-phone")) { openPhoneApps(); return; }
    if (b.dataset.trVisit) {
      const row = wrap.querySelector(`[data-tr-visit-row="${b.dataset.trVisit}"]`), v = n => (row.querySelector(`[name="${n}"]`) || {}).value || "";
      return done(T.addVisit(caseData, b.dataset.trVisit, { on: v("on"), result: v("result"), note: v("note") }));
    }
    if (b.dataset.trLetter) { const r = draftTenantLetter(b.dataset.trLetter); return r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    if (b.dataset.trDel) { const [list, id] = b.dataset.trDel.split(":"); T.remove(caseData, list, id); return done(); }
    if (b.dataset.trGo) {
      const row = wrap.querySelector(`[data-tr-add="${b.dataset.trGo}"]`), v = n => (row.querySelector(`[name="${n}"]`) || {}).value || "";
      done(b.dataset.trGo === "problem" ? T.addProblem(caseData, { room: v("room"), what: v("what"), startedOn: v("startedOn"), severity: v("severity") }) : T.addRequest(caseData, { on: v("on"), how: v("how"), answer: v("answer") }));
    }
  });
  await openDialog({ title: "Repairs for a tenant", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
