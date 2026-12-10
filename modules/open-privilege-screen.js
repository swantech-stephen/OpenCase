// Function Module: openPrivilegeScreen (issue #203) — Evidence → Privilege check, and the check Produce evidence
// runs before a download. Lists the exhibits PrivilegeScreen flags as possibly privileged, with why and where, and
// lets each be withheld (privilege log + slip sheet), redacted in the page viewer (#119) or cleared.
window.openPrivilegeScreen = async function openPrivilegeScreen() {
  const box = document.createElement("div");
  box.className = "privilege-screen";
  const statusText = { withheld: "Withheld", redacted: "Redacted", cleared: "Cleared" };
  let flags = [];
  const render = () => {
    flags = PrivilegeScreen.screen(caseData);
    const open = flags.filter(f => f.status === "open").length;
    box.innerHTML = flags.length ? `
      <small class="field-hint">${open ? `${open} exhibit${open === 1 ? "" : "s"} to review.` : "Every flag has been reviewed."} Flags come from privilege wording in the text, and from anyone listed as Counsel under People (also as an email's sender or recipient). They are hints; read each one.</small>
      <ul class="privilege-screen-list">
        ${flags.map((f, i) => `<li class="privilege-screen-item${f.status === "open" ? "" : " is-decided"}" data-i="${i}">
          <div class="privilege-screen-head">
            <strong>${esc(f.label)}</strong>
            ${f.status === "open" ? "" : `<span class="${f.status === "cleared" ? "privilege-screen-cleared" : "production-withheld"}">${esc(statusText[f.status])}</span>`}
          </div>
          <div class="privilege-screen-why">${esc(PrivilegeScreen.describe(f))}</div>
          ${f.snippets.map(s => `<button type="button" class="privilege-screen-snippet" data-act="view" data-page="${s.page}" title="Open page ${s.page}">Pg ${s.page}: ${esc(s.text)}</button>`).join("")}
          <div class="privilege-screen-actions">
            ${f.status === "open" ? `
              <button type="button" class="btn btn-small" data-act="withhold" title="Withhold the whole exhibit: a slip sheet takes its place and the privilege log lists it">Withhold</button>
              <button type="button" class="btn btn-small" data-act="redact" title="Open the page to draw Redact boxes over the privileged part">Redact</button>
              <button type="button" class="btn btn-small" data-act="clear" title="Not privileged: produce it as usual">Not privileged</button>`
              : f.status === "redacted" ? `<button type="button" class="btn btn-small" data-act="redact">Edit redactions</button>`
              : `<button type="button" class="btn btn-small" data-act="reopen">Undo</button>`}
          </div>
        </li>`).join("")}
      </ul>` : `<p class="muted">Nothing in the evidence looks privileged. List opposing and your own counsel under People so emails to and from them are caught.</p>`;
  };
  render();
  box.addEventListener("click", ev => {
    const b = ev.target.closest("[data-act]");
    if (!b) return;
    const f = flags[Number(b.closest("[data-i]").dataset.i)];
    const act = b.dataset.act;
    if (act === "view" || act === "redact") {
      const page = act === "view" ? Number(b.dataset.page) : f.pages[0] || 1;
      if (act === "redact") notify("Draw Redact boxes over the privileged part (Annotate → Redact), then describe them in the privilege log.", "info");
      openPageViewer("exhibit", f.index, page - 1, b);
      return;
    }
    if (act === "withhold") ProductionExport.setPrivilege(f.ex, { ...ProductionExport.privilegeDefaults(f.ex), basis: PrivilegeScreen.basisFor(f) });
    if (act === "clear") PrivilegeScreen.clear(f.ex, f);
    if (act === "reopen") PrivilegeScreen.reopen(f.ex);
    saveCaseState();
    render();
  });
  await openDialog({ title: "Privilege check", content: box, actions: [{ label: "Done", value: "done" }] });
  renderAll();
};

/** Before a production: asks about flagged exhibits not yet reviewed. Resolves true to produce anyway. */
window.confirmPrivilegeScreen = async function confirmPrivilegeScreen(flags) {
  const box = document.createElement("div");
  box.className = "privilege-screen";
  box.innerHTML = `<ul class="privilege-screen-list">${flags.map(f => `<li class="privilege-screen-item"><strong>${esc(f.label)}</strong><div class="privilege-screen-why">${esc(PrivilegeScreen.describe(f))}</div></li>`).join("")}</ul>`;
  const choice = await openDialog({
    title: `${flags.length} exhibit${flags.length === 1 ? "" : "s"} may be privileged`,
    message: "These haven't been reviewed for privilege. Producing a privileged document can waive the privilege.",
    content: box,
    actions: [{ label: "Cancel", value: "cancel" }, { label: "Produce anyway", value: "produce" }, { label: "Review them", value: "review", variant: "primary" }]
  });
  if (choice === "review") openPrivilegeScreen();
  return choice === "produce";
};
