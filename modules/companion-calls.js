// Call notes, a companion app (#1179), served at /companion/companion-calls.js for companion.html. Right after a phone
// call: who called whom, the number, when it started and about how long it lasted, what was said, and anything promised
// with the date it was promised by; a screenshot of the call log if the person likes. In SuperSuit, accepting it adds
// the call to Correspondence, and a promise to the calendar. It keeps the person's notes; it doesn't record the call.
// Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const pad = n => String(n).padStart(2, "0");
  const nowTime = () => { const d = new Date(Date.now() - 5 * 60000); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  box.innerHTML = `
    <fieldset class="ex-pick"><legend>Who called</legend>
      <div class="ex-row" role="radiogroup" aria-label="Who called"><label class="ex-choice"><input type="radio" name="clDir" value="they" checked><span>They called me</span></label><label class="ex-choice"><input type="radio" name="clDir" value="me"><span>I called them</span></label></div>
    </fieldset>
    <label class="sc-field">Who was it <input type="text" id="clWith" maxlength="200" autocomplete="off" placeholder="Landlord, Dana at Acme Insurance"></label>
    <label class="sc-field">Their number (optional) <input type="tel" id="clPhone" maxlength="40" autocomplete="off"></label>
    <div class="ex-when"><label class="sc-field">Day <input type="date" id="clOn"></label><label class="sc-field">Started <input type="time" id="clTime"></label><label class="sc-field">Minutes <input type="text" id="clMin" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="10"></label></div>
    <label class="sc-field">What they said, what you said <textarea id="clNote" rows="6" maxlength="8000" placeholder="She said the check was mailed on the 3rd. I asked for the tracking number."></textarea></label>
    <label class="sc-field">Anything they promised (optional) <input type="text" id="clProm" maxlength="1000" autocomplete="off" placeholder="Call back with the tracking number"></label>
    <label class="sc-field" id="clByWrap" hidden>Promised by <input type="date" id="clBy"></label>
    <label class="phone-upload-button">Screenshot of the call log (optional)<input type="file" id="clShot" accept="image/*" hidden></label>
    <p id="clCount" class="phone-upload-note" hidden></p>
    <p id="clError" class="phone-upload-note" role="alert" hidden></p>
    <button type="button" id="clSave" class="phone-upload-button phone-upload-primary sc-save">Save to SuperSuit</button>
    <p class="phone-upload-note">Write it down while it's fresh: the closer to the call, the better the record.</p>`;
  const $ = id => document.getElementById(id);
  let files = [];
  const say = msg => { $("clError").textContent = msg; $("clError").hidden = !msg; };
  const counted = () => { $("clCount").textContent = files.length ? `${files.length} screenshot${files.length === 1 ? "" : "s"} attached ✓` : ""; $("clCount").hidden = !files.length; };
  const reset = () => { $("clOn").value = CompanionApps.localDay(); $("clTime").value = nowTime(); };
  $("clShot").addEventListener("change", ev => {
    const f = ev.target.files[0]; ev.target.value = "";
    if (f && files.length < 2) files.push(new File([f], f.name || `Screenshot ${files.length + 1}.png`, { type: f.type || "image/png" }));
    counted();
  });
  $("clProm").addEventListener("input", () => { $("clByWrap").hidden = !$("clProm").value.trim(); });
  box.addEventListener("input", () => say(""));
  reset();
  $("clSave").addEventListener("click", async () => {
    const note = $("clNote").value.trim(), withWho = $("clWith").value.trim(), phone = $("clPhone").value.trim(), min = $("clMin").value.trim();
    if (!note) return say("Write what was said first, even a line.");
    if (!withWho && !phone) return say("Who was it? A name or the number.");
    if (min && !/^\d{1,4}$/.test(min)) return say("Type the minutes as a number, like 10.");
    const promised = $("clProm").value.trim();
    const dir = (document.querySelector('input[name="clDir"]:checked') || {}).value === "me" ? "me" : "they";
    const meta = { direction: dir, with: withWho, phone, on: $("clOn").value || CompanionApps.localDay(), time: $("clTime").value || "", minutes: min, promised, promisedBy: promised ? $("clBy").value : "" };
    const sending = files;
    files = [];
    for (const id of ["clWith", "clPhone", "clMin", "clNote", "clProm", "clBy"]) $(id).value = "";
    $("clByWrap").hidden = true;
    counted();
    reset();
    say("");
    $("clSave").disabled = true;
    await Companion.save({ kind: "call", title: `Call ${dir === "me" ? "to" : "from"} ${withWho || phone}, ${meta.on}${meta.time ? ` ${meta.time}` : ""}`, text: note, meta }, sending);
    $("clSave").disabled = false;
  });
})();
