// Court day kit (#506): the window with the kit for one hearing, a picker for the others, and Print. The logic is in
// court-day.js.
const cdkToday = () => DiscoveryResponse.todayIso();
const cdkCaseTitle = () => { const i = caseData.caseInfo || {}; return i.caseName || [i.plaintiff, i.defendant].filter(Boolean).join(" v. "); };

/** The kit for the next hearing on or after date (YYYY-MM-DD), or the soonest from today */
window.courtDayKitFor = function courtDayKitFor(date = "") {
  const h = CourtDay.next(caseData, { today: cdkToday(), date });
  return h ? CourtDay.kit(caseData, h, { today: cdkToday() }) : null;
};

/** Ticks or unticks one thing to bring for a hearing (saved with the case) */
window.tickCourtDayItem = function tickCourtDayItem(key, item, on) {
  const h = HearingPrep.hearings(caseData).find(x => x.key === key);
  if (!h) return;
  CourtDay.setTick(caseData, h, item, on);
  saveCaseState();
};

/** The kit in a new window, to print */
window.printCourtDayKit = function printCourtDayKit(key) {
  const h = HearingPrep.hearings(caseData).find(x => x.key === key);
  if (!h) return notify("That hearing isn't on the court calendar.", "error");
  const w = window.open("", "_blank");
  if (!w) return notify("Allow pop-ups to print the kit.", "error");
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Court day: ${esc(h.title)}</title><style>
    body { font-family: Georgia, serif; font-size: 11.5pt; line-height: 1.45; margin: 0.7in; color: #111; }
    h1 { font-size: 16pt; margin: 0 0 4px; } h2 { font-size: 12.5pt; margin: 14px 0 4px; border-bottom: 1px solid #999; }
    ul.cdk-bring { list-style: none; padding-left: 0; } .cdk-note { font-size: 9.5pt; color: #444; margin-top: 16px; }
    @media print { .no-print { display: none; } }
  </style></head><body><p class="no-print"><button onclick="window.print()">Print / Save as PDF</button></p>${CourtDay.html(CourtDay.kit(caseData, h, { today: cdkToday() }), { caseTitle: cdkCaseTitle() })}</body></html>`);
  w.document.close();
};

window.openCourtDayKit = async function openCourtDayKit(date = "") {
  const content = document.createElement("div");
  content.className = "court-day";
  const list = HearingPrep.hearings(caseData, { today: cdkToday() });
  let picked = CourtDay.next(caseData, { today: cdkToday(), date }) || list[0] || null;
  const render = () => {
    if (!picked) {
      content.innerHTML = `<p>No hearings or trial dates on the court calendar from today on. Add one in Court &amp; clerk → Court calendar (type Hearing or Trial), then come back.</p>`;
      return;
    }
    content.innerHTML = `<div class="cdk-controls">
        <label>Hearing <select class="field-input" data-cdk-pick>${list.map((h, i) => `<option value="${i}"${h.key === picked.key ? " selected" : ""}>${esc(DiscoveryResponse.formatDate(h.date))}${h.time ? ` ${esc(h.time)}` : ""}: ${esc(h.title)}</option>`).join("")}</select></label>
        <button type="button" class="btn btn-primary" data-cdk-print>Print</button>
        ${HearingPrep.saved(caseData, picked) ? "" : `<button type="button" class="btn" data-cdk-prep>Make prep cards</button>`}
      </div>${CourtDay.html(CourtDay.kit(caseData, picked, { today: cdkToday() }), { caseTitle: cdkCaseTitle(), tickable: true })}`;
  };
  content.addEventListener("change", ev => {
    if (ev.target.matches("[data-cdk-pick]")) { picked = list[Number(ev.target.value)]; render(); }
    if (ev.target.matches("[data-cdk-tick]")) {
      const kit = CourtDay.kit(caseData, picked, { today: cdkToday() });
      tickCourtDayItem(picked.key, kit.bring[Number(ev.target.dataset.cdkTick)], ev.target.checked);
    }
  });
  content.addEventListener("click", ev => {
    if (ev.target.closest("[data-cdk-print]")) return printCourtDayKit(picked.key);
    if (ev.target.closest("[data-cdk-prep]")) { content.closest("dialog")?.close(); return openHearingPrep(); }
  });
  render();
  await openDialog({ title: "Court day kit", content, actions: [{ label: "Close", value: "close" }] });
};
