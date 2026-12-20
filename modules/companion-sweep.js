// Phone sweep, a companion app, served at /companion/companion-sweep.js for companion.html. The person picks photos,
// screenshots and videos from the phone's library (or a texts export, like SMS Backup & Restore's XML); the page
// dates each photo from its EXIF (else the file's date), keeps the ones in the case's dates (the app's settings) and
// sends them in batches of 20 that wait on the phone with no signal. In SuperSuit the same subagents as Search a
// phone look through them, and the person ticks what to add. Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const key = `companion-${Companion.token}`;
  const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(`${key}-${k}`)) || fallback; } catch { return fallback; } };
  const write = (k, v) => { try { localStorage.setItem(`${key}-${k}`, JSON.stringify(v)); } catch { /* private mode */ } };
  let cfg = read("case", { from: "", to: "", people: [] });
  box.innerHTML = `
    <p class="phone-upload-note">Pick everything that might matter. Only what's in the case's dates is sent, and nothing is added to the case until you look at what the AI found and tick it in SuperSuit.</p>
    <div class="sc-row">
      <label class="sc-field">From <input type="date" id="swFrom"></label>
      <label class="sc-field">To <input type="date" id="swTo"></label>
    </div>
    <p id="swPeople" class="phone-upload-note" hidden></p>
    <div class="sc-row">
      <label class="phone-upload-button">Pick photos and videos<input type="file" id="swMedia" accept="image/*,video/*" multiple hidden></label>
      <label class="phone-upload-button">Pick a texts export<input type="file" id="swTexts" accept=".xml,.txt,.csv,.json,text/xml,text/plain,text/csv,application/json" multiple hidden></label>
    </div>
    <details class="sw-help"><summary>Getting your texts off the phone</summary>
      <p class="phone-upload-note"><b>Android:</b> install the free <b>SMS Backup &amp; Restore</b> app, back up messages to the phone, then pick the .xml file here.</p>
      <p class="phone-upload-note"><b>WhatsApp:</b> open the chat → ⋮ → More → Export chat → Without media → save it to Files, then pick the .txt here.</p>
      <p class="phone-upload-note"><b>iPhone:</b> an iPhone doesn't let apps export texts. Screenshot the conversation and pick the screenshots above, or use <b>Search a phone</b> on the computer with an iPhone backup.</p>
    </details>
    <p id="swCount" class="phone-upload-note" aria-live="polite"></p>
    <label class="sc-check"><input type="checkbox" id="swAll"> Send everything I picked, whatever its date</label>
    <p id="swError" class="phone-upload-note" role="alert" hidden></p>
    <button type="button" id="swSend" class="phone-upload-button phone-upload-primary sc-save" disabled>Send to SuperSuit</button>`;
  const $ = id => document.getElementById(id);
  let media = [], texts = [];   // [{ file, at }]

  const showCase = () => {
    if (!$("swFrom").value && cfg.from) $("swFrom").value = cfg.from;
    if (!$("swTo").value && cfg.to) $("swTo").value = cfg.to;
    $("swPeople").textContent = cfg.people.length ? `The case's people: ${cfg.people.join(", ")}.` : "";
    $("swPeople").hidden = !cfg.people.length;
  };
  const range = () => ({ from: $("swFrom").value, to: $("swTo").value, all: $("swAll").checked });
  const pad = n => String(n).padStart(2, "0");
  const localIso = t => { const d = new Date(t); return isNaN(d) ? "" : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
  async function dateOf(file) {
    if (/^image\/jpe?g$/i.test(file.type) || /\.jpe?g$/i.test(file.name)) {
      try { const at = CompanionApps.exifDate(new Uint8Array(await file.slice(0, 196608).arrayBuffer())); if (at) return at; } catch { /* use the file's date */ }
    }
    return file.lastModified ? localIso(file.lastModified) : "";
  }
  const sending = () => [...CompanionApps.sweepPick(media, range()), ...texts];
  function count() {
    const inRange = CompanionApps.sweepPick(media, range()).length;
    $("swCount").textContent = !media.length && !texts.length ? "Nothing picked yet."
      : [media.length ? `${media.length} photo${media.length === 1 ? "" : "s"} and video${media.length === 1 ? "" : "s"} picked, ${inRange} ${range().all ? "to send" : "in the case's dates"}` : "",
        texts.length ? `${texts.length} texts export${texts.length === 1 ? "" : "s"}` : ""].filter(Boolean).join("; ") + ".";
    $("swSend").disabled = !sending().length;
  }
  const say = msg => { $("swError").textContent = msg; $("swError").hidden = !msg; };

  $("swMedia").addEventListener("change", async ev => {
    const picked = [...ev.target.files]; ev.target.value = "";
    $("swCount").textContent = `Reading the dates of ${picked.length} file${picked.length === 1 ? "" : "s"}…`;
    for (const file of picked) {
      if (media.some(m => m.file.name === file.name && m.file.size === file.size)) continue;
      media.push({ file, at: await dateOf(file) });
    }
    count();
  });
  $("swTexts").addEventListener("change", ev => {
    for (const file of ev.target.files) texts.push({ file, at: file.lastModified ? localIso(file.lastModified) : "" });
    ev.target.value = ""; count();
  });
  for (const id of ["swFrom", "swTo", "swAll"]) $(id).addEventListener("change", count);

  $("swSend").addEventListener("click", async () => {
    const list = sending();
    const tooBig = list.filter(x => x.file.size > CompanionApps.LIMITS.fileBytes);
    const ok = list.filter(x => x.file.size <= CompanionApps.LIMITS.fileBytes && x.file.size > 0);
    if (!ok.length) { say("Those files are too large to send (40 MB at most each)."); return; }
    say(tooBig.length ? `${tooBig.length} file${tooBig.length === 1 ? " is" : "s are"} over 40 MB and stay${tooBig.length === 1 ? "s" : ""} on the phone.` : "");
    $("swSend").disabled = true;
    const sweepKey = `sw-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const batches = [];
    for (let i = 0; i < ok.length; i += CompanionApps.SWEEP_BATCH) batches.push(ok.slice(i, i + CompanionApps.SWEEP_BATCH));
    for (let n = 0; n < batches.length; n++) {
      const b = batches[n];
      const files = b.map(x => new File([x.file], x.file.name || "file", { type: CompanionApps.sweepType(x.file.name, x.file.type), lastModified: x.file.lastModified }));
      await Companion.save({ kind: "sweep", title: `Phone sweep ${n + 1} of ${batches.length}`, text: JSON.stringify({ times: b.map(x => x.at) }),
        meta: { sweepKey, part: texts.length && media.length ? "both" : texts.length ? "texts" : "media", batch: n + 1, batches: batches.length, picked: ok.length } }, files);
    }
    media = []; texts = [];
    count();
  });

  // The case's dates and people, from SuperSuit, kept for when there's no signal
  fetch(`/api/a/${Companion.token}/ping`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(out => {
    if (!out || !out.config) return;
    cfg = CompanionApps.cleanConfig("sweep", out.config);
    write("case", cfg);
    showCase(); count();
  }).catch(() => {});
  showCase(); count();
})();
