// Function Module: openCaseMap, closeCaseMap (issue #215) — Case → Map. Chronology facts with a place and
// geotagged photos and videos on an OpenStreetMap map (Leaflet, loaded the first time the map opens), with a
// timeline slider that plays the case in order, distance and travel time between two pins, and the photos whose
// place or time doesn't fit the fact citing them. The logic is in case-map.js.
const LEAFLET = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/";

window.loadLeaflet = function loadLeaflet() {
  if (window.L && window.L.map) return Promise.resolve(window.L);
  if (loadLeaflet.promise) return loadLeaflet.promise;
  loadLeaflet.promise = new Promise((resolve, reject) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = `${LEAFLET}leaflet.css`;
    document.head.append(css);
    const js = document.createElement("script");
    js.src = `${LEAFLET}leaflet.js`;
    js.onload = () => resolve(window.L);
    js.onerror = () => { loadLeaflet.promise = null; reject(new Error("The map library couldn't be loaded. Check the internet connection.")); };
    document.head.append(js);
  });
  return loadLeaflet.promise;
};

window.closeCaseMap = function closeCaseMap() {
  const root = document.getElementById("caseMap");
  if (!root) return;
  clearInterval(caseMapState.timer);
  root.hidden = true;
  document.body.classList.remove("case-map-open");
};

var caseMapState = { map: null, layer: null, timer: null, measure: [] };

