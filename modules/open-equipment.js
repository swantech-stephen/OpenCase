// Function Module: openEquipment (#1071). Equipment and property: what's owned, with make, model, serial, purchase,
// warranty and the paper behind it, plus a log of service, repairs and inspections. Logic: equipment.js.
// The agent's tool (agent-tool-equipment.js) calls the same functions.

window.addEquipment = function addEquipment(input) {
  checkpointCase?.("Added equipment");
  const res = Equipment.add(caseData, input);
  if (!res.error) { saveCaseState(); if (typeof renderDeadlines === "function") renderDeadlines(); }
  return res;
};

window.logEquipment = function logEquipment(id, entry) {
  checkpointCase?.("Logged equipment upkeep");
  const res = Equipment.logEntry(caseData, id, entry);
  if (!res.error) { saveCaseState(); if (typeof renderDeadlines === "function") renderDeadlines(); }
  return res;
};

window.markEquipmentGone = function markEquipmentGone(id, date) {
  checkpointCase?.("Marked equipment sold or gone");
  const res = Equipment.update(caseData, id, { gone: date || DiscoveryResponse.todayIso() });
  if (!res.error) { saveCaseState(); if (typeof renderDeadlines === "function") renderDeadlines(); }
  return res;
};

window.downloadEquipmentCsv = function downloadEquipmentCsv() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([Equipment.csv(caseData)], { type: "text/csv" }));
  a.download = "equipment-inventory.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
};

