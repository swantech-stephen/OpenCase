// Function Module: openCorrespondence, makeConferenceCertificate (issue #174)
// The correspondence and meet-and-confer log: letters, emails, calls and conferences with opposing counsel, the
// requests each concerns, agreed extensions (which move those requests' due dates) and follow-up dates, and a
// good-faith conference certificate drafted from it. The logic is in correspondence.js.
/** Drafts a list of phone calls (Call notes, #1179), with someone or everyone, between dates; returns { title, count } or { error } */
window.draftCallList = function draftCallList({ with: who = "", from = "", to = "" } = {}) {
  const list = Correspondence.calls(caseData, { with: who, from, to });
  if (!list.length) return { error: who ? `No phone calls with "${who}".` : "No phone calls logged." };
  const title = `Phone calls${who ? ` with ${who}` : ""}${from || to ? `, ${from || "start"} to ${to || "latest"}` : ""}`;
  createDraft("call-list", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.4; padding: 20px;"><h2 style="text-align:center">${title.toUpperCase().replace(/[&<>]/g, "")}</h2>${Correspondence.callsHtml(list, { exhibitName: uid => journalExhibitLabel(uid) || "" })}<p>${list.length} call${list.length === 1 ? "" : "s"}. The notes are my own, written ${list.some(e => e.source === "phone") ? "on my phone after each call where marked" : "after each call"}.</p></div>`);
  return { title, count: list.length };
};

window.openCorrespondence = async function openCorrespondence() {
  const wrap = document.createElement("div");
  wrap.className = "corr";
  let editing = null;   // id of the entry in the form, or null for a new one
  const today = DiscoveryResponse.todayIso();
  const exhibits = CaseDocs.exhibits(caseData);

  const draw = () => {
    const reqs = Correspondence.requests(caseData);
    const e = editing ? Correspondence.list(caseData).find(x => x.id === editing) || {} : { date: today, type: "sent", method: "Letter", requests: [] };
    const labelOf = new Map(reqs.map(r => [r.key, r.label]));
    const due = new Set(Correspondence.followUpsDue(caseData, today).map(x => x.id));
    const rows = Correspondence.sorted(caseData);
    const promises = Correspondence.promisesDue(caseData, today);
    const nCalls = Correspondence.calls(caseData).length;
    wrap.innerHTML = `
      <p class="field-hint corr-phone-hint">After a phone call, write it down on your phone with the <button type="button" class="btn-link" data-corr-phone>Call notes phone app</button>; it comes here with the time.</p>
      ${promises.length ? `<p class="corr-promises" role="status">${promises.length} promise${promises.length === 1 ? "" : "s"} past due: ${promises.slice(0, 5).map(p => `${esc(p.entry.with || "They")} promised "${esc(p.entry.promised)}" by ${esc(p.entry.followUp)}`).join("; ")}${promises.length > 5 ? "…" : ""}.</p>` : ""}
      <div class="corr-form" role="group" aria-label="${editing ? "Edit entry" : "New entry"}">
        <div class="corr-grid">
          <label>Date <input type="date" class="field-input" name="date" value="${esc(e.date || "")}"></label>
          <label>Kind <select class="field-input" name="type">${Object.entries(Correspondence.TYPES).map(([v, l]) => `<option value="${v}"${e.type === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>
          <label>How <select class="field-input" name="method">${Correspondence.METHODS.map(m => `<option${e.method === m ? " selected" : ""}>${m}</option>`).join("")}</select></label>
          <label>With <input class="field-input" name="with" value="${esc(e.with || "")}" placeholder="Opposing counsel's name"></label>
        </div>
        <label>Topic <input class="field-input" name="topic" value="${esc(e.topic || "")}" placeholder="For example: deficient responses to our RFPs"></label>
        <label>What was said or agreed <textarea class="field-input" name="summary" rows="2">${esc(e.summary || "")}</textarea></label>
        ${reqs.length ? `<fieldset class="corr-requests"><legend>Requests it concerns</legend>
          ${reqs.map(r => `<label title="${esc(r.text)}"><input type="checkbox" name="req" value="${esc(r.key)}"${(e.requests || []).includes(r.key) ? " checked" : ""}> ${esc(r.label)}</label>`).join("")}
        </fieldset>` : ""}
        <div class="corr-grid">
          <label>Agreed extension to <input type="date" class="field-input" name="extendedTo" value="${esc(e.extendedTo || "")}" title="Moves the response date of each request ticked above"></label>
          <label>Follow up on <input type="date" class="field-input" name="followUp" value="${esc(e.followUp || "")}"></label>
          <label>The letter itself <select class="field-input" name="record"><option value="">(none)</option>${exhibits.map(x => `<option value="${esc(x.uid || "")}"${x.uid && x.uid === e.record ? " selected" : ""}>${esc(x.id)}${x.userDescription ? `: ${esc(x.userDescription.slice(0, 50))}` : ""}</option>`).join("")}</select></label>
        </div>
        <div class="corr-actions">
          <button type="button" class="btn btn-primary" data-save>${editing ? "Save entry" : "Add entry"}</button>
          ${editing ? `<button type="button" class="btn" data-cancel>Cancel</button>` : ""}
          <button type="button" class="btn" onclick="openOutgoingCheck()" title="Check a letter or email to them for admissions, threats and heated words">Check a letter before sending</button>
        </div>
      </div>
      <h3 class="corr-heading">Log</h3>
      ${rows.length ? `<ul class="corr-list">${rows.map(x => `
        <li class="corr-entry" data-entry="${esc(x.id)}">
          <div class="corr-entry-head">
            <strong>${esc(x.date || "No date")}</strong>
            <span class="badge">${esc(Correspondence.TYPES[x.type])} · ${esc(x.method)}</span>
            ${x.with ? `<span>${esc(x.with)}</span>` : ""}
            ${x.time ? `<span>${esc(x.time)}${x.minutes ? ` · about ${x.minutes} min` : ""}</span>` : x.minutes ? `<span>about ${x.minutes} min</span>` : ""}
            ${x.phone ? `<span class="muted">${esc(x.phone)}</span>` : ""}
            ${x.source === "phone" ? `<span class="badge corr-from-phone" title="Written on the phone${x.loggedAt ? ` at ${esc(x.loggedAt.replace("T", " ").slice(0, 16))}` : ""}">Call notes</span>` : ""}
            ${x.followUp ? `<span class="badge${due.has(x.id) ? " badge-warning" : ""}">${x.promised ? "Promised by" : "Follow up"} ${esc(x.followUp)}</span>` : ""}
            <span class="corr-entry-actions"><button type="button" class="btn-action" data-edit>Edit</button><button type="button" class="btn-action btn-danger" data-delete aria-label="Delete entry">✕</button></span>
          </div>
          ${x.topic ? `<div>${esc(x.topic)}</div>` : ""}
          ${x.summary ? `<div class="muted">${esc(x.summary)}</div>` : ""}
          ${x.promised ? `<div class="corr-promised">Promised: ${esc(x.promised)}</div>` : ""}
          ${x.requests.length || x.extendedTo ? `<div class="muted">${esc(x.requests.map(k => labelOf.get(k)).filter(Boolean).join(", "))}${x.extendedTo ? ` · extended to ${esc(x.extendedTo)}` : ""}</div>` : ""}
          ${x.record ? `<button type="button" class="btn-link" data-record="${esc(x.record)}">${esc((exhibits.find(ex => ex.uid === x.record) || {}).id || "Letter")}</button>` : ""}
        </li>`).join("")}</ul>` : `<p class="panel-hint">Nothing logged yet.</p>`}
      ${nCalls ? `<div class="corr-cert corr-calls">
        <label>Phone calls with <input class="field-input" data-calls-with placeholder="anyone (a name or number)"></label>
        <button type="button" class="btn" data-calls-draft>Draft a list of calls</button>
      </div>` : ""}
      ${rows.length ? `<div class="corr-cert">
        <label>Conference certificate for <select class="field-input" data-cert-for><option value="">all of it</option>${reqs.filter(r => rows.some(x => x.requests.includes(r.key))).map(r => `<option value="${esc(r.key)}">${esc(r.label)}</option>`).join("")}</select></label>
        <button type="button" class="btn" data-cert>Make conference certificate</button>
      </div>` : ""}`;
  };

  // The dialog wraps its content in a form, so this is a plain group: a nested <form> would be dropped on redraw
  const save = () => {
    const f = {};
    wrap.querySelectorAll(".corr-form [name]").forEach(el => { if (el.name !== "req") f[el.name] = el; });
    const entry = {
      date: f.date.value, type: f.type.value, method: f.method.value, with: f.with.value, topic: f.topic.value, summary: f.summary.value,
      requests: [...wrap.querySelectorAll('.corr-form input[name="req"]:checked')].map(i => i.value),
      extendedTo: f.extendedTo.value, followUp: f.followUp.value, record: f.record.value
    };
    if (!entry.topic.trim() && !entry.summary.trim()) { notify("Add a topic or what was said.", "info"); return; }
    if (editing) Correspondence.update(caseData, editing, entry); else Correspondence.add(caseData, entry);
    if (entry.extendedTo && entry.requests.length) notify(`Response dates of the ticked requests moved to ${entry.extendedTo}.`, "info");
    editing = null;
    saveCaseState();
    renderAll();
    draw();
  };
  wrap.addEventListener("keydown", ev => {
    if (ev.key === "Enter" && ev.target.matches('.corr-form input:not([type="checkbox"])')) { ev.preventDefault(); save(); }
  });
  wrap.addEventListener("click", async ev => {
    if (ev.target.closest("[data-save]")) { save(); return; }
    if (ev.target.closest("[data-corr-phone]")) { openPhoneApps(); return; }
    if (ev.target.closest("[data-calls-draft]")) {
      const r = draftCallList({ with: wrap.querySelector("[data-calls-with]").value });
      if (r.error) notify(r.error, "error"); else { notify(`Drafted "${r.title}".`, "success"); wrap.closest("dialog")?.close(); }
      return;
    }
    const id = ev.target.closest("[data-entry]")?.dataset.entry;
    if (ev.target.closest("[data-edit]")) { editing = id; draw(); wrap.querySelector('input[name="topic"]')?.focus(); }
    else if (ev.target.closest("[data-cancel]")) { editing = null; draw(); }
    else if (ev.target.closest("[data-delete]")) { Correspondence.remove(caseData, id); saveCaseState(); draw(); }
    else if (ev.target.closest("[data-record]")) {
      const ex = exhibits.find(x => x.uid === ev.target.dataset.record);
      if (ex) { wrap.closest("dialog")?.close(); goToExhibitRef(ex.id); }
    } else if (ev.target.closest("[data-cert]")) {
      const key = wrap.querySelector("[data-cert-for]").value;
      if (makeConferenceCertificate(key ? [key] : [])) wrap.closest("dialog")?.close();
    }
  });

  draw();
  await openDialog({ title: "Correspondence and conferences", content: wrap, actions: [{ label: "Close", value: "close" }] });
  saveCaseState();
};

/** Who the conference sentences say made contact: counsel, or the party representing themselves, by name */
window.conferenceVoice = function conferenceVoice(ctx) {
  return ctx && ctx.represented ? { by: "counsel", other: "opposing counsel" }
    : { by: (ctx && (ctx.activeParty || ctx.activeRole)) || "the undersigned", other: "the other side" };
};

/** A certificate of good-faith conference, as a captioned draft, from the log entries about the given requests. */
window.makeConferenceCertificate = function makeConferenceCertificate(requestKeys = []) {
  const ctx = getDocumentContext();
  const statements = Correspondence.conferenceStatements(caseData, requestKeys, conferenceVoice(ctx));
  if (!statements.length) {
    notify("Nothing in the log concerns those requests.", "info");
    return 0;
  }
  const chrome = courtDocumentChrome();
  const title = "CERTIFICATE OF GOOD-FAITH CONFERENCE";
  const html = `<div data-template="conference-certificate" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    <p style="text-indent: 36pt;">${ctx.represented
      ? `Counsel for ${esc(ctx.activeParty || ctx.activeRole || "the moving party")} certifies that, before filing this motion, counsel conferred or attempted to confer in good faith with opposing counsel`
      : `The undersigned, ${esc(ctx.activeParty || ctx.activeRole || "the moving party")}, representing ${ctx.activeParty ? "themselves" : "the moving party"}, certifies that, before filing this motion, the undersigned conferred or attempted to confer in good faith with the other side`} to resolve the issues it raises without the court's intervention, as follows:</p>
    <ol>${statements.map(s => `<li style="margin-bottom: 6px;">${esc(s.sentence)}</li>`).join("")}</ol>
    <p style="text-indent: 36pt;">Despite these efforts, the parties were unable to resolve the matters set out in the motion.</p>
    ${chrome.signatureBlock(ctx)}
  </div>`;
  createDraft("conference-certificate", "Certificate of Good-Faith Conference", html);
  notify("Drafted the conference certificate.", "success");
  return statements.length;
};
