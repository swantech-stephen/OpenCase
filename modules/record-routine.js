// Record a routine (#579): while recording, each press of a button that has an agent tool behind it (routines.js
// lists them) is logged with what it acted on. Stop shows the steps in plain words; the person removes any, chooses
// whether the document becomes "the document" for next time, names it and saves it as their own playbook, which
// then runs from Work the case or the chat (run_playbook) through the same tools. Saved in this browser.
window.routineRecording = null;   // { steps: [], originals: { fnName: fn }, depth }
const ROUTINES_KEY = "opencase.routines";

window.loadRoutines = function loadRoutines() {
  let list = [];
  try { list = Routines.clean(JSON.parse(localStorage.getItem(ROUTINES_KEY) || "[]")); } catch { list = []; }
  Playbooks.setCustom(list);
  return list;
};

function saveRoutines(list) {
  const clean = Routines.clean(list);
  try { localStorage.setItem(ROUTINES_KEY, JSON.stringify(clean)); } catch {}
  Playbooks.setCustom(clean);
}

window.deleteRoutine = function deleteRoutine(id) {
  const list = loadRoutines();
  if (!list.some(p => p.id === id)) return false;
  saveRoutines(list.filter(p => p.id !== id));
  return true;
};

/** Saves recorded steps as a routine; general: the documents become slots. Returns the playbook. */
window.saveRoutine = function saveRoutine(name, steps, { general = true } = {}) {
  const list = loadRoutines();
  const g = general ? Routines.generalize(steps) : { steps: steps.map(({ tool, args, label }) => ({ tool, args, label })), slots: [] };
  if (!g.steps.length) return null;
  const pb = Routines.toPlaybook(name, g.steps, g.slots, { existing: Playbooks.list() });
  saveRoutines([...list, pb]);
  return pb;
};

function routineBar() {
  let bar = document.getElementById("routineBar");
  if (!window.routineRecording) { if (bar) bar.remove(); return; }
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "routineBar";
    bar.className = "routine-bar";
    bar.setAttribute("role", "status");
    document.body.appendChild(bar);
    bar.addEventListener("click", ev => {
      if (ev.target.closest("[data-stop-recording]")) stopRoutineRecording();
      if (ev.target.closest("[data-cancel-recording]")) stopRoutineRecording({ discard: true });
    });
  }
  const n = window.routineRecording.steps.length;
  bar.innerHTML = `<span class="routine-dot" aria-hidden="true"></span><strong>Recording a routine</strong>
    <span class="routine-count">${n ? `${n} step${n === 1 ? "" : "s"}: ${esc(window.routineRecording.steps[n - 1].label)}` : "Press the buttons you want to repeat"}</span>
    <button type="button" class="btn btn-sm btn-primary" data-stop-recording>Stop and review</button>
    <button type="button" class="btn btn-sm" data-cancel-recording>Cancel</button>`;
}

/** Starts recording: the listed buttons' functions are wrapped to log each press made by a person */
window.startRoutineRecording = function startRoutineRecording() {
  if (window.routineRecording) return false;
  window.routineRecording = { steps: [], originals: {}, depth: 0 };
  const rec = window.routineRecording;
  Routines.RECORDED.forEach(fn => {
    const orig = window[fn];
    if (typeof orig !== "function") return;
    rec.originals[fn] = orig;
    window[fn] = function (...args) {
      // A press made by the agent or a playbook isn't the person's
      if (!window.caseChatRun && !(window.playbookRunning && playbookRunning()) && rec.depth === 0) {
        const step = Routines.step(fn, args, caseData);
        if (step) { rec.steps.push(step); routineBar(); }
      }
      rec.depth++;
      let out;
      try { out = orig.apply(this, args); } catch (err) { rec.depth--; throw err; }
      if (out && typeof out.then === "function") return out.finally(() => { rec.depth--; });
      rec.depth--;
      return out;
    };
  });
  routineBar();
  notify("Recording: press the buttons you want in the routine, then Stop and review.", "info");
  return true;
};

/** Stops recording and opens the review (unless discard); returns the recorded steps */
window.stopRoutineRecording = function stopRoutineRecording({ discard = false, review = true } = {}) {
  const rec = window.routineRecording;
  if (!rec) return [];
  Object.entries(rec.originals).forEach(([fn, orig]) => { window[fn] = orig; });
  window.routineRecording = null;
  routineBar();
  if (!discard && review) openRoutineReview(rec.steps);
  return rec.steps;
};

window.openRoutineReview = function openRoutineReview(steps) {
  const box = document.createElement("div");
  box.className = "routine-review";
  const list = steps.slice();
  const draw = () => {
    const g = Routines.generalize(list);
    const general = box.querySelector("[data-general]") ? box.querySelector("[data-general]").checked : true;
    const name = box.querySelector("[data-name]") ? box.querySelector("[data-name]").value : "";
    box.innerHTML = list.length ? `
      <p class="field-hint">These are the steps you pressed. Each runs again through the same tool. Remove any you don't want.</p>
      <ol class="routine-steps">${list.map((s, i) => `<li data-i="${i}"><span>${esc(general ? g.steps[i].label : s.label)}</span>
        <button type="button" class="btn btn-sm" data-remove aria-label="Remove step ${i + 1}">Remove</button></li>`).join("")}</ol>
      ${g.slots.length ? `<label class="routine-general"><input type="checkbox" data-general ${general ? "checked" : ""}> Ask which document to use each time (instead of always ${esc(g.slots.map(s => s.example).join(" and "))})</label>` : ""}
      <label class="routine-name">Name <input class="field-input" data-name placeholder="New evidence routine" value="${esc(name)}"></label>`
      : `<p class="empty-state">Nothing was recorded. The buttons a routine can repeat: tag a document, describe an exhibit again, read scanned pages, check against filings, find personal information, discovery for the gaps.</p>`;
  };
  box.addEventListener("click", ev => {
    if (ev.target.closest("[data-remove]")) { list.splice(Number(ev.target.closest("li").dataset.i), 1); draw(); }
  });
  box.addEventListener("change", ev => { if (ev.target.matches("[data-general]")) draw(); });
  draw();
  return openDialog({ title: "Save the routine", content: box, actions: [{ label: "Discard", value: "discard" }, { label: "Save routine", value: "save", variant: "primary" }] }).then(choice => {
    if (choice !== "save" || !list.length) return null;
    const general = box.querySelector("[data-general]") ? box.querySelector("[data-general]").checked : false;
    const pb = saveRoutine(box.querySelector("[data-name]").value, list, { general });
    if (pb) notify(`Saved "${pb.label}". Run it from Work the case, or ask the chat to run it.`, "success");
    return pb;
  });
};

loadRoutines();
