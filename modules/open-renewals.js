// Function Module: openRenewals (#1071). Dates and renewals: licenses, permits, certifications, leases, contracts,
// insurance, registrations and warranties, each with its due date, how often it comes back and any notice window.
// They show in the deadline list and its reminders.

window.openRenewals = function openRenewals() {
  const content = document.createElement("div");
  content.className = "renewals";
  const done = openDialog({ title: tr("Dates and renewals"), content, actions: [{ label: tr("Close"), value: null }] });
  const today = DiscoveryResponse.todayIso();
  let kind = "license", error = "";
  const fmt = d => DiscoveryResponse.formatDate(d);
  const exhibits = () => (caseData.exhibits || []).filter(Boolean);
  const uidOf = doc => doc.uid || (doc.uid = `ex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);

  const render = () => {
    const rows = Renewals.list(caseData);
    const k = Renewals.kindOf(kind);
    content.innerHTML = `
      <p class="rn-intro">${tr("Licenses, permits, leases, contracts, insurance and anything else that has to be renewed or ends on a date. Each shows in Deadlines with reminders as it gets close.")}</p>
      ${rows.length ? `<ul class="rn-list">${rows.map(r => {
        const nb = Renewals.noticeBy(r);
        const late = !r.done && r.due < today;
        return `<li data-rn-id="${esc(r.id)}" class="${r.done ? "is-done" : late ? "is-late" : ""}">
          <div class="rn-main">
            <strong>${esc(r.title)}</strong>${r.number ? ` <span class="rn-number">${esc(r.number)}</span>` : ""}
            <span class="rn-kind">${esc(tr(Renewals.kindOf(r.kind).label))}${r.who ? ` · ${esc(r.who)}` : ""}</span>
            <span class="rn-due">${r.done ? tr("Done") : `${late ? tr("Past due") + ": " : ""}${esc(fmt(r.due))}`}${nb && !r.done ? ` · ${tr("notice by")} ${esc(fmt(nb))}` : ""}${r.every ? ` · ${esc(tr((Renewals.EVERY.find(e => e.months === r.every) || { label: "" }).label))}` : ""}</span>
            ${r.notes ? `<span class="rn-notes">${esc(r.notes)}</span>` : ""}
          </div>
          <div class="rn-actions">
            ${r.done ? "" : `<button type="button" class="btn btn-small" data-rn-renew>${r.every ? tr("Renewed") : tr("Handled")}</button>`}
            ${r.exhibitUid ? `<button type="button" class="btn btn-small" data-rn-open>${tr("Open the paper")}</button>` : ""}
            <button type="button" class="btn btn-small btn-ghost" data-rn-remove>${tr("Remove")}</button>
          </div></li>`;
      }).join("")}</ul>` : `<p class="muted rn-empty">${tr("Nothing yet. Add the first one below.")}</p>`}
      <fieldset class="rn-form"><legend>${tr("Add a date")}</legend>
        <label>${tr("What is it")} <select data-rn-kind>${Renewals.KINDS.map(x => `<option value="${x.id}"${x.id === kind ? " selected" : ""}>${esc(tr(x.label))}</option>`).join("")}</select></label>
        <label>${tr("Name")} <input type="text" data-rn-title placeholder="${esc(tr("e.g. Food handler permit, Barn lease, Truck insurance"))}"></label>
        <label>${kind === "lease" || kind === "contract" ? tr("Ends or renews on") : kind === "warranty" ? tr("Warranty ends on") : tr("Due on")} <input type="date" data-rn-due></label>
        <label>${tr("Comes back")} <select data-rn-every>${Renewals.EVERY.map(e => `<option value="${e.months}"${e.months === k.every ? " selected" : ""}>${esc(tr(e.label))}</option>`).join("")}</select></label>
        ${kind === "lease" || kind === "contract" ? `<label>${tr("Notice needed (days before)")} <input type="number" min="0" max="730" data-rn-notice value="${k.notice || 0}"></label><p class="field-hint">${tr("Many leases and contracts renew on their own unless you give notice by a set number of days before. Check yours.")}</p>` : ""}
        <label>${tr("With (agency, landlord, company)")} <input type="text" data-rn-who></label>
        <label>${tr("Number (license, policy, account)")} <input type="text" data-rn-number></label>
        ${exhibits().length ? `<label>${tr("The paper")} <select data-rn-exhibit><option value="">${tr("None")}</option>${exhibits().map((x, i) => `<option value="${i}">${esc([x.id, x.title || x.name].filter(Boolean).join(": ") || x.uid)}</option>`).join("")}</select></label>` : ""}
        <label>${tr("Notes")} <input type="text" data-rn-notes></label>
        ${error ? `<p class="notice-error" role="alert">${esc(error)}</p>` : ""}
        <button type="button" class="btn btn-primary" data-rn-add>${tr("Add")}</button>
      </fieldset>`;
  };
  render();

  const saved = () => { saveCaseState(); if (typeof renderDeadlines === "function") renderDeadlines(); render(); };
  content.addEventListener("change", e => {
    if (e.target.matches("[data-rn-kind]")) { kind = e.target.value; error = ""; render(); }
  });
  content.addEventListener("click", e => {
    const row = e.target.closest("[data-rn-id]");
    if (row && e.target.closest("[data-rn-renew]")) {
      checkpointCase?.("Renewed a date");
      const { item } = Renewals.markRenewed(caseData, row.dataset.rnId, { on: today });
      saved();
      notify(item && !item.done ? `${tr("Next due")} ${fmt(item.due)}.` : tr("Marked done."));
      return;
    }
    if (row && e.target.closest("[data-rn-open]")) {
      const r = Renewals.list(caseData).find(x => x.id === row.dataset.rnId);
      const idx = r ? (caseData.exhibits || []).findIndex(x => x && x.uid === r.exhibitUid) : -1;
      if (idx >= 0) openPageViewer("exhibit", idx, 0, e.target);
      else notify(tr("That paper isn't in the case anymore."));
      return;
    }
    if (row && e.target.closest("[data-rn-remove]")) { checkpointCase?.("Removed a date"); Renewals.remove(caseData, row.dataset.rnId); saved(); return; }
    if (!e.target.closest("[data-rn-add]")) return;
    const val = sel => content.querySelector(sel)?.value ?? "";
    checkpointCase?.("Added a date");
    const res = Renewals.add(caseData, {
      kind, title: val("[data-rn-title]"), due: val("[data-rn-due]"), every: val("[data-rn-every]"),
      notice: content.querySelector("[data-rn-notice]") ? val("[data-rn-notice]") : null,
      who: val("[data-rn-who]"), number: val("[data-rn-number]"), notes: val("[data-rn-notes]"),
      exhibitUid: val("[data-rn-exhibit]") !== "" ? uidOf(exhibits()[Number(val("[data-rn-exhibit]"))]) : ""
    });
    if (res.error) { error = tr(res.error); render(); return; }
    error = "";
    saved();
    notify(tr("Added. It shows in Deadlines."));
  });
  return done;
};
