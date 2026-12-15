// Function Module: openPrivilegeLog
// Evidence → "Privilege log": mark exhibits withheld as privileged, with what the log says about each (basis, date,
// author, recipients, a description that doesn't reveal the privileged content). A withheld exhibit is replaced by
// a slip sheet when evidence is produced, and the production zip includes the log. "Save and download" also
// downloads the log on its own (production-export.js writes it).
window.openPrivilegeLog = async function openPrivilegeLog() {
  const all = ProductionExport.plan(caseData);
  if (!all.length) {
    notify("There is no evidence yet. Upload documents as evidence first.", "info");
    return;
  }
  const P = ProductionExport;
  // Exhibits that mention someone listed as counsel (Case → People) may be privileged (#126)
  const counselIn = new Map(People.possiblyPrivileged(caseData).map(x => [x.label, x.counsel]));
  const form = document.createElement("div");
  form.className = "production-form privilege-form";
  const field = (i, name, label, value, wide) => `
    <label class="privilege-field${wide ? " privilege-wide" : ""}"><span class="field-label">${label}</span>
      ${name === "description"
        ? `<textarea class="field-input" data-field="${name}" data-index="${i}" rows="2" placeholder="e.g. Email to counsel requesting legal advice about the lease">${esc(value)}</textarea>`
        : `<input class="field-input" data-field="${name}" data-index="${i}" value="${esc(value)}">`}
    </label>`;
  form.innerHTML = `
    <small class="field-hint">Tick an exhibit to withhold it from production. Describe each one without revealing what's privileged: the court and the other side see this log. When evidence is produced, a withheld exhibit is replaced by a Bates-stamped slip sheet.</small>
    <div class="production-list">
      ${all.map((e, i) => {
        const p = P.privilegeOf(e.ex);
        const d = p || P.privilegeDefaults(e.ex);
        // Pages with Redact boxes (drawn in the page viewer, #119): the entry for the redactions
        const pagesRedacted = P.redactedPages(e.ex).map(n => n + 1);
        const r = pagesRedacted.length ? (e.ex.redaction || {}) : null;
        const redactFields = r ? `
          <div class="privilege-fields privilege-redaction">
            <p class="privilege-redaction-note">Page${pagesRedacted.length === 1 ? "" : "s"} ${pagesRedacted.join(", ")} ${pagesRedacted.length === 1 ? "has" : "have"} redactions. Unless the exhibit is withheld whole, it is produced as a PDF with them blacked out, and the log lists the redacted pages.</p>
            <label class="privilege-field privilege-wide"><span class="field-label">Privilege asserted for the redactions</span>
              <select class="field-input" data-redact-field="basis" data-index="${i}">
                ${P.PRIVILEGE_BASES.map(b => `<option${(r.basis || P.PRIVILEGE_BASES[0]) === b ? " selected" : ""}>${esc(b)}</option>`).join("")}
                ${r.basis && !P.PRIVILEGE_BASES.includes(r.basis) ? `<option selected>${esc(r.basis)}</option>` : ""}
              </select>
            </label>
            <label class="privilege-field privilege-wide"><span class="field-label">What is redacted</span>
              <textarea class="field-input" data-redact-field="description" data-index="${i}" rows="2" placeholder="e.g. Handwritten note from counsel in the margin">${esc(r.description || "")}</textarea>
            </label>
          </div>` : "";
        return `
        <details class="production-request privilege-entry"${p || r ? " open" : ""}>
          <summary>
            <input type="checkbox" data-withhold="${i}"${p ? " checked" : ""} aria-label="Withhold ${esc(e.label)}">
            <span class="production-label">${esc(e.label)}</span>
            <span class="production-file">${esc(P.sourceOf(e.ex))}</span>
            ${r ? `<span class="privilege-hint">Redacted p. ${pagesRedacted.join(", ")}</span>` : ""}
            ${!p && counselIn.has(e.label) ? `<span class="privilege-hint" title="Mentions ${esc(counselIn.get(e.label).join(", "))}, listed as counsel under People">Mentions counsel</span>` : ""}
            <span class="production-bates">${esc(e.batesStart)}${e.batesEnd && e.batesEnd !== e.batesStart ? ` – ${esc(e.batesEnd)}` : ""}</span>
          </summary>
          <div class="privilege-fields">
            <label class="privilege-field privilege-wide"><span class="field-label">Privilege asserted</span>
              <select class="field-input" data-field="basis" data-index="${i}">
                ${P.PRIVILEGE_BASES.map(b => `<option${(p ? p.basis : P.PRIVILEGE_BASES[0]) === b ? " selected" : ""}>${esc(b)}</option>`).join("")}
                ${p && !P.PRIVILEGE_BASES.includes(p.basis) ? `<option selected>${esc(p.basis)}</option>` : ""}
              </select>
            </label>
            ${field(i, "date", "Date", d.date || "")}
            ${field(i, "docType", "Document type", d.docType || "")}
            ${field(i, "author", "Author", d.author || "")}
            ${field(i, "recipients", "Recipients", (p ? p.recipients : d.recipients) || "")}
            ${field(i, "description", "Description", (p && p.description) || "", true)}
          </div>${redactFields}
        </details>`;
      }).join("")}
    </div>
  `;
  // Ticking the box shouldn't also toggle the details open and closed
  form.querySelectorAll("input[data-withhold]").forEach(box => {
    box.addEventListener("click", ev => {
      ev.stopPropagation();
      if (box.checked) box.closest("details").open = true;
    });
  });

  const choice = await openDialog({
    title: "Privilege log",
    content: form,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: "Save and download log", value: "download" },
      { label: "Save", value: "save", variant: "primary" }
    ]
  });
  if (choice !== "save" && choice !== "download") return;

  let count = 0, redacted = 0;
  all.forEach((e, i) => {
    if (form.querySelector(`[data-redact-field="basis"][data-index="${i}"]`)) {
      const rv = name => form.querySelector(`[data-redact-field="${name}"][data-index="${i}"]`).value;
      P.setRedaction(e.ex, { basis: rv("basis"), description: rv("description") });
    }
    const on = form.querySelector(`[data-withhold="${i}"]`).checked;
    if (!on) { P.setPrivilege(e.ex, null); return; }
    const value = name => form.querySelector(`[data-field="${name}"][data-index="${i}"]`).value;
    P.setPrivilege(e.ex, { basis: value("basis"), date: value("date"), docType: value("docType"), author: value("author"), recipients: value("recipients"), description: value("description") });
    count++;
  });
  redacted = all.filter(e => P.redactionOf(e.ex)).length;
  saveCaseState();
  renderAll();
  logAI("Privilege Log", count ? `${count} exhibit${count === 1 ? "" : "s"} withheld` : "No exhibits withheld");

  if (choice === "download") {
    if (!count && !redacted) { notify("No exhibits are withheld or redacted, so there is no log to download.", "info"); return; }
    downloadPrivilegeLog();
  } else {
    const parts = [];
    if (count) parts.push(`${count} exhibit${count === 1 ? " is" : "s are"} withheld: productions include a slip sheet for ${count === 1 ? "it" : "each"}.`);
    if (redacted) parts.push(`${redacted} exhibit${redacted === 1 ? " has" : "s have"} redactions: produced with them blacked out.`);
    notify(parts.length ? `${parts.join(" ")} The privilege log lists them.` : "No exhibits are withheld or redacted.", "info");
  }
};

// Downloads Privilege log.csv for every withheld exhibit, with the requests each answers
window.downloadPrivilegeLog = function downloadPrivilegeLog() {
  const all = ProductionExport.plan(caseData);
  const keys = all.map(e => ProductionExport.keyOf(e.ex));
  ProductionExport.requests(caseData).forEach(r => r.exhibits.forEach(k => {
    const entry = all[keys.indexOf(k)];
    if (entry) (entry.requests = entry.requests || []).push(r.number);
  }));
  const withheld = all.filter(e => ProductionExport.privilegeOf(e.ex) || ProductionExport.redactionOf(e.ex));
  if (!withheld.length) return { ok: false, count: 0 };
  const csv = ProductionExport.privilegeLogCsv(all);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = `privilege-log-${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  notify(`Downloaded the privilege log: ${withheld.length} entr${withheld.length === 1 ? "y" : "ies"}.`, "info");
  return { ok: true, count: withheld.length };
};
