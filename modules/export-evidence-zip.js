// Function Module: exportEvidenceZip
// Evidence → "Produce evidence": pick the evidence to produce (for each of their requests for production, all of
// it, a tag, or by hand) and download a zip with each exhibit's original files, named by Bates range, and/or a Bates-stamped PDF of its pages, plus an index
// (production-export.js names the files, builds the PDFs and the index; originals come from the server).
window.exportEvidenceZip = async function exportEvidenceZip() {
  const all = ProductionExport.plan(caseData);
  if (!all.length) {
    notify("There is no evidence to produce yet. Upload documents as evidence first.", "info");
    return;
  }
  if (typeof fflate === "undefined") {
    notify("The zip library didn't load. Check your connection and reload the page.", "error");
    return;
  }

  const keys = all.map(e => ProductionExport.keyOf(e.ex));
  const requests = ProductionExport.requests(caseData);
  const without = all.filter(e => !e.originals.length).length;
  const missing = without ? `${without} of ${all.length}` : "";
  const tags = CaseDocs.tagSummary(caseData).filter(t => !t.standard && all.some(e => CaseDocs.hasTag(e.ex, t.name)));
  // For a request, which pages of a longer exhibit answer it: blank means the whole exhibit
  const pagesField = (e, pages) => e.pages.length > 1
    ? `<input type="text" class="field-input production-pages" data-pages value="${esc(ProductionExport.pagesText(pages || []))}" placeholder="All ${e.pages.length} pages" aria-label="Pages of ${esc(e.label)} to produce for this request, blank for all" title="Only these pages are produced for this request (for example 2-3, 6), as a Bates-stamped PDF. Blank: the whole exhibit.">`
    : "";
  const exhibitRow = (e, attrs, checked, suggestion = null, pages = null) => `
        <label class="production-row${suggestion ? " is-suggested" : ""}">
          <input type="checkbox" ${attrs}${checked ? " checked" : ""}>
          <span class="production-label">${esc(e.label)}</span>
          <span class="production-file">${esc(ProductionExport.sourceOf(e.ex))}</span>
          ${ProductionExport.privilegeOf(e.ex) ? `<span class="production-withheld" title="Withheld as privileged: a slip sheet is produced and the privilege log lists it">Withheld</span>`
            : ProductionExport.redactionOf(e.ex) ? `<span class="production-withheld" title="Pages ${ProductionExport.redactionOf(e.ex).pages.join(", ")} have redactions: produced as a PDF with them burned in, and the privilege log lists them">Redacted</span>`
            : e.originals.length ? "" : `<button type="button" class="production-no-original" data-attach="${e.index}" title="No stored original: produced as a PDF of its pages. Click to attach the original file.">PDF only · attach</button>`}
          <span class="production-bates">${esc(e.batesStart)}${e.batesEnd && e.batesEnd !== e.batesStart ? ` – ${esc(e.batesEnd)}` : ""}</span>
          ${pages ? pagesField(e, pages.list) : ""}
          ${suggestion ? `<span class="production-suggestion"><span class="production-suggested-badge">Suggested</span> ${esc(suggestion.reason || "")} <button type="button" class="link-button" data-reject>Reject</button></span>` : ""}
        </label>`;
  // The agent's suggestions for a request come first, unticked: ticking one accepts it
  const requestRows = (r, ri) => {
    const sugg = new Map(r.suggestions.map(x => [x.key, x]));
    const order = all.map((e, i) => i).sort((a, b) => Number(sugg.has(keys[b])) - Number(sugg.has(keys[a])));
    return order.map(i => {
      const s = sugg.get(keys[i]);
      const list = r.exhibits.includes(keys[i]) ? r.pages[keys[i]] : s && s.pages;
      return exhibitRow(all[i], `data-request="${ri}" data-index="${i}"${s ? " data-suggested" : ""}`, r.exhibits.includes(keys[i]), s, { list });
    }).join("");
  };
  const suggestedCount = requests.reduce((n, r) => n + r.suggestions.filter(x => keys.includes(x.key)).length, 0);
  const countText = (n, s = 0) => `${n ? `${n} document${n === 1 ? "" : "s"}` : "none yet"}${s ? ` · ${s} suggested` : ""}`;
  const history = ProductionHistory.list(caseData);
  const changes = ProductionHistory.changed(caseData, all);

  const form = document.createElement("div");
  form.className = "production-form";
  form.innerHTML = `
    ${history.length ? `
    <details class="production-history">
      <summary>Past productions (${history.length})</summary>
      <ul class="production-history-list">
        ${history.slice().reverse().map(p => `<li><span>${esc(ProductionHistory.describe(p))}</span>${p.index ? ` <button type="button" class="link-button" data-history-index="${p.number}">Index</button>` : ""}</li>`).join("")}
      </ul>
    </details>
    <label class="production-row"><input type="checkbox" id="productionSupplemental"${requests.length ? " checked" : ""}> Supplemental: only what hasn't been produced yet</label>` : ""}
    ${changes.length ? `<div class="production-changed" role="note"><strong>Changed since produced:</strong> ${changes.map(c => `${esc(c.label)} (Production ${c.production}: ${esc(c.what)})`).join("; ")}. Produce ${changes.length === 1 ? "it" : "them"} again, or check the Bates numbers you served still match.</div>` : ""}
    <label class="field-label" for="productionTag">Produce</label>
    <select id="productionTag" class="field-input">
      ${requests.length ? `<option value="rfp" selected>For their requests for production (${requests.length})</option>` : ""}
      <option value="all">All evidence (${all.length})</option>
      ${tags.map(t => `<option value="tag:${esc(t.name)}">Evidence tagged “${esc(t.label)}” (${all.filter(e => CaseDocs.hasTag(e.ex, t.name)).length})</option>`).join("")}
    </select>
    <div class="production-requests" ${requests.length ? "" : "hidden"}>
      <small class="field-hint">Open each request and tick the exhibits that answer it. Each document is produced once, with its own Bates numbers, and each request's response cites them. The choices are saved with the case.</small>
      ${suggestedCount ? `<div class="production-suggestions-bar" role="note"><span>The agent suggested ${suggestedCount} exhibit${suggestedCount === 1 ? "" : "s"}, shown first under each request with its reason. Tick one to accept it, or reject it.</span> <button type="button" class="btn btn-action" data-accept-all>Accept all suggestions</button></div>` : ""}
      <div class="production-list">
        ${requests.map((r, ri) => `
          <details class="production-request">
            <summary><span class="production-label">RFP ${r.number}</span> <span class="production-file">${esc(r.text)}</span> <span class="production-count" data-count="${ri}">${countText(r.exhibits.filter(k => keys.includes(k)).length, r.suggestions.filter(x => keys.includes(x.key)).length)}</span> <button type="button" class="btn btn-sm production-ask-agent" data-ask-agent="${r.index}" title="Save your choices, close this and ask the agent to suggest the exhibits for RFP ${r.number}">Suggest evidence</button></summary>
            ${requestRows(r, ri)}
          </details>`).join("")}
      </div>
      <label class="production-row production-fill"><input type="checkbox" id="productionFill" checked> Fill in empty responses with the Bates numbers produced for each request (“Responsive documents are produced as PLTF-000001 through …”)</label>
      <label class="production-row"><input type="checkbox" id="productionUnlinked"> Also produce the evidence not linked to any request (each once, Bates-numbered, listed in the index as not linked to a request)</label>
      <label class="production-row"><input type="checkbox" id="productionFolders"> Also copy each document into a folder per request (only if opposing counsel asked for it: documents answering several requests appear more than once)</label>
    </div>
    <fieldset class="production-list production-exhibits" aria-label="Exhibits to produce" ${requests.length ? "hidden" : ""}>
      ${all.map((e, i) => exhibitRow(e, `data-index="${i}"`, true)).join("")}
    </fieldset>
    <details class="production-confidentiality">
      <summary>Confidentiality (protective order)${all.some(e => ProductionExport.confidentialityOf(e.ex)) ? ` – ${all.filter(e => ProductionExport.confidentialityOf(e.ex)).length} designated` : ""}</summary>
      <small class="field-hint">The legend is stamped next to the Bates number on PDF pages, added to file names, and listed in the index. Saved with the case.</small>
      ${all.map((e, i) => `
        <label class="production-row">
          <span class="production-label">${esc(e.label)}</span>
          <span class="production-file">${esc(ProductionExport.sourceOf(e.ex))}</span>
          <select class="field-input production-conf" data-conf="${i}" aria-label="Confidentiality of ${esc(e.label)}">
            <option value="">Not confidential</option>
            ${Object.entries(ProductionExport.CONFIDENTIALITY).map(([k, c]) => `<option value="${k}"${ProductionExport.confidentialityOf(e.ex) === k ? " selected" : ""}>${esc(c.label)}</option>`).join("")}
          </select>
        </label>`).join("")}
    </details>
    <fieldset class="production-format">
      <legend class="field-label">Files</legend>
      <label class="production-row"><input type="radio" name="productionFormat" value="originals" checked> Original files, named by Bates range</label>
      <label class="production-row"><input type="radio" name="productionFormat" value="stamped"> Original files, with Bates numbers stamped on original PDFs</label>
      <label class="production-row"><input type="radio" name="productionFormat" value="pdf"> Bates-stamped PDFs of the pages</label>
      <label class="production-row"><input type="radio" name="productionFormat" value="both"> Both</label>
    </fieldset>
    <small class="field-hint">Originals are the files as uploaded, unchanged; the stamped choice draws the Bates number on each page of an original PDF, keeping its text and page size, and leaves other files as they are. An exhibit without a stored original (marked "PDF only": uploaded before originals were kept${missing ? `, ${missing} here` : ""}) gets a Bates-stamped PDF of its pages instead${missing ? ` (<button type="button" class="link-button" data-attach-all>attach their originals</button>: pick the files and they're matched to the exhibits)` : ""}. Bates numbers follow the case's settings (Bates button in the document list). An index of the production is included.</small>
  `;
  const boxes = [...form.querySelectorAll(".production-exhibits input[data-index]")];
  const requestBoxes = [...form.querySelectorAll("input[data-request]")];
  const select = form.querySelector("#productionTag");
  select.addEventListener("change", () => {
    const value = select.value;
    const sup = form.querySelector("#productionSupplemental");
    if (sup) sup.checked = value === "rfp"; // the duty to supplement is per request; other selections produce as ticked
    form.querySelector(".production-requests").hidden = value !== "rfp";
    form.querySelector(".production-exhibits").hidden = value === "rfp";
    const tag = value.startsWith("tag:") ? value.slice(4) : "";
    boxes.forEach(box => { box.checked = !tag || CaseDocs.hasTag(all[box.dataset.index].ex, tag); });
  });
  const rejected = new Set(); // "ri:index" of suggestions rejected in this dialog
  const recount = ri => {
    const mine = requestBoxes.filter(b => b.dataset.request === String(ri));
    const open = mine.filter(b => "suggested" in b.dataset && !b.checked && !rejected.has(`${ri}:${b.dataset.index}`)).length;
    form.querySelector(`[data-count="${ri}"]`).textContent = countText(mine.filter(b => b.checked).length, open);
  };
  form.addEventListener("change", ev => {
    const ri = ev.target.dataset && ev.target.dataset.request;
    if (ri == null) return;
    if (ev.target.checked) {
      rejected.delete(`${ri}:${ev.target.dataset.index}`);
      ev.target.closest(".production-row").classList.remove("is-rejected");
    }
    recount(ri);
  });

  // "PDF only · attach": attach the original there and then, without leaving the dialog (#116)
  form.addEventListener("click", async ev => {
    const reject = ev.target.closest("[data-reject]");
    if (reject) {
      ev.preventDefault();
      const box = reject.closest(".production-row").querySelector("input[data-request]");
      box.checked = false;
      rejected.add(`${box.dataset.request}:${box.dataset.index}`);
      reject.closest(".production-row").classList.add("is-rejected");
      recount(box.dataset.request);
      return;
    }
    if (ev.target.closest("[data-accept-all]")) {
      ev.preventDefault();
      requestBoxes.filter(b => "suggested" in b.dataset && !rejected.has(`${b.dataset.request}:${b.dataset.index}`)).forEach(b => { b.checked = true; });
      requests.forEach((r, ri) => recount(ri));
      return;
    }
    if (ev.target.closest("[data-attach-all]")) {
      ev.preventDefault();
      if (await attachOriginals()) form.querySelectorAll("[data-attach]").forEach(b => {
        if (originalsOf(CaseDocs.exhibits(caseData)[Number(b.dataset.attach)]).length) b.replaceWith(Object.assign(document.createElement("span"), { className: "production-attached", textContent: "Original attached" }));
      });
      return;
    }
    const past = ev.target.closest("[data-history-index]");
    if (past) {
      ev.preventDefault();
      const p = history.find(x => String(x.number) === past.dataset.historyIndex);
      if (p) {
        const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([p.index], { type: "text/csv" })), download: `Production ${p.number} index.csv` });
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      }
      return;
    }
    const btn = ev.target.closest("[data-attach]");
    if (!btn) return;
    ev.preventDefault();
    if (await attachOriginal(Number(btn.dataset.attach))) {
      form.querySelectorAll(`[data-attach="${btn.dataset.attach}"]`).forEach(b => b.replaceWith(Object.assign(document.createElement("span"), { className: "production-attached", textContent: "Original attached" })));
    }
  });

  // "Suggest evidence" on a request: keep what's ticked so far, close, and hand the request to the agent
  let askAgent = null;
  form.addEventListener("click", ev => {
    const btn = ev.target.closest("[data-ask-agent]");
    if (!btn) return;
    ev.preventDefault();
    askAgent = Number(btn.dataset.askAgent);
    form.closest("dialog")?.querySelector('button[value="save"]')?.click();
  });

  const choice = await openDialog({
    title: "Produce evidence",
    content: form,
    actions: [{ label: "Cancel", value: "cancel" }, ...(requests.length ? [{ label: "Save choices", value: "save" }] : []), { label: "Download zip", value: "export", variant: "primary" }]
  });
  if (choice !== "export" && choice !== "save") return;
  const format = form.querySelector('input[name="productionFormat"]:checked').value;
  form.querySelectorAll("select[data-conf]").forEach(sel => ProductionExport.setConfidentiality(all[Number(sel.dataset.conf)].ex, sel.value));
  const forRequests = select.value === "rfp";

  if (forRequests || choice === "save") {
    requests.forEach((r, ri) => {
      const mine = requestBoxes.filter(b => b.dataset.request === String(ri));
      const picked = mine.filter(b => b.checked).map(b => keys[Number(b.dataset.index)]);
      // Keep links to exhibits not in this list (none today), replace the rest with what was ticked
      ProductionExport.setResponsive(caseData, r.index, [...r.exhibits.filter(k => !keys.includes(k)), ...picked]);
      // Ticked suggestions are now links; rejected ones aren't suggested again; the rest wait
      ProductionExport.decideSuggestions(caseData, r.index, {
        accept: picked,
        reject: mine.filter(b => rejected.has(`${ri}:${b.dataset.index}`)).map(b => keys[Number(b.dataset.index)])
      });
      // The pages typed (or suggested) for each ticked exhibit; blank is the whole exhibit
      const item = caseData.documentRequests[r.index];
      mine.filter(b => b.checked).forEach(b => {
        const e = all[Number(b.dataset.index)];
        const field = b.closest(".production-row").querySelector("[data-pages]");
        ProductionExport.setPages(item, keys[Number(b.dataset.index)], field ? ProductionExport.cleanPages(field.value, e.pages.length) : null);
      });
    });
    saveCaseState();
    renderAll();
  }
  if (choice === "save") {
    if (askAgent != null) suggestEvidenceForRequest(askAgent);
    else notify("Saved the exhibits for each request.", "info");
    return;
  }
  notify("Gathering the production…", "info");
  const outcome = await runProduction({
    forRequests,
    exhibits: forRequests ? null : boxes.filter(b => b.checked).map(b => keys[Number(b.dataset.index)]),
    format,
    fill: forRequests && form.querySelector("#productionFill").checked,
    layout: forRequests && form.querySelector("#productionFolders").checked ? "folders" : "single",
    includeUnlinked: forRequests && form.querySelector("#productionUnlinked").checked,
    supplemental: Boolean(form.querySelector("#productionSupplemental")?.checked),
    confirmPrivilege: confirmPrivilegeScreen
  });
  notify(outcome.message, outcome.ok && !outcome.fellBack.length ? "info" : "error");
  // What gets served with the production: the written responses citing the Bates numbers
  if (outcome.ok && forRequests && typeof draftDiscoveryResponses === "function") {
    const note = document.createElement("div");
    note.innerHTML = `<p>Serve your written <strong>Responses to Requests for Production</strong> with the production: they answer each request and cite the Bates numbers produced for it${outcome.filled ? ` (${outcome.filled} response${outcome.filled === 1 ? " was" : "s were"} just filled in)` : ""}, and end with a certificate of service.</p>`;
    const draft = await openDialog({
      title: "Serve the written responses",
      content: note,
      actions: [{ label: "Not now", value: "no" }, { label: "Draft the responses", value: "yes", variant: "primary" }]
    });
    if (draft === "yes") draftDiscoveryResponses("documentRequests");
  }
};

/**
 * Builds the production zip and downloads it. With `forRequests`, every exhibit linked to one of their requests for
 * production. The standard `layout` "single" produces each document once, with its own Bates numbers, and the
 * responses and Responses by request.csv cite them per request (a document answered only in part by every request
 * it answers is produced as the pages any of them need); "folders" also copies it into a folder per request. Otherwise the exhibits whose keys are in `exhibits`. `format` is "originals",
 * "pdf" or "both"; `fill` fills each empty response with what was produced. Used by the dialog and the chat agent.
 * Returns { ok, message, exhibits, files, fellBack, filled, answered, requests, zipName }.
 */
window.runProduction = async function runProduction({ forRequests = false, exhibits = null, format = "originals", fill = false, supplemental = false, layout = "single", includeUnlinked = false, confirmPrivilege = null } = {}) {
  const single = layout !== "folders";
  if (!["originals", "stamped", "pdf", "both"].includes(format)) format = "originals";
  const all = ProductionExport.plan(caseData);
  const keys = all.map(e => ProductionExport.keyOf(e.ex));
  const requests = ProductionExport.requests(caseData);
  const fail = message => ({ ok: false, message, exhibits: [], files: [], fellBack: [], withheld: [], filled: 0, answered: 0, requests: requests.length });
  if (!all.length) return fail("There is no evidence to produce yet. Upload documents as evidence first.");
  if (typeof fflate === "undefined") return fail("The zip library didn't load. Check your connection and reload the page.");

  // Which exhibits go where: one folder per request (an exhibit answering two requests is in both), or the zip's top
  let chosen;
  const folders = new Map();   // entry -> folder names
  // A request answered by some pages of an exhibit gets its own entry for those pages ("Exhibit 2, Pg 3–4")
  const parts = new Map();     // "key" or "key|2,3" -> entry
  const entryFor = (key, r) => {
    const i = keys.indexOf(key);
    if (i === -1) return null;
    const pages = (r.pages && r.pages[key]) || [];
    const id = pages.length ? `${key}|${pages.join(",")}` : key;
    if (!parts.has(id)) parts.set(id, ProductionExport.partOf(all[i], pages));
    return parts.get(id);
  };
  all.forEach(e => { delete e.requests; });
  // Single copy: what is produced for each exhibit, whole when any request wants it whole, else every page any
  // request wants. A request's own pages are cited from it (their Bates numbers are the same).
  const producedFor = new Map();   // key -> entry
  if (forRequests && single) {
    if (!requests.length) return fail("The case has no requests for production from the other side.");
    const wants = new Map();       // key -> null (whole) or Set of pages
    requests.forEach(r => r.exhibits.forEach(k => {
      if (keys.indexOf(k) === -1) return;
      const pages = (r.pages && r.pages[k]) || [];
      if (!pages.length) wants.set(k, null);
      else if (wants.get(k) !== null) wants.set(k, new Set([...(wants.get(k) || []), ...pages]));
    }));
    wants.forEach((pages, k) => {
      const entry = ProductionExport.partOf(all[keys.indexOf(k)], pages ? [...pages].sort((a, b) => a - b) : []);
      entry.requests = requests.filter(r => r.exhibits.includes(k)).map(r => r.number);
      producedFor.set(k, entry);
    });
    chosen = [...producedFor.values()].sort((a, b) => a.index - b.index);
    if (!chosen.length) return fail("No exhibits are linked to any of their requests yet. Tick the exhibits that answer each request first.");
  } else if (forRequests) {
    if (!requests.length) return fail("The case has no requests for production from the other side.");
    const highest = Math.max(1, ...requests.map(r => r.number));
    requests.forEach(r => {
      r.exhibits.map(k => entryFor(k, r)).filter(Boolean).forEach(entry => {
        if (!folders.has(entry)) folders.set(entry, []);
        folders.get(entry).push(ProductionExport.folderFor(r.number, r.text, highest));
        (entry.requests = entry.requests || []).push(r.number);
      });
    });
    chosen = [...folders.keys()].sort((a, b) => a.index - b.index || (a.pageNumbers ? a.pageNumbers[0] : 0) - (b.pageNumbers ? b.pageNumbers[0] : 0));
    if (!chosen.length) return fail("No exhibits are linked to any of their requests yet. Tick the exhibits that answer each request first.");
  } else {
    const wanted = new Set(Array.isArray(exhibits) ? exhibits : keys);
    chosen = all.filter((_, i) => wanted.has(keys[i]));
    if (!chosen.length) return fail("No exhibits were selected.");
  }

  // The rest of the evidence, when asked for: each produced once, whole, linked to no request ("Other documents"
  // with folders). Privileged exhibits still go out as slip sheets and redacted ones redacted.
  let unlinked = [];
  if (forRequests && includeUnlinked) {
    const linked = new Set(requests.flatMap(r => r.exhibits));
    unlinked = all.filter((e, i) => !linked.has(keys[i]));
    unlinked.forEach(e => { e.requests = []; if (!single) folders.set(e, ["Other documents"]); });
    chosen = [...chosen, ...unlinked].sort((a, b) => a.index - b.index || (a.pageNumbers ? a.pageNumbers[0] : 0) - (b.pageNumbers ? b.pageNumbers[0] : 0));
  }

  // A supplemental production leaves out what earlier productions already held (#114)
  let alreadyProduced = [];
  if (supplemental) {
    // With a single copy, a document served before isn't served again: the responses cite its Bates numbers.
    // With folders, it is copied into the folder of each request it newly answers.
    const sup = ProductionHistory.supplemental(caseData, chosen, forRequests && !single);
    alreadyProduced = sup.dropped;
    chosen = sup.keep;
    if (!chosen.length) return fail("Everything selected has already been produced. Untick Supplemental to produce it again.");
    if (forRequests && !single) {
      const highest = Math.max(1, ...requests.map(r => r.number));
      chosen.forEach(e => folders.set(e, e.requests.length ? requests.filter(r => e.requests.includes(r.number)).map(r => ProductionExport.folderFor(r.number, r.text, highest)) : ["Other documents"]));
    }
  }

  // Exhibits that may be privileged and haven't been reviewed (#203): the dialog asks; the agent is told
  const unscreened = PrivilegeScreen.unreviewed(caseData, chosen.map(e => e.ex));
  if (unscreened.length && confirmPrivilege && !(await confirmPrivilege(unscreened))) {
    return fail("Nothing was produced, so the possibly privileged exhibits can be reviewed first (Evidence → Privilege check).");
  }

  const files = {};
  const stats = { textPages: 0, pageCount: 0, fellBack: [], unstamped: [] };
  for (const entry of chosen) {
    const made = await productionFiles(entry, format, stats);
    entry.produced = [];
    const places = forRequests && !single ? folders.get(entry) : [""];
    places.forEach(folder => made.forEach(f => {
      const name = folder ? `${folder}/${f.name}` : f.name;
      files[name] = [f.bytes, { level: f.level }];
      entry.produced.push({ file: name, as: f.as });
    }));
  }
  const indexCsv = ProductionExport.indexCsv(chosen);
  files["Production index.csv"] = fflate.strToU8(indexCsv);
  const withheld = chosen.filter(e => ProductionExport.privilegeOf(e.ex));
  if (ProductionExport.needsPrivilegeLog(chosen)) files["Privilege log.csv"] = fflate.strToU8(ProductionExport.privilegeLogCsv(chosen));

  let filled = 0;
  // The entry cited for a request's exhibit: the pages linked for that request, else the whole exhibit. With a
  // single copy it is cited even when an earlier production (supplemental) already served it.
  const entryOf = (key, r) => {
    if (single && forRequests) {
      if (!producedFor.has(key)) return null;
      const entry = entryFor(key, r);
      const made = producedFor.get(key);
      if (entry) entry.produced = made.produced || [];
      return entry;
    }
    const entry = r ? entryFor(key, r) : chosen.find(e => e.ex.uid === key);
    return entry && chosen.includes(entry) ? entry : null;
  };
  if (forRequests) {
    files["Responses by request.csv"] = fflate.strToU8(ProductionExport.requestsCsv(requests, entryOf, { folders: !single }));
    if (fill) {
      requests.forEach(r => {
        const item = caseData.documentRequests[r.index];
        const text = ProductionExport.responseFor(r.exhibits.map(k => entryOf(k, r)).filter(Boolean));
        if (!text || String(item.response || "").trim()) return;
        item.response = text;
        item.status = DiscoveryIngest.responseStatusFor("documentRequests", text);
        filled++;
      });
      if (filled) { saveCaseState(); renderAll(); }
    }
  }

  const info = caseData.caseInfo || {};
  const zip = fflate.zipSync(files, { level: 6 });
  const caseNumber = String(info.caseNumber || "").replace(/[^\w.-]+/g, "_");
  const zipName = `production-${caseNumber ? `${caseNumber}-` : ""}${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)}.zip`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
  a.download = zipName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);

  // The production log (#114)
  chosen.forEach(e => { e.withheld = Boolean(ProductionExport.privilegeOf(e.ex)); });
  const production = ProductionHistory.record(caseData, { date: new Date().toISOString(), format, forRequests, servedTo: info.serveOnName || "", entries: chosen, index: indexCsv });
  saveCaseState();

  const answered = forRequests ? requests.filter(r => r.exhibits.some(k => entryOf(k, r))).length : 0;
  const notes = [];
  if (alreadyProduced.length) notes.push(`Supplemental: left out ${alreadyProduced.map(e => e.label).join(", ")}, already produced.`);
  if (forRequests) notes.push(`${answered} of ${requests.length} request${requests.length === 1 ? " has" : "s have"} documents${answered < requests.length ? "; the rest are listed as None in Responses by request.csv" : ""}.`);
  if (filled) notes.push(`Filled in ${filled} empty response${filled === 1 ? "" : "s"}.`);
  if (withheld.length) notes.push(`${withheld.map(e => e.label).join(", ")} ${withheld.length === 1 ? "was" : "were"} withheld as privileged: a slip sheet takes ${withheld.length === 1 ? "its" : "their"} place, and Privilege log.csv lists ${withheld.length === 1 ? "it" : "them"}.`);
  if (stats.redacted && stats.redacted.length) notes.push(`${stats.redacted.join(", ")} ${stats.redacted.length === 1 ? "was" : "were"} produced as PDF with the redactions burned in (not the original), and Privilege log.csv lists the redacted pages.`);
  if (stats.unstamped.length) notes.push(`Couldn't stamp the original PDF of ${stats.unstamped.join(", ")} (it may be encrypted or damaged), so it was produced unstamped.`);
  const unlinkedLeft = unlinked.filter(e => chosen.includes(e));
  if (unlinkedLeft.length) notes.push(`Also produced ${unlinkedLeft.length} exhibit${unlinkedLeft.length === 1 ? "" : "s"} not linked to any request (${unlinkedLeft.map(e => e.label).join(", ")}).`);
  if (forRequests && single) notes.push("Each document is in the zip once; Responses by request.csv and the responses cite its Bates numbers for every request it answers.");
  if (stats.partial && stats.partial.length) notes.push(`${stats.partial.join("; ")}: only those pages answer ${stats.partial.length === 1 ? "its request" : "their requests"}, so ${stats.partial.length === 1 ? "they were" : "each was"} produced as a Bates-stamped PDF of the pages (an original can't be split).`);
  if (stats.fellBack.length) notes.push(`No stored original for ${stats.fellBack.join(", ")}, so ${stats.fellBack.length === 1 ? "it was" : "they were"} produced as Bates-stamped PDF${stats.fellBack.length === 1 ? "" : "s"} of the pages.`);
  // The same document twice in one production (#124)
  const doubled = DuplicateFiles.inProduction(caseData, chosen.map(e => e.label));
  doubled.forEach(d => notes.push(`${d.labels.join(" and ")} look like the same document (${d.reason}); check one isn't a duplicate.`));
  if (unscreened.length) notes.push(`Not reviewed for privilege: ${unscreened.map(f => `${f.label} (${PrivilegeScreen.describe(f)})`).join("; ")}.`);
  if (stats.textPages) notes.push(`${stats.textPages} PDF page${stats.textPages === 1 ? " has" : "s have"} no image and ${stats.textPages === 1 ? "was" : "were"} set as text.`);
  logAI("Evidence Produced", `${chosen.map(e => `${e.label} (${[...new Set(e.produced.map(p => p.as))].join(" + ")}${e.requests && e.requests.length ? `; RFP ${e.requests.join(", ")}` : ""})`).join(", ")}`);
  return {
    ok: true,
    message: `Downloaded ${chosen.length} exhibit${chosen.length === 1 ? "" : "s"}. ${[...notes, `Recorded as Production ${production.number}.`].join(" ")}`.trim(),
    production: production.number,
    exhibits: chosen.map(e => e.label),
    files: Object.keys(files),
    fellBack: stats.fellBack,
    withheld: withheld.map(e => e.label),
    duplicates: doubled,
    unreviewedPrivilege: unscreened.map(f => f.label),
    filled,
    answered,
    requests: requests.length,
    zipName
  };
};

