// Mileage, a companion app, served at /companion/companion-mileage.js for companion.html. When the person drives for
// the case, the farm or work (a doctor's visit, a hauling run, a trip to court), they log the miles or the odometer
// readings, from where to where and why, with an odometer photo if they like. In SuperSuit, accepting it adds a trip to
// the vehicle log (Equipment). The case's vehicles come with the app's settings and are kept for no signal.
// Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const key = `companion-${Companion.token}`;
  const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(`${key}-${k}`)) || fallback; } catch { return fallback; } };
  const write = (k, v) => { try { localStorage.setItem(`${key}-${k}`, JSON.stringify(v)); } catch { /* private mode */ } };
  let vehicles = read("vehicles", []);
  box.innerHTML = `
    <label class="sc-field" id="miPickWrap">Vehicle <select id="miPick"></select></label>
    <label class="sc-field" id="miNameWrap">Vehicle <input type="text" id="miName" maxlength="80" placeholder="The truck, Ford F-150"></label>
    <div class="ml-way" role="radiogroup" aria-label="How to count the miles">
      <label class="ml-choice"><input type="radio" name="miHow" value="miles" checked><span>Miles</span><small>From the trip meter or a map</small></label>
      <label class="ml-choice"><input type="radio" name="miHow" value="odo"><span>Odometer</span><small>The reading at the start and the end</small></label>
    </div>
    <label class="sc-field" id="miMilesWrap">Miles <input type="text" id="miMiles" inputmode="decimal" maxlength="10" autocomplete="off" placeholder="42"></label>
    <div class="sc-row" id="miOdoWrap" hidden>
      <label class="sc-field">Start <input type="text" id="miStart" inputmode="decimal" maxlength="10" autocomplete="off" placeholder="81250"></label>
      <label class="sc-field">End <input type="text" id="miEnd" inputmode="decimal" maxlength="10" autocomplete="off" placeholder="81292"></label>
    </div>
    <label class="sc-field">From <input type="text" id="miFrom" maxlength="120" placeholder="Home"></label>
    <label class="sc-field">To <input type="text" id="miTo" maxlength="120" placeholder="The vet clinic, the courthouse"></label>
    <label class="sc-field">Why <input type="text" id="miWhy" maxlength="200" placeholder="Hauled cattle to the sale barn"></label>
    <label class="sc-field">The day <input type="date" id="miOn"></label>
    <label class="sc-check"><input type="checkbox" id="miBiz"> For work, the farm or a business</label>
    <label class="phone-upload-button">Photo of the odometer (optional)<input type="file" id="miPhoto" accept="image/*" capture="environment" hidden></label>
    <p id="miCount" class="phone-upload-note" hidden></p>
    <p id="miError" class="phone-upload-note" role="alert" hidden></p>
    <button type="button" id="miSave" class="phone-upload-button phone-upload-primary sc-save">Save to SuperSuit</button>`;
  const $ = id => document.getElementById(id);
  let files = [];
  const how = () => (document.querySelector('input[name="miHow"]:checked') || {}).value || "miles";
  const num = v => { const n = Number(String(v || "").replace(/[,\s]/g, "")); return Number.isFinite(n) ? n : NaN; };
  const say = msg => { $("miError").textContent = msg; $("miError").hidden = !msg; };

  function drawVehicles() {
    const known = vehicles.length > 0;
    $("miPick").innerHTML = vehicles.map(v => `<option value="${v.id}">${v.name.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]))}</option>`).join("") + `<option value="">Another vehicle…</option>`;
    $("miPickWrap").hidden = !known;
    $("miNameWrap").hidden = known && $("miPick").value !== "";
  }
  function counted() { $("miCount").textContent = files.length ? "Odometer photo attached ✓" : ""; $("miCount").hidden = !files.length; }
  $("miPick").addEventListener("change", () => { $("miNameWrap").hidden = $("miPick").value !== ""; });
  document.querySelectorAll('input[name="miHow"]').forEach(r => r.addEventListener("change", () => {
    $("miMilesWrap").hidden = how() !== "miles"; $("miOdoWrap").hidden = how() !== "odo"; say("");
  }));
  $("miPhoto").addEventListener("change", ev => { const f = ev.target.files[0]; ev.target.value = ""; if (f) files = [new File([f], f.name || "Odometer.jpg", { type: f.type || "image/jpeg" })]; counted(); });
  for (const id of ["miMiles", "miStart", "miEnd"]) $(id).addEventListener("input", () => say(""));
  $("miOn").value = CompanionApps.localDay();

  $("miSave").addEventListener("click", async () => {
    const meta = { on: $("miOn").value, from: $("miFrom").value.trim(), to: $("miTo").value.trim(), business: $("miBiz").checked ? "yes" : "no" };
    const picked = vehicles.find(v => v.id === $("miPick").value);
    if (picked) { meta.vehicleId = picked.id; meta.vehicle = picked.name; } else meta.vehicle = $("miName").value.trim();
    if (how() === "odo") {
      const a = num($("miStart").value), b = num($("miEnd").value);
      if (!(b > a) || b - a > 5000) return say("Type the odometer at the start and at the end (the end is the bigger number).");
      meta.start = String(a); meta.end = String(b);
    } else {
      const m = num($("miMiles").value);
      if (!(m > 0) || m > 5000) return say("Type the miles, like 42.");
      meta.miles = String(m);
    }
    say("");
    $("miSave").disabled = true;
    await Companion.save({ kind: "trip", title: $("miWhy").value.trim() || "Trip", text: "", meta }, files);
    files = [];
    for (const id of ["miMiles", "miStart", "miEnd", "miFrom", "miTo", "miWhy"]) $(id).value = "";
    $("miBiz").checked = false;
    $("miOn").value = CompanionApps.localDay();
    counted();
    $("miSave").disabled = false;
  });

  // The case's vehicles, set in SuperSuit, kept for when there's no signal
  fetch(`/api/a/${Companion.token}/ping`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(out => {
    if (!out || !out.config || !Array.isArray(out.config.vehicles)) return;
    vehicles = out.config.vehicles;
    write("vehicles", vehicles);
    drawVehicles();
  }).catch(() => {});
  drawVehicles();
})();
