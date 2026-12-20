// Exchange log, a companion app (#1173), served at /companion/companion-exchange.js for companion.html. At a
// parenting-time exchange the person taps what happened (on time, late, a no-show, changed by agreement), whose time it
// was, who did the hand-off, and adds a note and a photo. "Add where I am" (the shared switch) adds the place. In
// SuperSuit, accepting it adds an entry to the parenting time log. It records what happened, nothing more.
// Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const key = `companion-${Companion.token}`;
  let names = {};
  try { names = JSON.parse(localStorage.getItem(`${key}-names`)) || {}; } catch { /* private mode */ }
  let them = "";
  const setThem = () => { them = names.them ? `${names.them}'s time` : "The other parent's time"; const sp = box.querySelector(".ex-who span"); if (sp) sp.textContent = them; };
  const nowTime = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const OUT = CompanionApps.EXCHANGE_OUTCOMES;
  box.innerHTML = `
    <fieldset class="ex-pick"><legend>What happened</legend>
      <div class="ex-row" role="radiogroup" aria-label="What happened">${Object.entries(OUT).map(([k, l]) => `<label class="ex-choice ex-${k}"><input type="radio" name="exOut" value="${k}"><span>${l}</span></label>`).join("")}</div>
    </fieldset>
    <label class="sc-field" id="exLateWrap" hidden>Minutes late <input type="text" id="exLate" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="25"></label>
    <fieldset class="ex-pick"><legend>Whose time was starting</legend>
      <div class="ex-row ex-who" role="radiogroup" aria-label="Whose time"><label class="ex-choice"><input type="radio" name="exWho" value="them" checked><span></span></label><label class="ex-choice"><input type="radio" name="exWho" value="us"><span>My time</span></label></div>
    </fieldset>
    <div class="ex-when"><label class="sc-field">Day <input type="date" id="exOn"></label><label class="sc-field">Time <input type="time" id="exTime"></label></div>
    <label class="sc-field">Who did the hand-off <input type="text" id="exHand" maxlength="200" autocomplete="off" placeholder="Grandmother dropped off"></label>
    <label class="sc-field">What happened, in a few words <textarea id="exNote" rows="3" maxlength="4000" placeholder="Texted at 5:40 that he was running late"></textarea></label>
    <label class="phone-upload-button">Photo (the place, the car, a text on screen)<input type="file" id="exPhoto" accept="image/*" capture="environment" hidden></label>
    <p id="exCount" class="phone-upload-note" hidden></p>
    <p id="exError" class="phone-upload-note" role="alert" hidden></p>
    <button type="button" id="exSave" class="phone-upload-button phone-upload-primary sc-save">Save to SuperSuit</button>`;
  const $ = id => document.getElementById(id);
  setThem();
  let files = [];
  const say = msg => { $("exError").textContent = msg; $("exError").hidden = !msg; };
  const counted = () => { $("exCount").textContent = files.length ? `${files.length} photo${files.length === 1 ? "" : "s"} attached ✓` : ""; $("exCount").hidden = !files.length; };
  const picked = name => (document.querySelector(`input[name="${name}"]:checked`) || {}).value || "";
  const reset = () => { $("exOn").value = CompanionApps.localDay(); $("exTime").value = nowTime(); };
  $("exPhoto").addEventListener("change", ev => {
    const f = ev.target.files[0]; ev.target.value = "";
    if (f && files.length < 4) files.push(new File([f], f.name || `Photo ${files.length + 1}.jpg`, { type: f.type || "image/jpeg" }));
    counted();
  });
  box.addEventListener("change", ev => { if (ev.target.name === "exOut") $("exLateWrap").hidden = ev.target.value !== "late"; });
  box.addEventListener("input", () => say(""));
  reset();
  // The parents' names, set in SuperSuit, kept for when there's no signal
  fetch(`/api/a/${Companion.token}/ping`, { cache: "no-store" }).then(x => (x.ok ? x.json() : null)).then(out => {
    if (!out || !out.config || typeof out.config !== "object") return;
    names = { us: out.config.us || "", them: out.config.them || "" };
    try { localStorage.setItem(`${key}-names`, JSON.stringify(names)); } catch { /* private mode */ }
    setThem();
  }).catch(() => {});

  $("exSave").addEventListener("click", async () => {
    const outcome = picked("exOut");
    if (!outcome) return say("Tap what happened first.");
    const lateText = $("exLate").value.trim();
    if (outcome === "late" && lateText && !/^\d{1,4}$/.test(lateText)) return say("Type the minutes late as a number, like 25.");
    const meta = { on: $("exOn").value || CompanionApps.localDay(), time: $("exTime").value || "", who: picked("exWho") || "them", outcome,
      minutesLate: outcome === "late" && lateText ? lateText : "", handoff: $("exHand").value.trim() };
    say("");
    $("exSave").disabled = true;
    const whose = meta.who === "us" ? "my time" : names.them ? `${names.them}'s time` : "the other parent's time";
    await Companion.save({ kind: "exchange", title: `Exchange ${meta.on}: ${OUT[outcome].toLowerCase()} (${whose})`, text: $("exNote").value.trim(), meta }, files);
    files = [];
    for (const id of ["exLate", "exHand", "exNote"]) $(id).value = "";
    document.querySelectorAll('input[name="exOut"]').forEach(r => { r.checked = false; });
    $("exLateWrap").hidden = true;
    reset();
    counted();
    $("exSave").disabled = false;
  });
})();
