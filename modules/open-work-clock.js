// Function Module: Work hours clock (#1175). The time log: punches from the Work hours phone app or typed here, the
// daily and weekly totals, the weeks over the person's own threshold, a printable time sheet, and the weekly hours
// copied into Unpaid wages. Logic in work-clock.js.

/** Drafts the time sheet for a period; returns { title } or { error } */
window.draftTimeSheet = function draftTimeSheet({ from = "", to = "" } = {}) {
  const l = WorkClock.log(caseData, { from, to });
  if (!l.shifts.length) return { error: "No shifts in the time log for that period." };
  const ctx = typeof getDocumentContext === "function" ? getDocumentContext() : {};
  const title = `Time sheet${from || to ? `, ${from || "start"} to ${to || "latest"}` : ""}`;
  createDraft("time-sheet", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.4; padding: 20px;">${WorkClock.sheetHtml(caseData, { from, to, name: ctx.activeParty || "", exhibitName: uid => journalExhibitLabel(uid) || "" })}</div>`);
  return { title };
};

/** Copies the time log's weekly hours into Unpaid wages; returns { weeks } */
window.timeLogToWageClaim = function timeLogToWageClaim(opts = {}) {
  const r = WorkClock.toWageClaim(caseData, WageClaim, opts);
  if (r.weeks.length) saveCaseState();
  return r;
};

window.openWorkClock = async function openWorkClock() {
  const wrap = document.createElement("div");
  wrap.className = "work-clock";
  const e = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const W = WorkClock, P = CompanionApps.CLOCK.PUNCHES;
  let from = "", to = "";
  const draw = () => {
    const s = W.read(caseData), l = W.log(caseData, { from, to });
    wrap.innerHTML = `
      <p class="field-hint">A record of your hours made as you work them. Clock in and out on your phone with the <button type="button" class="btn-link" data-wc-phone>Work hours phone app</button>, or type shifts here.</p>
      <div class="wcl-settings">
        <label>Flag weeks over (hours) <input class="field-input" data-wcl-set="threshold" inputmode="decimal" value="${e(s.threshold)}" aria-label="Flag weeks over this many hours"></label>
        <label>Workweek starts <select class="field-input" data-wcl-set="weekStart">${W.DAYS.map((d, i) => `<option value="${i}"${i === s.weekStart ? " selected" : ""}>${d}</option>`).join("")}</select></label>
        <label>Employer <input class="field-input" data-wcl-set="employer" value="${e(s.employer)}" placeholder="Who you worked for"></label>
      </div>
      <div class="wcl-range"><label>From <input type="date" class="field-input" data-wcl-range="from" value="${e(from)}"></label><label>To <input type="date" class="field-input" data-wcl-range="to" value="${e(to)}"></label></div>
      <p class="wcl-sum"><strong>${l.total}</strong> hours · ${l.days.length} day${l.days.length === 1 ? "" : "s"} · ${l.weeks.length} week${l.weeks.length === 1 ? "" : "s"}${l.overWeeks.length ? ` · <span class="wcl-over">${l.overWeeks.length} week${l.overWeeks.length === 1 ? "" : "s"} over ${l.threshold}</span>` : ""}</p>
      ${l.problems.length ? `<p class="wcl-gaps">${l.problems.map(p => e(p.text)).join(" ")}</p>` : ""}
      <div class="wk-actions"><button type="button" class="btn btn-primary" data-wcl-sheet${l.shifts.length ? "" : " disabled"}>Draft the time sheet</button> <button type="button" class="btn" data-wcl-wage${l.weeks.length ? "" : " disabled"}>Copy weekly hours to Unpaid wages</button></div>
      ${l.weeks.length ? `<table class="wcl-table"><thead><tr><th>Week of</th><th>Days</th><th>Hours</th><th>Over ${e(l.threshold)}</th></tr></thead><tbody>${l.weeks.map(w => `<tr class="${w.over ? "is-over" : ""}"><td>${e(w.weekOf)}</td><td>${w.days}</td><td>${w.hours}</td><td>${w.over || ""}</td></tr>`).join("")}</tbody></table>` : `<p class="wk-empty">No shifts yet.</p>`}
      ${l.days.length ? `<details class="wcl-days"><summary>Every day and punch</summary><table class="wcl-table"><tbody>${l.days.slice().reverse().map(d => d.shifts.map(sh => `<tr><td>${e(d.day)}</td><td>${sh.punches.map(p => `<span class="wcl-p">${e(P[p.punch])} ${e(W.clock(p.at))}${p.source === "phone" ? ' <span class="wcl-phone" title="Made on the phone at the time">⏱</span>' : ""}${p.job ? ` · ${e(p.job)}` : ""}${p.photos && p.photos.length ? ` · ${e(p.photos.map(u => journalExhibitLabel(u) || "").filter(Boolean).join(", "))}` : ""} <button type="button" class="btn-link wcl-x" data-wcl-del="${e(p.id)}" aria-label="Remove ${e(P[p.punch])} ${e(p.at)}">×</button></span>`).join(" ")}${sh.open ? ' <em class="wcl-open">no clock-out</em>' : ""}</td><td>${(sh.minutes / 60).toFixed(2)} h</td></tr>`).join("")).join("")}</tbody></table></details>` : ""}
      <h3 class="wk-h">Type a shift</h3>
      <div class="wk-new wcl-new"><label>Day <input type="date" class="field-input" data-wcl-new="day"></label><label>Start <input type="time" class="field-input" data-wcl-new="start"></label><label>End <input type="time" class="field-input" data-wcl-new="end"></label><label>Break (min) <input class="field-input" data-wcl-new="breakMinutes" inputmode="numeric" value="0"></label><label>Job <input class="field-input" data-wcl-new="job"></label><button type="button" class="btn" data-wcl-add>Add the shift</button></div>
      <p class="field-hint">It adds up your hours; what's owed for them is in Unpaid wages.</p>`;
    const d = wrap.querySelector('[data-wcl-new="day"]'); if (d && !d.value) d.value = DiscoveryResponse.todayIso();
  };
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); draw(); return true; };
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.wclSet) done(W.set(caseData, { [t.dataset.wclSet]: t.value }));
    else if (t.dataset.wclRange) { if (t.dataset.wclRange === "from") from = t.value; else to = t.value; draw(); }
  });
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-wc-phone")) { openPhoneApps(); return; }
    if (b.hasAttribute("data-wcl-sheet")) { const r = draftTimeSheet({ from, to }); if (r.error) notify(r.error, "error"); else { notify(`Drafted "${r.title}".`, "success"); wrap.closest("dialog")?.close(); } }
    else if (b.hasAttribute("data-wcl-wage")) {
      const r = timeLogToWageClaim({ from, to });
      notify(r.weeks.length ? `Copied ${r.weeks.length} week${r.weeks.length === 1 ? "" : "s"} of hours to Unpaid wages. Add what you were paid there.` : "No weeks to copy.", r.weeks.length ? "success" : "error");
    } else if (b.hasAttribute("data-wcl-add")) {
      const v = k => wrap.querySelector(`[data-wcl-new="${k}"]`).value;
      done(W.addShift(caseData, { day: v("day"), start: v("start"), end: v("end"), breakMinutes: v("breakMinutes"), job: v("job") }));
    } else if (b.dataset.wclDel) { W.removePunch(caseData, b.dataset.wclDel); done(); }
  });
  draw();
  await openDialog({ title: "Work hours clock", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