// One exhibit's files for the zip: [{ name, bytes, level, as }]. Originals when asked for and stored, else (or as
// well) a Bates-stamped PDF of its pages. `stats` collects pages set as text and exhibits with no original.
window.productionFiles = async function productionFiles(entry, format, stats) {
  const made = [];
  // A withheld exhibit is replaced by a slip sheet stamped with its first Bates number
  if (ProductionExport.privilegeOf(entry.ex)) {
    stats.withheld = stats.withheld || [];
    if (!stats.withheld.includes(entry)) stats.withheld.push(entry);
    const n = stats.withheld.indexOf(entry) + 1;
    const range = entry.batesEnd && entry.batesEnd !== entry.batesStart ? `${entry.batesStart} - ${entry.batesEnd}` : entry.batesStart;
    const bytes = ProductionExport.buildPdf([{ text: ProductionExport.slipSheetText(entry, n), stamp: ProductionExport.stampFor(entry.ex, range) }]);
    made.push({ name: entry.fileName.replace(/\.pdf$/i, " (withheld).pdf"), bytes, level: 0, as: "withheld" });
    return made;
  }
  // A redacted exhibit goes out only as a PDF of its pages with the boxes burned in: never its original, and never
  // the text of a redacted page (#119)
  const redaction = ProductionExport.redactionOf(entry.ex);
  if (redaction) {
    stats.redacted = stats.redacted || [];
    stats.redacted.push(entry.label);
    const label = ProductionExport.redactionLabel(entry.ex);
    const pages = [];
    for (let p = 0; p < entry.pages.length; p++) {
      const page = entry.pages[p] || {};
      const boxes = ProductionExport.redactionsOf(page);
      const image = await productionImage(page.imageBase64, boxes.length ? { boxes, label } : null);
      const text = boxes.length ? "[This page could not be produced with its redactions; withheld in full.]"
        : page.rawText || page.textExtract || page.extractedText || "";
      if (!image) stats.textPages++;
      stats.pageCount++;
      pages.push({ ...(image || { text }), stamp: ProductionExport.stampFor(entry.ex, entry.pageBates[p]) });
    }
    made.push({ name: entry.fileName.replace(/\.pdf$/i, " (redacted).pdf"), bytes: ProductionExport.buildPdf(pages), level: 0, as: "redacted" });
    return made;
  }
  // Some pages of an exhibit: an original can't be split, so those pages go out as a Bates-stamped PDF
  if (entry.partial) {
    stats.partial = stats.partial || [];
    if (!stats.partial.includes(entry.label)) stats.partial.push(entry.label);
  } else if (format !== "pdf") {
    if (entry.originals.length) {
      for (let i = 0; i < entry.originals.length; i++) {
        const original = entry.originals[i];
        let bytes = await productionOriginal(original);
        if (!bytes) { made.length = 0; break; }
        let as = "original";
        if (format === "stamped" && /\.pdf$/i.test(original.name || "")) {
          const stamped = await stampOriginalPdf(bytes, ProductionExport.originalPageStamps(entry, original));
          if (stamped) { bytes = stamped; as = "stamped original"; }
          else if (!stats.unstamped.includes(entry.label)) stats.unstamped.push(entry.label);
        }
        const name = ProductionExport.originalNameFor(entry, original, i);
        made.push({ name, bytes, level: /\.(pdf|jpe?g|png|gif|heic|webp|zip|docx|xlsx|pptx|mp[34]|m4a|mov|wav)$/i.test(name) ? 0 : 6, as });
      }
    }
    if (!made.length) stats.fellBack.push(entry.label);
    if (made.length && format !== "both") return made;
  }
  const pages = [];
  for (let p = 0; p < entry.pages.length; p++) {
    const page = entry.pages[p] || {};
    const image = await productionImage(page.imageBase64);
    const text = page.rawText || page.textExtract || page.extractedText || (p === 0 && !entry.partial ? entry.ex.rawText : "") || "";
    if (!image) stats.textPages++;
    stats.pageCount++;
    pages.push({ ...(image || { text }), stamp: ProductionExport.stampFor(entry.ex, entry.pageBates[p]) });
  }
  // Next to an original PDF of the same name, the stamped copy says what it is
  const name = made.length ? entry.fileName.replace(/\.pdf$/i, " (Bates-stamped).pdf") : entry.fileName;
  made.push({ name, bytes: ProductionExport.buildPdf(pages), level: 0, as: "PDF" });
  return made;
};