window.openCaseMap = async function openCaseMap() {
  let root = document.getElementById("caseMap");
  if (!root) {
    root = document.createElement("div");
    root.id = "caseMap";
    root.className = "case-map";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Case map");
    document.body.append(root);
    document.addEventListener("keydown", ev => {
      if (ev.key === "Escape" && !root.hidden && !document.querySelector("dialog[open]")) closeCaseMap();
    });
  }
  root.hidden = false;
  document.body.classList.add("case-map-open");
  const points = CaseMap.points(caseData);
  const flags = CaseMap.mismatches(caseData);
  // Imported location history (#351): small dots, not numbered pins, and facts whose place it disagrees with
  const places = window.LocationHistory ? LocationHistory.all(caseData).filter(v => Number.isFinite(Date.parse(v.start))) : [];
  const disagree = window.LocationHistory ? LocationHistory.conflicts(caseData) : [];
  const dated = points.filter(p => Number.isFinite(p.time));
  root.innerHTML = `
    <div class="map-toolbar">
      <h2 class="board-title">Map</h2>
      ${dated.length > 1 ? `<button type="button" class="btn btn-small" data-act="play" aria-label="Play the case in order">▶ Play</button>
        <input type="range" class="map-slider" min="0" max="${dated.length - 1}" value="${dated.length - 1}" aria-label="Show the case up to this date">
        <span class="map-slider-date" aria-live="polite"></span>` : ""}
      <span class="map-measure field-hint" aria-live="polite">Click two pins to measure the distance between them.</span>
      <button type="button" class="btn btn-small map-close" data-act="close" aria-label="Close the map">Close</button>
    </div>
    <div class="map-body">
      <div class="map-canvas"></div>
      <aside class="map-side">
        ${flags.length ? `<h3>Doesn't match (${flags.length})</h3><ul class="map-flags">${flags.map(f => `<li><button type="button" class="btn-link" data-go="ex-${f.photoIndex}">${esc(f.photo)}</button>, cited in <button type="button" class="btn-link" data-fact="${f.factIndex}">${esc(f.fact)}</button>: ${esc(f.problems.join("; "))}.</li>`).join("")}</ul>` : ""}
        ${disagree.length ? `<h3>Location history disagrees (${disagree.length})</h3><ul class="map-flags map-history-flags">${disagree.map(c => `<li><button type="button" class="btn-link" data-fact="${c.factIndex}">${esc(c.fact)}</button>: ${esc(c.text)} (<button type="button" class="btn-link" data-history="${c.nearest.exhibitIndex}">${esc(c.nearest.exhibit)}</button>).</li>`).join("")}</ul>` : ""}
        ${places.length ? `<p class="muted map-history-note"><span class="map-dot is-place"></span> ${places.length} place${places.length === 1 ? "" : "s"} from location history. ${esc(LocationHistory.NOTE)}</p>` : ""}
        <h3>${points.length ? `In order (${points.length})` : "Nothing to map yet"}</h3>
        ${points.length ? `<ol class="map-list">${points.map(p => `<li><button type="button" class="map-list-item" data-go="${esc(p.id)}"><span class="map-dot is-${p.kind}"></span><strong>${esc(p.label)}</strong>${p.date ? ` · ${esc(p.date.slice(0, 10))}` : ""}<br><span class="muted">${esc(p.title)}</span></button></li>`).join("")}</ol>`
          : `<p class="muted">Give a fact a Location (coordinates or a Google Maps link) when editing it, or add photos or videos that have GPS in their metadata.</p>`}
      </aside>
    </div>`;
  root.querySelector("[data-act=close]").focus();

  const canvas = root.querySelector(".map-canvas");
  let L;
  try { L = await loadLeaflet(); } catch (err) { canvas.innerHTML = `<p class="map-error">${esc(err.message)}</p>`; return; }
  if (caseMapState.map) { caseMapState.map.remove(); caseMapState.map = null; }
  const map = L.map(canvas, { zoomControl: true });
  caseMapState.map = map;
  // The street map behind the pins comes from OpenStreetMap, picture by picture as the map moves, which tells it
  // where the case's places are. Offline mode leaves it out: the pins keep their places on a plain background.
  if (window.networkState?.offline) {
    const note = document.createElement("p");
    note.className = "muted map-offline-note";
    note.textContent = "Offline mode is on, so the street map behind the pins isn't loaded. The pins are where they belong.";
    canvas.before(note);
  } else {
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
  }

  const markers = new Map();
  points.forEach((p, n) => {
    const icon = L.divIcon({ className: `map-pin is-${p.kind}`, html: `<span>${n + 1}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] });
    const m = L.marker([p.lat, p.lon], { icon, title: `${p.label}${p.date ? `, ${p.date.slice(0, 10)}` : ""}`, keyboard: true }).addTo(map);
    const pop = document.createElement("div");
    pop.className = "map-popup";
    pop.innerHTML = `<strong>${esc(p.label)}</strong>${p.date ? ` · ${esc(p.date.slice(0, 10))}` : ""}<div>${esc(p.title)}</div>
      <button type="button" class="btn btn-small">${p.kind === "fact" ? "Show in the chronology" : `Open ${p.media === "video" ? "the video" : "the photo"}`}</button>`;
    pop.querySelector("button").addEventListener("click", () => {
      if (p.kind === "fact") { closeCaseMap(); goToTimelineEvent(p.index); }
      else openPageViewer("exhibit", p.index, 0);
    });
    m.bindPopup(pop);
    m.on("click", () => measure(p));
    markers.set(p.id, m);
  });
  const placeMarkers = places.map(v => {
    const m = L.circleMarker([v.lat, v.lon], { radius: 5, color: "#5b3a8a", weight: 1, fillOpacity: 0.6 }).addTo(map);
    m.bindPopup(`<strong>${esc(LocationHistory.placeOf(v))}</strong><div>${esc(LocationHistory.dayOf(v.start))} ${esc(LocationHistory.spanOf(v))}</div><div class="muted">${esc(v.exhibit)}${v.page ? `, Pg ${v.page}` : ""}</div>`);
    return { m, time: Date.parse(v.start) };
  });
  if (!points.length && places.length) map.fitBounds(L.latLngBounds(places.map(v => [v.lat, v.lon])), { padding: [40, 40], maxZoom: 16 });
  if (points.length > 1) {
    L.polyline(points.filter(p => Number.isFinite(p.time)).map(p => [p.lat, p.lon]), { color: "#1f3a5f", weight: 2, opacity: 0.5, dashArray: "4 6" }).addTo(map);
    map.fitBounds(L.latLngBounds(points.map(p => [p.lat, p.lon])), { padding: [40, 40], maxZoom: 17 });
  } else if (points.length) map.setView([points[0].lat, points[0].lon], 16);
  else if (!places.length) map.setView([39.5, -98.35], 4);

  // Two pins clicked in a row: the distance and rough travel time between them
  const readout = root.querySelector(".map-measure");
  let line = null;
  function measure(p) {
    caseMapState.measure = [...caseMapState.measure, p].slice(-2);
    if (caseMapState.measure.length < 2 || caseMapState.measure[0] === caseMapState.measure[1]) {
      readout.textContent = `From ${p.label}: click another pin to measure.`;
      return;
    }
    const [a, b] = caseMapState.measure;
    const km = CaseMap.distanceKm(a, b);
    const t = CaseMap.travel(km);
    const gap = Number.isFinite(a.time) && Number.isFinite(b.time) ? Math.abs(b.time - a.time) / 60000 : null;
    readout.textContent = `${a.label} → ${b.label}: ${CaseMap.fmtKm(km)} in a straight line, about ${CaseMap.fmtMin(t.drive)} driving or ${CaseMap.fmtMin(t.walk)} walking${gap != null ? `; ${CaseMap.fmtMin(Math.round(gap))} apart in time` : ""}.`;
    if (line) line.remove();
    line = L.polyline([[a.lat, a.lon], [b.lat, b.lon]], { color: "#b3261e", weight: 3 }).addTo(map);
  }

  // The slider shows the case up to a date; Play steps through it
  const slider = root.querySelector(".map-slider");
  const sliderDate = root.querySelector(".map-slider-date");
  const showUpTo = i => {
    const until = dated[i] ? dated[i].time : Infinity;
    points.forEach(p => {
      const m = markers.get(p.id);
      const on = !Number.isFinite(p.time) || p.time <= until;
      m.setOpacity(on ? 1 : 0.15);
      m.getElement()?.classList.toggle("is-current", dated[i] === p);
    });
    // History dots from the day before the slider's date up to it
    // (all of them at the slider's end)
    const atEnd = i >= dated.length - 1;
    placeMarkers.forEach(({ m, time }) => { const on = atEnd || (time <= until && time > until - 864e5 * 1.5); m.setStyle({ opacity: on ? 1 : 0.15, fillOpacity: on ? 0.6 : 0.08 }); });
    if (sliderDate && dated[i]) sliderDate.textContent = `${dated[i].date.slice(0, 10)}: ${dated[i].label}`;
  };
  if (slider) {
    slider.addEventListener("input", () => showUpTo(Number(slider.value)));
    showUpTo(Number(slider.value));
  }

  root.onclick = ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.act === "close") return closeCaseMap();
    if (b.dataset.act === "play") {
      clearInterval(caseMapState.timer);
      let i = 0;
      slider.value = "0";
      showUpTo(0);
      caseMapState.timer = setInterval(() => {
        i += 1;
        if (i >= dated.length) { clearInterval(caseMapState.timer); return; }
        slider.value = String(i);
        showUpTo(i);
        map.panTo([dated[i].lat, dated[i].lon]);
      }, 1200);
      return;
    }
    if (b.dataset.history != null) { openPageViewer("exhibit", Number(b.dataset.history), 0); return; }
    if (b.dataset.fact != null) { closeCaseMap(); goToTimelineEvent(Number(b.dataset.fact)); return; }
    if (b.dataset.go) {
      const m = markers.get(b.dataset.go);
      if (m) { map.setView(m.getLatLng(), Math.max(map.getZoom(), 15)); m.openPopup(); }
    }
  };
  setTimeout(() => map.invalidateSize(), 0);
};
