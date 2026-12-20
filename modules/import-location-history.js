// Evidence → Import location history (issue #351): read a Google Takeout location history (a Records.json, a
// Semantic Location History month, or the whole Takeout .zip), the Timeline export from Google Maps on the phone, or
// a GPX/KML track; pick the dates and places; the export becomes an exhibit (the file kept as the original, a page
// per day), its visits go on the case map, and the visits you tick become chronology facts that cite their day.

/** { format, visits } from a file, reading every location file inside a .zip */
window.readLocationHistory = async function readLocationHistory(file) {
  if (/\.zip$/i.test(file.name)) {
    if (typeof fflate === "undefined") throw new Error("The zip reader didn't load. Check the connection and try again.");
    const entries = fflate.unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: f => /\.(json|gpx|kml)$/i.test(f.name) && /location|timeline|records|semantic|\.gpx$|\.kml$/i.test(f.name) });
    const visits = [], formats = new Set();
    for (const [name, bytes] of Object.entries(entries)) {
      try { const r = LocationHistory.parse(fflate.strFromU8(bytes), name); visits.push(...r.visits); formats.add(r.format); } catch {}
    }
    if (!visits.length) throw new Error(`${file.name} has no location history SuperSuit can read.`);
    return { format: [...formats].join(", "), visits: dedupe(visits) };
  }
  if (file.size > 500 * 1024 * 1024) throw new Error(`${file.name} is over 500 MB. Export a shorter date range, or use the Semantic Location History month files.`);
  return LocationHistory.parse(await file.text(), file.name);
};
const dedupe = visits => {
  const seen = new Set();
  return visits.filter(v => { const k = `${v.start}|${v.lat}|${v.lon}`; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
};

window.openLocationHistoryPicker = function openLocationHistoryPicker() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,.zip,.gpx,.kml";
  input.onchange = async () => { if (input.files[0]) await importLocationHistory(input.files[0]); };
  input.click();
};

/** The chronology's first and last dates, widened by 45 days, as the default range */
window.locationDefaultRange = function locationDefaultRange() {
  const days = (caseData.timeline || []).map(e => DateInput.iso(e?.date)).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort(); // "Oct 12, 2025" counts too
  if (!days.length) return { from: "", to: "" };
  const shift = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  return { from: shift(days[0], -45), to: shift(days[days.length - 1], 45) };
};

/** Add the history as an exhibit and its visits to the case; tick = visit keys to add as facts. Returns the exhibit. */
window.addLocationHistory = async function addLocationHistory(file, visits, { format = "", facts = [], original } = {}) {
  if (original === undefined) original = await storeOriginal(file);
  const pages = LocationHistory.pages(visits, file.name);
  const first = visits[0], last = visits[visits.length - 1];
  const ex = CaseDocs.add(caseData, {
    name: file.name,
    userDescription: `Location history (${format}): ${visits.length} visits, ${LocationHistory.dayOf(first.start)} to ${LocationHistory.dayOf(last.end)}.`,
    description: `Imported location history: ${format}`,
    relevance: "",
    pages: pages.map(text => ({ sourceFile: file.name, imageBase64: null, rawText: text, ...(original ? { original: { ...original } } : {}) }))
  }, "exhibit");
  ex.pages.forEach((pg, i) => { pg.pageLabel = `${ex.id}, Pg ${i + 1}`; });
  // The visits live on the exhibit, so they go with it if it's removed, and its number follows renumbering
  ex.locationHistory = { format, count: visits.length, sha256: original?.sha256 || "", visits };
  for (const v of visits.filter(v => facts.includes(`${v.start}|${v.lat}|${v.lon}`))) caseData.timeline.push(LocationHistory.toFact(v, ex.id));
  return ex;
};

window.importLocationHistory = async function importLocationHistory(file) {
  let read;
  try { read = await readLocationHistory(file); } catch (err) { notify(err.message, "error"); return false; }
  if (!read.visits.length) { notify(`${file.name} has no visits with a time and a place.`, "info"); return false; }
  const range = locationDefaultRange();
  const box = document.createElement("div");
  box.className = "location-import";
  box.innerHTML = `
    <p class="muted">${esc(file.name)}: ${esc(read.format)}, ${read.visits.length} visits from ${esc(LocationHistory.dayOf(read.visits[0].start))} to ${esc(LocationHistory.dayOf(read.visits[read.visits.length - 1].end))}. The visits in the dates below become an exhibit with a page per day, and show on the map. Tick the ones to add to the chronology.</p>
    <p class="field-hint">${esc(LocationHistory.NOTE)}</p>
    <div class="location-import-filters">
      <label>From <input type="date" data-from value="${esc(range.from)}"></label>
      <label>To <input type="date" data-to value="${esc(range.to)}"></label>
      <label>Place <input type="search" data-search placeholder="Name or address"></label>
    </div>
    <p class="location-import-count muted" aria-live="polite"></p>
    <ul class="location-import-list"></ul>`;
  const shown = () => LocationHistory.inRange(read.visits, { from: box.querySelector("[data-from]").value, to: box.querySelector("[data-to]").value, search: box.querySelector("[data-search]").value });
  const ticked = new Set();
  const draw = () => {
    const list = shown();
    box.querySelector(".location-import-count").textContent = `${list.length} visit${list.length === 1 ? "" : "s"} in these dates${list.length > 300 ? "; the first 300 are listed" : ""}.`;
    box.querySelector(".location-import-list").innerHTML = list.slice(0, 300).map(v => {
      const key = `${v.start}|${v.lat}|${v.lon}`;
      return `<li><label><input type="checkbox" data-visit="${esc(key)}" ${ticked.has(key) ? "checked" : ""}> <strong>${esc(LocationHistory.dayOf(v.start))}</strong> ${esc(LocationHistory.spanOf(v))} · ${esc(LocationHistory.placeOf(v))}</label></li>`;
    }).join("");
  };
  box.addEventListener("input", ev => { if (ev.target.dataset.visit) { ev.target.checked ? ticked.add(ev.target.dataset.visit) : ticked.delete(ev.target.dataset.visit); } else draw(); });
  draw();
  const choice = await openDialog({ title: "Import location history", content: box, actions: [{ label: "Cancel", value: "cancel" }, { label: "Import", value: "import", variant: "primary" }] });
  if (choice !== "import") return true;
  const visits = shown();
  if (!visits.length) { notify("No visits in those dates, so nothing was imported.", "info"); return true; }
  const ex = await addLocationHistory(file, visits, { format: read.format, facts: [...ticked] });
  reindexExhibits();
  saveCaseState();
  renderAll();
  const conflicts = LocationHistory.conflicts(caseData);
  notify(`Imported ${ex.id}: ${visits.length} visits${ticked.size ? `, ${ticked.size} added to the chronology` : ""}.${conflicts.length ? ` ${conflicts.length} fact${conflicts.length === 1 ? "" : "s"} disagree with it; see the map.` : ""}`, conflicts.length ? "info" : "success");
  return true;
};
