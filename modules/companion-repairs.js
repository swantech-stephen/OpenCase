// Repairs, a companion app (#1180), served at /companion/companion-repairs.js for companion.html. For a renter: each
// problem in the rental (room, what's wrong, since when, how serious) with photos; each time it was reported to the
// landlord and how; and each visit or check after: still broken, partly fixed or fixed. In SuperSuit, accepting each
// one adds it to Tenant repairs. Problems typed in SuperSuit come with the app's settings; problems made on the phone
// are kept here, so a report or visit can name either. Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const R = CompanionApps.REPAIR;
  const store = `companion-${Companion.token}`;
  const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(`${store}-${k}`)) || fallback; } catch { return fallback; } };
  const write = (k, v) => { try { localStorage.setItem(`${store}-${k}`, JSON.stringify(v)); } catch { /* private mode */ } };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let fromCase = read("case-problems", []);     // [{ id: "P3", what, room, key? }] from SuperSuit
  let mine = read("problems", []);              // [{ key: "r-…", what, room, on }] made on this phone
  let files = [], mode = "list", target = null;
  const opts = o => Object.entries(o).map(([k, l], i) => `<label class="ex-choice"><input type="radio" name="rpPick" value="${k}"${i === 0 ? " checked" : ""}><span>${esc(l)}</span></label>`).join("");
  const problems = () => [...fromCase.map(p => ({ key: p.id, what: p.what, room: p.room })), ...mine.filter(m => !fromCase.some(p => p.key === m.key))];
  const label = p => `${p.room ? `${p.room}: ` : ""}${p.what}`;

  box.innerHTML = `
    <div id="rpList"></div>
    <div id="rpForm" hidden>
      <p id="rpFor" class="rp-for"></p>
      <div id="rpNew">
        <label class="sc-field">Room or area <input type="text" id="rpRoom" maxlength="80" autocomplete="off" placeholder="Bathroom"></label>
        <label class="sc-field">What's wrong <input type="text" id="rpWhat" maxlength="200" autocomplete="off" placeholder="Leak under the sink, mold on the wall"></label>
        <label class="sc-field">Since (optional) <input type="date" id="rpSince"></label>
      </div>
      <label class="sc-field" id="rpOnWrap">Day <input type="date" id="rpOn"></label>
      <fieldset class="ex-pick"><legend id="rpPickLabel"></legend><div class="ex-row rp-picks" id="rpPicks" role="radiogroup"></div></fieldset>
      <label class="sc-field"><span id="rpNoteLabel">Notes (optional)</span> <textarea id="rpNote" rows="4" maxlength="4000"></textarea></label>
      <label class="phone-upload-button"><span id="rpShotLabel">Add a photo or video</span><input type="file" id="rpShot" accept="image/*,video/*" capture="environment" hidden></label>
      <p id="rpCount" class="phone-upload-note" hidden></p>
      <p id="rpError" class="phone-upload-note" role="alert" hidden></p>
      <div class="sc-row"><button type="button" id="rpBack" class="phone-upload-button">Back</button><button type="button" id="rpSave" class="phone-upload-button phone-upload-primary">Save to SuperSuit</button></div>
    </div>`;
  const $ = id => document.getElementById(id);
  const say = msg => { $("rpError").textContent = msg; $("rpError").hidden = !msg; };
  const counted = () => { $("rpCount").textContent = files.length ? `${files.length} photo${files.length === 1 ? "" : "s"} attached ✓` : ""; $("rpCount").hidden = !files.length; };

  function drawList() {
    const list = problems();
    $("rpList").innerHTML = `
      ${list.length ? `<ul class="rp-list">${list.map(p => `<li class="rp-item"><strong>${esc(label(p))}</strong>
        <div class="ex-row"><button type="button" class="phone-upload-button" data-rp-report="${esc(p.key)}">I reported it</button><button type="button" class="phone-upload-button" data-rp-visit="${esc(p.key)}">Check on it</button></div></li>`).join("")}</ul>`
        : '<p class="phone-upload-note">No problems yet. Add the first one with a photo.</p>'}
      <button type="button" id="rpAdd" class="phone-upload-button phone-upload-primary">New problem</button>
      <p class="phone-upload-note">Photos are dated when you take them. Report each problem in writing and keep a copy.</p>`;
    $("rpList").hidden = mode !== "list";
    $("rpForm").hidden = mode === "list";
  }
  function open(next, key) {
    mode = next; target = problems().find(p => p.key === key) || null;
    files = []; counted(); say("");
    for (const id of ["rpRoom", "rpWhat", "rpSince", "rpNote"]) $(id).value = "";
    $("rpOn").value = CompanionApps.localDay();
    $("rpNew").hidden = next !== "problem";
    $("rpOnWrap").hidden = next === "problem";
    $("rpFor").textContent = next === "problem" ? "New problem" : `${next === "report" ? "Reported" : "Checked"}: ${target ? label(target) : ""}`;
    $("rpPickLabel").textContent = next === "problem" ? "How serious" : next === "report" ? "How you told them" : "How it is now";
    $("rpPicks").innerHTML = opts(next === "problem" ? R.SEVERITY : next === "report" ? R.HOW : R.VISIT);
    $("rpPicks").classList.toggle("rp-three", next !== "report");
    $("rpNoteLabel").textContent = next === "report" ? "What they said back (optional)" : next === "visit" ? "What you saw (optional)" : "Notes (optional)";
    $("rpShotLabel").textContent = next === "report" ? "Add a screenshot of the message" : "Add a photo or video";
    drawList();
  }
  $("rpList").addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.id === "rpAdd") open("problem");
    else if (b.dataset.rpReport) open("report", b.dataset.rpReport);
    else if (b.dataset.rpVisit) open("visit", b.dataset.rpVisit);
  });
  $("rpBack").addEventListener("click", () => { mode = "list"; drawList(); });
  $("rpShot").addEventListener("change", ev => {
    const f = ev.target.files[0]; ev.target.value = "";
    if (f && files.length < 6) files.push(new File([f], f.name || `Photo ${files.length + 1}.jpg`, { type: f.type || "image/jpeg" }));
    counted();
  });
  box.addEventListener("input", () => say(""));
  $("rpSave").addEventListener("click", async () => {
    const pick = (document.querySelector('input[name="rpPick"]:checked') || {}).value;
    const note = $("rpNote").value.trim();
    let item;
    if (mode === "problem") {
      const what = $("rpWhat").value.trim(), room = $("rpRoom").value.trim();
      if (!what) return say("Say what's wrong, even a few words.");
      const key = `r-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      mine = [...mine, { key, what, room, on: CompanionApps.localDay() }].slice(-40);
      write("problems", mine);
      item = { kind: "repair", title: `Repair problem: ${room ? `${room}, ` : ""}${what}`, text: note, meta: { entry: "problem", key, room, what, severity: pick || "serious", startedOn: $("rpSince").value || "" } };
    } else {
      if (!target) return say("Pick the problem first.");
      const on = $("rpOn").value || CompanionApps.localDay();
      item = mode === "report"
        ? { kind: "repair", title: `Reported ${target.what}, ${on}`, text: note, meta: { entry: "report", key: target.key, room: target.room, what: target.what, on, how: pick || "text" } }
        : { kind: "repair", title: `${target.what}: ${String(R.VISIT[pick] || "checked").toLowerCase()}, ${on}`, text: note, meta: { entry: "visit", key: target.key, room: target.room, what: target.what, on, result: pick || "still" } };
    }
    const sending = files;
    files = []; counted();
    mode = "list"; drawList();
    $("rpSave").disabled = true;
    await Companion.save(item, sending);
    $("rpSave").disabled = false;
  });

  // The case's open problems, typed in SuperSuit, kept for when there's no signal
  fetch(`/api/a/${Companion.token}/ping`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(out => {
    if (!out || !out.config || !Array.isArray(out.config.problems)) return;
    fromCase = out.config.problems;
    write("case-problems", fromCase);
    if (mode === "list") drawList();
  }).catch(() => {});
  drawList();
})();
