// Function Module: renderDeadlines (issue #273)
// The Deadlines list on the overview tab and, on every tab, a banner for the nearest deadline once it is within two
// weeks (louder at 7, 3 and 1 days, and when overdue).
window.renderDeadlines = function renderDeadlines() {
  const all = DeadlineRules.list(caseData);
  const open = all.filter(d => !d.done);
  const tone = d => d.level === "overdue" || d.level === "today" || d.level === 1 ? "is-urgent" : d.level === 3 || d.level === 7 ? "is-soon" : d.level === 14 ? "is-ahead" : "";

  const listEl = document.getElementById("deadlinesList");
  if (listEl) {
    listEl.innerHTML = (window.bankruptcyBanner?.() || "") + (open.length
      ? open.slice(0, 6).map(d => `
        <div class="deadline-row ${tone(d)}">
          <span class="deadline-when">${esc(d.due ? DeadlineRules.pretty(d.due) : "Date unknown")}</span>
          <span class="deadline-title">${esc(d.title)}</span>
          <span class="deadline-left">${esc(d.when)}</span>
          ${d.rule ? `<span class="deadline-rule muted">${esc(d.rule)}</span>` : ""}
        </div>`).join("") + (open.length > 6 ? `<p class="muted">and ${open.length - 6} more.</p>` : "")
      : window.MatterType && !MatterType.isCourt(caseData)
        ? `<p class="muted">${tr("Nothing coming up. Add licenses, permits, leases, insurance and other dates in Dates and renewals.")}</p>`
        : `<p class="muted">No deadlines yet. They start when you enter the date a paper was served on you: the complaint (in Deadlines), or the date served on their discovery.</p>`);
  }

  const banner = document.getElementById("deadlineBanner");
  if (banner) {
    const next = open.find(d => d.level != null);
    if (!next) { banner.classList.add("hidden"); banner.innerHTML = ""; return; }
    const more = open.filter(d => d.level != null).length - 1;
    banner.className = `deadline-banner ${tone(next)}`;
    banner.innerHTML = `<span class="deadline-banner-icon" aria-hidden="true">⏰</span>
      <span><strong>${esc(next.title)}</strong> is ${esc(next.when)}${next.due ? ` (${esc(DeadlineRules.pretty(next.due))})` : ""}.${next.warning ? ` ${esc(next.warning)}` : ""}${more > 0 ? ` ${more} more coming up.` : ""}</span>
      <button type="button" class="btn btn-small" onclick="openDeadlines()">Deadlines</button>`;
  }
};
