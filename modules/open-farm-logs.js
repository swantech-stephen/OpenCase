// Function Module: openFarmLogs (#1071). Fields and animals: what was done on each field, the herd or flock with
// treatments and withdrawal times. Logic: farm-logs.js. The agent's tool (agent-tool-farm-logs.js) calls these.

const farmSaved = () => { saveCaseState(); if (typeof renderDeadlines === "function") renderDeadlines(); };

window.addFarmField = function addFarmField(input) { checkpointCase?.("Added a field"); const r = FarmLogs.addField(caseData, input); if (!r.error) farmSaved(); return r; };
window.logFarmField = function logFarmField(input) { checkpointCase?.("Logged field work"); const r = FarmLogs.logField(caseData, input); if (!r.error) farmSaved(); return r; };
window.addFarmAnimal = function addFarmAnimal(input) { checkpointCase?.("Added an animal"); const r = FarmLogs.addAnimal(caseData, input); if (!r.error) farmSaved(); return r; };
window.treatFarmAnimals = function treatFarmAnimals(input) { checkpointCase?.("Logged a treatment"); const r = FarmLogs.treat(caseData, input); if (!r.error) farmSaved(); return r; };
window.farmAnimalGone = function farmAnimalGone(id, input) { checkpointCase?.("Animal sold or gone"); const r = FarmLogs.animalGone(caseData, id, input); if (!r.error) farmSaved(); return r; };

