// Care visits, a companion app (#1236), served at /companion/companion-care.js for companion.html. After each
// appointment: the day, who it was with (the providers already in the case are offered), the kind of care, what was
// done, the next appointment, what was paid and the miles driven, with a photo of the visit summary or receipt. In
// SuperSuit, accepting it adds the visit to the record of care (care-visits.js); the photo becomes evidence, the
// payment goes to Payments, the miles to the vehicle log and the next appointment to the calendar.
// Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const key = `companion-${Companion.token}`;
  const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(`${key}-${k}`)) || fallback; } catch { return fallback; } };
  const write = (k, v) => { try { localStorage.setItem(`${key}-${k}`, JSON.stringify(v)); } catch { /* private mode */ } };
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const KINDS = [["doctor", "Doctor"], ["specialist", "Specialist"], ["pt", "Physical therapy"], ["chiro", "Chiropractor"], ["er", "Emergency room"], ["urgent", "Urgent care"],
    ["imaging", "Imaging (X-ray, MRI, CT)"], ["surgery", "Surgery or procedure"], ["counseling", "Counseling"], ["dentist", "Dentist"], ["pharmacy", "Pharmacy"], ["other", "Other"]];
  let cfg = read("care", { providers: [] });

  box.innerHTML = `
    <label class="sc-field">The day <input type="date" id="cvOn"></label>
    <label class="sc-field">Who did you see? <input type="text" id="cvProvider" list="cvProviders" maxlength="160" autocomplete="off" placeholder="Valley Physical Therapy"></label>
    <datalist id="cvProviders"></datalist>
    <label class="sc-field">Kind of care <select id="cvKind">${KINDS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select></label>
    <label class="sc-field">What was done <textarea id="cvWhat" rows="2" maxlength="600" placeholder="Evaluation, ultrasound on the left shoulder"></textarea></label>
    <fieldset class="cv-next"><legend>Next appointment</legend>
      <label class="sc-field">Day <input type="date" id="cvNextOn"></label>
      <label class="sc-field">Time <input type="time" id="cvNextTime"></label>
      <label class="sc-field">For <input type="text" id="cvNextWhat" maxlength="200" placeholder="Follow-up, MRI"></label>
    </fieldset>
    <label class="sc-field">I paid (copay, out of pocket) <input type="text" id="cvPaid" inputmode="decimal" maxlength="12" autocomplete="off" placeholder="40.00"></label>
    <label class="sc-field">Miles there and back <input type="text" id="cvMiles" inputmode="decimal" maxlength="7" autocomplete="off" placeholder="24"></label>
    <label class="sc-field">Anything else <textarea id="cvNote" rows="2" maxlength="2000"></textarea></label>
    <label class="phone-upload-button">Photo (visit summary, receipt)<input type="file" id="cvPhoto" accept="image/*" capture="environment" hidden></label>
    <p id="cvCount" class="phone-upload-note" hidden></p>
    <p id="cvError" class="phone-upload-note" role="alert" hidden></p>
    <button type="button" id="cvSave" class="phone-upload-button phone-upload-primary sc-save">Save to SuperSuit</button>`;
  const $ = id => document.getElementById(id);
  let files = [];
  const say = msg => { $("cvError").textContent = msg; $("cvError").hidden = !msg; };
  const counted = () => { $("cvCount").textContent = files.length ? `${files.length} photo${files.length === 1 ? "" : "s"} attached ✓` : ""; $("cvCount").hidden = !files.length; };
  // Providers from the case, and ones typed on this phone
  const fill = () => { $("cvProviders").innerHTML = [...new Set([...(cfg.providers || []), ...read("typed", [])])].map(n => `<option value="${esc(n)}"></option>`).join(""); };
  fill();
  $("cvOn").value = CompanionApps.localDay();
  $("cvPhoto").addEventListener("change", ev => {
    const f = ev.target.files[0]; ev.target.value = "";
    if (f && files.length < 4) files.push(new File([f], f.name || `Visit ${files.length + 1}.jpg`, { type: f.type || "image/jpeg" }));
    counted();
  });
  box.addEventListener("input", () => say(""));

  $("cvSave").addEventListener("click", async () => {
    const provider = $("cvProvider").value.trim();
    if (!provider) return say("Who did you see? Type the doctor's or clinic's name.");
    const num = (id, max) => { const t = $(id).value.trim().replace(/[$,\s]/g, ""); if (!t) return ""; const n = Number(t); return Number.isFinite(n) && n >= 0 && n <= max ? String(n) : null; };
    const paid = num("cvPaid", 1e6), miles = num("cvMiles", 5000);
    if (paid === null) return say("Type what you paid as a number, like 40 or 40.00.");
    if (miles === null) return say("Type the miles as a number, like 24.");
    const kind = $("cvKind").value;
    const meta = { on: $("cvOn").value || CompanionApps.localDay(), provider, careKind: kind, what: $("cvWhat").value.trim(), nextOn: $("cvNextOn").value, nextTime: $("cvNextTime").value,
      nextWhat: $("cvNextWhat").value.trim(), paid, miles };
    say("");
    $("cvSave").disabled = true;
    const label = (KINDS.find(k => k[0] === kind) || [, "Visit"])[1];
    await Companion.save({ kind: "visit", title: `${label} visit: ${provider}, ${meta.on}`, text: $("cvNote").value.trim(), meta }, files);
    if (!(cfg.providers || []).includes(provider)) { write("typed", [...new Set([...read("typed", []), provider])].slice(-40)); fill(); }
    files = [];
    for (const id of ["cvProvider", "cvWhat", "cvNextOn", "cvNextTime", "cvNextWhat", "cvPaid", "cvMiles", "cvNote"]) $(id).value = "";
    $("cvKind").value = "doctor";
    $("cvOn").value = CompanionApps.localDay();
    counted();
    $("cvSave").disabled = false;
  });

  // The case's providers, kept for when there's no signal
  fetch(`/api/a/${Companion.token}/ping`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(out => {
    if (!out || !out.config) return;
    cfg = out.config;
    write("care", cfg);
    fill();
  }).catch(() => {});
})();
