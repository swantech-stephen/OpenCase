// Function Module: Data broker removal (#959). Each people-search site, what it shows, the removal request, dated
// screenshots (exhibits) and when to look again. Logic in data-brokers.js.
window.dbrEsc = function dbrEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a deletion request for one site ("request", with id) or the dated removal log ("log") */
window.draftDataBrokerDoc = function draftDataBrokerDoc(which = "request", id = "") {
  const B = DataBrokers, t = B.read(caseData), name = t.name || getDocumentContext?.().activeParty?.name || "";
  let title, html;
  if (which === "request") {
    const x = t.sites.find(s => s.id === id);
    if (!x) return { error: `No site ${id || "chosen"}.` };
    title = `Removal request: ${x.site}`; html = B.requestHtml(caseData, id, { name });
  } else if (which === "log") { title = "People-search removal log"; html = B.logHtml(caseData, { name, label: u => journalExhibitLabel?.(u) || "(removed)" }); }
  else return { error: "Document is request or log." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files screenshots as exhibits tagged with the site and links them as "before" or "after" */
window.addDataBrokerShots = async function addDataBrokerShots(id, which, files) {
  const B = DataBrokers, x = B.read(caseData).sites.find(s => s.id === id);
  if (!x || !files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) {
    CaseDocs.addTag(caseData, ex, B.tagOf(x));
    ex.dataBroker = { id: x.id, site: x.site, which, at: new Date().toISOString() };
  }
  B.attachShots(caseData, id, which, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderDataBrokers = function renderDataBrokers(wrap) {
  const B = DataBrokers, e = dbrEsc, t = B.read(caseData), C = B.counts(caseData);
  const open = new Set([...wrap.querySelectorAll("details.dbr-entry[open]")].map(d => d.dataset.id));
  const labels = list => list.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ");
  wrap.innerHTML = `
    <div class="dbr-grid">
      <label>Your name as listed <input class="field-input" data-dbr="name" value="${e(t.name)}"></label>
      <label>State (two letters) <input class="field-input" data-dbr="state" maxlength="2" value="${e(t.state)}" placeholder="CA"></label>
    </div>
    <div class="dbr-info"><p>${t.sites.length} site${t.sites.length === 1 ? "" : "s"} · ${C.unchecked} to check · ${C.listed} listed · ${C.asked} asked · ${C.removed} removed${C.back ? ` · <strong>${C.back} listed again</strong>` : ""} · ${C.clear} not listed</p></div>
    <div class="dbr-list">${t.sites.map(x => {
      const s = B.status(x), f = k => `data-dbr-site="${e(x.id)}" data-field="${k}"`;
      const d = (k, l) => `<label>${l} <input type="date" class="field-input" ${f(k)} value="${e(x[k])}"></label>`;
      const isOpen = open.has(x.id) || ["listed", "asked", "back"].includes(s.kind) && open.size === 0 && t.sites.length < 6;
      return `<details class="dbr-entry dbr-${s.kind}" data-id="${e(x.id)}"${isOpen ? " open" : ""}>
        <summary><strong>${e(x.site)}</strong><span class="dbr-badge">${e(s.label)}${s.next ? ` · ${e(s.nextWhat)} ${e(s.next)}` : ""}</span></summary>
        <div class="dbr-grid">
          <label class="dbr-wide">Listing link <input class="field-input" ${f("url")} value="${e(x.url)}" placeholder="Paste the link to your listing"></label>
          ${d("foundOn", "Found on")}
          <label>Asked how <select class="field-input" ${f("method")}><option value="">—</option>${Object.entries(B.METHODS).map(([k, l]) => `<option value="${k}"${k === x.method ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
          ${d("askedOn", "Removal asked on")}${d("confirmedOn", "Confirmation on")}${d("removedOn", "Gone on")}${d("relistedOn", "Listed again on")}
        </div>
        <fieldset class="dbr-shows"><legend>It shows</legend>${Object.entries(B.SHOWS).map(([k, l]) => `<label><input type="checkbox" data-dbr-show="${e(x.id)}" value="${k}"${x.shows.includes(k) ? " checked" : ""}> ${e(l)}</label>`).join("")}
          <label class="dbr-clear"><input type="checkbox" ${f("notListed")}${x.notListed ? " checked" : ""}> I'm not listed here</label></fieldset>
        <div class="dbr-shots">
          ${["before", "after"].map(w => `<span class="dbr-sh"><span>${w === "before" ? "Before" : "After"}: ${x[w].length ? labels(x[w]) : "none"}</span><label class="btn btn-sm">Add ${w} screenshot<input type="file" accept="image/*,application/pdf" multiple hidden class="dbr-files" data-which="${w}" aria-label="${w === "before" ? "Before" : "After"} screenshots for ${e(x.site)}"></label></span>`).join("")}
          <button type="button" class="btn btn-sm btn-primary" data-dbr-request>Draft removal request</button>
          <button type="button" class="btn btn-sm" data-dbr-remove aria-label="Remove ${e(x.site)}">Remove</button>
        </div></details>`;
    }).join("")}</div>
    <div class="dbr-add"><input class="field-input" data-new-dbr="site" placeholder="Site name" aria-label="New site"><button type="button" class="btn" data-dbr-add>Add site</button><button type="button" class="btn" data-dbr-common>Add the common people-search sites</button></div>
    <div class="dbr-actions"><button type="button" class="btn" data-dbr-doc="log">Draft: removal log</button></div>
    <div class="dbr-links"><button type="button" class="btn-link" data-dbr-open="takedown">Online content takedown</button><button type="button" class="btn-link" data-dbr-open="journal">Incident journal</button><button type="button" class="btn-link" data-dbr-open="identity">Identity theft</button><button type="button" class="btn-link" data-dbr-open="deadlines">Deadlines</button></div>
    <div class="dbr-warn">${B.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openDataBrokers = async function openDataBrokers() {
  const B = DataBrokers, wrap = document.createElement("div");
  wrap.className = "data-brokers";
  const draw = () => renderDataBrokers(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".dbr-files")) {
      const id = x.closest(".dbr-entry").dataset.id, n = await addDataBrokerShots(id, x.dataset.which, x.files);
      notify(`Added ${n} ${x.dataset.which} screenshot${n === 1 ? "" : "s"}.`, "info");
      draw(); return;
    }
    if (x.dataset.dbr) done(B.set(caseData, { [x.dataset.dbr]: x.value }));
    else if (x.dataset.dbrShow) { const id = x.dataset.dbrShow, shows = [...wrap.querySelectorAll(`[data-dbr-show="${CSS.escape(id)}"]:checked`)].map(i => i.value); done(B.updateSite(caseData, id, { shows })); }
    else if (x.dataset.dbrSite) done(B.updateSite(caseData, x.dataset.dbrSite, { [x.dataset.field]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const id = b.closest(".dbr-entry")?.dataset.id;
    if ("dbrAdd" in b.dataset) done(B.addSite(caseData, { site: wrap.querySelector("[data-new-dbr=site]").value }));
    else if ("dbrCommon" in b.dataset) { const r = B.addCommon(caseData); notify(`Added ${r.added.length} site${r.added.length === 1 ? "" : "s"} to search.`, "info"); done(r); }
    else if ("dbrRemove" in b.dataset) done(B.removeSite(caseData, id));
    else if ("dbrRequest" in b.dataset || b.dataset.dbrDoc) { const r = draftDataBrokerDoc(b.dataset.dbrDoc || "request", id); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.dbrOpen) { wrap.closest("dialog")?.close(); ({ takedown: () => openContentTakedown?.(), journal: () => openIncidentJournal?.(), identity: () => openIdentityTheft?.(), deadlines: () => openDeadlines?.() })[b.dataset.dbrOpen]?.(); }
  });
  await openDialog({ title: "Remove my info from people-search sites", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
