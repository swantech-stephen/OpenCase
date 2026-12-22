// Function Module: Lease key terms (#1190). Pick the lease in the exhibits, read its terms (the AI model if set up,
// else the text), check each against its quote and page, confirm, and fill the renter tools; ask what the lease says.
// Logic in lease-terms.js.

const LEASE_MODS = () => ({ LeaseBreak: window.LeaseBreak, SecurityDeposit: window.SecurityDeposit, TenantRepairs: window.TenantRepairs, RentIncrease: window.RentIncrease, LandlordEntry: window.LandlordEntry });
const LEASE_TOOL_NAMES = { LeaseBreak: "Breaking a lease early", SecurityDeposit: "Security deposit", TenantRepairs: "Repairs for a tenant", RentIncrease: "Rent increase", LandlordEntry: "Landlord entry" };

/** Exhibits that look like a lease, most likely first: [{ ex, idx }] */
window.leaseCandidates = function leaseCandidates() {
  const score = ex => {
    const name = `${ex.name || ""} ${ex.description || ""} ${ex.title || ""}`, text = (ex.pages || []).slice(0, 2).map(p => p.rawText || p.textExtract || p.extractedText || p.text || "").join(" ");
    return (/\blease\b|rental agreement|tenancy/i.test(name) ? 2 : 0) + (/\b(lease|rental agreement)\b/i.test(text) && /\b(landlord|lessor)\b/i.test(text) && /\b(tenant|lessee)\b/i.test(text) ? 1 : 0);
  };
  return (CaseDocs.exhibits(caseData) || []).map((ex, idx) => ({ ex, idx, s: score(ex) })).filter(x => x.s).sort((a, b) => b.s - a.s).map(({ ex, idx }) => ({ ex, idx }));
};

const leasePages = ex => (ex.pages || []).map((p, i) => ({ text: String(p.rawText || p.textExtract || p.extractedText || p.text || ""), cite: `${ex.id}, Pg ${i + 1}` }));

/** The pages of the kept lease's exhibit, for asking */
window.leaseTermPages = function leaseTermPages() {
  const l = LeaseTerms.read(caseData);
  const ex = l && (CaseDocs.exhibits(caseData) || []).find(x => x.uid && x.uid === l.exhibitUid);
  return ex ? leasePages(ex) : [];
};

/** Reads an exhibit's lease terms; returns { lease, readBy } or { error }. A confirmed lease is kept unless replace */
window.readLeaseTerms = async function readLeaseTerms(exhibit, { useModel = window.readerUseModel ? readerUseModel("lease") : !!window.aiAvailable, outside = false, replace = false } = {}) {
  if (!exhibit) return { error: "No such exhibit." };
  const uid = window.journalExhibitUid ? journalExhibitUid(exhibit) : exhibit.uid;
  const pages = leasePages(exhibit);
  if (!pages.some(p => p.text.trim())) return { error: `${exhibit.id} has no text to read. Run text recognition on it first, or type the terms.` };
  let terms = LeaseTerms.readText(pages), readBy = "text";
  const fromText = terms;
  if (useModel) {
    try {
      const work = () => streamFetchJSON({ model: MODEL_NAME, messages: LeaseTerms.messages(pages), temperature: 0, response_format: LeaseTerms.SCHEMA }, `Reading the lease ${exhibit.id}`);
      const reply = await (window.agentPool ? agentPool.run(work, { label: `Lease · ${exhibit.id}`, group: "lease-terms", outside }) : work());
      const parsed = typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply;
      const got = LeaseTerms.fromModel(parsed, pages);
      if (Object.keys(got).length) { terms = { ...terms, ...got }; readBy = "model"; }
    } catch { /* the text reader's terms stand */ }
  }
  const r = LeaseTerms.setReading(caseData, { exhibitUid: uid, cite: exhibit.id, readBy, terms }, { replace });
  if (!r.kept && window.ToCheck && caseData.leaseTerms) ToCheck.setAlt(caseData.leaseTerms, readBy === "model" ? ToCheck.disagree("lease", fromText, terms) : null);
  if (!r.kept && window.askAgainDisagreements) await askAgainDisagreements({ kind: "lease", recordId: "lease", outside });
  return r.kept ? { lease: r.lease, kept: true } : { lease: r.lease, readBy };
};

/** Fills the renter tools from the confirmed lease; returns { filled, errors } */
window.fillFromLease = function fillFromLease() {
  const r = LeaseTerms.apply(caseData, LEASE_MODS());
  if (Object.keys(r.filled).length) { saveCaseState(); renderAll?.(); }
  return r;
};

