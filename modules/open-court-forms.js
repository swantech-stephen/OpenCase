// Court forms (issue #311): the window that keeps a court's fillable PDF forms with the case, fills them from the
// case details, and saves the filled PDF. The matching logic is in court-forms.js; the server reads and fills the PDF.
const cfEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function cfPost(url, body) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  return res;
}

/** Keeps a blank form file with the case and reads its fields. Returns the form record. */
window.addCourtFormFile = async function addCourtFormFile(file, { title = "", sourceUrl = "", downloadedAt = "" } = {}) {
  if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") throw new Error("Court forms must be PDF files.");
  const headers = { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name), "X-File-Type": "application/pdf",
    "X-File-Last-Modified": String(file.lastModified || "") };
  const sha = await sha256Hex(file).catch(() => "");
  if (sha) headers["X-File-Sha256"] = sha;
  const up = await fetch(ORIGINALS_URL, { method: "POST", headers, body: file });
  const got = await up.json().catch(() => ({}));
  if (!up.ok) throw new Error(got.error || `Upload failed (HTTP ${up.status})`);
  return addCourtFormOriginal(got.original, { title, sourceUrl, downloadedAt });
};

/** Downloads a form from the court's link and keeps it with the case */
window.addCourtFormFromUrl = async function addCourtFormFromUrl(url, { title = "" } = {}) {
  const res = await cfPost("/api/court-forms/download", { url });
  const { original } = await res.json();
  return addCourtFormOriginal(original, { title, sourceUrl: url, downloadedAt: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) });
};

window.addCourtFormOriginal = async function addCourtFormOriginal(original, { title, sourceUrl, downloadedAt }) {
  const res = await cfPost("/api/court-forms/fields", { originalId: original.id });
  const { fields } = await res.json();
  const j = Jurisdictions.forInfo(caseData.caseInfo || {});
  const form = CourtForms.add(caseData, { title, sourceUrl, downloadedAt, original, fields, state: j ? j.name : "" });
  logAI("Court Form Added", `${form.title}: ${fields.length} fields${sourceUrl ? ` from ${sourceUrl}` : ""}`);
  saveCaseState();
  return form;
};

/** The fields of a form and what goes in each: from the saved draft, from the case, or left blank */
window.courtFormPlan = function courtFormPlan(ref) {
  const form = CourtForms.find(caseData, ref);
  if (!form) return null;
  return { form, rows: CourtForms.plan(form.fields, caseData, form.values) };
};

/** Saves the values typed into a form (the draft) */
window.saveCourtFormValues = function saveCourtFormValues(ref, values) {
  const form = CourtForms.find(caseData, ref);
  if (!form) return null;
  CourtForms.saveValues(caseData, form, values);
  saveCaseState();
  return form;
};

