// Recovery diary, a companion app (#1161), served at /companion/companion-diary.js for companion.html. Once a day the
// person taps how bad the pain was (0 to 10), how long they slept, whether they missed work or school, and writes what
// they couldn't do or needed help with and any care (appointments, medicine), with a photo if they like. In SuperSuit,
// accepting it adds the day to the recovery diary. It records what the person reports, nothing more.
// Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  box.innerHTML = `
    <label class="sc-field">The day <input type="date" id="rdOn"></label>
    <fieldset class="rd-pain-pick"><legend>Pain today, 0 is none and 10 is the worst</legend>
      <div class="rd-pain-row" role="radiogroup" aria-label="Pain from 0 to 10">${Array.from({ length: 11 }, (_, n) => `<label class="rd-pain-n"><input type="radio" name="rdPain" value="${n}"><span>${n}</span></label>`).join("")}</div>
    </fieldset>
    <label class="sc-field">Hours of sleep <input type="text" id="rdSleep" inputmode="decimal" maxlength="5" autocomplete="off" placeholder="6"></label>
    <label class="sc-check"><input type="checkbox" id="rdMissed"> I missed work or school today</label>
    <label class="sc-field">What I couldn't do <textarea id="rdCouldnt" rows="2" maxlength="1000" placeholder="Couldn't lift my daughter, couldn't drive"></textarea></label>
    <label class="sc-field">Who helped, and with what <textarea id="rdHelp" rows="2" maxlength="1000" placeholder="My brother did the feeding"></textarea></label>
    <label class="sc-field">Care today <input type="text" id="rdCare" maxlength="200" placeholder="Physical therapy, took ibuprofen"></label>
    <label class="sc-field">Anything else <textarea id="rdNote" rows="3" maxlength="4000"></textarea></label>
    <label class="phone-upload-button">Photo (a bruise, a brace, a pill bottle)<input type="file" id="rdPhoto" accept="image/*" capture="environment" hidden></label>
    <p id="rdCount" class="phone-upload-note" hidden></p>
    <p id="rdError" class="phone-upload-note" role="alert" hidden></p>
    <button type="button" id="rdSave" class="phone-upload-button phone-upload-primary sc-save">Save to SuperSuit</button>`;
  const $ = id => document.getElementById(id);
  let files = [];
  const say = msg => { $("rdError").textContent = msg; $("rdError").hidden = !msg; };
  const counted = () => { $("rdCount").textContent = files.length ? `${files.length} photo${files.length === 1 ? "" : "s"} attached ✓` : ""; $("rdCount").hidden = !files.length; };
  const pain = () => (document.querySelector('input[name="rdPain"]:checked') || {}).value;
  $("rdPhoto").addEventListener("change", ev => {
    const f = ev.target.files[0]; ev.target.value = "";
    if (f && files.length < 4) files.push(new File([f], f.name || `Photo ${files.length + 1}.jpg`, { type: f.type || "image/jpeg" }));
    counted();
  });
  box.addEventListener("input", () => say(""));
  $("rdOn").value = CompanionApps.localDay();

  $("rdSave").addEventListener("click", async () => {
    const sleepText = $("rdSleep").value.trim();
    const sleep = Number(sleepText.replace(",", "."));
    if (sleepText && !(Number.isFinite(sleep) && sleep >= 0 && sleep <= 24)) return say("Type the hours of sleep as a number, like 6 or 6.5.");
    const meta = { on: $("rdOn").value || CompanionApps.localDay(), pain: pain() ?? "", sleep: sleepText ? String(sleep) : "", missed: $("rdMissed").checked ? "yes" : "no",
      couldnt: $("rdCouldnt").value.trim(), help: $("rdHelp").value.trim(), care: $("rdCare").value.trim() };
    const note = $("rdNote").value.trim();
    if (meta.pain === "" && !sleepText && meta.missed === "no" && !meta.couldnt && !meta.help && !meta.care && !note && !files.length) return say("Tap a pain number or write something first.");
    say("");
    $("rdSave").disabled = true;
    await Companion.save({ kind: "diary", title: `Recovery diary, ${meta.on}`, text: note, meta }, files);
    files = [];
    for (const id of ["rdSleep", "rdCouldnt", "rdHelp", "rdCare", "rdNote"]) $(id).value = "";
    document.querySelectorAll('input[name="rdPain"]').forEach(r => { r.checked = false; });
    $("rdMissed").checked = false;
    $("rdOn").value = CompanionApps.localDay();
    counted();
    $("rdSave").disabled = false;
  });
})();