window.renderLeaseTerms = function renderLeaseTerms(wrap, view) {
  const e = esc, L = LeaseTerms, l = L.read(caseData), cand = leaseCandidates(), all = CaseDocs.exhibits(caseData) || [];
  if (view.pick == null) view.pick = cand[0] ? cand[0].idx : (all.length ? 0 : -1);
  const exIdx = l ? all.findIndex(x => x.uid && x.uid === l.exhibitUid) : -1;
  const pg = exIdx >= 0 ? (all[exIdx].pages || [])[0] : null;
  const thumb = pg && /^data:image\//.test(String(pg.imageBase64 || "")) ? `<img class="lt-thumb" src="${e(pg.imageBase64)}" alt="${e(l.cite)}">` : `<span class="lt-thumb lt-thumb-none">No image</span>`;
  const input = (t, x) => {
    const v = x ? (t.kind === "money" ? (x.value / 100).toFixed(2) : x.value) : "";
    const type = t.kind === "date" ? 'type="date"' : t.kind === "money" ? 'inputmode="decimal"' : t.kind === "day" || t.kind === "days" ? 'inputmode="numeric"' : "";
    return t.kind === "text" && v.length > 60 ? `<textarea class="field-input" rows="2" data-lt-term="${t.key}"${l.confirmed ? " readonly" : ""}>${e(v)}</textarea>` : `<input class="field-input" ${type} data-lt-term="${t.key}" value="${e(v)}"${l.confirmed ? " readonly" : ""}>`;
  };
  const fills = l && l.confirmed ? L.fills(caseData, LEASE_MODS()) : {};
  wrap.innerHTML = `
    <p class="field-hint">Read your lease's key terms from the copy in your exhibits. Each term shows the lease's own words and the page, so you can check it.</p>
    <div class="lt-pick">
      <label>Lease <select class="field-input" data-lt-pick>${all.map((x, i) => `<option value="${i}"${i === view.pick ? " selected" : ""}>${e(x.id)}${x.name ? ` · ${e(x.name)}` : ""}${cand.some(c => c.idx === i) ? " (looks like a lease)" : ""}</option>`).join("") || `<option value="-1">No exhibits yet</option>`}</select></label>
      <button type="button" class="btn${l ? "" : " btn-primary"}" data-lt-read${all.length ? "" : " disabled"}>${l ? "Read again" : "Read the lease"}</button>
      <label class="btn">Upload the lease<input type="file" accept="image/*,application/pdf" multiple hidden data-lt-upload></label>
      <span class="field-hint">${window.aiAvailable ? "Uses your AI model, with the text reader as a backup." : "AI isn't set up, so the text is read by pattern; check each term."}</span>
    </div>
    ${l ? `<div class="lt-body">
      <button type="button" class="lt-view" data-lt-view="${exIdx}" title="Open the lease"${exIdx < 0 ? " disabled" : ""}>${thumb}<span>${e(l.cite)}</span></button>
      <div class="lt-terms">
        <table class="lt-table"><tbody>${L.TERMS.map(t => { const x = l.terms[t.key]; return `<tr class="${x ? "" : "lt-missing"}"><th scope="row"><label for="lt-${t.key}">${e(t.label)}</label></th><td>${input(t, x).replace("data-lt-term", `id="lt-${t.key}" data-lt-term`)}${x && x.quote ? `<blockquote class="lt-quote">“${e(x.quote)}”${x.cite ? ` <a href="#" data-lt-ref="${e(x.cite)}">${e(x.cite)}</a>` : ""}</blockquote>` : x ? "" : `<span class="field-hint">Not found. Type it if the lease says.</span>`}</td></tr>`; }).join("")}</tbody></table>
        <div class="mb-actions">${l.confirmed
          ? `<span class="lt-ok">Confirmed${l.confirmedOn ? ` on ${e(l.confirmedOn)}` : ""}.</span> <button type="button" class="btn btn-small" data-lt-unconfirm>Undo</button>`
          : `<button type="button" class="btn btn-primary" data-lt-confirm>Confirm these terms</button><span class="field-hint">Read by ${l.readBy === "model" ? "the AI model" : "the text reader"}. Check each against the lease.</span>`}</div>
        ${l.confirmed ? `<section class="lt-fill"><h3>Use these terms</h3>${Object.keys(fills).length ? `<ul>${Object.entries(fills).map(([tool, f]) => `<li>${e(LEASE_TOOL_NAMES[tool])}: ${e(Object.keys(f).join(", "))}</li>`).join("")}</ul><button type="button" class="btn" data-lt-fill>Fill ${Object.keys(fills).length} tool${Object.keys(fills).length === 1 ? "" : "s"}</button> <span class="field-hint">Only empty fields are filled.</span>` : `<p class="field-hint">The renter tools already have these terms, or don't use them.</p>`}
          <p class="field-hint">${L.deadlineEntries(caseData).length ? "The lease's end and the last day to give notice are on the calendar." : "Add the end date to put it on the calendar."}</p></section>` : ""}
      </div>
    </div>
    <section class="lt-ask"><h3>What does my lease say about…</h3>
      <div class="lt-ask-row"><input class="field-input" data-lt-q placeholder="pets, repairs, ending early, late fees" value="${e(view.q || "")}" aria-label="Question about the lease"><button type="button" class="btn" data-lt-ask>Find</button></div>
      ${view.answers ? (view.answers.length ? `<ul class="lt-answers">${view.answers.map(a => `<li>${a.term ? `<strong>${e(a.term)}:</strong> ` : ""}“${e(a.quote)}”${a.cite ? ` <a href="#" data-lt-ref="${e(a.cite)}">${e(a.cite)}</a>` : ""}</li>`).join("")}</ul>` : `<p class="field-hint">Nothing in the lease matched those words. Try other words, or read the lease itself.</p>`) : ""}
    </section>` : ""}
    <p class="field-hint">This shows what the lease's words say. What they mean for you, and whether a term can be enforced where you live, is for you or a lawyer to decide.</p>`;
};