// An original PDF with each page's stamp (Bates number and any confidentiality legend) drawn bottom right, in the
// same white box the rebuilt PDFs use; its text, fonts and page sizes are kept (issue #113). pdf-lib loads the
// first time it's needed. Null when the PDF can't be read (encrypted, damaged), so the original goes unstamped.
const PDF_LIB_URL = "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js";
window.stampOriginalPdf = async function stampOriginalPdf(bytes, stamps) {
  try {
    if (!window.PDFLib) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = PDF_LIB_URL;
        script.onload = resolve;
        script.onerror = () => reject(new Error("pdf-lib didn't load"));
        document.head.appendChild(script);
      });
    }
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const doc = await PDFDocument.load(bytes);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const size = ProductionExport.STAMP_SIZE;
    // stamps: an array (index i is page i + 1's stamp) or a function (index, pageCount) => stamp
    const all = doc.getPages();
    all.forEach((page, i) => {
      const text = ProductionExport.latin1((typeof stamps === "function" ? stamps(i, all.length) : stamps[i]) || "");
      if (!text) return;
      const { x: left, y: bottom, width } = page.getCropBox();
      const w = font.widthOfTextAtSize(text, size) + 8;
      const x = left + width - ProductionExport.MARGIN / 2 - w, y = bottom + 10;
      page.drawRectangle({ x, y, width: w, height: size + 6, color: rgb(1, 1, 1) });
      page.drawText(text, { x: x + 4, y: y + 4, size, font, color: rgb(0, 0, 0) });
    });
    return await doc.save();
  } catch (err) {
    console.warn("Couldn't stamp the original PDF:", err.message);
    return null;
  }
};

