// Witness logistics (issue #555): the window that plans who comes to trial and when, prints the call sheet and drafts
// a letter to each witness. The logic is in witness-logistics.js.
const wlEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const wlToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** Sets one witness's plan (attendance, day, order, minutes, what to bring, needs, confirmed): { row } or { error } */
window.planWitness = function planWitness(who, fields) {
  const out = WitnessLogistics.set(caseData, who, fields);
  if (!out.error) saveCaseState();
  return out;
};

/** Sets the trial date, courthouse address and the time witnesses should arrive */
window.planWitnessTrial = function planWitnessTrial(fields) {
  const out = WitnessLogistics.setTrial(caseData, fields);
  saveCaseState();
  return out;
};

/** Drafts the letter to one witness and records the day it was drafted */
window.draftWitnessLetter = function draftWitnessLetter(who) {
  const p = WitnessLogistics.personOf(caseData, who);
  if (!p) return { error: `No one named ${who} in People.` };
  const ctx = typeof getDocumentContext === "function" ? getDocumentContext() : {};
  const html = WitnessLogistics.letterHtml(caseData, p.id, { sender: ctx.activeParty || "" });
  WitnessLogistics.set(caseData, p.id, { letterOn: wlToday() });
  createDraft("witness-letter", `Letter to witness ${p.name}`, html);
  return { ok: true, name: p.name };
};

/** Drafts the call sheet as a document */
window.draftWitnessCallSheet = function draftWitnessCallSheet() {
  const text = WitnessLogistics.callSheetText(caseData, { today: wlToday() });
  createDraft("witness-call-sheet", "Witness call sheet", `<pre class="wl-sheet">${wlEsc(text)}</pre>`);
  return { ok: true };
};

