// Function Module: Vehicle log (#1108). Picks a vehicle from Equipment, logs service and repairs with the odometer,
// logs trips, shows totals and flags, prints the service history and downloads trips as CSV. Logic in vehicle-log.js.
window.vlEsc = function vlEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Puts a vehicle's service history (and that year's trips) into a draft */
window.draftVehicleHistory = function draftVehicleHistory(vehicleId, { year = "" } = {}) {
  const v = VehicleLog.vehicles(caseData).find(x => x.id === vehicleId); if (!v) return { error: "Pick a vehicle." };
  const title = `Service history: ${v.name}`;
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000; line-height: 1.4; padding: 20px;">${VehicleLog.historyHtml(caseData, vehicleId, { year, LOG_KINDS: Equipment.LOG_KINDS })}</div>`);
  saveCaseState();
  return { title };
};

window.downloadVehicleTrips = function downloadVehicleTrips(year = "") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([VehicleLog.tripsCsv(caseData, { year })], { type: "text/csv" }));
  a.download = `vehicle-trips${year ? `-${year}` : ""}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
};

window.renderVehicleLog = function renderVehicleLog(wrap, state) {
  const V = VehicleLog, e = vlEsc, list = V.vehicles(caseData), v = list.find(x => x.id === state.pick) || list[0];
  if (v) state.pick = v.id;
  const today = new Date().toISOString().slice(0, 10);
  const years = [...new Set(V.trips(caseData).map(t => t.on.slice(0, 4)))].sort().reverse();
  let body = `<p class="vl-empty">No vehicles yet. Add one here or in Equipment.</p>`;
  if (v) {
    const log = (v.log || []).slice().sort((a, b) => b.date.localeCompare(a.date)), tot = V.totals(caseData, { year: state.year })[v.id] || { trips: 0, miles: 0, business: 0, personal: 0 };
    const tr = V.trips(caseData).filter(t => t.vehicleId === v.id && (!state.year || t.on.startsWith(state.year))).sort((a, b) => b.on.localeCompare(a.on));
    body = `<p class="vl-meta">${e([v.make, v.model].filter(Boolean).join(" "))}${v.serial ? ` · VIN ${e(v.serial)}` : ""}${v.bought ? ` · bought ${e(v.bought)}` : ""}</p>
      <h4>Service and repairs</h4>
      <ul class="vl-list">${log.slice(0, 40).map(x => `<li><span><strong>${e(x.date)}</strong> · ${e((Equipment.LOG_KINDS.find(k => k.id === x.what) || {}).label || x.what)} · ${e(x.text)}${x.hours ? ` · ${e(x.hours)} mi` : ""}${x.cost ? ` · $${(x.cost / 100).toFixed(2)}` : ""}</span></li>`).join("") || `<li class="vl-empty">None yet.</li>`}</ul>
      <div class="vl-add"><input type="date" class="field-input" id="vlDate" value="${today}" aria-label="Service date"><select class="field-input" id="vlWhat" aria-label="Service kind">${Equipment.LOG_KINDS.map(k => `<option value="${k.id}">${e(k.label)}</option>`).join("")}</select><input class="field-input vl-wide" id="vlText" placeholder="Work done, from the repair order" aria-label="Work done"><input class="field-input" id="vlOdo" inputmode="numeric" placeholder="Odometer" aria-label="Odometer"><input class="field-input" id="vlCost" inputmode="decimal" placeholder="Cost ($)" aria-label="Cost"><button type="button" class="btn btn-sm" data-vl-act="log">Add to log</button></div>
      <h4>Trips</h4>
      <div class="vl-years" role="group" aria-label="Year"><button type="button" class="btn btn-sm${state.year ? "" : " is-active"}" data-vl-year="">All years</button>${years.map(y => `<button type="button" class="btn btn-sm${state.year === y ? " is-active" : ""}" data-vl-year="${y}">${y}</button>`).join("")}</div>
      <p class="vl-summary">${tot.trips} trip${tot.trips === 1 ? "" : "s"} · ${tot.miles} miles (${tot.business} business, ${tot.personal} personal)</p>
      <ul class="vl-list">${tr.slice(0, 40).map(t => `<li><span><strong>${e(t.on)}</strong> · ${t.miles} mi${t.from || t.to ? ` · ${e(t.from)} → ${e(t.to)}` : ""}${t.purpose ? ` · ${e(t.purpose)}` : ""}${t.business ? " · business" : ""}</span><button type="button" class="btn btn-sm" data-vl-del="${e(t.id)}" aria-label="Remove trip ${e(t.on)}">Remove</button></li>`).join("") || `<li class="vl-empty">None yet.</li>`}</ul>
      <div class="vl-add"><input type="date" class="field-input" id="vlOn" value="${today}" aria-label="Trip date"><input class="field-input" id="vlStart" inputmode="numeric" placeholder="Start odometer" aria-label="Start odometer"><input class="field-input" id="vlEnd" inputmode="numeric" placeholder="End odometer" aria-label="End odometer"><input class="field-input" id="vlMiles" inputmode="decimal" placeholder="or miles" aria-label="Trip miles"><input class="field-input" id="vlFrom" placeholder="From" aria-label="Trip from"><input class="field-input" id="vlTo" placeholder="To" aria-label="Trip to"><input class="field-input vl-wide" id="vlPurpose" placeholder="Purpose" aria-label="Trip purpose"><label class="vl-check"><input type="checkbox" id="vlBiz"> Business</label><button type="button" class="btn btn-sm" data-vl-act="trip">Add trip</button></div>
      <div class="vl-actions"><button type="button" class="btn btn-primary" data-vl-act="history">Print service history</button><button type="button" class="btn" data-vl-act="csv">Download trips (CSV)</button></div>`;
  }
  wrap.innerHTML = `
    <p class="field-hint">Keep every repair order and the odometer reading. Vehicles come from Records → Equipment.</p>
    <div class="vl-pick">${list.length ? `<label>Vehicle <select class="field-input" id="vlPick">${list.map(x => `<option value="${e(x.id)}"${x.id === state.pick ? " selected" : ""}>${e(x.name)}</option>`).join("")}</select></label>` : ""}
      <input class="field-input" id="vlName" placeholder="New vehicle, like 2018 Ford F-150" aria-label="New vehicle"><input class="field-input" id="vlVin" placeholder="VIN" aria-label="New vehicle VIN"><button type="button" class="btn btn-sm" data-vl-act="vehicle">Add vehicle</button></div>
    ${body}
    <div class="vl-warn">${V.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openVehicleLog = async function openVehicleLog() {
  const V = VehicleLog, wrap = document.createElement("div"), state = { pick: "", year: "" };
  wrap.className = "vehicle-log";
  const draw = () => renderVehicleLog(wrap, state);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); renderDeadlines?.(); draw(); return true; };
  draw();
  wrap.addEventListener("change", ev => { if (ev.target.id === "vlPick") { state.pick = ev.target.value; draw(); } });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const v = id => wrap.querySelector(`#${id}`)?.value || "", act = b.dataset.vlAct;
    if (act === "vehicle") { const r = addEquipment({ name: v("vlName"), kind: "vehicle", serial: v("vlVin") }); if (r.item) state.pick = r.item.id; done(r); }
    else if (act === "log") done(logEquipment(state.pick, { date: v("vlDate"), what: v("vlWhat"), text: v("vlText"), hours: v("vlOdo"), cost: v("vlCost") }));
    else if (act === "trip") done(V.addTrip(caseData, { vehicleId: state.pick, on: v("vlOn"), start: v("vlStart"), end: v("vlEnd"), miles: v("vlMiles"), from: v("vlFrom"), to: v("vlTo"), purpose: v("vlPurpose"), business: wrap.querySelector("#vlBiz").checked }));
    else if (act === "history") { const r = draftVehicleHistory(state.pick, { year: state.year }); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (act === "csv") downloadVehicleTrips(state.year);
    else if ("vlYear" in b.dataset) { state.year = b.dataset.vlYear; draw(); }
    else if (b.dataset.vlDel) done(V.removeTrip(caseData, b.dataset.vlDel));
  });
  await openDialog({ title: "Vehicle log", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
