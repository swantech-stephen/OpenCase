// Farm log, a companion app (#1181), served at /companion/companion-farmlog.js for companion.html. Made in the field:
// one tap for the kind of entry (spray, plant, fertilize, harvest, an animal treatment, damage, other), then the field
// or the animals, the product and amounts where they apply, a photo and a note. In SuperSuit, accepting it adds to
// Fields and animals, and a spray to Pesticide records too. The farm's fields, animals and products come with the
// app's settings and are kept on the phone for no signal. It keeps the record; it doesn't say what a rule requires.
// Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const F = CompanionApps.FARM;
  const store = `companion-${Companion.token}`;
  const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(`${store}-${k}`)) || fallback; } catch { return fallback; } };
  const write = (k, v) => { try { localStorage.setItem(`${store}-${k}`, JSON.stringify(v)); } catch { /* private mode */ } };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = n => String(n).padStart(2, "0");
  const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  let farm = read("farm", { fields: [], animals: [], products: [] });
  let last = read("last", {});           // the field, crop and product used last, to save typing
  let entry = "", files = [];

  box.innerHTML = `
    <fieldset class="ex-pick"><legend>What did you do</legend>
      <div class="fm-kinds" role="radiogroup" aria-label="What did you do">${Object.entries(F.ENTRIES).map(([k, l]) => `<label class="ex-choice"><input type="radio" name="fmKind" value="${k}"><span>${esc(l)}</span></label>`).join("")}</div>
    </fieldset>
    <div id="fmForm" hidden>
      <div id="fmFieldPart">
        <label class="sc-field" id="fmPickWrap">Field <select id="fmPick"></select></label>
        <label class="sc-field" id="fmNameWrap">Field <input type="text" id="fmName" maxlength="120" autocomplete="off" placeholder="North 40"></label>
        <label class="sc-field" id="fmCropWrap">Crop <input type="text" id="fmCrop" maxlength="80" autocomplete="off" placeholder="Corn"></label>
      </div>
      <div id="fmAnimalPart">
        <label class="sc-field" id="fmGroupWrap">Animals <select id="fmGroup"></select></label>
        <label class="sc-field" id="fmTagsWrap">Tags <input type="text" id="fmTags" maxlength="200" autocomplete="off" placeholder="12, 14, 15"></label>
      </div>
      <div id="fmProductPart">
        <label class="sc-field">Product <input type="text" id="fmProduct" maxlength="120" autocomplete="off" list="fmProducts" placeholder="Brand name from the label"></label>
        <datalist id="fmProducts"></datalist>
        <label class="sc-field" id="fmEpaWrap">EPA reg. no. <input type="text" id="fmEpa" maxlength="40" autocomplete="off" placeholder="From the label"></label>
      </div>
      <div class="sc-row" id="fmAmountPart"><label class="sc-field">Rate <input type="text" id="fmRate" maxlength="40" autocomplete="off" placeholder="1 qt/acre"></label><label class="sc-field">Total amount <input type="text" id="fmAmount" maxlength="40" autocomplete="off" placeholder="40 qt"></label></div>
      <label class="sc-field" id="fmAcresWrap">Acres <input type="text" id="fmAcres" inputmode="decimal" maxlength="10" autocomplete="off"></label>
      <div class="sc-row" id="fmWeatherPart"><label class="sc-field">Wind <input type="text" id="fmWind" maxlength="40" autocomplete="off" placeholder="5 mph SW"></label><label class="sc-field">Temperature <input type="text" id="fmTemp" maxlength="40" autocomplete="off" placeholder="72°F"></label></div>
      <label class="sc-field" id="fmYieldWrap">Yield <input type="text" id="fmYield" maxlength="80" autocomplete="off" placeholder="180 bu/acre, 42 round bales"></label>
      <div id="fmTreatPart"><div class="sc-row"><label class="sc-field">Dose <input type="text" id="fmDose" maxlength="40" autocomplete="off" placeholder="10 mL"></label><label class="sc-field">Route <input type="text" id="fmRoute" maxlength="40" autocomplete="off" placeholder="Under the skin"></label></div>
        <div class="sc-row"><label class="sc-field">Meat withdrawal (days) <input type="text" id="fmMeat" inputmode="numeric" maxlength="4" autocomplete="off"></label><label class="sc-field">Milk withdrawal (days) <input type="text" id="fmMilk" inputmode="numeric" maxlength="4" autocomplete="off"></label></div>
        <p class="phone-upload-note">Take the withdrawal days from the label or your veterinarian's instructions.</p></div>
      <div class="sc-row"><label class="sc-field">Day <input type="date" id="fmOn"></label><label class="sc-field">Time <input type="time" id="fmTime"></label></div>
      <label class="sc-field">Note <textarea id="fmNote" rows="3" maxlength="2000"></textarea></label>
      <label class="phone-upload-button">Take a photo<input type="file" id="fmShot" accept="image/*" capture="environment" hidden></label>
      <p id="fmCount" class="phone-upload-note" hidden></p>
      <p id="fmError" class="phone-upload-note" role="alert" hidden></p>
      <button type="button" id="fmSave" class="phone-upload-button phone-upload-primary sc-save">Save to SuperSuit</button>
    </div>
    <p class="phone-upload-note">Works with no signal: it saves here and sends when you're back. It keeps your record; check your labels and rules for what they require.</p>`;
  const $ = id => document.getElementById(id);
  const show = (id, on) => { $(id).hidden = !on; };
  const say = msg => { $("fmError").textContent = msg; $("fmError").hidden = !msg; };
  const counted = () => { $("fmCount").textContent = files.length ? `${files.length} photo${files.length === 1 ? "" : "s"} attached ✓` : ""; $("fmCount").hidden = !files.length; };
  const fieldOf = id => farm.fields.find(f => f.id === id);
  const cropFor = id => (id && last.crops && last.crops[id]) || "";   // the crop last logged on that field

  function drawLists() {
    const fl = farm.fields;
    $("fmPick").innerHTML = `${fl.map(f => `<option value="${esc(f.id)}">${esc(f.name)}${f.acres ? ` (${f.acres} ac)` : ""}</option>`).join("")}<option value="">Another field…</option>`;
    if (last.fieldId && fieldOf(last.fieldId)) $("fmPick").value = last.fieldId;
    const species = {};
    for (const a of farm.animals) if (a.species) species[a.species] = (species[a.species] || 0) + 1;
    $("fmGroup").innerHTML = `${Object.entries(species).map(([s, n]) => `<option value="${esc(s)}">All ${esc(s)} (${n})</option>`).join("")}<option value="">Some animals, by tag…</option>`;
    const use = entry === "treat" ? "animal" : "field";
    $("fmProducts").innerHTML = farm.products.filter(p => p.use === use).map(p => `<option value="${esc(p.name)}"></option>`).join("");
  }
  function drawForm() {
    const isField = entry !== "treat";
    show("fmForm", !!entry);
    show("fmFieldPart", isField);
    show("fmPickWrap", isField && farm.fields.length > 0);
    show("fmNameWrap", isField && (!farm.fields.length || !$("fmPick").value));
    show("fmCropWrap", ["spray", "plant", "fertilize", "harvest", "damage"].includes(entry));
    show("fmAnimalPart", !isField);
    const groups = $("fmGroup").options.length > 1;
    show("fmGroupWrap", !isField && groups);
    show("fmTagsWrap", !isField && (!groups || !$("fmGroup").value));
    show("fmProductPart", ["spray", "fertilize", "treat", "plant"].includes(entry));
    show("fmEpaWrap", entry === "spray");
    show("fmAmountPart", ["spray", "fertilize", "plant"].includes(entry));
    show("fmAcresWrap", ["spray", "fertilize", "plant"].includes(entry));
    show("fmWeatherPart", entry === "spray");
    show("fmYieldWrap", entry === "harvest");
    show("fmTreatPart", entry === "treat");
    const f = fieldOf($("fmPick").value);
    if (f && !$("fmAcres").value && f.acres) $("fmAcres").placeholder = String(f.acres);
  }
  function reset() {
    for (const id of ["fmName", "fmTags", "fmProduct", "fmEpa", "fmRate", "fmAmount", "fmAcres", "fmWind", "fmTemp", "fmYield", "fmDose", "fmRoute", "fmMeat", "fmMilk", "fmNote"]) $(id).value = "";
    $("fmCrop").value = cropFor($("fmPick").value);
    $("fmOn").value = CompanionApps.localDay();
    $("fmTime").value = nowTime();
    files = []; counted(); say("");
  }

  box.addEventListener("change", ev => {
    const t = ev.target;
    if (t.name === "fmKind") { entry = t.value; drawLists(); drawForm(); say(""); }
    else if (t.id === "fmPick") { $("fmCrop").value = cropFor(t.value); drawForm(); }
    else if (t.id === "fmGroup") drawForm();
    else if (t.id === "fmProduct") { const p = farm.products.find(x => x.name.toLowerCase() === t.value.trim().toLowerCase()); if (p && p.epaReg && !$("fmEpa").value) $("fmEpa").value = p.epaReg; }
  });
  box.addEventListener("input", () => say(""));
  $("fmShot").addEventListener("change", ev => {
    const f = ev.target.files[0]; ev.target.value = "";
    if (f && files.length < 4) files.push(new File([f], f.name || `Photo ${files.length + 1}.jpg`, { type: f.type || "image/jpeg" }));
    counted();
  });
  $("fmSave").addEventListener("click", async () => {
    if (!entry) return say("Pick what you did first.");
    const v = id => $(id).value.trim();
    const meta = { entry, on: $("fmOn").value || CompanionApps.localDay(), time: $("fmTime").value || "" };
    if (entry === "treat") {
      meta.group = $("fmGroupWrap").hidden ? "" : $("fmGroup").value;
      meta.tags = meta.group ? "" : v("fmTags");
      if (!meta.group && !meta.tags) return say("Which animals? Type their tags.");
      if (!v("fmProduct")) return say("Name the product given.");
      for (const [k, id] of [["dose", "fmDose"], ["route", "fmRoute"]]) meta[k] = v(id);
      for (const [k, id] of [["meatDays", "fmMeat"], ["milkDays", "fmMilk"]]) { if (v(id) && !/^\d{1,4}$/.test(v(id))) return say("Type the withdrawal days as a number."); meta[k] = v(id); }
    } else {
      const f = !$("fmPickWrap").hidden && $("fmPick").value ? fieldOf($("fmPick").value) : null;
      meta.fieldId = f ? f.id : "";
      meta.field = f ? f.name : v("fmName");
      if (!meta.field) return say("Which field?");
      meta.crop = $("fmCropWrap").hidden ? "" : v("fmCrop");
      if ((entry === "spray" || entry === "fertilize") && !v("fmProduct")) return say("Name the product applied.");
      if ((entry === "damage" || entry === "other") && !v("fmNote") && !files.length) return say("Say what happened, or take a photo.");
      if (v("fmAcres") && !/^\d+(\.\d+)?$/.test(v("fmAcres"))) return say("Type the acres as a number, like 40 or 12.5.");
      meta.acres = v("fmAcres") || (f && f.acres && ["spray", "fertilize", "plant"].includes(entry) ? String(f.acres) : "");
      if (entry === "harvest") meta.yieldText = v("fmYield");
      if (entry === "spray") { meta.epaReg = v("fmEpa"); meta.wind = v("fmWind"); meta.temp = v("fmTemp"); }
      if (["spray", "fertilize", "plant"].includes(entry)) { meta.rate = v("fmRate"); meta.amount = v("fmAmount"); }
    }
    if (!$("fmProductPart").hidden) meta.product = v("fmProduct");
    const note = v("fmNote");
    last = { fieldId: meta.fieldId || last.fieldId || "", crops: { ...(last.crops || {}), ...(meta.fieldId && meta.crop ? { [meta.fieldId]: meta.crop } : {}) } };
    write("last", last);
    const title = `${F.ENTRIES[entry]}: ${entry === "treat" ? (meta.group ? `all ${meta.group}` : meta.tags) : meta.field}${meta.product ? `, ${meta.product}` : ""} (${meta.on})`;
    const sending = files;
    reset();
    $("fmSave").disabled = true;
    await Companion.save({ kind: "farm", title, text: note, meta }, sending);
    $("fmSave").disabled = false;
  });

  // The farm's fields, animals and products, set in SuperSuit, kept for when there's no signal
  fetch(`/api/a/${Companion.token}/ping`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(out => {
    if (!out || !out.config || !Array.isArray(out.config.fields)) return;
    farm = { fields: out.config.fields, animals: out.config.animals || [], products: out.config.products || [] };
    write("farm", farm);
    drawLists(); drawForm();
  }).catch(() => {});
  reset();
  drawLists();
  drawForm();
})();