window.openEquipment = function openEquipment() {
  const content = document.createElement("div");
  content.className = "equipment";
  const done = openDialog({ title: tr("Equipment and property"), content, actions: [{ label: tr("Close"), value: null }] });
  const fmt = d => DiscoveryResponse.formatDate(d);
  const money = c => Damages.money(c);
  const exhibits = () => (caseData.exhibits || []).filter(Boolean);
  const uidOf = doc => doc.uid || (doc.uid = `ex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  let open = "", error = "", logError = "";

  const render = () => {
    const rows = Equipment.list(caseData);
    content.innerHTML = `
      <p class="eq-intro">${tr("Tractors, vehicles, tools, buildings and anything else you own: what it is, when you bought it, the warranty, and every service and repair. An insurer, lender, grant or police report will ask for this.")}</p>
      ${rows.length ? `<div class="eq-top"><button type="button" class="btn btn-small" data-eq-csv>${tr("Download inventory (CSV)")}</button></div>
      <ul class="eq-list">${rows.map(r => {
        const next = Equipment.nextService(r);
        const late = next && next < DiscoveryResponse.todayIso() && !r.gone;
        return `<li data-eq-id="${esc(r.id)}" class="${r.gone ? "is-gone" : late ? "is-late" : ""}">
          <div class="eq-head">
            <div class="eq-main">
              <strong>${esc(r.name)}</strong>
              <span class="eq-meta">${esc(tr(Equipment.kindOf(r.kind).label))}${r.make || r.model ? ` · ${esc([r.make, r.model].filter(Boolean).join(" "))}` : ""}${r.serial ? ` · ${tr("serial")} ${esc(r.serial)}` : ""}</span>
              <span class="eq-meta">${r.bought ? `${tr("Bought")} ${esc(fmt(r.bought))}` : ""}${r.price ? ` · ${money(r.price)}` : ""}${r.from ? ` · ${esc(r.from)}` : ""}${r.warrantyEnds ? ` · ${tr("warranty to")} ${esc(fmt(r.warrantyEnds))}` : ""}</span>
              ${r.gone ? `<span class="eq-due">${tr("Sold or gone")} ${esc(fmt(r.gone))}</span>` : next ? `<span class="eq-due">${late ? tr("Service past due") : tr("Next service")}: ${esc(fmt(next))}</span>` : ""}
            </div>
            <div class="eq-actions">
              <button type="button" class="btn btn-small" data-eq-toggle aria-expanded="${open === r.id}">${tr("Log")} (${(r.log || []).length})</button>
              ${r.exhibitUid ? `<button type="button" class="btn btn-small" data-eq-open>${tr("Open the paper")}</button>` : ""}
              ${r.gone ? "" : `<button type="button" class="btn btn-small btn-ghost" data-eq-gone>${tr("Sold or gone")}</button>`}
              <button type="button" class="btn btn-small btn-ghost" data-eq-remove>${tr("Remove")}</button>
            </div>
          </div>
          ${open === r.id ? `<div class="eq-log">
            ${(r.log || []).length ? `<table><tbody>${r.log.slice().reverse().map(e => `<tr data-log-id="${esc(e.id)}"><td>${esc(fmt(e.date))}</td><td>${esc(tr((Equipment.LOG_KINDS.find(k => k.id === e.what) || {}).label || ""))}</td><td>${esc(e.text)}${e.hours ? ` <span class="eq-meta">(${esc(e.hours)} ${tr("hours")})</span>` : ""}</td><td class="num">${e.cost ? money(e.cost) : ""}</td><td><button type="button" class="btn-action" data-log-drop aria-label="${esc(tr("Remove"))}">✕</button></td></tr>`).join("")}</tbody></table>
            <p class="eq-meta">${tr("Spent on upkeep")}: ${money(Equipment.upkeep(r))}</p>` : `<p class="eq-meta">${tr("Nothing logged yet.")}</p>`}
            <div class="eq-log-form">
              <label>${tr("Date")} <input type="date" data-log-date value="${DiscoveryResponse.todayIso()}"></label>
              <label>${tr("What")} <select data-log-what>${Equipment.LOG_KINDS.map(k => `<option value="${k.id}">${esc(tr(k.label))}</option>`).join("")}</select></label>
              <label class="eq-wide">${tr("Details")} <input type="text" data-log-text placeholder="${esc(tr("e.g. Oil and filters, new tires"))}"></label>
              <label>${tr("Cost")} <input type="text" inputmode="decimal" data-log-cost placeholder="0.00"></label>
              <label>${tr("Hours or miles")} <input type="text" data-log-hours></label>
              <button type="button" class="btn" data-log-add>${tr("Add to log")}</button>
              ${logError ? `<p class="notice-error" role="alert">${esc(logError)}</p>` : ""}
            </div>
          </div>` : ""}
        </li>`;
      }).join("")}</ul>` : `<p class="muted eq-empty">${tr("Nothing yet. Add the first one below.")}</p>`}
      <fieldset class="eq-form"><legend>${tr("Add something you own")}</legend>
        <label>${tr("Name")} <input type="text" data-eq-name placeholder="${esc(tr("e.g. Kubota tractor, Hay barn, Welder"))}"></label>
        <label>${tr("Kind")} <select data-eq-kind>${Equipment.KINDS.map(k => `<option value="${k.id}">${esc(tr(k.label))}</option>`).join("")}</select></label>
        <label>${tr("Make")} <input type="text" data-eq-make></label>
        <label>${tr("Model")} <input type="text" data-eq-model></label>
        <label>${tr("Serial or VIN")} <input type="text" data-eq-serial></label>
        <label>${tr("Bought on")} <input type="date" data-eq-bought></label>
        <label>${tr("Price")} <input type="text" inputmode="decimal" data-eq-price placeholder="0.00"></label>
        <label>${tr("Bought from")} <input type="text" data-eq-from></label>
        <label>${tr("Warranty ends on")} <input type="date" data-eq-warranty></label>
        <label>${tr("Service every")} <select data-eq-every>${[0, 1, 3, 6, 12, 24].map(m => `<option value="${m}">${m ? `${m} ${tr(m === 1 ? "month" : "months")}` : tr("No schedule")}</option>`).join("")}</select></label>
        ${exhibits().length ? `<label>${tr("The paper (receipt, title, manual)")} <select data-eq-exhibit><option value="">${tr("None")}</option>${exhibits().map((x, i) => `<option value="${i}">${esc([x.id, x.title || x.name].filter(Boolean).join(": ") || x.uid)}</option>`).join("")}</select></label>` : ""}
        <label class="eq-wide">${tr("Notes")} <input type="text" data-eq-notes></label>
        ${error ? `<p class="notice-error eq-wide" role="alert">${esc(error)}</p>` : ""}
        <button type="button" class="btn btn-primary" data-eq-add>${tr("Add")}</button>
      </fieldset>`;
  };
  render();

  content.addEventListener("click", e => {
    const row = e.target.closest("[data-eq-id]");
    const id = row && row.dataset.eqId;
    const val = sel => content.querySelector(sel)?.value ?? "";
    if (e.target.closest("[data-eq-csv]")) return downloadEquipmentCsv();
    if (row && e.target.closest("[data-eq-toggle]")) { open = open === id ? "" : id; logError = ""; return render(); }
    if (row && e.target.closest("[data-eq-open]")) {
      const r = Equipment.find(caseData, id);
      const idx = r ? (caseData.exhibits || []).findIndex(x => x && x.uid === r.exhibitUid) : -1;
      if (idx >= 0) openPageViewer("exhibit", idx, 0, e.target);
      else notify(tr("That paper isn't in the case anymore."));
      return;
    }
    if (row && e.target.closest("[data-eq-gone]")) { markEquipmentGone(id); return render(); }
    if (row && e.target.closest("[data-eq-remove]")) { checkpointCase?.("Removed equipment"); Equipment.remove(caseData, id); saveCaseState(); renderDeadlines?.(); return render(); }
    if (row && e.target.closest("[data-log-drop]")) { checkpointCase?.("Removed a log entry"); Equipment.removeEntry(caseData, id, e.target.closest("[data-log-id]").dataset.logId); saveCaseState(); renderDeadlines?.(); return render(); }
    if (row && e.target.closest("[data-log-add]")) {
      const res = logEquipment(id, { date: val("[data-log-date]"), what: val("[data-log-what]"), text: val("[data-log-text]"), cost: val("[data-log-cost]"), hours: val("[data-log-hours]") });
      logError = res.error ? tr(res.error) : "";
      return render();
    }
    if (!e.target.closest("[data-eq-add]")) return;
    const res = addEquipment({
      name: val("[data-eq-name]"), kind: val("[data-eq-kind]"), make: val("[data-eq-make]"), model: val("[data-eq-model]"), serial: val("[data-eq-serial]"),
      bought: val("[data-eq-bought]"), price: val("[data-eq-price]"), from: val("[data-eq-from]"), warrantyEnds: val("[data-eq-warranty]"),
      serviceEvery: val("[data-eq-every]"), notes: val("[data-eq-notes]"),
      exhibitUid: val("[data-eq-exhibit]") !== "" ? uidOf(exhibits()[Number(val("[data-eq-exhibit]"))]) : ""
    });
    if (res.error) { error = tr(res.error); return render(); }
    error = "";
    render();
    notify(tr("Added."));
  });
  return done;
};
