// Function Module: Vehicle repairs and lemon law (#793). The vehicle, repair visits, attempts per problem and days
// out of service against the state's numbers, and a notice to the manufacturer. Logic in vehicle-claim.js.
window.vcEsc = function vcEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the notice to the manufacturer; returns { title } or { error } */
window.draftVehicleNotice = function draftVehicleNotice() {
  const v = VehicleClaim.read(caseData);
  if (!v.visits.length) return { error: "Add the repair visits first." };
  const ctx = getDocumentContext(), title = `Notice to ${v.manufacturer || "the manufacturer"}`;
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${VehicleClaim.noticeHtml(caseData, { me: ctx.activeParty || "" })}</div>`);
  saveCaseState();
  return { title };
};

window.renderVehicleClaim = function renderVehicleClaim(wrap) {
  const V = VehicleClaim, e = vcEsc, v = V.read(caseData), k = V.check(caseData), st = V.stateOf(caseData);
  const field = (key, label, attrs = "") => `<label>${e(label)} <input class="field-input" data-vc="${key}" value="${e(v[key] == null ? "" : v[key])}" ${attrs}></label>`;
  wrap.innerHTML = `
    <p class="field-hint">A car or truck that keeps going back to the shop? Keep every repair visit here. The count of attempts and days out of service is what the lemon laws look at.</p>
    <div class="vc-grid">
      ${field("year", "Year", 'inputmode="numeric"')}${field("make", "Make")}${field("model", "Model")}${field("vin", "VIN", 'maxlength="17"')}
      <label>New or used <select class="field-input" data-vc="condition"><option value="">Choose</option><option value="new"${v.condition === "new" ? " selected" : ""}>New</option><option value="used"${v.condition === "used" ? " selected" : ""}>Used</option></select></label>
      ${field("boughtOn", "Bought on", 'type="date"')}${field("purchaseMiles", "Miles when bought", 'inputmode="numeric"')}${field("dealer", "Dealer")}${field("manufacturer", "Manufacturer")}${field("warrantyEnds", "Warranty ends", 'type="date"')}
      <label>State's law <select class="field-input" data-vc="state">${Object.entries(V.STATES).map(([id, s]) => `<option value="${id}"${id === st ? " selected" : ""}>${e(s.name)}</option>`).join("")}</select></label>
      ${field("noticeSentOn", "Notice sent to manufacturer", 'type="date"')}
    </div>
    <h3 class="vc-h">Repair visits</h3>
    <div class="vc-table-wrap"><table class="vc-visits"><thead><tr><th>In</th><th>Out</th><th>Days</th><th>Miles</th><th>Problem</th><th>Work done</th><th>Repair order</th><th></th></tr></thead><tbody>
      ${v.visits.map(x => `<tr><td>${e(x.inOn)}</td><td>${x.outOn ? e(x.outOn) : `<input type="date" class="field-input" data-vc-out="${e(x.id)}" aria-label="Date you got it back">`}</td><td>${V.daysOut(x)}</td><td>${x.miles != null ? x.miles.toLocaleString("en-US") : ""}</td><td>${e(x.problem)}${x.safety ? ' <span class="vc-safety">safety</span>' : ""}</td><td>${e(x.work)}</td><td>${e(x.ro) || '<span class="vc-missing">missing</span>'}</td><td><button type="button" class="btn btn-small" data-vc-del="${e(x.id)}" aria-label="Remove visit on ${e(x.inOn)}">Remove</button></td></tr>`).join("") || `<tr><td colspan="8" class="field-hint">No repair visits yet.</td></tr>`}
    </tbody></table></div>
    <div class="vc-grid vc-add">
      <label>In <input type="date" class="field-input" data-vc-new="inOn"></label>
      <label>Out <input type="date" class="field-input" data-vc-new="outOn"></label>
      <label>Miles <input class="field-input" data-vc-new="miles" inputmode="numeric"></label>
      <label class="vc-wide">Problem you reported <input class="field-input" data-vc-new="problem" list="vcProblems" placeholder="Transmission slips"></label>
      <datalist id="vcProblems">${k.totals.problems.map(p => `<option value="${e(p.problem)}">`).join("")}</datalist>
      <label class="vc-wide">What the shop did <input class="field-input" data-vc-new="work" placeholder="Could not duplicate"></label>
      <label>Repair order # <input class="field-input" data-vc-new="ro"></label>
      <label class="vc-check"><input type="checkbox" data-vc-new="safety"> Safety problem</label>
      <button type="button" class="btn" data-vc-add>Add visit</button>
    </div>
    <h3 class="vc-h">Against ${e(k.rule.name)}'s numbers</h3>
    <p class="vc-sum">${k.totals.visits} visit${k.totals.visits === 1 ? "" : "s"}, ${k.totals.days} days out of service${k.period.endsOn ? ` (${k.totals.daysInPeriod} within the period ending ${e(k.period.endsOn)}${k.period.endsAtMiles != null ? ` or ${k.period.endsAtMiles.toLocaleString("en-US")} miles` : ""})` : ""}.
      ${k.rule.attempts ? `The usual numbers: ${k.rule.attempts} attempts for the same problem${k.rule.safety ? `, ${k.rule.safety} for a safety defect` : ""}, or ${k.rule.days} days out of service. ${e(k.rule.law)}.` : e(k.rule.law)}</p>
    <ul class="vc-problems">${k.totals.problems.map(p => `<li><strong>${e(p.problem)}</strong>: ${p.attempts} attempt${p.attempts === 1 ? "" : "s"}${p.inPeriod !== p.attempts ? ` (${p.inPeriod} in the period)` : ""}</li>`).join("")}</ul>
    ${k.met.length ? `<div class="vc-met">${k.met.map(m => `<p>${e(m)}</p>`).join("")}</div>` : ""}
    <div class="vc-warn">${V.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <div class="vc-actions"><button type="button" class="btn btn-primary" data-vc-draft>Draft the notice to the manufacturer</button></div>
    <p class="field-hint">These are the usual presumption numbers; each state's law has conditions. Information, not legal advice.</p>`;
};

window.openVehicleClaim = async function openVehicleClaim() {
  const wrap = document.createElement("div");
  wrap.className = "vehicle-claim";
  const draw = () => renderVehicleClaim(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.vc) done(VehicleClaim.set(caseData, { [t.dataset.vc]: t.value }));
    else if (t.dataset.vcOut) done(VehicleClaim.updateVisit(caseData, t.dataset.vcOut, { outOn: t.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-vc-add")) {
      const v = k => wrap.querySelector(`[data-vc-new="${k}"]`);
      done(VehicleClaim.addVisit(caseData, { inOn: v("inOn").value, outOn: v("outOn").value, miles: v("miles").value, problem: v("problem").value, work: v("work").value, ro: v("ro").value, safety: v("safety").checked }));
    } else if (b.dataset.vcDel) { VehicleClaim.removeVisit(caseData, b.dataset.vcDel); done(); }
    else if (b.hasAttribute("data-vc-draft")) {
      const r = draftVehicleNotice();
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}".`, "success");
    }
  });
  await openDialog({ title: "Vehicle repairs and lemon law", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
