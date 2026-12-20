// Function Module: Care visits (#1236). The record of care in an injury, disability or workers' comp matter: every
// visit, matched with Medical bills and the EOBs read there, so a visit with no bill, a bill with no visit and an EOB
// with no bill stand out; and the appointments still to come. Logged here or with the Care visits phone app.
// Logic in care-visits.js.
const cvEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Adds a visit from the form or the agent, with its next appointment on the calendar: { visit, calendar } or { error } */
window.addCareVisit = function addCareVisit(fields, { source = "you" } = {}) {
  const r = CareVisits.add(caseData, fields || {}, { source });
  if (r.error) return r;
  const ev = CareVisits.calendarEvent(r.visit);
  const calendar = !!(ev && ExplainText.addToCalendar(caseData, ev));
  saveCaseState();
  renderAll?.();
  return { visit: r.visit, calendar };
};

/** Drafts a letter asking a provider for the itemized bill for a visit with no bill yet: { title } or { error } */
window.draftCareBillRequest = function draftCareBillRequest(visitId) {
  const v = CareVisits.find(caseData, visitId);
  if (!v) return { error: `No visit ${visitId}.` };
  const ctx = getDocumentContext(), title = `Itemized bill request: ${v.provider}`;
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${MedicalBills.itemizedRequestHtml({ provider: v.provider, serviceOn: v.on }, { me: ctx.activeParty || "" })}</div>`);
  v.billAskedOn = new Date().toISOString().slice(0, 10);
  saveCaseState();
  return { title };
};

window.openCareVisits = function openCareVisits() {
  const wrap = document.createElement("div");
  wrap.className = "cv";
  const ui = { adding: false };
  const label = u => journalExhibitLabel?.(u) || u;
  const draw = () => {
    const m = CareVisits.matchBills(caseData), s = CareVisits.summary(caseData), next = CareVisits.upcoming(caseData);
    const status = r => r.status === "billed" ? `<span class="cv-ok" title="${cvEsc(r.bill.provider)}">Billed${r.bill.account ? ` #${cvEsc(r.bill.account)}` : ""}</span>`
      : r.status === "no-bill" ? `<span class="cv-flag">No bill yet</span><br><span class="muted">${r.age} days</span>` : `<span class="muted">Not yet</span>`;
    const kinds = Object.entries(CareVisits.KINDS).map(([v, l]) => `<option value="${v}">${cvEsc(l)}</option>`).join("");
    wrap.innerHTML = `<p class="field-hint">Every visit, what was done and what comes next, next to the bills. Log a visit here, or right after the appointment with the <strong>Care visits</strong> phone app (Phone apps).</p>
      ${s.visits ? `<p class="cv-sum"><b>${s.visits}</b> visit${s.visits === 1 ? "" : "s"} with ${s.providers} provider${s.providers === 1 ? "" : "s"}, ${cvEsc(s.first)} to ${cvEsc(s.last)}${s.paid ? ` · paid ${cvEsc(CareVisits.money(s.paid))}` : ""}${s.miles ? ` · ${s.miles} miles` : ""}</p>` : ""}
      ${m.noBill.length || m.billNoVisit.length || m.eobNoBill.length ? `<div class="cv-gaps"><h4>To look into</h4><ul>
        ${m.noBill.map(r => `<li>${cvEsc(r.visit.on)} · ${cvEsc(r.visit.provider)}: no bill yet after ${r.age} days.${r.visit.billAskedOn ? ` Asked for it ${cvEsc(r.visit.billAskedOn)}.` : ""} <button type="button" class="btn btn-small" data-cv-ask="${cvEsc(r.visit.id)}">Draft a letter asking for it</button></li>`).join("")}
        ${m.billNoVisit.map(b => `<li>A bill from ${cvEsc(b.provider)}${b.serviceOn ? ` (${cvEsc(b.serviceOn)})` : ""} with no visit logged. Log the visit, or check the bill is yours.</li>`).join("")}
        ${m.eobNoBill.map(r => `<li>An explanation of benefits from ${cvEsc(r.provider || "a provider")} with no bill in Medical bills.</li>`).join("")}
      </ul></div>` : ""}
      ${next.length ? `<div class="cv-next"><h4>Coming up</h4><ul>${next.map(n => `<li>${cvEsc(n.on)}${n.time ? ` ${cvEsc(n.time)}` : ""} · ${cvEsc(n.provider)}${n.what ? ` · ${cvEsc(n.what)}` : ""}</li>`).join("")}</ul></div>` : ""}
      ${m.rows.length ? `<div class="cv-table-wrap"><table class="cv-table"><thead><tr><th>Day</th><th>Provider</th><th>Care</th><th>What was done</th><th>Bill</th><th><span class="sr-only">Remove</span></th></tr></thead><tbody>
        ${m.rows.slice().reverse().map(r => `<tr><td>${cvEsc(r.visit.on)}</td><td>${cvEsc(r.visit.provider)}${r.visit.source === "phone" ? ` <span class="muted">(phone)</span>` : ""}</td><td>${cvEsc(CareVisits.KINDS[r.visit.kind])}</td>
          <td>${cvEsc(r.visit.what)}${r.visit.paid ? `<br><span class="muted">Paid ${cvEsc(CareVisits.money(r.visit.paid))}</span>` : ""}${r.visit.photos.length ? `<br><span class="muted">${r.visit.photos.map(u => cvEsc(label(u))).join(", ")}</span>` : ""}</td>
          <td>${status(r)}</td><td><button type="button" class="btn btn-small" data-cv-remove="${cvEsc(r.visit.id)}" aria-label="Remove the ${cvEsc(r.visit.on)} visit">Remove</button></td></tr>`).join("")}
      </tbody></table></div>` : `<p class="cv-none">No visits logged yet.</p>`}
      ${ui.adding ? `<form class="cv-form" data-cv-form>
          <label>Day <input type="date" class="field-input" name="on" required></label>
          <label>Provider <input class="field-input" name="provider" list="cvProviderList" required autocomplete="off"></label>
          <datalist id="cvProviderList">${CareVisits.providers(caseData).map(n => `<option value="${cvEsc(n)}"></option>`).join("")}</datalist>
          <label>Care <select class="field-input" name="kind">${kinds}</select></label>
          <label class="cv-wide">What was done <input class="field-input" name="what"></label>
          <label>Next appointment <input type="date" class="field-input" name="nextOn"></label>
          <label>Time <input type="time" class="field-input" name="nextTime"></label>
          <label>Paid <input class="field-input" name="paid" inputmode="decimal" placeholder="40.00"></label>
          <label>Miles <input class="field-input" name="miles" inputmode="decimal"></label>
          <div class="cv-wide"><button type="submit" class="btn btn-primary">Add the visit</button> <button type="button" class="btn" data-cv-cancel>Cancel</button></div>
        </form>` : `<p><button type="button" class="btn btn-primary" data-cv-add>Log a visit</button> <button type="button" class="btn" data-cv-bills>Medical bills</button></p>`}`;
  };
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-cv-add")) { ui.adding = true; draw(); wrap.querySelector('[name="on"]').value = new Date().toISOString().slice(0, 10); return; }
    if (b.hasAttribute("data-cv-cancel")) { ui.adding = false; return draw(); }
    if (b.hasAttribute("data-cv-bills")) return openMedicalBills();
    if (b.dataset.cvAsk) {
      const r = draftCareBillRequest(b.dataset.cvAsk);
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}" in Drafts.`, "success");
      return draw();
    }
    if (b.dataset.cvRemove) {
      if (!(await confirmDialog({ title: "Remove this visit?", message: "It's taken off the record of care. Its photos stay in the exhibits.", confirmLabel: "Remove" }))) return;
      CareVisits.remove(caseData, b.dataset.cvRemove); saveCaseState(); return draw();
    }
  });
  wrap.addEventListener("submit", ev => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target).entries());
    const r = addCareVisit(f);
    if (r.error) return notify(r.error, "warning");
    notify(`Added the ${r.visit.on} visit${r.calendar ? " and the next appointment to the calendar" : ""}.`, "success");
    ui.adding = false; draw();
  });
  draw();
  openDialog({ title: "Care visits", content: wrap, actions: [{ label: "Close", value: "cancel" }] });
};
