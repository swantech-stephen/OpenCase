// Court day checklist (issue #557): the window to pick a hearing or trial, tick off what to bring, and print it.
// The logic is in court-day.js.
const cdEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cdToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** The hearing whose key or title matches, or the next one on the calendar */
window.courtDayHearing = function courtDayHearing(which = "") {
  const list = CourtDay.hearings(caseData, { today: cdToday() });
  const w = String(which || "").trim().toLowerCase();
  return (w && list.find(h => h.key.toLowerCase() === w || h.title.toLowerCase().includes(w) || h.date === w)) || list[0] || null;
};

/** Ticks or unticks one item for a hearing */
window.checkCourtDayItem = function checkCourtDayItem(hearing, id, on) {
  CourtDay.setCheck(caseData, hearing, id, on);
  saveCaseState();
};

/** Drafts the printable checklist */
window.draftCourtDayChecklist = function draftCourtDayChecklist(hearing) {
  const list = CourtDay.build(caseData, hearing);
  createDraft("court-day-checklist", `Court day checklist: ${hearing.title}, ${hearing.date}`, CourtDay.html(list));
  return list;
};

window.openCourtDay = async function openCourtDay() {
  const wrap = document.createElement("div");
  wrap.className = "cd";
  const hearings = CourtDay.hearings(caseData, { today: cdToday() });
  let picked = hearings[0] || null;
  const draw = () => {
    if (!picked) {
      wrap.innerHTML = `<p>No hearings or trial dates on the court calendar from today on. Add one in Court &amp; clerk → Court calendar, then come back.</p>`;
      return;
    }
    const list = CourtDay.build(caseData, picked);
    wrap.innerHTML = `<p class="field-hint">What to bring and where to be. Copies are counted for the judge, each other side${list.trial ? ", the witness" : ""} and you. Ticks are saved, so you can use this on your phone on the day.</p>
      <label class="cd-pick">Hearing <select class="field-input" data-cd-hearing>${hearings.map((h, i) => `<option value="${i}"${h === picked ? " selected" : ""}>${cdEsc(h.date)}${h.time ? ` ${cdEsc(h.time)}` : ""}: ${cdEsc(h.title)}</option>`).join("")}</select></label>
      <p class="cd-progress" role="status">${list.checked} of ${list.total} ready</p>
      ${list.sections.map(s => `<section class="cd-section"><h3>${cdEsc(s.title)}</h3><ul>${s.items.map(i => `<li><label class="cd-item${i.done ? " cd-done" : ""}"><input type="checkbox" data-cd-id="${cdEsc(i.id)}"${i.done ? " checked" : ""}> <span>${cdEsc(i.text)}${i.detail ? `<small>${cdEsc(i.detail)}</small>` : ""}</span></label></li>`).join("")}</ul></section>`).join("")}`;
  };
  wrap.addEventListener("change", ev => {
    const el = ev.target;
    if (el.matches("[data-cd-hearing]")) { picked = hearings[Number(el.value)]; draw(); return; }
    if (el.matches("[data-cd-id]")) { checkCourtDayItem(picked, el.dataset.cdId, el.checked); draw(); }
  });
  draw();
  const pick = await openDialog({ title: "Court day checklist", content: wrap, actions: [{ label: "Close", value: "close" }, ...(picked ? [{ label: "Print checklist", value: "print", variant: "primary" }] : [])] });
  if (pick === "print" && picked) draftCourtDayChecklist(picked);
};
