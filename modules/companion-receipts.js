// Receipts, a companion app, served at /companion/companion-receipts.js for companion.html. When the person pays for
// something (or is paid), they snap the receipt or bill and type the amount; in SuperSuit, accepting it adds the photo
// as evidence and a line in Payments cited to it, sorted into an expense category for the year's totals. Waits on
// the phone with no signal like the other apps. Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  box.innerHTML = `
    <div class="ml-way" role="radiogroup" aria-label="Which way the money went">
      <label class="ml-choice"><input type="radio" name="rcDir" value="out" checked><span>I paid</span><small>A receipt, a bill I paid</small></label>
      <label class="ml-choice"><input type="radio" name="rcDir" value="in"><span>I got paid</span><small>A sale, a check, a deposit</small></label>
    </div>
    <div class="sc-row">
      <label class="phone-upload-button">Photo of the receipt<input type="file" id="rcPhoto" accept="image/*" capture="environment" hidden></label>
      <label class="phone-upload-button">Pick a photo or PDF<input type="file" id="rcPick" accept="image/*,application/pdf" multiple hidden></label>
    </div>
    <p id="rcCount" class="phone-upload-note" hidden></p>
    <label class="sc-field">Amount <input type="text" id="rcAmount" inputmode="decimal" maxlength="20" autocomplete="off" placeholder="42.10, or empty to read it off the photo"></label>
    <label class="sc-field"><span id="rcWhoLabel">Paid to</span> <input type="text" id="rcVendor" maxlength="200" placeholder="A store, a person, a company"></label>
    <label class="sc-field">What for (optional) <input type="text" id="rcWhat" maxlength="200" placeholder="Fence posts, vet visit, filing fee"></label>
    <label class="sc-field">The day <input type="date" id="rcOn"></label>
    <p id="rcError" class="phone-upload-note" role="alert" hidden></p>
    <button type="button" id="rcSave" class="phone-upload-button phone-upload-primary sc-save">Save to SuperSuit</button>
    <p class="phone-upload-note">Keep the paper receipt too, until you no longer need it.</p>`;
  const $ = id => document.getElementById(id);
  let files = [];
  const dir = () => (document.querySelector('input[name="rcDir"]:checked') || {}).value || "out";

  function relabel() { $("rcWhoLabel").textContent = dir() === "in" ? "Paid by" : "Paid to"; }
  function counted() {
    $("rcCount").textContent = `${files.length} photo${files.length === 1 ? "" : "s"} attached ✓`;
    $("rcCount").hidden = !files.length;
  }
  function add(list) {
    for (const f of list) if (files.length < 4) files.push(new File([f], f.name || "Receipt.jpg", { type: f.type || "image/jpeg" }));
    counted();
  }
  const say = msg => { $("rcError").textContent = msg; $("rcError").hidden = !msg; };
  document.querySelectorAll('input[name="rcDir"]').forEach(r => r.addEventListener("change", relabel));
  $("rcAmount").addEventListener("input", () => say(""));
  for (const id of ["rcPhoto", "rcPick"]) $(id).addEventListener("change", ev => { add([...ev.target.files]); ev.target.value = ""; });
  $("rcOn").value = CompanionApps.localDay();

  $("rcSave").addEventListener("click", async () => {
    const amount = $("rcAmount").value.trim();
    // With a photo the amount can be left for SuperSuit to read off it
    if (!CompanionApps.receiptCents(amount) && !(files.length && !amount)) { say(files.length ? "That isn't an amount. Type it like 42.10, or leave it empty to read it off the photo." : "Type the amount, like 42.10, or add a photo of the receipt."); $("rcAmount").focus(); return; }
    say("");
    const meta = { direction: dir(), amount, on: $("rcOn").value, vendor: $("rcVendor").value.trim() };
    $("rcSave").disabled = true;
    await Companion.save({ kind: "receipt", title: $("rcWhat").value.trim() || (dir() === "in" ? "Money in" : "Receipt"), text: "", meta }, files);
    files = [];
    for (const id of ["rcAmount", "rcVendor", "rcWhat"]) $(id).value = "";
    $("rcOn").value = CompanionApps.localDay();
    counted();
    $("rcSave").disabled = false;
  });
  relabel();
})();