// The bytes of a stored original, or null when the server doesn't have it (or this is the demo)
window.productionOriginal = async function productionOriginal(original) {
  if (IS_DEMO || !original || !original.id) return null;
  try {
    const res = await fetch(`${ORIGINALS_URL}/${encodeURIComponent(original.id)}`, { credentials: "same-origin" });
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch {
    return null;
  }
};

// A page image as { jpeg, width, height, components } for the PDF, or null when the page has none. A JPEG the PDF
// can show as it is is used as it is; anything else (PNG, CMYK, a photo turned by its EXIF data) is redrawn as JPEG.
// With `redact` ({ boxes, label }), the boxes are painted solid black with the label in white, into the pixels.
window.productionImage = async function productionImage(dataUrl, redact = null) {
  const match = /^data:image\/([a-z+.-]+);base64,(.*)$/is.exec(String(dataUrl || ""));
  if (!match) return null;
  try {
    const bytes = Uint8Array.from(atob(match[2]), c => c.charCodeAt(0));
    const size = /jpe?g/i.test(match[1]) ? ProductionExport.jpegSize(bytes) : null;
    const hasExif = size && bytes.length > 12 && String.fromCharCode(...bytes.subarray(6, 10)) === "Exif";
    if (!redact && size && (size.components === 3 || size.components === 1) && !hasExif) return { jpeg: bytes, ...size };

    const bitmap = await createImageBitmap(new Blob([bytes], { type: `image/${match[1]}` }));
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    if (redact) {
      for (const b of redact.boxes) {
        const x = Math.floor(b.x * canvas.width), y = Math.floor(b.y * canvas.height);
        const w = Math.ceil(b.w * canvas.width) + 1, h = Math.ceil(b.h * canvas.height) + 1;
        ctx.fillStyle = "#000";
        ctx.fillRect(x, y, w, h);
        // The label, as large as fits the box (left out of a box too small for it)
        let px = Math.min(h * 0.6, 28);
        ctx.font = `bold ${px}px Arial, sans-serif`;
        const textW = ctx.measureText(redact.label).width;
        if (textW > w * 0.92) { px = px * (w * 0.92) / textW; ctx.font = `bold ${px}px Arial, sans-serif`; }
        if (px >= 6) {
          ctx.fillStyle = "#fff";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(redact.label, x + w / 2, y + h / 2);
        }
      }
    }
    const jpeg = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.9));
    const out = new Uint8Array(await jpeg.arrayBuffer());
    return { jpeg: out, ...ProductionExport.jpegSize(out) };
  } catch {
    return null;
  }
};
