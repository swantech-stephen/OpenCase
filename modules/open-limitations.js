// Function Module: Claims → Time limits to file (issue #449). For each count: the kind of claim, the date it arose
// (typed, or picked from the chronology) and the period listed for that kind of claim in the case's jurisdiction
// (limitations.js) or typed in, then the last day to file and the time left, with warnings at 90, 30 and 7 days.
// It lists the things that can move the date for the person to look into; it decides nothing.

const limEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
var limitationsBox = null;

/** Sets part of a count's time limit: { type, arose, years, cite, note } (blank clears it) */
window.setCountLimitation = function setCountLimitation(index, patch) {
  const count = (caseData.counts || [])[index];
  if (!count) return false;
  const lim = { ...(count.limitations || {}) };
  Object.entries(patch || {}).forEach(([k, v]) => {
    if (!["type", "arose", "years", "cite", "note"].includes(k)) return;
    const val = k === "years" ? (Number(v) > 0 ? Math.round(Number(v) * 100) / 100 : "") : String(v == null ? "" : v).trim();
    if (val === "" || val == null) delete lim[k]; else lim[k] = val;
  });
  if (Object.keys(lim).length) count.limitations = lim; else delete count.limitations;
  saveCaseState();
  return true;
};

const LIM_LEVEL_TEXT = { passed: "The last day listed has passed", 7: "7 days or less left", 30: "30 days or less left", 90: "90 days or less left", ok: "" };

/** A short line for a count's row: "Last day to file (listed): Mar 4, 2027 · 120 days" */
window.limitationLineHtml = function limitationLineHtml(index) {
  const count = (caseData.counts || [])[index];
  if (!count || !count.limitations) return "";
  const r = Limitations.forCount(caseData, count);
  if (!r.lastDay) return "";
  const left = r.daysLeft < 0 ? `${-r.daysLeft} days ago` : r.daysLeft === 0 ? "today" : `${r.daysLeft} day${r.daysLeft === 1 ? "" : "s"} left`;
  return `<div class="lim-line is-${limEsc(r.level)}"><button type="button" class="btn-link" onclick="openLimitations(${index})">Time limit to file (listed): ${limEsc(DeadlineRules.pretty(r.lastDay))} · ${limEsc(left)}</button></div>`;
};

window.renderLimitations = function renderLimitations({ first = false, focus = null } = {}) {
  const wrap = limitationsBox;
  if (!wrap || (!first && !wrap.isConnected)) return;
  const counts = caseData.counts || [];
  const j = Jurisdictions.forInfo(caseData.caseInfo || {});
  // chronology dates are typed freely ("Oct 12, 2025"); read each one into YYYY-MM-DD rather than dropping it
  const facts = (caseData.timeline || []).map((t, i) => ({ i, date: DateInput.iso(t.date), text: String(t.event || "") })).filter(f => f.date);
  wrap.innerHTML = `
    <p class="field-hint">For each claim: what kind it is and when it arose. The period shown is the one listed here for that kind of claim in ${limEsc(j.name || j.id)}, with the statute cited; these were entered from memory, so check the statute before relying on them. This is information to help you check, not legal advice.</p>
    ${counts.length ? "" : `<p class="muted">No counts yet. Add them under Claims & relief.</p>`}
    ${counts.map((count, index) => {
      const r = Limitations.forCount(caseData, count);
      const lim = count.limitations || {};
      return `<section class="lim-count is-${limEsc(r.level || "unknown")}" data-i="${index}" ${focus === index ? 'data-focus="1"' : ""}>
        <h3>Count ${getRoman(index + 1)}${count.title ? `: ${limEsc(count.title)}` : ""}${count.filed ? ' <span class="badge">Filed</span>' : ""}</h3>
        <div class="lim-fields">
          <label>Kind of claim <select class="field-input lim-type">
            <option value="">${r.guessed ? `Looks like: ${limEsc(r.typeLabel)}` : "Pick one"}</option>
            ${Limitations.TYPES.map(t => `<option value="${t.id}" ${lim.type === t.id ? "selected" : ""}>${limEsc(t.label)}</option>`).join("")}
          </select></label>
          <label>Date it arose <input type="date" class="field-input lim-arose" value="${limEsc(lim.arose || "")}"></label>
          ${facts.length ? `<label>Or from the chronology <select class="field-input lim-fact"><option value="">Pick a fact…</option>${facts.map(f => `<option value="${limEsc(f.date)}">${limEsc(f.date)}: ${limEsc(f.text.slice(0, 70))}</option>`).join("")}</select></label>` : ""}
          <label>Period in years (blank uses the one listed) <input type="number" min="0" step="0.5" class="field-input lim-years" value="${limEsc(lim.years || "")}" placeholder="${r.years && !r.typedYears ? r.years : ""}"></label>
        </div>
        <div class="lim-result">
          ${r.missing.length ? `<p class="muted">Still needed: ${limEsc(r.missing.join(", "))}.</p>` : ""}
          ${r.years ? `<p>The period ${r.typedYears ? "you entered" : "listed for this kind of claim"} is <strong>${r.years} year${r.years === 1 ? "" : "s"}</strong>${r.cite ? ` (${limEsc(r.cite)})` : ""}${r.checked ? "" : ' <span class="lim-unchecked">entered from memory: check the statute</span>'}.</p>` : ""}
          ${r.lastDay ? `<p class="lim-last">Last day to file, as counted here: <strong>${limEsc(DeadlineRules.pretty(r.lastDay))}</strong> · ${r.daysLeft < 0 ? `${-r.daysLeft} days ago` : `${r.daysLeft} day${r.daysLeft === 1 ? "" : "s"} left`}${LIM_LEVEL_TEXT[r.level] ? ` · <span class="lim-warn">${limEsc(LIM_LEVEL_TEXT[r.level])}</span>` : ""}</p>` : ""}
          <details class="lim-flags"><summary>Things that can move this date, to look into</summary><ul>${r.flags.map(f => `<li>${limEsc(f)}</li>`).join("")}</ul></details>
        </div>
      </section>`;
    }).join("")}`;
  const target = wrap.querySelector('[data-focus="1"]');
  if (target && first) setTimeout(() => target.scrollIntoView({ block: "center" }), 50);
};

window.openLimitations = async function openLimitations(focus = null) {
  const wrap = document.createElement("div");
  wrap.className = "lim";
  limitationsBox = wrap;
  wrap.addEventListener("change", ev => {
    const sec = ev.target.closest(".lim-count");
    if (!sec) return;
    const i = Number(sec.dataset.i);
    if (ev.target.classList.contains("lim-type")) setCountLimitation(i, { type: ev.target.value });
    else if (ev.target.classList.contains("lim-arose")) setCountLimitation(i, { arose: ev.target.value });
    else if (ev.target.classList.contains("lim-fact")) { if (!ev.target.value) return; setCountLimitation(i, { arose: ev.target.value }); }
    else if (ev.target.classList.contains("lim-years")) setCountLimitation(i, { years: ev.target.value });
    else return;
    renderLimitations();
    if (typeof refreshCounts === "function") refreshCounts();
  });
  renderLimitations({ first: true, focus });
  await openDialog({ title: "Time limits to file", content: wrap, actions: [{ label: "Close", value: "close" }] });
  limitationsBox = null;
};
