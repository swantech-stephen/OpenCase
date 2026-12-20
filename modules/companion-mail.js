// Mail and service, a companion app (issue #1142), served at /companion/companion-mail.js for companion.html.
// Deadlines often run from the day a paper was mailed or served. When something comes in the mail (or is handed
// over), or when the person mails something, they log it here with a photo of the envelope, the certified-mail
// receipt or the green card. In SuperSuit, accepting it adds a service-log entry with the photo as its proof, reads
// the tracking number and postmark off the photo when they weren't typed, and shows the response deadline it starts
// (counted by the deadline rules) for the person to add. Waits on the phone with no signal like the other apps.
// Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const opts = list => list.map(([id, label]) => `<option value="${id}">${label}</option>`).join("");
  box.innerHTML = `
    <div class="ml-way" role="radiogroup" aria-label="Which way">
      <label class="ml-choice"><input type="radio" name="mlDir" value="on-us" checked><span>Something came</span><small>Mail, a paper handed to me, a notice</small></label>
      <label class="ml-choice"><input type="radio" name="mlDir" value="by-us"><span>I sent something</span><small>Mailed, handed over or e-filed</small></label>
    </div>
    <div class="sc-row">
      <label class="phone-upload-button">Photo of the envelope or receipt<input type="file" id="mlPhoto" accept="image/*" capture="environment" hidden></label>
      <label class="phone-upload-button">Pick a photo or PDF<input type="file" id="mlPick" accept="image/*,application/pdf" multiple hidden></label>
    </div>
    <p id="mlCount" class="phone-upload-note" hidden></p>
    <label class="sc-field">What it is <select id="mlKind">${opts(CompanionApps.MAIL_KINDS)}</select></label>
    <label class="sc-field">Its name (optional) <input type="text" id="mlTitle" maxlength="200" placeholder="Defendant's First Requests for Production"></label>
    <label class="sc-field"><span id="mlWhoLabel">Who sent it</span> <input type="text" id="mlParty" maxlength="200" placeholder="A person, company or lawyer"></label>
    <label class="sc-field">How <select id="mlMethod">${opts(CompanionApps.MAIL_METHODS)}</select></label>
    <label class="sc-field"><span id="mlOnLabel">The day it came</span> <input type="date" id="mlOn"></label>
    <label class="sc-field">Tracking number (optional) <input type="text" id="mlTracking" maxlength="60" inputmode="text" autocomplete="off" placeholder="Read off the photo if left empty"></label>
    <label class="sc-field">Note (optional) <input type="text" id="mlNote" maxlength="500" placeholder="Postmark date, who signed for it"></label>
    <button type="button" id="mlSave" class="phone-upload-button phone-upload-primary sc-save">Save to SuperSuit</button>
    <p class="phone-upload-note">Keep the envelope: the postmark can matter. The date a paper was served can start a deadline; SuperSuit shows the one it counts when you accept this.</p>`;
  const $ = id => document.getElementById(id);
  let files = [];
  const dir = () => (document.querySelector('input[name="mlDir"]:checked') || {}).value || "on-us";

  function relabel() {
    const sent = dir() === "by-us";
    $("mlWhoLabel").textContent = sent ? "Who it went to" : "Who sent it";
    $("mlOnLabel").textContent = sent ? "The day you sent it" : "The day it came";
  }
  function counted() {
    $("mlCount").textContent = `${files.length} photo${files.length === 1 ? "" : "s"} attached ✓`;
    $("mlCount").hidden = !files.length;
  }
  function add(list) {
    for (const f of list) if (files.length < 4) files.push(new File([f], f.name || "Photo.jpg", { type: f.type || "image/jpeg" }));
    counted();
  }
  document.querySelectorAll('input[name="mlDir"]').forEach(r => r.addEventListener("change", relabel));
  for (const id of ["mlPhoto", "mlPick"]) $(id).addEventListener("change", ev => { add([...ev.target.files]); ev.target.value = ""; });
  $("mlOn").value = CompanionApps.localDay();

  $("mlSave").addEventListener("click", async () => {
    const kindId = $("mlKind").value;
    const kindLabel = (CompanionApps.MAIL_KINDS.find(k => k[0] === kindId) || [, "Paper"])[1];
    const meta = { direction: dir(), paperKind: kindId, method: $("mlMethod").value, on: $("mlOn").value, party: $("mlParty").value.trim(), tracking: $("mlTracking").value.replace(/\s+/g, "").trim() };
    const title = $("mlTitle").value.trim() || kindLabel;
    $("mlSave").disabled = true;
    await Companion.save({ kind: "mail", title, text: $("mlNote").value.trim(), meta }, files);
    files = [];
    for (const id of ["mlTitle", "mlParty", "mlTracking", "mlNote"]) $(id).value = "";
    $("mlOn").value = CompanionApps.localDay();
    counted();
    $("mlSave").disabled = false;
  });
  relabel();
})();
