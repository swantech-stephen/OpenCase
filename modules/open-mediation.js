// Mediation (#530): the private prep sheet, the confidential statement (Settlement drafts it) and the session log.
// The logic is in mediation.js.
const medEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

window.saveMediationPrep = function saveMediationPrep(fields) {
  const m = Mediation.setPrep(caseData, fields || {});
  saveCaseState();
  return m;
};

window.logMediationSession = function logMediationSession(fields) {
  const out = Mediation.logSession(caseData, fields || {});
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

window.openMediation = function openMediation() {
  const M = Mediation, D = Damages;
  const wrap = document.createElement("div");
  wrap.className = "med";
  const draw = () => {
    const m = M.state(caseData), p = m.prep, n = M.numbers(caseData);
    const money = v => (v ? D.money(v) : "");
    const args = M.theirArguments(caseData);
    const line = (label, v, hint = "") => `<div class="med-num"><span>${label}</span><strong>${v}</strong>${hint ? `<span class="field-hint">${hint}</span>` : ""}</div>`;
    const conf = m.kind === "conference", k = M.checklist(caseData);
    wrap.innerHTML = `<p class="field-hint">${conf ? "A settlement conference is a meeting the court orders, led by a judge or mediator, to try to settle the case. Courts usually set a deadline for a settlement statement and require someone with full authority to settle to attend." : "Mediation is a meeting with a neutral person who helps both sides try to settle."} Plan your numbers before you go. This sheet stays private: it is never put in a draft or shared.</p>
      <div class="med-grid">
        <label>Kind of meeting <select class="field-input" name="kind">${Object.entries(M.KINDS).map(([v, l]) => `<option value="${v}"${(m.kind || "mediation") === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>
        <label>Date <input type="date" class="field-input" name="date" value="${medEsc(m.date || "")}"></label>
        <label>${conf ? "Judge or mediator" : "Mediator"} <input class="field-input" name="mediator" value="${medEsc(m.mediator || "")}"></label>
        <label>Place or link <input class="field-input" name="place" value="${medEsc(m.place || "")}"></label>
      </div>
      <h3 class="med-h">Before you go <span class="field-hint">${k.done} of ${k.total} done</span></h3>
      <div class="med-grid">
        <label>Statement due <input type="date" class="field-input" name="statementDue" value="${medEsc(m.statementDue || "")}"></label>
        <label>Who decides on your side <input class="field-input" name="decider" value="${medEsc(m.decider || "")}" placeholder="You, or the person with authority"></label>
      </div>
      <label class="med-check"><input type="checkbox" name="authority"${m.authority ? " checked" : ""}> ${conf ? "Someone with full authority to settle will attend" : "Whoever decides will be there or reachable"}</label>
      <label class="med-notes">${conf ? "What the order requires (deadline, format, page limit, who gets the statement, who must attend)" : "The mediator's instructions"} <textarea class="field-input" name="orderNotes" rows="2">${medEsc(m.orderNotes || "")}</textarea></label>
      <ul class="med-list">${k.items.map(i => `<li class="${i.done ? "is-done" : i.late ? "is-late" : ""}">${i.done ? "✓" : i.late ? "!" : "○"} ${medEsc(i.text)}${i.due ? ` <span class="field-hint">due ${medEsc(i.due)}${i.late ? ", past due" : ""}</span>` : ""}${i.hint ? ` <span class="field-hint">${medEsc(i.hint)}</span>` : ""}</li>`).join("")}</ul>
      <details class="med-bring"><summary>What to bring</summary><ul>${M.BRING.map(b => `<li>${medEsc(b)}</li>`).join("")}</ul></details>
      <h3 class="med-h">Your numbers (private)</h3>
      <div class="med-grid">
        <label>Best outcome at trial <input class="field-input" name="best" value="${money(p.best)}" placeholder="$20,000"></label>
        <label>Likely award if you win <input class="field-input" name="likely" value="${money(p.likely)}"></label>
        <label>Worst outcome <input class="field-input" name="worst" value="${money(p.worst)}" placeholder="$0"></label>
        <label>Your chance of winning (%) <input class="field-input" name="chance" type="number" min="0" max="100" value="${p.chance ?? ""}"></label>
        <label>Costs still to spend to get through trial <input class="field-input" name="costsToTrial" value="${money(p.costsToTrial)}"></label>
        <label>Walk-away number <input class="field-input" name="walkAway" value="${money(p.walkAway)}"></label>
      </div>
      <div class="med-nums">
        ${line("Trial worth on your estimates", D.money(n.trialValue), `${n.chance}% × likely award − costs still to spend`)}
        ${line("Spent so far", D.money(n.spent), "From Time and costs")}
        ${line("Their last offer", n.theirs != null ? D.money(n.theirs) : "None yet")}
        ${line("Your last offer", n.ours != null ? D.money(n.ours) : "None yet")}
        ${n.theirsVsWalkAway != null ? line("Their offer vs. your walk-away", `${n.theirsVsWalkAway >= 0 ? "+" : "−"}${D.money(Math.abs(n.theirsVsWalkAway))}`) : ""}
      </div>
      <label class="med-notes">Notes <textarea class="field-input" name="notes" rows="2">${medEsc(p.notes || "")}</textarea></label>
      <h3 class="med-h">What they'll likely argue</h3>
      ${args.length ? `<ul>${args.map(a => `<li><strong>${medEsc(a.claim)}</strong>: ${medEsc(a.text)} <span class="field-hint">(${a.status === "none" ? "no proof yet" : "disputed"})</span></li>`).join("")}</ul>` : `<p class="muted">Fill in the proof chart (case board) to see the weak spots they'll press on.</p>`}
      <h3 class="med-h">Questions for the ${conf ? "judge or mediator" : "mediator"}</h3><ul>${M.QUESTIONS.map(q => `<li>${medEsc(q)}</li>`).join("")}</ul>
      <div class="med-actions">
        <button type="button" class="btn btn-primary med-statement">${conf ? "Draft the settlement statement" : "Draft the mediation statement"}</button>
        <button type="button" class="btn med-print">Print the prep sheet</button>
        <button type="button" class="btn med-offers">Offers</button>
      </div>
      <h3 class="med-h">After the session</h3>
      ${m.sessions.length ? `<ul class="med-sessions">${m.sessions.map(s => `<li><strong>${medEsc(s.date || "No date")}</strong> ${medEsc(M.RESULTS[s.result])}${s.next ? `; next: ${medEsc(s.next)}` : ""}${s.notes ? ` <span class="field-hint">${medEsc(s.notes)}</span>` : ""}</li>`).join("")}</ul>` : ""}
      <div class="med-grid">
        <label>Date <input type="date" class="field-input" name="sdate"></label>
        <label>Result <select class="field-input" name="result"><option value="">Choose</option>${Object.entries(M.RESULTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
        <label>Next date <input type="date" class="field-input" name="next"></label>
      </div>
      <button type="button" class="btn med-log">Log the session</button>
      <p class="field-hint">${medEsc(M.NOTE)}</p>`;
  };
  const PREP = ["kind", "statementDue", "decider", "authority", "orderNotes", "date", "mediator", "place", "best", "likely", "worst", "chance", "costsToTrial", "walkAway", "notes"];
  wrap.addEventListener("change", ev => {
    if (!PREP.includes(ev.target.name)) return;
    saveMediationPrep({ [ev.target.name]: ev.target.type === "checkbox" ? ev.target.checked : ev.target.value });
    const focus = ev.target.name;
    draw();
    wrap.querySelector(`[name=${focus}]`)?.focus();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    const v = n => wrap.querySelector(`[name=${n}]`)?.value || "";
    if (b.matches(".med-statement")) { makeMediationStatement(); wrap.closest("dialog")?.close(); }
    else if (b.matches(".med-offers")) { wrap.closest("dialog")?.close(); openSettlement(); }
    else if (b.matches(".med-print")) {
      const w = window.open("", "_blank");
      if (!w) return notify("Allow pop-ups to print.", "error");
      w.document.write(`<!DOCTYPE html><title>Mediation prep (private)</title><pre style="font-family: Georgia, serif; white-space: pre-wrap; max-width: 7in; margin: auto">${medEsc(M.prepText(caseData))}</pre>`);
      w.document.close(); w.print();
    } else if (b.matches(".med-log")) {
      const out = logMediationSession({ date: v("sdate"), result: v("result"), next: v("next") });
      if (out.error) return notify(out.error, "error");
      if (out.session.result === "settled" || out.session.result === "partial") {
        notify("Logged. Write up the terms in the settlement agreement.", "success");
        wrap.closest("dialog")?.close();
        return (window.openSettlementAgreement || window.openSettlement)();
      }
      draw();
    }
  });
  draw();
  openDialog({ title: "Mediation and settlement conference", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
