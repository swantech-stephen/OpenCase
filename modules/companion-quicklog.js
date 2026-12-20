// Quick log, a companion app (issue #1139), served at /companion/companion-quicklog.js for companion.html. Big
// buttons the person sets up in SuperSuit ("They didn't show for the exchange", "No heat this morning"): one tap
// saves the time (and where, if that's on), with a line or a photo if one was added first. Each tap waits on the
// phone with no signal and goes to SuperSuit's inbox; accepted, it's an incident journal entry. A count under each
// button shows how often it has been logged from this phone ("12 times since Mar 3").
// Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const key = `companion-${Companion.token}`;
  const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(`${key}-${k}`)) || fallback; } catch { return fallback; } };
  const write = (k, v) => { try { localStorage.setItem(`${key}-${k}`, JSON.stringify(v)); } catch { /* private mode */ } };
  let buttons = read("buttons", CompanionApps.QUICKLOG_DEFAULT);
  let counts = read("counts", {});   // label → { n, since: "YYYY-MM-DD" }

  box.innerHTML = `
    <div id="qlButtons" class="ql-buttons"></div>
    <details class="ql-extra" id="qlExtra">
      <summary>Add a line or a photo to the next tap</summary>
      <label class="sc-field">A line (optional) <input type="text" id="qlText" maxlength="500" placeholder="What you saw, who was there"></label>
      <label class="phone-upload-button">Attach a photo<input type="file" id="qlPhoto" accept="image/*" capture="environment" hidden></label>
      <p id="qlAttached" class="phone-upload-note" hidden></p>
    </details>
    <p class="phone-upload-note">Change these buttons in SuperSuit on your computer: Phone apps, Quick log.</p>`;
  const $ = id => document.getElementById(id);
  let photo = null;

  const since = d => { const x = new Date(`${d}T12:00`); return isNaN(x) ? "" : x.toLocaleDateString(undefined, { month: "short", day: "numeric", year: x.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }); };
  function draw() {
    const wrap = $("qlButtons");
    wrap.innerHTML = "";
    buttons.forEach(label => {
      const c = counts[label];
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ql-button";
      b.innerHTML = `<span class="ql-label"></span><small></small>`;
      b.querySelector(".ql-label").textContent = label;
      b.querySelector("small").textContent = c && c.n ? `${c.n} time${c.n === 1 ? "" : "s"} since ${since(c.since)}` : "Not logged yet";
      b.addEventListener("click", () => tap(label, b));
      wrap.appendChild(b);
    });
  }

  async function tap(label, btn) {
    btn.disabled = true;
    const text = $("qlText").value.trim();
    const files = photo ? [photo] : [];
    $("qlText").value = ""; photo = null; $("qlAttached").hidden = true; $("qlExtra").open = false;
    const today = CompanionApps.localDay();
    const c = counts[label] || { n: 0, since: today };
    counts[label] = { n: c.n + 1, since: c.since || today };
    write("counts", counts);
    if (navigator.vibrate) navigator.vibrate(30);
    draw();
    await Companion.save({ kind: "log", title: label, text, meta: { button: label } }, files);
  }

  $("qlPhoto").addEventListener("change", ev => {
    const f = ev.target.files[0];
    ev.target.value = "";
    if (!f) return;
    photo = new File([f], f.name || "Photo.jpg", { type: f.type || "image/jpeg" });
    $("qlAttached").textContent = "Photo attached ✓ It goes with the next button you tap.";
    $("qlAttached").hidden = false;
  });

  // The buttons set in SuperSuit, kept for when there's no signal
  fetch(`/api/a/${Companion.token}/ping`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(out => {
    if (!out || !out.config || !Array.isArray(out.config.buttons)) return;
    buttons = out.config.buttons;
    write("buttons", buttons);
    draw();
  }).catch(() => {});
  draw();
})();