window.openWitnessLogistics = async function openWitnessLogistics() {
  const wrap = document.createElement("div");
  wrap.className = "wl";
  const draw = () => {
    const r = WitnessLogistics.read(caseData);
    const sheet = WitnessLogistics.callSheet(caseData, { today: wlToday() });
    const rows = sheet.flatMap(d => d.witnesses);
    const subs = Subpoenas.list(caseData);
    wrap.innerHTML = `<p class="field-hint">Who is coming to trial, when, and what they bring. Witnesses come from People (role Witness or Expert). Each one gets a plain letter; the call sheet flags anyone not confirmed.</p>
      <div class="wl-trial" role="group" aria-label="Trial">
        <label>Trial starts <input class="field-input" type="date" name="trialOn" value="${wlEsc(r.trialOn)}"></label>
        <label>Witnesses arrive by <input class="field-input" type="time" name="reportTime" value="${wlEsc(r.reportTime)}"></label>
        <label class="wl-wide">Courthouse address <input class="field-input" name="courthouse" value="${wlEsc(r.courthouse)}"></label>
      </div>
      ${rows.length ? "" : `<p class="wl-empty">No witnesses yet. Add people in People with the role Witness or Expert.</p>`}
      <ol class="wl-list">${rows.map(w => `<li class="wl-entry" data-id="${wlEsc(w.id)}">
        <div class="wl-head"><strong>${wlEsc(w.name)}</strong> <span class="wl-role">${wlEsc(w.role)}</span>
          ${w.confirmedOn ? `<span class="wl-badge wl-ok">Confirmed ${wlEsc(w.confirmedOn)}</span>` : `<span class="wl-badge wl-warn">Not confirmed</span>`}
          ${w.day ? `<span class="wl-when">${wlEsc(w.day)}, about ${wlEsc(w.start)}</span>` : ""}</div>
        ${w.flags.filter(f => f.key !== "unconfirmed").length ? `<p class="wl-flags">${w.flags.filter(f => f.key !== "unconfirmed").map(f => wlEsc(f.text)).join(" · ")}</p>` : ""}
        <div class="wl-grid">
          <label>Attends <select class="field-input" name="attendance">${Object.entries(WitnessLogistics.ATTENDANCE).map(([k, v]) => `<option value="${k}"${w.attendance === k ? " selected" : ""}>${v}</option>`).join("")}</select></label>
          ${w.attendance === "subpoena" ? `<label>Subpoena <select class="field-input" name="subpoenaId"><option value="">None yet</option>${subs.map(s => `<option value="${wlEsc(s.id)}"${w.subpoenaId === s.id ? " selected" : ""}>${wlEsc(s.id)} ${wlEsc(s.recipient)}</option>`).join("")}</select></label>` : ""}
          <label>Day <input class="field-input" type="date" name="day" value="${wlEsc(WitnessLogistics.read(caseData).witnesses[w.id]?.day || "")}"></label>
          <label>Order <input class="field-input" type="number" min="0" name="order" value="${w.order || ""}"></label>
          <label>Minutes <input class="field-input" type="number" min="0" name="minutes" value="${w.minutes || ""}" placeholder="30"></label>
          <label class="wl-wide">Contact <input class="field-input" name="contact" value="${wlEsc(w.contact)}"></label>
          <label class="wl-wide">Available <input class="field-input" name="availability" value="${wlEsc(w.availability)}" placeholder="Mornings only, out of town the 3rd…"></label>
          <label class="wl-wide">Brings (separate with ;) <input class="field-input" name="bring" value="${wlEsc(w.bring.join("; "))}"></label>
          <label class="wl-wide">Interpreter or accessibility needs <input class="field-input" name="needs" value="${wlEsc(w.needs)}"></label>
        </div>
        <div class="wl-actions">
          <button type="button" class="btn btn-sm wl-confirm">${w.confirmedOn ? "Mark not confirmed" : "Mark confirmed today"}</button>
          <button type="button" class="btn btn-sm wl-letter">Draft letter${w.letterOn ? ` (last ${wlEsc(w.letterOn)})` : ""}</button>
          ${w.attendance === "subpoena" && !w.subpoenaId ? `<button type="button" class="btn btn-sm wl-subpoena">Open Subpoenas</button>` : ""}
        </div>
      </li>`).join("")}</ol>
      ${rows.length ? `<details class="wl-preview"><summary>Call sheet</summary><pre>${wlEsc(WitnessLogistics.callSheetText(caseData, { today: wlToday() }))}</pre></details>` : ""}`;
  };
  wrap.addEventListener("keydown", ev => { if (ev.key === "Enter" && ev.target.matches("input")) { ev.preventDefault(); ev.target.blur(); } });
  wrap.addEventListener("change", ev => {
    const el = ev.target;
    if (el.closest(".wl-trial")) { planWitnessTrial({ [el.name]: el.value }); draw(); return; }
    const li = el.closest(".wl-entry");
    if (!li || !el.name) return;
    const out = planWitness(li.dataset.id, { [el.name]: el.value });
    if (out.error) return showToast?.(out.error);
    draw();
  });
  wrap.addEventListener("click", ev => {
    const li = ev.target.closest(".wl-entry");
    if (!li) return;
    if (ev.target.closest(".wl-confirm")) {
      const r = WitnessLogistics.rows(caseData).find(x => x.id === li.dataset.id);
      planWitness(li.dataset.id, { confirmedOn: r.confirmedOn ? "" : wlToday() }); draw();
    } else if (ev.target.closest(".wl-letter")) {
      draftWitnessLetter(li.dataset.id);
      wrap.closest("dialog")?.querySelector('button[value="close"]')?.click();
    } else if (ev.target.closest(".wl-subpoena")) {
      wrap.closest("dialog")?.querySelector('button[value="close"]')?.click();
      setTimeout(() => openSubpoenas(), 0);
    }
  });
  draw();
  const pick = await openDialog({ title: "Witness logistics", content: wrap, actions: [{ label: "Close", value: "close" }, { label: "Draft the call sheet", value: "sheet", variant: "primary" }] });
  if (pick === "sheet") draftWitnessCallSheet();
};