window.openLeaseTerms = async function openLeaseTerms() {
  const wrap = document.createElement("div");
  wrap.className = "lease-terms";
  const view = {};
  const draw = () => renderLeaseTerms(wrap, view);
  draw();
  const read = async (ex, b) => {
    if (b) { b.disabled = true; b.textContent = "Reading…"; }
    const l = LeaseTerms.read(caseData);
    const r = await readLeaseTerms(ex, { replace: !!(l && l.confirmed && confirm("Replace the confirmed terms with a new reading?")) });
    if (r.error) notify(r.error, "error"); else saveCaseState();
    view.answers = null; draw();
  };
  wrap.addEventListener("change", async ev => {
    const t = ev.target;
    if (t.matches("[data-lt-pick]")) { view.pick = Number(t.value); return; }
    if (t.matches("[data-lt-upload]")) {
      const files = [...t.files];
      if (!files.length) return;
      const before = new Set(CaseDocs.exhibits(caseData));
      await handleFiles(files, "exhibits");
      const all = CaseDocs.exhibits(caseData), i = all.findIndex(x => !before.has(x));
      if (i >= 0) { view.pick = i; await read(all[i]); } else draw();
      return;
    }
    if (t.dataset.ltTerm) {
      const r = LeaseTerms.setTerm(caseData, t.dataset.ltTerm, { value: t.value });
      if (r.error) { notify(r.error, "error"); return draw(); }
      saveCaseState();
    }
  });
  wrap.addEventListener("keydown", ev => { if (ev.key === "Enter" && ev.target.matches("[data-lt-q]")) { ev.preventDefault(); wrap.querySelector("[data-lt-ask]").click(); } });
  wrap.addEventListener("click", async ev => {
    const ref = ev.target.closest("[data-lt-ref]");
    if (ref) { ev.preventDefault(); return goToExhibitRef(ref.dataset.ltRef); }
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-lt-read")) return read((CaseDocs.exhibits(caseData) || [])[view.pick], b);
    if (b.dataset.ltView != null && b.dataset.ltView !== "-1") return openPageViewer("exhibit", Number(b.dataset.ltView), 0, b);
    if (b.hasAttribute("data-lt-confirm")) { const r = LeaseTerms.confirm(caseData); if (r.error) return notify(r.error, "error"); saveCaseState(); return draw(); }
    if (b.hasAttribute("data-lt-unconfirm")) { LeaseTerms.unconfirm(caseData); saveCaseState(); return draw(); }
    if (b.hasAttribute("data-lt-fill")) {
      const r = fillFromLease();
      if (r.errors.length) notify(r.errors.join(" "), "error");
      else notify(`Filled ${Object.keys(r.filled).map(k => LEASE_TOOL_NAMES[k]).join(", ")}.`, "success");
      return draw();
    }
    if (b.hasAttribute("data-lt-ask")) { view.q = wrap.querySelector("[data-lt-q]").value; view.answers = LeaseTerms.ask(caseData, view.q, leaseTermPages()); return draw(); }
  });
  await openDialog({ title: "My lease", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
