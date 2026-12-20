// Work hours, a companion app (#1175), served at /companion/companion-clock.js for companion.html. Clock in, break,
// back from break and clock out: each tap is sent at once with the phone's time (or kept on the phone until there's
// signal), with the job and a note or photo if the person adds them. The phone keeps its own punches too, so it shows
// today's and this week's hours with no signal. In SuperSuit, accepting a punch adds it to the time log.
// Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const key = `companion-${Companion.token}-punches`;
  const C = CompanionApps.CLOCK;
  const load = () => { try { const v = JSON.parse(localStorage.getItem(key)); return Array.isArray(v) ? v : []; } catch { return []; } };
  const keep = v => { try { localStorage.setItem(key, JSON.stringify(v.slice(-500))); } catch { /* private mode */ } };
  const pad = n => String(n).padStart(2, "0");
  const nowAt = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const clock = at => { const [h, m] = at.slice(11, 16).split(":").map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "am" : "pm"}`; };
  const hm = h => { const t = Math.round(h * 60); return `${Math.floor(t / 60)}h ${pad(t % 60)}m`; };
  // What can be tapped from where the person is now
  const NEXT = { out: ["in"], in: ["break", "out"], break: ["back", "out"] };
  box.innerHTML = `
    <div class="ck-status" id="ckStatus" aria-live="polite"></div>
    <div class="ck-totals"><div><span>Today</span><strong id="ckToday">0h 00m</strong></div><div><span>This week (from Sunday)</span><strong id="ckWeek">0h 00m</strong></div></div>
    <div class="ck-buttons" id="ckButtons"></div>
    <label class="sc-field">Job or site (optional) <input type="text" id="ckJob" maxlength="120" autocomplete="off" placeholder="North field"></label>
    <label class="sc-field">Note (optional) <input type="text" id="ckNote" maxlength="2000" autocomplete="off" placeholder="Told to come in early"></label>
    <label class="phone-upload-button">Photo with the next tap (a schedule, a time clock)<input type="file" id="ckPhoto" accept="image/*" capture="environment" hidden></label>
    <p id="ckCount" class="phone-upload-note" hidden></p>
    <h2 class="ck-h">Today's punches</h2>
    <ol class="ck-list" id="ckList"></ol>`;
  const $ = id => document.getElementById(id);
  let files = [];
  const counted = () => { $("ckCount").textContent = files.length ? "Photo attached ✓" : ""; $("ckCount").hidden = !files.length; };
  $("ckPhoto").addEventListener("change", ev => {
    const f = ev.target.files[0]; ev.target.value = "";
    if (f) files = [new File([f], f.name || "Photo.jpg", { type: f.type || "image/jpeg" })];
    counted();
  });
  function show() {
    const punches = load(), now = nowAt();
    const sum = C.summary(punches, { now });
    const last = punches.filter(p => p.at <= now).slice(-1)[0];
    $("ckStatus").className = `ck-status ck-${sum.status}`;
    $("ckStatus").textContent = sum.status === "out" ? "Not clocked in" : `${sum.status === "break" ? "On break" : "Clocked in"} since ${clock(last.at)}`;
    $("ckToday").textContent = hm(sum.today);
    $("ckWeek").textContent = hm(sum.week);
    $("ckButtons").innerHTML = NEXT[sum.status].map(k => `<button type="button" class="phone-upload-button ck-btn ck-btn-${k}${k === "in" || k === "out" ? " phone-upload-primary" : ""}" data-punch="${k}">${C.PUNCHES[k]}</button>`).join("");
    const today = now.slice(0, 10);
    $("ckList").innerHTML = punches.filter(p => p.at.slice(0, 10) === today).map(p => `<li>${C.PUNCHES[p.punch]} <strong>${clock(p.at)}</strong>${p.job ? ` · ${p.job.replace(/[&<>"]/g, "")}` : ""}</li>`).join("") || "<li class=\"ck-none\">None yet today.</li>";
  }
  $("ckButtons").addEventListener("click", async ev => {
    const b = ev.target.closest("[data-punch]");
    if (!b) return;
    document.querySelectorAll("#ckButtons button").forEach(x => { x.disabled = true; });
    const punch = b.dataset.punch, at = nowAt(), job = $("ckJob").value.trim();
    const meta = { at, punch, job }, text = $("ckNote").value.trim(), sending = files;
    // Cleared now, not after the upload, so what's typed meanwhile goes with the next tap
    files = []; $("ckNote").value = ""; counted();
    await Companion.save({ kind: "punch", title: `${C.PUNCHES[punch]} ${at.replace("T", " ")}`, text, meta }, sending, {
      kept: () => { const l = load(); if (!l.some(p => p.at === at && p.punch === punch)) l.push({ at, punch, job }); keep(l); }
    });
    show();
  });
  show();
  setInterval(show, 30000);
})();