window.downloadFarmCsv = function downloadFarmCsv(which, year) {
  const text = which === "treatments" ? FarmLogs.treatmentsCsv(caseData, year) : which === "season" ? FarmLogs.seasonCsv(caseData, year) : FarmLogs.applicationsCsv(caseData, year);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = `${which === "treatments" ? "animal-treatments" : which === "season" ? "field-season" : "field-applications"}${year ? `-${year}` : ""}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
};

window.openFarmLogs = function openFarmLogs(startTab = "fields") {
  const content = document.createElement("div");
  content.className = "farm-logs";
  const done = openDialog({ title: tr("Fields and animals"), content, actions: [{ label: tr("Close"), value: null }] });
  const fmt = d => DiscoveryResponse.formatDate(d);
  const today = DiscoveryResponse.todayIso();
  let tab = startTab, what = "planted", note = "", error = "", year = today.slice(0, 4);
  const label = (list, id) => tr((list.find(x => x.id === id) || {}).label || "");
  const input = (attr, lbl, type = "text", extra = "") => `<label>${tr(lbl)} <input type="${type}" ${attr}${extra}></label>`;

  const fieldsPart = () => {
    const f = FarmLogs.state(caseData);
    const log = FarmLogs.fieldLog(caseData).slice(0, 60);
    const applied = what === "applied" || what === "fertilized";
    return `
      ${f.fields.length ? `<ul class="fl-fields">${f.fields.map(x => `<li><strong>${esc(x.name)}</strong>${x.acres ? ` · ${x.acres} ${tr("acres")}` : ""}${x.fsa ? ` · ${esc(x.fsa)}` : ""}</li>`).join("")}</ul>` : ""}
      <details class="fl-add"${f.fields.length ? "" : " open"}><summary>${tr("Add a field")}</summary><div class="fl-row">
        ${input("data-fd-name", "Name")}${input("data-fd-acres", "Acres", "text", ' inputmode="decimal"')}${input("data-fd-fsa", "FSA farm, tract, field")}
        <button type="button" class="btn" data-fd-add>${tr("Add field")}</button></div></details>
      ${f.fields.length ? `<fieldset class="fl-form"><legend>${tr("Log field work")}</legend><div class="fl-row">
        <label>${tr("Field")} <select data-fl-field>${f.fields.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("")}</select></label>
        ${input("data-fl-date", "Date", "date", ` value="${today}"`)}
        <label>${tr("What")} <select data-fl-what>${FarmLogs.FIELD_WORK.map(w => `<option value="${w.id}"${w.id === what ? " selected" : ""}>${esc(tr(w.label))}</option>`).join("")}</select></label>
        ${input("data-fl-crop", "Crop")}
        ${applied ? `${input("data-fl-product", "Product (brand name)")}${input("data-fl-epa", "EPA reg. no.")}${input("data-fl-amount", "Total amount")}${input("data-fl-rate", "Rate")}${input("data-fl-area", "Acres treated", "text", ' inputmode="decimal"')}${input("data-fl-applicator", "Applicator")}${input("data-fl-cert", "Certification no.")}` : ""}
        ${what === "harvested" ? input("data-fl-yield", "Yield") : ""}
        <label class="fl-wide">${tr("Notes")} <input type="text" data-fl-notes></label>
        <button type="button" class="btn btn-primary" data-fl-add>${tr("Add to log")}</button></div>
        ${applied ? `<p class="field-hint">${tr("These columns follow what is commonly kept for restricted-use pesticide applications. Check your state's rules for what it requires.")}</p>` : ""}
      </fieldset>` : ""}
      ${log.length ? `<div class="fl-top"><button type="button" class="btn btn-small" data-fl-csv>${tr("Download application record (CSV)")}</button></div>
      <table class="fl-table"><thead><tr><th>${tr("Date")}</th><th>${tr("Field")}</th><th>${tr("What")}</th><th>${tr("Details")}</th></tr></thead><tbody>${log.map(e => `<tr><td>${esc(fmt(e.date))}</td><td>${esc((FarmLogs.fieldOf(caseData, e.fieldId) || {}).name || "")}</td><td>${esc(label(FarmLogs.FIELD_WORK, e.what))}</td><td>${esc([e.crop, e.product, e.epaReg && `EPA ${e.epaReg}`, e.amount, e.rate, e.area && `${e.area} ${tr("acres")}`, e.applicator, e.yieldText, e.notes].filter(Boolean).join(" · "))}</td></tr>`).join("")}</tbody></table>` : ""}`;
  };

  const animalsPart = () => {
    const herd = FarmLogs.animals(caseData);
    const gone = FarmLogs.animals(caseData, { all: true }).filter(a => a.gone);
    const w = FarmLogs.withdrawals(caseData, { today });
    const tx = FarmLogs.state(caseData).treatments.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40);
    return `
      ${w.length ? `<div class="fl-withdraw" role="status"><strong>${tr("Withdrawal times running")}</strong><ul>${w.map(x => `<li>${esc(x.tag)}: ${esc(x.product)}${x.meatEnds && x.meatEnds > today ? ` · ${tr("meat until")} ${esc(fmt(x.meatEnds))}` : ""}${x.milkEnds && x.milkEnds > today ? ` · ${tr("milk until")} ${esc(fmt(x.milkEnds))}` : ""}</li>`).join("")}</ul></div>` : ""}
      ${herd.length ? `<table class="fl-table fl-herd"><thead><tr><th><span class="sr-only">${tr("Pick")}</span></th><th>${tr("Tag")}</th><th>${tr("Kind")}</th><th>${tr("Born")}</th><th>${tr("From")}</th><th></th></tr></thead><tbody>${herd.map(a => `<tr data-an-id="${esc(a.id)}"><td><input type="checkbox" data-an-pick aria-label="${esc(tr("Pick"))} ${esc(a.tag)}"></td><td><strong>${esc(a.tag)}</strong></td><td>${esc([a.species, a.breed, a.sex].filter(Boolean).join(", "))}</td><td>${a.born ? esc(fmt(a.born)) : ""}</td><td>${esc(a.from)}</td><td><button type="button" class="btn btn-small btn-ghost" data-an-gone>${tr("Sold or gone")}</button></td></tr>`).join("")}</tbody></table>
      <fieldset class="fl-form"><legend>${tr("Treat the picked animals")}</legend><div class="fl-row">
        ${input("data-tx-date", "Date", "date", ` value="${today}"`)}${input("data-tx-product", "Product")}${input("data-tx-lot", "Lot")}${input("data-tx-dose", "Dose")}${input("data-tx-route", "Route")}${input("data-tx-reason", "Reason")}${input("data-tx-by", "Given by")}
        ${input("data-tx-meat", "Meat withdrawal (days)", "number", ' min="0"')}${input("data-tx-milk", "Milk withdrawal (days)", "number", ' min="0"')}
        <button type="button" class="btn btn-primary" data-tx-add>${tr("Log treatment")}</button></div>
        <p class="field-hint">${tr("Take the withdrawal days from the product label or your veterinarian's instructions.")}</p>
      </fieldset>` : `<p class="muted">${tr("No animals yet.")}</p>`}
      <details class="fl-add"${herd.length ? "" : " open"}><summary>${tr("Add an animal")}</summary><div class="fl-row">
        ${input("data-an-tag", "Tag or name")}${input("data-an-species", "Kind (cattle, goat, hen)")}${input("data-an-breed", "Breed")}${input("data-an-sex", "Sex")}${input("data-an-born", "Born", "date")}${input("data-an-dam", "Dam")}${input("data-an-from", "Bought from or raised")}
        <button type="button" class="btn" data-an-add>${tr("Add animal")}</button></div></details>
      ${tx.length ? `<div class="fl-top"><button type="button" class="btn btn-small" data-tx-csv>${tr("Download treatment log (CSV)")}</button></div>
      <table class="fl-table"><thead><tr><th>${tr("Date")}</th><th>${tr("Animals")}</th><th>${tr("Product")}</th><th>${tr("Details")}</th></tr></thead><tbody>${tx.map(t => `<tr><td>${esc(fmt(t.date))}</td><td>${esc(t.animalIds.map(id => (FarmLogs.animalOf(caseData, id) || {}).tag).filter(Boolean).join(", "))}</td><td>${esc(t.product)}</td><td>${esc([t.dose, t.route, t.reason, t.givenBy, t.meatDays && `${tr("meat")} ${t.meatDays} ${tr("days")}`, t.milkDays && `${tr("milk")} ${t.milkDays} ${tr("days")}`].filter(Boolean).join(" · "))}</td></tr>`).join("")}</tbody></table>` : ""}
      ${gone.length ? `<details><summary>${tr("Sold or gone")} (${gone.length})</summary><ul>${gone.map(a => `<li>${esc(a.tag)}: ${esc(label(FarmLogs.GONE, a.goneHow))} ${esc(fmt(a.gone))}${a.goneTo ? `, ${esc(a.goneTo)}` : ""}</li>`).join("")}</ul></details>` : ""}`;
  };

  // A year by field: what was planted, each application, the harvest and any damage, with photos from the phone
  const seasonPart = () => {
    const years = [...new Set([today.slice(0, 4), ...FarmLogs.state(caseData).fieldLog.map(e => e.date.slice(0, 4))])].sort().reverse();
    const s = FarmLogs.season(caseData, { year }).filter(x => x.entries.length);
    const work = id => tr((FarmLogs.FIELD_WORK.find(w => w.id === id) || {}).label || id);
    const exName = uid => (typeof journalExhibitLabel === "function" ? journalExhibitLabel(uid) : "") || "";
    return `
      <p class="field-hint">${tr("Log from the field with the")} <button type="button" class="btn-link" data-fl-phone>${tr("Farm log phone app")}</button>${tr(": it works with no signal.")}</p>
      <div class="fl-top"><label>${tr("Year")} <select data-fl-year>${years.map(y => `<option${y === year ? " selected" : ""}>${y}</option>`).join("")}</select></label>
        <button type="button" class="btn btn-small" data-fl-season-csv>${tr("Download the season (CSV)")}</button></div>
      ${s.length ? s.map(x => `<section class="fl-season">
        <h3>${esc(x.field.name)}${x.field.acres ? ` <span class="muted">· ${x.field.acres} ${tr("acres")}</span>` : ""}</h3>
        <p class="fl-season-sum">${[x.crop && esc(x.crop), x.plantedOn && `${tr("planted")} ${esc(fmt(x.plantedOn))}`, x.applications && `${x.applications} ${tr(x.applications === 1 ? "application" : "applications")}`,
          x.harvestedOn && `${tr("harvested")} ${esc(fmt(x.harvestedOn))}${x.yieldText ? ` (${esc(x.yieldText)})` : ""}`, x.damage && `${x.damage} ${tr("damage")}`, x.photos && `${x.photos} ${tr(x.photos === 1 ? "photo" : "photos")}`].filter(Boolean).join(" · ")}</p>
        <ol class="fl-season-list">${x.entries.map(e => `<li class="fl-season-${esc(e.what)}"><strong>${esc(fmt(e.date))}</strong> ${esc(work(e.what))}${e.crop ? ` · ${esc(e.crop)}` : ""}${e.product ? ` · ${esc(e.product)}` : ""}${e.amount ? ` · ${esc(e.amount)}` : ""}${e.rate ? ` @ ${esc(e.rate)}` : ""}${e.yieldText ? ` · ${esc(e.yieldText)}` : ""}${e.notes ? ` · ${esc(e.notes)}` : ""}${(e.photos || []).length ? ` · ${e.photos.map(u => esc(exName(u) || tr("photo"))).join(", ")}` : ""}${e.source === "phone" ? ` <span class="fl-phone">${tr("phone")}</span>` : ""}</li>`).join("")}</ol>
      </section>`).join("") : `<p class="muted">${tr("No field work logged for this year.")}</p>`}`;
  };

  const render = () => {
    content.innerHTML = `
      <div class="fl-tabs" role="tablist">
        <button type="button" role="tab" class="btn btn-small${tab === "fields" ? " is-on" : ""}" aria-selected="${tab === "fields"}" data-fl-tab="fields">${tr("Fields")}</button>
        <button type="button" role="tab" class="btn btn-small${tab === "animals" ? " is-on" : ""}" aria-selected="${tab === "animals"}" data-fl-tab="animals">${tr("Animals")}</button>
        <button type="button" role="tab" class="btn btn-small${tab === "season" ? " is-on" : ""}" aria-selected="${tab === "season"}" data-fl-tab="season">${tr("Season")}</button>
      </div>
      ${error ? `<p class="notice-error" role="alert">${esc(error)}</p>` : note ? `<p class="fl-note" role="status">${esc(note)}</p>` : ""}
      ${tab === "fields" ? fieldsPart() : tab === "season" ? seasonPart() : animalsPart()}`;
  };
  render();

  const val = sel => content.querySelector(sel)?.value ?? "";
  // A failed add keeps what was typed; a good one clears the form
  const result = (r, ok) => {
    if (r.error) {
      const kept = [...content.querySelectorAll("input, select")].map(el => [el, el.type === "checkbox" ? el.checked : el.value]);
      const key = el => [...el.attributes].map(x => x.name).find(n => n.startsWith("data-")) + (el.closest("tr")?.dataset.anId || "");
      const map = new Map(kept.map(([el, v]) => [key(el), v]));
      error = tr(r.error); note = ""; render();
      content.querySelectorAll("input, select").forEach(el => { const k = key(el); if (map.has(k)) el.type === "checkbox" ? (el.checked = map.get(k)) : (el.value = map.get(k)); });
      content.querySelectorAll("details.fl-add").forEach(d => { if ([...d.querySelectorAll("input")].some(i => i.value)) d.open = true; });
    } else { error = ""; note = ok; render(); }
  };
  content.addEventListener("change", e => {
    if (e.target.matches("[data-fl-year]")) { year = e.target.value; return render(); }
    if (e.target.matches("[data-fl-what]")) {
      const keep = { field: val("[data-fl-field]"), date: val("[data-fl-date]") };
      what = e.target.value; render();
      content.querySelector("[data-fl-field]").value = keep.field; content.querySelector("[data-fl-date]").value = keep.date;
    }
  });
  content.addEventListener("click", e => {
    const t = e.target;
    if (t.closest("[data-fl-tab]")) { tab = t.closest("[data-fl-tab]").dataset.flTab; note = error = ""; return render(); }
    if (t.closest("[data-fd-add]")) return result(addFarmField({ name: val("[data-fd-name]"), acres: val("[data-fd-acres]"), fsa: val("[data-fd-fsa]") }), tr("Field added."));
    if (t.closest("[data-fl-add]")) return result(logFarmField({ fieldId: val("[data-fl-field]"), date: val("[data-fl-date]"), what, crop: val("[data-fl-crop]"), product: val("[data-fl-product]"), epaReg: val("[data-fl-epa]"), amount: val("[data-fl-amount]"), rate: val("[data-fl-rate]"), area: val("[data-fl-area]"), applicator: val("[data-fl-applicator]"), cert: val("[data-fl-cert]"), yieldText: val("[data-fl-yield]"), notes: val("[data-fl-notes]") }), tr("Logged."));
    if (t.closest("[data-fl-csv]")) return downloadFarmCsv("applications");
    if (t.closest("[data-fl-season-csv]")) return downloadFarmCsv("season", year);
    if (t.closest("[data-fl-phone]")) return openPhoneApps();
    if (t.closest("[data-tx-csv]")) return downloadFarmCsv("treatments");
    if (t.closest("[data-an-add]")) return result(addFarmAnimal({ tag: val("[data-an-tag]"), species: val("[data-an-species]"), breed: val("[data-an-breed]"), sex: val("[data-an-sex]"), born: val("[data-an-born]"), dam: val("[data-an-dam]"), from: val("[data-an-from]") }), tr("Animal added."));
    if (t.closest("[data-tx-add]")) {
      const ids = [...content.querySelectorAll("[data-an-pick]:checked")].map(x => x.closest("tr").dataset.anId);
      return result(treatFarmAnimals({ animalIds: ids, date: val("[data-tx-date]"), product: val("[data-tx-product]"), lot: val("[data-tx-lot]"), dose: val("[data-tx-dose]"), route: val("[data-tx-route]"), reason: val("[data-tx-reason]"), givenBy: val("[data-tx-by]"), meatDays: val("[data-tx-meat]"), milkDays: val("[data-tx-milk]") }), tr("Treatment logged."));
    }
    if (t.closest("[data-an-gone]")) {
      const r = farmAnimalGone(t.closest("tr").dataset.anId, { how: "sold" });
      return result(r, r.warning || tr("Marked sold."));
    }
  });
  return done;
};
