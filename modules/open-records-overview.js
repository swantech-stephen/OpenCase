// Function Module: Records overview (#1114). One page with every records area, how many entries each has and
// what needs a look, flagged areas first. Logic in records-overview.js.
window.roEsc = function roEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.recordsFarmShown = function recordsFarmShown() { return document.body?.dataset?.matter === "farm"; };

window.renderRecordsOverview = function renderRecordsOverview(wrap) {
  const e = roEsc, list = RecordsOverview.overview(caseData, { farm: recordsFarmShown() });
  const flagged = list.filter(a => a.flags.length);
  const card = a => `<li class="ro-card${a.flags.length ? " ro-flagged" : ""}" data-ro-area="${e(a.id)}">
      <div class="ro-head"><strong>${e(a.label)}</strong><span class="ro-count">${a.count ? `${a.count} ${a.count === 1 ? "entry" : "entries"}` : "Empty"}</span></div>
      ${a.flags.map(f => `<p class="ro-flag">${e(f)}</p>`).join("")}
      <button type="button" class="btn btn-sm" data-ro-open="${e(a.open)}" aria-label="Open ${e(a.label)}">Open</button></li>`;
  const groups = RecordsOverview.GROUPS.map(g => {
    const items = list.filter(a => a.group === g && !a.flags.length);
    return items.length ? `<h4>${e(g)}</h4><ul class="ro-grid">${items.map(card).join("")}</ul>` : "";
  }).join("");
  wrap.innerHTML = `
    <p class="field-hint">Everything you keep, in one place. Areas with something to look at come first.</p>
    ${flagged.length ? `<h4>Needs a look</h4><ul class="ro-grid">${flagged.map(card).join("")}</ul>` : `<p class="ro-clear">Nothing flagged right now.</p>`}
    ${groups}`;
};

window.openRecordsOverview = async function openRecordsOverview() {
  const wrap = document.createElement("div");
  wrap.className = "records-overview";
  renderRecordsOverview(wrap);
  let next = null;
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("[data-ro-open]"); if (!b) return;
    next = b.dataset.roOpen;
    wrap.closest("dialog")?.close("close");
  });
  await openDialog({ title: "Records overview", content: wrap, actions: [{ label: "Close", value: "close" }] });
  if (next && typeof window[next] === "function") window[next]();
};
