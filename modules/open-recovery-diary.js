// Recovery diary (#1161): the window that adds, edits and removes a day's entry, shows pain by day as a chart and the
// diary in numbers, and prints it. Entries also come from the phone (the Recovery diary phone app, accepted in Phone
// apps). The logic is in recovery-diary.js.

const rdEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Adds a day's entry and saves: { entry } or { error } */
window.addRecoveryEntry = function addRecoveryEntry(fields, opts = {}) {
  const out = RecoveryDiary.add(caseData, fields, opts);
  if (out.entry) saveCaseState();
  return out;
};

/** The diary printed (or saved as a PDF) from a new window */
window.printRecoveryDiary = function printRecoveryDiary() {
  if (!RecoveryDiary.list(caseData).length) { notify("The recovery diary is empty.", "error"); return; }
  const w = window.open("", "_blank");
  if (!w) { notify("Allow pop-ups to print the diary.", "error"); return; }
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Recovery diary</title><style>
    body { font-family: Georgia, serif; margin: 0.6in; color: #111; } h1 { font-size: 20px; margin: 0 0 4px; }
    table { border-collapse: collapse; width: 100%; font-size: 12px; margin-top: 12px; } th, td { border: 1px solid #999; padding: 6px; vertical-align: top; text-align: left; }
    .rd-chart { width: 100%; max-width: 6.5in; height: auto; } .rd-grid { stroke: #ccc; } .rd-line { stroke: #222; stroke-width: 2; } .rd-dot { fill: #222; } .rd-axis { font: 10px sans-serif; fill: #444; }
    @media print { .no-print { display: none; } }
  </style></head><body><p class="no-print"><button onclick="window.print()">Print / Save as PDF</button></p>${RecoveryDiary.printHtml(caseData, { title: `Recovery diary${caseData.caseTitle ? `: ${caseData.caseTitle}` : ""}`, labelOf: u => journalExhibitLabel(u) || "(removed)" })}</body></html>`);
  w.document.close();
};

/**
 * A declaration in Drafts made only from the diary (#1167), every paragraph citing its diary days.
 * opts: { from, to, parts, name }. Returns { draft, paragraphs } or { error }.
 */
window.recoveryDeclaration = function recoveryDeclaration(opts = {}) {
  const d = RecoveryDiary.declaration(caseData, opts);
  if (d.error) return d;
  const ctx = getDocumentContext();
  const r = Custody.rules(caseData);
  const title = "Declaration About My Injury and Recovery";
  const line = '<span style="display:inline-block;min-width:3in;border-bottom:1px solid #000">&nbsp;</span>';
  const html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; padding: 20px;">
      ${docCourtHeader(ctx)}
      ${docCaption(ctx)}
      ${docTitleBlock(title.toUpperCase())}
      ${d.paragraphs.map((p, i) => `<p style="text-indent: 36pt; margin: 12pt 0;"><strong>${i + 1}.</strong> ${rdEsc(p.text)}</p>`).join("")}
      <p style="text-indent: 36pt; margin: 12pt 0;">${rdEsc(r.sworn)}</p>
      <p style="margin-top: 24pt; line-height: 1.6;">Executed on [DATE] at [CITY, STATE].<br><br>${line}<br>${rdEsc(opts.name || "[YOUR FULL NAME]")}</p>
      ${r.notary ? `<p style="margin-top: 24pt; line-height: 1.6;">Sworn to and subscribed before me this ____ day of ____________, 20__.<br><br>${line}<br>Notary Public<br>My commission expires: ____________</p>` : ""}
    </div>`;
  createDraft("recovery_declaration", title, html);
  const draft = caseData.drafts[0];
  return { draft, paragraphs: d.paragraphs, from: d.from, to: d.to };
};

/** Asks for the dates, parts and name, then makes the declaration */
window.openRecoveryDeclaration = async function openRecoveryDeclaration() {
  const rows = RecoveryDiary.list(caseData);
  if (!rows.length) return notify("The recovery diary is empty.", "error");
  const labels = { pain: "Pain ratings", sleep: "Sleep", missed: "Missed work or school", couldnt: "What I couldn't do", help: "Help from others", care: "Care" };
  const box = document.createElement("div");
  box.className = "rd rd-dec";
  box.innerHTML = `<p class="field-hint">A sworn statement in your words, made only from what your diary says. Each paragraph lists the diary days it comes from. Read it, change what isn't right, and sign it only if it's true.</p>
    <div class="rd-form">
      <div class="rd-row"><label>From <input class="field-input" type="date" name="from" value="${rows[0].on}"></label><label>To <input class="field-input" type="date" name="to" value="${rows[rows.length - 1].on}"></label></div>
      <label>Your full name <input class="field-input" name="name" value=""></label>
      <fieldset class="rd-parts"><legend class="field-hint">Include</legend>${RecoveryDiary.PARTS.map(p => `<label><input type="checkbox" name="part" value="${p}" checked> ${labels[p]}</label>`).join("")}</fieldset>
    </div>`;
  const ok = await openDialog({ title: "Declaration from the diary", content: box, actions: [{ label: "Cancel", value: "cancel" }, { label: "Make the draft", value: "make", variant: "primary" }] });
  if (ok !== "make") return;
  const val = n => box.querySelector(`[name=${n}]`).value;
  const out = recoveryDeclaration({ from: val("from"), to: val("to"), name: val("name").trim(), parts: [...box.querySelectorAll("[name=part]:checked")].map(i => i.value) });
  if (out.error) return notify(out.error, "error");
  notify(`Made "${out.draft.title}" in Drafts, ${out.paragraphs.length} paragraphs.`, "success");
};

window.openRecoveryDiary = async function openRecoveryDiary() {
  const wrap = document.createElement("div");
  wrap.className = "rd";
  let editing = null;
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const form = e => `<div class="rd-form" role="group" aria-label="${e ? `Edit the entry for ${rdEsc(e.on)}` : "New entry"}">
      <div class="rd-row">
        <label>Day <input class="field-input" type="date" name="on" value="${rdEsc(e ? e.on : today())}"></label>
        <label>Pain (0 to 10) <input class="field-input" type="number" name="pain" min="0" max="10" step="1" value="${e && e.pain != null ? e.pain : ""}"></label>
        <label>Hours of sleep <input class="field-input" type="number" name="sleep" min="0" max="24" step="0.5" value="${e && e.sleep != null ? e.sleep : ""}"></label>
        <label class="rd-check"><input type="checkbox" name="missed"${e && e.missed ? " checked" : ""}> Missed work or school</label>
      </div>
      <label>What I couldn't do <textarea class="field-input" name="couldnt" rows="2">${rdEsc(e?.couldnt)}</textarea></label>
      <label>Who helped, and with what <textarea class="field-input" name="help" rows="2">${rdEsc(e?.help)}</textarea></label>
      <label>Care (appointments, therapy, medicine) <input class="field-input" name="care" value="${rdEsc(e?.care)}"></label>
      <label>Anything else <textarea class="field-input" name="note" rows="3">${rdEsc(e?.note)}</textarea></label>
      <div class="rd-actions"><button type="button" class="btn btn-primary rd-save">${e ? "Save changes" : "Add the day"}</button>${e ? `<button type="button" class="btn rd-cancel">Cancel</button>` : ""}</div>
    </div>`;
  const draw = () => {
    const rows = RecoveryDiary.list(caseData).reverse();
    const lines = RecoveryDiary.summaryLines(caseData);
    wrap.innerHTML = `<p class="field-hint">Write down how the injury changed each day, on the day: pain, sleep, what you couldn't do, who helped, missed work and care. A record made at the time is easier to rely on than memory months later. The Recovery diary phone app (Phone apps) adds a day from your phone.</p>
      ${editing ? "" : `<details class="rd-new"${rows.length ? "" : " open"}><summary class="btn">New day</summary>${form(null)}</details>`}
      ${lines.length ? `<div class="rd-summary"><ul>${lines.map(t => `<li>${rdEsc(t)}</li>`).join("")}</ul>${RecoveryDiary.chartSvg(caseData)}</div>` : ""}
      <div class="rd-tools">${rows.length ? `<button type="button" class="btn rd-print">Print the diary</button><button type="button" class="btn rd-declare">Draft a declaration</button>` : ""}<button type="button" class="btn rd-phone">Write it from my phone</button></div>
      <ol class="rd-list">${rows.map(e => editing === e.id ? `<li class="rd-entry">${form(e)}</li>` : `<li class="rd-entry" data-id="${rdEsc(e.id)}">
        <div class="rd-head"><strong>${rdEsc(new Date(`${e.on}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }))}</strong>
          ${e.pain != null ? `<span class="rd-pain rd-pain-${e.pain >= 7 ? "high" : e.pain >= 4 ? "mid" : "low"}">Pain ${e.pain}/10</span>` : ""}${e.sleep != null ? `<span>Slept ${e.sleep} h</span>` : ""}${e.missed ? `<span>Missed work or school</span>` : ""}${e.source === "phone" ? `<span class="ij-badge">From phone</span>` : ""}</div>
        ${e.couldnt ? `<p><strong>Couldn't:</strong> ${rdEsc(e.couldnt)}</p>` : ""}${e.help ? `<p><strong>Help:</strong> ${rdEsc(e.help)}</p>` : ""}${e.care ? `<p><strong>Care:</strong> ${rdEsc(e.care)}</p>` : ""}
        ${e.note ? `<p>${rdEsc(e.note).replace(/\n/g, "<br>")}</p>` : ""}
        ${e.photos.length ? `<p class="rd-meta">Photos: ${e.photos.map(u => rdEsc(journalExhibitLabel(u) || "(removed)")).join(", ")}</p>` : ""}
        <div class="rd-actions"><button type="button" class="btn btn-sm rd-edit">Edit</button><button type="button" class="btn btn-sm rd-remove">Remove</button></div>
      </li>`).join("") || `<li class="rd-empty">No days written down yet.</li>`}</ol>`;
  };
  const fieldsOf = box => {
    const val = n => box.querySelector(`[name=${n}]`).value;
    return { on: val("on"), pain: val("pain"), sleep: val("sleep"), missed: box.querySelector("[name=missed]").checked, couldnt: val("couldnt"), help: val("help"), care: val("care"), note: val("note") };
  };
  wrap.addEventListener("click", async ev => {
    const id = ev.target.closest(".rd-entry")?.dataset.id;
    if (ev.target.closest(".rd-save")) {
      const fields = fieldsOf(ev.target.closest(".rd-form"));
      const out = editing ? RecoveryDiary.update(caseData, editing, fields) : addRecoveryEntry(fields);
      if (out.error) return notify(out.error, "error");
      if (editing) saveCaseState();
      editing = null;
      return draw();
    }
    if (ev.target.closest(".rd-print")) return printRecoveryDiary();
    if (ev.target.closest(".rd-declare")) return openRecoveryDeclaration();
    if (ev.target.closest(".rd-phone")) return openPhoneApps();
    if (ev.target.closest(".rd-cancel")) { editing = null; return draw(); }
    if (ev.target.closest(".rd-edit")) { editing = id; return draw(); }
    if (ev.target.closest(".rd-remove")) {
      if (!(await confirmDialog({ title: "Remove this day?", message: "The entry is taken out of the diary. Its photos stay in Evidence.", confirmLabel: "Remove" }))) return;
      RecoveryDiary.remove(caseData, id);
      saveCaseState();
      return draw();
    }
  });
  draw();
  await openDialog({ title: "Recovery diary", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
