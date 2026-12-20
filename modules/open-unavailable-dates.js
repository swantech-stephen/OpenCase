// Dates I can't make (issue #568): the window that lists, adds and removes the dates, shows the court dates and
// deadlines that land on one, and drafts the "dates I am unavailable" paragraph. Logic is in unavailable-dates.js.

const udEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** The party name the paragraph speaks for ("I" when unknown) */
window.unavailableParty = function unavailableParty() {
  const ctx = typeof getDocumentContext === "function" ? getDocumentContext() : null;
  return (ctx && (ctx.activeParty || ctx.activeRole)) || "";
};

/** Adds a date or range. Returns the range, or { error }. */
window.addUnavailableDates = function addUnavailableDates({ from, to, reason } = {}) {
  const range = UnavailableDates.add(caseData, { from, to, reason });
  if (!range) return { error: "Give a start date (YYYY-MM-DD)." };
  saveCaseState();
  return range;
};

window.removeUnavailableDates = function removeUnavailableDates(id) {
  const ok = UnavailableDates.remove(caseData, id);
  if (ok) saveCaseState();
  return ok;
};

/** Saves the paragraph as a draft and returns it */
window.draftUnavailableParagraph = function draftUnavailableParagraph() {
  const text = UnavailableDates.paragraph(caseData, { today: DiscoveryResponse.todayIso(), party: unavailableParty() });
  createDraft("unavailable-dates", "Dates unavailable", `<p>${udEsc(text)}</p>`);
  saveCaseState();
  return text;
};

window.openUnavailableDates = async function openUnavailableDates() {
  const content = document.createElement("div");
  content.className = "unavailable-dates";
  let error = "", drafted = "";
  const render = () => {
    const today = DiscoveryResponse.todayIso();
    const ranges = UnavailableDates.list(caseData);
    const clashes = UnavailableDates.conflicts(caseData, { today });
    content.innerHTML = `
      <p class="ud-intro">Days you can't make: work, travel, medical, children. Courts ask for these at scheduling, and SuperSuit warns you when a hearing, deposition or deadline lands on one. The reason stays with you; it never goes in the paragraph.</p>
      <div class="ud-add" data-ud-add>
        <label>From <input type="date" class="field-input" name="from" required></label>
        <label>To <input type="date" class="field-input" name="to"></label>
        <label class="ud-reason">Reason (private) <input type="text" class="field-input" name="reason" maxlength="200" placeholder="e.g. work trip"></label>
        <button type="button" class="btn btn-primary" data-ud-submit>Add</button>
      </div>
      ${error ? `<p class="notice-error" role="alert">${udEsc(error)}</p>` : ""}
      ${ranges.length ? `<ul class="ud-list">${ranges.map(r => `<li data-ud-range="${udEsc(r.id)}"><span>${udEsc(UnavailableDates.rangeText(r))}${r.reason ? ` <em class="muted">(${udEsc(r.reason)})</em>` : ""}</span><button type="button" class="btn btn-small" data-ud-remove="${udEsc(r.id)}" aria-label="Remove ${udEsc(UnavailableDates.rangeText(r))}">Remove</button></li>`).join("")}</ul>` : `<p class="muted">No dates yet.</p>`}
      <h4>Conflicts</h4>
      ${clashes.length ? `<ul class="ud-conflicts">${clashes.map(c => `<li data-ud-conflict="${udEsc(c.kind)}"><strong>${udEsc(c.title)}</strong> (${udEsc(UnavailableDates.pretty(c.date))}) lands on ${udEsc(UnavailableDates.rangeText(c.range))}. ${udEsc(c.advice)}</li>`).join("")}</ul>` : `<p class="muted">Nothing on the court calendar or in your deadlines lands on these dates.</p>`}
      <div class="ud-actions"><button type="button" class="btn" data-ud-draft>Draft the paragraph</button></div>
      ${drafted ? `<p class="ud-paragraph" data-ud-paragraph>${udEsc(drafted)}</p><p class="muted">Saved in Drafts as "Dates unavailable". Use it in a scheduling report or a letter to the other side.</p>` : ""}`;
  };
  render();
  // The dialog is a form, so this is a div: the button and Enter add the dates
  const addFromFields = () => {
    const box = content.querySelector("[data-ud-add]");
    const val = n => box.querySelector(`[name="${n}"]`).value;
    const out = addUnavailableDates({ from: val("from"), to: val("to"), reason: val("reason") });
    error = out.error || "";
    render();
  };
  content.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target.closest("[data-ud-add]")) { e.preventDefault(); addFromFields(); }
  });
  content.addEventListener("click", e => {
    if (e.target.closest("[data-ud-submit]")) return addFromFields();
    const rm = e.target.closest("[data-ud-remove]");
    if (rm) { removeUnavailableDates(rm.dataset.udRemove); return render(); }
    if (e.target.closest("[data-ud-draft]")) { drafted = draftUnavailableParagraph(); render(); }
  });
  await openDialog({ title: "Dates I can't make", content, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