/** Downloads the filled PDF. `flatten` makes the fields plain page content, as many courts ask for e-filing. */
window.downloadFilledCourtForm = async function downloadFilledCourtForm(ref, { flatten = false } = {}) {
  const p = courtFormPlan(ref);
  if (!p) return;
  const res = await cfPost("/api/court-forms/fill", { originalId: p.form.original.id, values: CourtForms.valuesOf(p.rows), flatten });
  const skipped = JSON.parse(decodeURIComponent(res.headers.get("X-Skipped-Fields") || "%5B%5D"));
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${p.form.title.replace(/[\\/:*?"<>|]+/g, "-")} (filled).pdf`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  logAI("Court Form Filled", `${p.form.title}${flatten ? " (flattened)" : ""}`);
  if (skipped.length) notify(`Saved. These fields couldn't be set and are blank: ${skipped.join(", ")}.`, "info");
  return { skipped };
};

/** Fetches the form's link again and compares it with the stored copy */
window.checkCourtFormUpdate = async function checkCourtFormUpdate(ref) {
  const form = CourtForms.find(caseData, ref);
  if (!form || !form.sourceUrl) return null;
  try {
    const res = await cfPost("/api/court-forms/check", { url: form.sourceUrl });
    CourtForms.recordCheck(form, await res.json());
  } catch (err) { CourtForms.recordCheck(form, { error: err.message }); }
  saveCaseState();
  return form.check;
};

window.removeCourtForm = function removeCourtForm(ref) {
  const form = CourtForms.find(caseData, ref);
  if (!form) return false;
  caseData.courtForms = CourtForms.list(caseData).filter(f => f !== form);
  saveCaseState();
  return true;
};

window.openCourtForms = async function openCourtForms(startWith) {
  const wrap = document.createElement("div");
  wrap.className = "cf";
  let open = startWith ? (CourtForms.find(caseData, startWith) || {}).id : null;
  const status = (msg, kind = "") => { const el = wrap.querySelector(".cf-status"); if (el) { el.textContent = msg; el.dataset.kind = kind; } };

  const fieldInput = r => {
    const id = `cf-${btoa(unescape(encodeURIComponent(r.name))).replace(/[^a-z0-9]/gi, "")}`;
    const label = `<label for="${id}" class="cf-name" title="${cfEsc(r.name)}">${cfEsc(CourtForms.shortName(r.name))}</label>`;
    let input;
    if (r.type === "checkbox") input = `<input type="checkbox" id="${id}" data-field="${cfEsc(r.name)}"${r.value === true || r.value === "true" ? " checked" : ""}>`;
    else if (r.options.length) input = `<select class="field-input" id="${id}" data-field="${cfEsc(r.name)}"><option value=""></option>${r.options.map(o => `<option${o === r.value ? " selected" : ""}>${cfEsc(o)}</option>`).join("")}</select>`;
    else input = `<input class="field-input" id="${id}" data-field="${cfEsc(r.name)}" value="${cfEsc(r.value)}">`;
    const note = r.from === "case" ? `<span class="cf-from">from the case: ${cfEsc(r.label)}</span>`
      : r.from === "saved" ? `<span class="cf-from">typed in</span>`
      : r.type === "checkbox" ? "" : `<span class="cf-from cf-todo">fill in</span>`;
    return `<div class="cf-field${r.from === "" && r.type !== "checkbox" ? " cf-empty" : ""}">${label}${input}${note}</div>`;
  };

  const editor = form => {
    const rows = CourtForms.plan(form.fields, caseData, form.values);
    const left = CourtForms.unfilled(rows).length;
    return `<div class="cf-editor" data-form="${cfEsc(form.id)}">
      <p class="field-hint">${rows.filter(r => r.from === "case").length} filled from the case, ${left} left to fill in. Change anything before saving; check every value against your papers.</p>
      <div class="cf-fields">${rows.map(fieldInput).join("")}</div>
      <div class="cf-actions">
        <button type="button" class="btn btn-sm" data-cf="save">Save draft</button>
        <button type="button" class="btn btn-sm btn-primary" data-cf="pdf">Save filled PDF</button>
        <label class="cf-flat"><input type="checkbox" data-cf-flatten> Flatten (fields can't be changed afterwards)</label>
      </div></div>`;
  };

  const card = form => {
    const check = form.check;
    const checkNote = !form.sourceUrl ? `<span class="cf-meta">No link saved, so it can't be checked for a newer version.</span>`
      : check && check.error ? `<span class="cf-meta">Last check failed: ${cfEsc(check.error)}</span>`
      : check ? (check.changed ? `<span class="cf-badge cf-warn">Newer version published (${cfEsc(check.checkedAt.slice(0, 10))}). Download it again before filing.</span>` : `<span class="cf-meta">Still current as of ${cfEsc(check.checkedAt.slice(0, 10))}</span>`)
      : "";
    return `<article class="cf-card" data-form-card="${cfEsc(form.id)}">
      <header><strong>${cfEsc(form.title)}</strong>${form.state ? ` <span class="cf-meta">${cfEsc(form.state)}</span>` : ""}</header>
      <div class="cf-meta">${form.fields.length} fields · downloaded ${cfEsc(form.downloadedAt)}${form.sourceUrl ? ` · <a href="${cfEsc(form.sourceUrl)}" target="_blank" rel="noopener">source</a>` : ""} · SHA-256 ${cfEsc(form.original.sha256.slice(0, 12))}…</div>
      ${checkNote}
      <div class="cf-actions">
        <button type="button" class="btn btn-sm" data-cf="toggle">${open === form.id ? "Close" : "Fill"}</button>
        ${form.sourceUrl ? `<button type="button" class="btn btn-sm" data-cf="check" data-needs-internet>Check for a newer version</button>` : ""}
        <button type="button" class="btn btn-sm" data-cf="remove">Remove</button>
      </div>
      ${open === form.id ? editor(form) : ""}
    </article>`;
  };

  const draw = () => {
    const forms = CourtForms.list(caseData);
    wrap.innerHTML = `
      <p class="field-hint">Keep your court's own fillable PDF forms with the case (cover sheets, summons, affidavits, fee waivers). OpenCase fills in what it knows from the case details and leaves the rest for you. Get forms from your court's or state's official website; OpenCase doesn't choose forms for you.</p>
      <div class="cf-add">
        <label class="btn btn-sm">Add a form file (PDF)<input type="file" accept="application/pdf,.pdf" id="cfFileInput" hidden></label>
        <span class="cf-or">or</span>
        <input class="field-input" id="cfUrlInput" type="url" placeholder="https:// link to the court's PDF form" aria-label="Link to the form">
        <button type="button" class="btn btn-sm" data-cf="url" data-needs-internet>Download</button>
      </div>
      <p class="cf-status" role="status"></p>
      <div class="cf-list">${forms.length ? forms.map(card).join("") : `<p class="field-hint">No forms yet.</p>`}</div>`;
  };

  const readValues = ed => {
    const out = {};
    ed.querySelectorAll("[data-field]").forEach(el => { out[el.dataset.field] = el.type === "checkbox" ? el.checked : el.value; });
    return out;
  };

  wrap.addEventListener("change", async e => {
    if (e.target.id !== "cfFileInput" || !e.target.files[0]) return;
    status("Reading the form…");
    try { const f = await addCourtFormFile(e.target.files[0]); open = f.id; draw(); status(`Added ${f.title}.`, "ok"); }
    catch (err) { status(err.message, "error"); }
  });
  wrap.addEventListener("click", async e => {
    const btn = e.target.closest("[data-cf]");
    if (!btn) return;
    const id = btn.closest("[data-form-card]")?.dataset.formCard;
    const act = btn.dataset.cf;
    if (act === "url") {
      const url = wrap.querySelector("#cfUrlInput").value.trim();
      if (!url) return status("Paste the link to the form first.", "error");
      status("Downloading the form…");
      try { const f = await addCourtFormFromUrl(url); open = f.id; draw(); status(`Added ${f.title}.`, "ok"); }
      catch (err) { status(err.message, "error"); }
    } else if (act === "toggle") { open = open === id ? null : id; draw(); }
    else if (act === "remove") {
      if (!confirm("Remove this form from the case? Filled PDFs you already saved are not affected.")) return;
      removeCourtForm(id); if (open === id) open = null; draw();
    } else if (act === "check") {
      status("Checking the court's link…");
      const c = await checkCourtFormUpdate(id); draw();
      status(c?.error ? c.error : c?.changed ? "The court's link now has a different file." : "Still the same file.", c?.error ? "error" : "ok");
    } else if (act === "save" || act === "pdf") {
      const ed = btn.closest(".cf-editor");
      saveCourtFormValues(id, readValues(ed));
      if (act === "pdf") {
        status("Filling the form…");
        try { await downloadFilledCourtForm(id, { flatten: ed.querySelector("[data-cf-flatten]").checked }); status("Saved the filled PDF.", "ok"); }
        catch (err) { status(err.message, "error"); }
      } else { draw(); status("Draft saved.", "ok"); }
    }
  });

  draw();
  await openDialog({ title: "Court forms", content: wrap, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
