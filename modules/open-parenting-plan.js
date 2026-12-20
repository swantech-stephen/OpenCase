// Function Module: Parenting plan (#792). Children by initials, a regular schedule with a 4-week calendar and the
// overnight count, holidays, decisions, exchanges, and a parenting-time log. Logic in parenting-plan.js.

/** The two parents' names for drafts: { us, them } */
window.parentingNames = function parentingNames() {
  const info = caseData.caseInfo || {};
  const ctx = typeof getDocumentContext === "function" ? getDocumentContext() : {};
  const us = ctx.activeParty || (caseData.partyRole === "DEFENDANT" ? info.defendant : info.plaintiff) || "";
  const them = (caseData.partyRole === "DEFENDANT" ? info.plaintiff : info.defendant) || "";
  return { us, them };
};

/** Drafts the proposed plan ("plan") or the parenting-time log ("log"); returns { title } or { error } */
window.draftParentingPlan = function draftParentingPlan(which = "plan") {
  const p = ParentingPlan.read(caseData);
  if (which === "log" && !p.log.length) return { error: "Log at least one exchange first." };
  if (which !== "log" && !p.pattern) return { error: "Choose the regular schedule first." };
  const title = which === "log" ? "Parenting time log" : "Proposed parenting plan";
  const body = which === "log" ? ParentingPlan.logHtml(caseData, parentingNames()) : ParentingPlan.planHtml(caseData, parentingNames());
  createDraft(which === "log" ? "parenting-log" : "parenting-plan", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${body}</div>`);
  saveCaseState();
  return { title };
};

window.renderParentingPlan = function renderParentingPlan(wrap, view) {
  const P = ParentingPlan, e = esc, p = P.read(caseData), names = parentingNames();
  const who = w => (w === "us" ? (names.us ? `Me (${names.us})` : "Me") : (names.them ? `Other parent (${names.them})` : "Other parent"));
  const today = new Date().toISOString().slice(0, 10);
  const from = view.from || (p.startsOn && p.startsOn > today ? p.startsOn : today);
  view.from = from;
  const cal = P.calendar(caseData, from, 28), on = P.overnights(caseData), s = P.logSummary(caseData);
  const opt = (obj, cur) => Object.entries(obj).map(([k, l]) => `<option value="${e(k)}"${k === cur ? " selected" : ""}>${e(l.label || l)}</option>`).join("");
  wrap.innerHTML = `
    <p class="field-hint">Put a proposed schedule in writing, see how many overnights each parent has, and keep a record of every exchange.</p>
    <h3 class="pp-h">Children</h3>
    <ul class="pp-list">${p.children.map(c => `<li>${e(c.name)}${c.born ? ` · born ${e(c.born)} (age ${P.ageOn(c.born, today)})` : ""} <button type="button" class="btn btn-small" data-pp-del-child="${e(c.id)}" aria-label="Remove ${e(c.name)}">Remove</button></li>`).join("") || `<li class="field-hint">Add each child by initials, as court papers show them.</li>`}</ul>
    <div class="pp-grid pp-add">
      <label>Initials <input class="field-input" data-pp-child="name" placeholder="J.D."></label>
      <label>Born <input type="date" class="field-input" data-pp-child="born"></label>
      <button type="button" class="btn" data-pp-add-child>Add child</button>
    </div>
    <h3 class="pp-h">Regular schedule</h3>
    <div class="pp-grid">
      <label>Schedule <select class="field-input" data-pp="pattern"><option value="">Choose</option>${opt(P.PATTERNS, p.pattern)}</select></label>
      ${p.pattern === "custom" ? `<label>Overnights in one cycle (A and B) <input class="field-input" data-pp="custom" value="${e(p.custom)}" placeholder="AABBAAABBAABBB"></label>` : ""}
      <label>Starts on <input type="date" class="field-input" data-pp="startsOn" value="${e(p.startsOn)}"></label>
      <label>First turn (A) <select class="field-input" data-pp="first"><option value="us"${p.first === "us" ? " selected" : ""}>${e(who("us"))}</option><option value="them"${p.first === "them" ? " selected" : ""}>${e(who("them"))}</option></select></label>
      <label>Exchange time <input class="field-input" data-pp="exchangeTime" value="${e(p.exchangeTime)}" placeholder="6 p.m."></label>
      <label>Exchange place <input class="field-input" data-pp="exchangePlace" value="${e(p.exchangePlace)}" placeholder="The school"></label>
      <label class="pp-wide">Transportation <input class="field-input" data-pp="transport" value="${e(p.transport)}" placeholder="The parent starting their time picks up."></label>
      <label class="pp-wide">Communication <input class="field-input" data-pp="communication" value="${e(p.communication)}" placeholder="By a co-parenting app; calls with the children at 7 p.m."></label>
    </div>
    ${P.PATTERNS[p.pattern] && P.PATTERNS[p.pattern].detail ? `<p class="field-hint">${e(P.PATTERNS[p.pattern].detail)}</p>` : ""}
    ${cal.length ? `<div class="pp-cal-nav"><button type="button" class="btn btn-small" data-pp-cal="-28" aria-label="Previous 4 weeks">‹</button> <span>Overnights from ${e(from)}</span> <button type="button" class="btn btn-small" data-pp-cal="28" aria-label="Next 4 weeks">›</button>
      <span class="pp-key"><span class="pp-us">Me</span> <span class="pp-them">Other parent</span></span></div>
      <div class="pp-cal" role="table" aria-label="Who has the children each night">${cal.map(d => `<div role="cell" class="pp-day pp-${d.who}${d.holiday ? " pp-holiday" : ""}" title="${e(d.date)}: ${e(who(d.who))}${d.holiday ? ` (${e(d.holiday)})` : ""}"><span>${e(new Date(`${d.date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }))}</span><strong>${Number(d.date.slice(8))}</strong></div>`).join("")}</div>
      <p class="pp-overnights">Over a year from ${e(on.from)}: <strong>${on.us}</strong> overnights with me (${on.usPct}%), <strong>${on.them}</strong> with the other parent (${on.themPct}%).</p>` : ""}
    <h3 class="pp-h">Holidays</h3>
    <ul class="pp-list">${p.holidays.map(h => `<li>${e(h.name)} (${e(h.on)}, ${h.nights} night${h.nights === 1 ? "" : "s"}): ${e(who(h.to))}, ${e(P.HOLIDAY_RULES[h.rule].toLowerCase())} <button type="button" class="btn btn-small" data-pp-del-holiday="${e(h.id)}">Remove</button></li>`).join("") || `<li class="field-hint">Holidays take the place of the regular schedule.</li>`}</ul>
    <div class="pp-grid pp-add">
      <label>Holiday <input class="field-input" data-pp-hol="name" placeholder="Thanksgiving"></label>
      <label>Date (MM-DD) <input class="field-input" data-pp-hol="on" placeholder="11-25"></label>
      <label>Nights <input class="field-input" data-pp-hol="nights" inputmode="numeric" value="1"></label>
      <label>To <select class="field-input" data-pp-hol="to"><option value="us">${e(who("us"))}</option><option value="them">${e(who("them"))}</option></select></label>
      <label>Years <select class="field-input" data-pp-hol="rule">${opt(P.HOLIDAY_RULES, "even")}</select></label>
      <button type="button" class="btn" data-pp-add-holiday>Add holiday</button>
    </div>
    <h3 class="pp-h">Decisions</h3>
    <div class="pp-grid">${Object.entries(P.DECISIONS).map(([k, l]) => `<label>${e(l)} <select class="field-input" data-pp-decision="${k}"><option value="">Not set</option>${opt(P.DECIDERS, p.decisions[k])}</select></label>`).join("")}</div>
    <h3 class="pp-h">Parenting time log</h3>
    <p class="pp-summary">Other parent's time: ${s.them.total} logged, ${s.them.missed} missed, ${s.them.late} late. My time: ${s.us.total} logged, ${s.us.missed} missed, ${s.us.late} late.</p>
    ${(() => { const months = ParentingPlan.byMonth(caseData).slice(-6); return months.length > 1 ? `<table class="pp-months"><caption>Other parent's time by month</caption><thead><tr><th>Month</th><th>Logged</th><th>Late</th><th>No-show</th></tr></thead><tbody>${months.map(m => `<tr><td>${e(m.month)}</td><td>${m.them.total}</td><td>${m.them.late}</td><td>${m.them.missed}</td></tr>`).join("")}</tbody></table>` : ""; })()}
    <p class="field-hint">Log exchanges on the spot with the <button type="button" class="btn-link" data-pp-phone>Exchange log phone app</button>.</p>
    <ul class="pp-list pp-log">${p.log.slice(-12).reverse().map(x => `<li class="pp-${x.outcome}"><strong>${e(x.on)}${x.time ? ` ${e(x.time)}` : ""}</strong>${x.source === "phone" ? ` <span class="pp-phone" title="Logged on the phone">phone</span>` : ""} ${e(x.who === "us" ? "My" : `${names.them || "Other parent"}'s`)} time: ${e(P.OUTCOMES[x.outcome])}${x.minutesLate ? ` (${x.minutesLate} min)` : ""}${x.note ? `: ${e(x.note)}` : ""}${x.handoff ? ` (hand-off: ${e(x.handoff)})` : ""}${x.photos && x.photos.length ? ` · ${x.photos.length} photo${x.photos.length === 1 ? "" : "s"}` : ""} <button type="button" class="btn btn-small" data-pp-del-log="${e(x.id)}">Remove</button></li>`).join("")}</ul>
    <div class="pp-grid pp-add">
      <label>Date <input type="date" class="field-input" data-pp-log="on" value="${e(today)}"></label>
      <label>Whose time <select class="field-input" data-pp-log="who"><option value="them">${e(who("them"))}</option><option value="us">${e(who("us"))}</option></select></label>
      <label>What happened <select class="field-input" data-pp-log="outcome">${opt(P.OUTCOMES, "happened")}</select></label>
      <label>Minutes late <input class="field-input" data-pp-log="minutesLate" inputmode="numeric"></label>
      <label class="pp-wide">Note <input class="field-input" data-pp-log="note" placeholder="Texted at 5:40 that he wasn't coming"></label>
      <button type="button" class="btn" data-pp-add-log>Log it</button>
    </div>
    <div class="pp-warn">${P.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <div class="pp-actions"><button type="button" class="btn btn-primary" data-pp-draft="plan">Draft the proposed plan</button> <button type="button" class="btn" data-pp-draft="log">Draft the parenting time log</button></div>
    <p class="field-hint">Courts decide custody and parenting time on the child's best interests, and many have a required form. Information, not legal advice.</p>`;
};

window.openParentingPlan = async function openParentingPlan() {
  const wrap = document.createElement("div");
  wrap.className = "parenting-plan";
  const view = {};
  const draw = () => renderParentingPlan(wrap, view);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  const val = (attr, k) => wrap.querySelector(`[${attr}="${k}"]`).value;
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.pp) done(ParentingPlan.set(caseData, { [t.dataset.pp]: t.value }));
    else if (t.dataset.ppDecision) done(ParentingPlan.set(caseData, { decisions: { [t.dataset.ppDecision]: t.value } }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-pp-phone")) { openPhoneApps(); return; }
    if (b.hasAttribute("data-pp-add-child")) done(ParentingPlan.addChild(caseData, { name: val("data-pp-child", "name"), born: val("data-pp-child", "born") }));
    else if (b.dataset.ppDelChild) { ParentingPlan.removeChild(caseData, b.dataset.ppDelChild); done(); }
    else if (b.hasAttribute("data-pp-add-holiday")) done(ParentingPlan.addHoliday(caseData, { name: val("data-pp-hol", "name"), on: val("data-pp-hol", "on"), nights: val("data-pp-hol", "nights"), to: val("data-pp-hol", "to"), rule: val("data-pp-hol", "rule") }));
    else if (b.dataset.ppDelHoliday) { ParentingPlan.removeHoliday(caseData, b.dataset.ppDelHoliday); done(); }
    else if (b.hasAttribute("data-pp-add-log")) done(ParentingPlan.logExchange(caseData, { on: val("data-pp-log", "on"), who: val("data-pp-log", "who"), outcome: val("data-pp-log", "outcome"), minutesLate: val("data-pp-log", "minutesLate"), note: val("data-pp-log", "note") }));
    else if (b.dataset.ppDelLog) { ParentingPlan.removeLog(caseData, b.dataset.ppDelLog); done(); }
    else if (b.dataset.ppCal) {
      view.from = new Date(Date.parse(`${view.from}T12:00:00Z`) + Number(b.dataset.ppCal) * 86400000).toISOString().slice(0, 10);
      draw();
    } else if (b.dataset.ppDraft) {
      const r = draftParentingPlan(b.dataset.ppDraft);
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}".`, "success");
    }
  });
  await openDialog({ title: "Parenting plan", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
