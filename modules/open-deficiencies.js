// Function Module: openDeficiencies, reviewDeficienciesWithAI, makeDeficiencyNotice, makeMotionToCompel (issue #274)
// Discovery → Deficiencies: their response to each of our requests, rated complete / incomplete / evasive /
// objections only / no response. The app reads the wording; the AI can suggest a rating (in the shared subagent pool);
// the user decides. The deficient ones become a meet-and-confer letter and a motion to compel, with each request and
// response quoted word for word as an exhibit.

window.deficiencyAIState = window.deficiencyAIState || { running: false, done: 0, total: 0 };

/** Asks the AI to rate each of their responses that the user hasn't rated yet; the ratings wait as suggestions */
window.reviewDeficienciesWithAI = async function reviewDeficienciesWithAI({ keys = null, outside = false, onProgress } = {}) {
  const rows = Deficiencies.rows(caseData).filter(r => !r.decided && (r.response || r.status === "none") && (!keys || keys.includes(r.key)));
  const state = deficiencyAIState;
  Object.assign(state, { running: true, done: 0, total: rows.length });
  let suggested = 0, failed = 0;
  const schema = {
    type: "json_schema",
    json_schema: {
      name: "deficiency_rating", strict: true,
      schema: {
        type: "object", additionalProperties: false, required: ["status", "reason"],
        properties: {
          status: { type: "string", enum: Object.keys(Deficiencies.STATUSES) },
          reason: { type: "string", description: "One or two sentences on what is missing or evasive, or why it is complete." }
        }
      }
    }
  };
  await Promise.all(rows.map(row => agentPool.run(async job => {
    try {
      if (job.stopped()) return;
      const kind = Deficiencies.kindName(row.kind);
      const reply = await streamFetchJSON({
        model: MODEL_NAME, temperature: 0, response_format: schema,
        messages: [
          { role: "system", content: "You review discovery responses for deficiencies, as a careful litigator would before a meet-and-confer. " +
            "Rate the response to the request: complete (it fully answers or produces, or admits/denies plainly); incomplete (it answers only part, " +
            "or promises to supplement later); evasive (it dodges the substance, answers a different question, points elsewhere instead of answering, " +
            "or for a request for admission claims lack of knowledge without saying a reasonable inquiry was made); objection (only objections, no answer); " +
            "none (no response at all). Boilerplate objections followed by an answer are not deficient by themselves unless the answer is incomplete or evasive. " +
            "Judge only from the request and response text given. Reply in JSON." },
          { role: "user", content: `${kind} ${row.number}:\n${row.text}\n\nTheir response:\n${row.response || "(none served)"}` }
        ]
      }, `Rating their response to ${row.label}`, { signal: job.signal });
      if (job.stopped()) return;
      if (reply && Deficiencies.STATUSES[reply.status] && Deficiencies.suggest(caseData, row.key, reply)) suggested++;
    } catch { failed++; } finally {
      state.done++;
      if (onProgress) onProgress(state);
      if (typeof renderDeficiencies === "function") renderDeficiencies();
    }
  }, { label: `Deficiency · ${row.label}`, group: "deficiencies", outside })));
  state.running = false;
  saveCaseState();
  if (typeof renderDeficiencies === "function") renderDeficiencies();
  return { rated: rows.length, suggested, failed };
};

window.renderDeficiencies = function renderDeficiencies() {
  const wrap = document.querySelector(".deficiencies");
  if (!wrap) return;
  const rows = Deficiencies.rows(caseData);
  const lateByKey = new Map(Deficiencies.late(caseData, { law: defLaw() }).map(r => [r.key, r.late]));
  const opts = (sel) => `<option value="">Not rated</option>${Object.entries(Deficiencies.STATUSES).map(([v, l]) => `<option value="${v}"${v === sel ? " selected" : ""}>${esc(l)}</option>`).join("")}`;
  const bad = rows.filter(r => Deficiencies.DEFICIENT.has(r.status)).length;
  const st = deficiencyAIState;
  const sigs = TheirSignatures.review(caseData, { law: defLaw() });
  const sigOpen = sigs.filter(r => r.flags.length && !r.resolved).length;
  const canLetter = bad || sigOpen || lateByKey.size;
  wrap.innerHTML = `
    <p class="def-intro">Their response to each of your requests. The rating starts from the response's wording; change it, or ask the AI to suggest one. Deficient ones go into the letter and the motion to compel.</p>
    <div class="def-actions">
      <button type="button" class="btn" data-act="ai"${st.running || !rows.length ? " disabled" : ""}>${st.running ? `Rating… ${st.done} of ${st.total}` : "Suggest ratings with AI"}</button>
      <button type="button" class="btn" data-act="letter"${canLetter ? "" : " disabled"}>Draft letter</button>
      <button type="button" class="btn btn-primary" data-act="motion"${bad ? "" : " disabled"}>Draft motion to compel</button>
      <span class="def-count">${bad} deficient of ${rows.length}</span>
    </div>
    ${rows.length ? `<ul class="def-list">${rows.map(r => `
      <li class="def-row def-${esc(r.status || "unrated")}" data-key="${esc(r.key)}">
        <div class="def-head"><strong>${esc(r.label)}</strong>
          <select data-status aria-label="Rating for ${esc(r.label)}">${opts(r.status)}</select>
          ${r.decided ? "" : r.status ? `<span class="def-auto" title="${esc(r.auto.reason)}">from the wording</span>` : ""}
        </div>
        <div class="def-text">${esc(r.text)}</div>
        <div class="def-response"><span>Their response:</span> ${r.response ? esc(r.response) : "<em>None served.</em>"}</div>
        ${r.response ? `<div class="def-served-row"><label class="def-served">Their response was served <input type="date" class="field-input" data-responded value="${esc(r.respondedOn)}" aria-label="Date their response to ${esc(r.label)} was served"></label>${r.due ? `<span class="def-due">due ${esc(DiscoveryResponse.formatDate(r.due))}${r.extended ? " (extended)" : ""}</span>` : ""}</div>` : ""}
        ${lateByKey.has(r.key) ? `<div class="def-late" role="note"><strong>Late:</strong> ${esc(lateByKey.get(r.key).text)} <span class="def-sig-rule">${esc(lateByKey.get(r.key).rule)}</span> <span class="def-late-hint">Check whether they had an extension you agreed to; the court can excuse lateness for good cause.</span></div>` : ""}
        ${r.auto.reason && !r.decided ? `<div class="def-why">${esc(r.auto.reason)}</div>` : ""}
        ${r.suggestion ? `<div class="def-suggest"><span>AI suggests <strong>${esc(Deficiencies.STATUSES[r.suggestion.status])}</strong>: ${esc(r.suggestion.reason)}</span>
          <button type="button" class="btn btn-small btn-primary" data-act="accept">Accept</button><button type="button" class="btn btn-small" data-act="dismiss">Dismiss</button></div>` : ""}
        <input class="field-input def-note" data-note value="${esc(r.note)}" placeholder="What's missing (goes in the letter)" aria-label="Note for ${esc(r.label)}">
      </li>`).join("")}</ul>` : `<p class="def-empty">None of your requests are in the case yet. Add the interrogatories, requests for production and requests for admission you served.</p>`}
    <h3 class="def-sig-title">Signatures, oath and service</h3>
    ${sigs.length ? `<p class="def-intro">Their responses to your requests, read for a signature, a verification under oath (for interrogatory answers) and a dated certificate of service. Missing ones go into the letter.</p>
    <ul class="def-sig-list">${sigs.map(r => `
      <li class="def-sig ${r.flags.length && !r.resolved ? "is-missing" : "is-ok"}" data-sig="${esc(r.key)}">
        <div class="def-head"><strong>${esc(r.label)}</strong>
          ${r.flags.length ? `<button type="button" class="btn btn-small" data-act="sig-${r.resolved ? "reopen" : "resolve"}">${r.resolved ? "Put back in the letter" : "They fixed it"}</button>` : `<span class="def-sig-ok">Signed, ${r.interrogatories ? "verified, " : ""}with a dated certificate</span>`}
        </div>
        ${r.flags.length ? `<ul class="def-sig-flags">${r.flags.map(f => `<li>${esc(f.text)}${f.rule ? ` <span class="def-sig-rule">${esc(f.rule)}</span>` : ""}</li>`).join("")}</ul>` : ""}
      </li>`).join("")}</ul>` : `<p class="def-empty">No responses from them to your requests are in the case yet. Add the response documents they served under Discovery documents.</p>`}`;
};

window.openDeficiencies = async function openDeficiencies() {
  const wrap = document.createElement("div");
  wrap.className = "deficiencies";
  wrap.addEventListener("change", ev => {
    const li = ev.target.closest(".def-row");
    if (!li) return;
    const key = li.dataset.key;
    if (ev.target.matches("[data-responded]")) {
      Deficiencies.setRespondedOn(caseData, key, ev.target.value);
      saveCaseState();
      renderDeficiencies();
      return;
    }
    if (ev.target.matches("[data-status]") || ev.target.matches("[data-note]")) {
      const status = li.querySelector("[data-status]").value;
      const note = li.querySelector("[data-note]").value;
      if (ev.target.matches("[data-note]") && !status) return; // a note needs a rating to hang on
      Deficiencies.set(caseData, key, { status, note });
      saveCaseState();
      renderDeficiencies();
    }
  });
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button[data-act]");
    if (!b) return;
    const li = b.closest(".def-row");
    if (b.dataset.act === "accept") { Deficiencies.accept(caseData, li.dataset.key); saveCaseState(); renderDeficiencies(); }
    if (b.dataset.act === "dismiss") { Deficiencies.dismiss(caseData, li.dataset.key); saveCaseState(); renderDeficiencies(); }
    if (b.dataset.act === "ai") {
      const out = await reviewDeficienciesWithAI();
      notify(out.rated ? `The AI suggested ratings for ${out.suggested} of ${out.rated} responses${out.failed ? ` (${out.failed} failed)` : ""}. Accept or dismiss each one.` : "Every response is already rated.", out.failed ? "error" : "success");
    }
    if (b.dataset.act === "sig-resolve" || b.dataset.act === "sig-reopen") {
      TheirSignatures.setResolved(caseData, b.closest("[data-sig]").dataset.sig, b.dataset.act === "sig-resolve");
      saveCaseState(); renderDeficiencies();
    }
    if (b.dataset.act === "letter") makeDeficiencyNotice();
    if (b.dataset.act === "motion") makeMotionToCompel();
  });
  const done = openDialog({ title: "Discovery deficiencies", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderDeficiencies(); // once the dialog is in the page, so later redraws find it too
  await done;
  saveCaseState();
};

window.defLaw = function defLaw() { const j = getDocumentContext().jurisdiction; return (j && j.id) || "US"; };
const defGroup = rows => ["interrogatories", "documentRequests", "admissions"].map(kind => ({ kind, rows: rows.filter(r => r.kind === kind) })).filter(g => g.rows.length);
const defLabels = rows => rows.map(r => r.label).join(", ");

/** The meet-and-confer letter: each deficient request, their response and what's wrong. Logged in Correspondence. */
window.makeDeficiencyNotice = function makeDeficiencyNotice() {
  const rows = Deficiencies.deficient(caseData);
  const sigs = TheirSignatures.problems(caseData, { law: defLaw() });
  const late = Deficiencies.late(caseData, { law: defLaw() });
  if (!rows.length && !sigs.length && !late.length) { notify("No responses are rated deficient, none were served late, and none are missing a signature, oath or certificate of service.", "info"); return 0; }
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const rules = Deficiencies.ruleFor(ctx.jurisdiction && ctx.jurisdiction.id);
  const caseNo = caseData.caseInfo?.caseNumber ? `, Civil Action No. ${caseData.caseInfo.caseNumber}` : "";
  const today = DiscoveryResponse.formatDate(DiscoveryResponse.todayIso());
  const html = `<div data-template="discovery-deficiency-letter" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">
    <p>${esc(today)}</p>
    <p>Counsel for ${esc(ctx.opposingRole || "the opposing party")}</p>
    <p><strong>Re: ${esc(ctx.plaintiff || "Plaintiff")} v. ${esc(ctx.defendant || "Defendant")}${esc(caseNo)}: deficient discovery responses</strong></p>
    <p>Dear Counsel:</p>
    <p>I write in a good-faith effort to resolve the following deficiencies in your client's discovery responses without involving the court.${rules.evasive ? ` Under ${esc(rules.evasive)}, an evasive or incomplete answer is treated as a failure to answer.` : ""}</p>
    ${defGroup(rows).map(g => `<p><strong><u>${esc(Deficiencies.kindName(g.kind))}s</u></strong></p>${g.rows.map(r => `
      <p><strong>${esc(Deficiencies.kindName(r.kind))} No. ${r.number}:</strong> ${esc(r.text)}</p>
      <p style="margin-left: 24pt;"><em>Response:</em> ${r.response ? esc(r.response) : "None served."}</p>
      <p style="margin-left: 24pt;">${esc(Deficiencies.problemText(r))} Please serve a complete response${r.status === "objection" ? ", or state with specificity the grounds for each objection and whether anything is being withheld on its basis" : ""}.</p>`).join("")}`).join("")}
    ${defLateHtml(late)}
    ${TheirSignatures.letterHtml(sigs)}
    <p>Please serve complete responses within ten days of this letter, or let me know when you are available to confer about them. If we cannot resolve them, we intend to file a motion to compel${rules.compel ? ` under ${esc(rules.compel)}` : ""} and to ask for the expenses of bringing it.</p>
    <p>Sincerely,</p>
    ${chrome.signatureBlock(ctx)}
  </div>`;
  createDraft("discovery-deficiency-letter", "Discovery Deficiency Letter", html);
  Correspondence.add(caseData, {
    date: DiscoveryResponse.todayIso(), type: "sent", method: "Letter", with: "Opposing counsel",
    topic: "Deficient discovery responses", summary: [rows.length ? `Asked for complete responses to ${defLabels(rows)} within ten days.` : "", sigs.length ? `Asked for signed${sigs.some(r => r.flags.some(f => f.code === "oath")) ? ", verified" : ""} responses with a dated certificate of service (${sigs.map(r => r.label).join(", ")}).` : ""].filter(Boolean).join(" "),
    requests: rows.map(r => r.key)
  });
  saveCaseState();
  notify(`Drafted the deficiency letter for ${rows.length + sigs.length + late.length} problem${rows.length + sigs.length + late.length === 1 ? "" : "s"} and logged it in Correspondence and conferences.`, "success");
  return rows.length + sigs.length + late.length;
};

/** The motion to compel: argument by request, the conference history, and Exhibit A quoting each request and response */
window.makeMotionToCompel = function makeMotionToCompel() {
  const rows = Deficiencies.deficient(caseData);
  if (!rows.length) { notify("No responses are rated deficient.", "info"); return 0; }
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const rules = Deficiencies.ruleFor(ctx.jurisdiction && ctx.jurisdiction.id);
  const title = "MOTION TO COMPEL DISCOVERY RESPONSES";
  const conf = Correspondence.conferenceStatements(caseData, rows.map(r => r.key), conferenceVoice(ctx));
  const movant = ctx.activeRole || "Movant";
  const other = ctx.opposingRole || "the opposing party";
  let n = 0;
  const para = text => `<p style="text-indent: 36pt; margin: 10pt 0;"><strong>${++n}.</strong> ${text}</p>`;
  const html = `<div data-template="motion-to-compel" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    <p style="text-indent: 36pt;">COMES NOW ${chrome.appearance(ctx)} and moves the Court${rules.compel ? ` under ${esc(rules.compel)}` : ""} for an order compelling ${esc(other)} to serve complete responses to the discovery requests listed below, showing as follows:</p>
    ${para(`${esc(movant)} served the discovery requests listed in Exhibit A on ${esc(other)}. Each request and ${esc(other)}'s response, quoted word for word, is set out in Exhibit A.`)}
    ${para(`The following responses are deficient${rules.evasive ? `. Under ${esc(rules.evasive)}, an evasive or incomplete disclosure, answer or response is treated as a failure to disclose, answer or respond` : ""}:`)}
    <ul style="line-height: 1.5;">${rows.map(r => `<li style="margin-bottom: 6pt;"><strong>${esc(Deficiencies.kindName(r.kind))} No. ${r.number}.</strong> ${esc(Deficiencies.problemText(r))}</li>`).join("")}</ul>
    ${(late => late.length ? para(`${esc(other)} served some responses after they were due: ${late.map(r => `${esc(Deficiencies.kindName(r.kind))} No. ${r.number} (served ${esc(DiscoveryResponse.formatDate(r.late.respondedOn))}, due ${esc(DiscoveryResponse.formatDate(r.late.due))})`).join("; ")}. ${[...new Set(late.map(r => r.late.rule).filter(Boolean))].map(rule => `See ${esc(rule)}.`).join(" ")} ${late.some(r => r.kind === "admissions") ? `The requests for admission answered late stand admitted unless the Court permits withdrawal. ` : ""}${late.some(r => r.kind !== "admissions" && r.late.objections) ? `${esc(movant)} asks the Court to hold that the objections in the untimely responses were waived.` : ""}`) : "")(Deficiencies.late(caseData, { law: defLaw() }))}
    ${para(conf.length
      ? `Before filing this motion, ${esc(movant)} conferred or attempted to confer in good faith with ${esc(other)}${rules.conference ? `, as ${esc(rules.conference)} requires` : ""}: ${conf.map(c => esc(c.sentence)).join(" ")} The parties were unable to resolve these deficiencies.`
      : `[Describe the good-faith conference with opposing counsel before filing${rules.conference ? `, as ${esc(rules.conference)} requires` : ""}. No letters or conferences about these requests are logged in Correspondence and conferences yet.]`)}
    ${para(`${esc(movant)} asks the Court to order ${esc(other)} to serve complete responses, without objection where objections were not stated with specificity, within fourteen days, and to award ${esc(movant)} the reasonable expenses of bringing this motion.`)}
    <p style="text-indent: 36pt;">WHEREFORE, ${esc(movant)} respectfully requests that the Court grant this motion.</p>
    ${chrome.signatureBlock(ctx)}
    ${chrome.certificateOfService(ctx, title)}
    <div style="page-break-before: always; line-height: 1.5;">
      <p style="text-align: center; font-weight: bold;">EXHIBIT A</p>
      <p style="text-align: center;">Requests and responses at issue</p>
      ${rows.map(r => `<p><strong>${esc(Deficiencies.kindName(r.kind))} No. ${r.number}:</strong> ${esc(r.text)}</p>
        <p style="margin-left: 24pt;"><strong>Response:</strong> ${r.response ? esc(r.response) : "No response served."}</p>`).join("")}
    </div>
  </div>`;
  createDraft("motion-to-compel", "Motion to Compel Discovery Responses", html);
  notify(`Drafted the motion to compel for ${rows.length} response${rows.length === 1 ? "" : "s"}${conf.length ? "" : ". Log your conference in Correspondence and conferences, then draft it again"}.`, conf.length ? "success" : "info");
  return rows.length;
};

/** The letter's paragraph on responses served late (#645) */
window.defLateHtml = function defLateHtml(late) {
  if (!late || !late.length) return "";
  const rules = [...new Map(late.filter(r => r.late.rule).map(r => [r.late.rule, r.late.ruleText])).entries()];
  return `<p><strong><u>Responses served after they were due</u></strong></p>
    <p>${late.map(r => `${esc(Deficiencies.kindName(r.kind))} No. ${r.number}: served ${esc(DiscoveryResponse.formatDate(r.late.respondedOn))}, due ${esc(DiscoveryResponse.formatDate(r.late.due))}.`).join(" ")}</p>
    ${rules.map(([rule, text]) => `<p style="margin-left: 24pt;">${esc(rule)}: ${esc(text)}</p>`).join("")}
    <p>Unless you contend that I agreed to extend these deadlines, ${late.some(r => r.kind === "admissions") ? "I will treat the late-answered requests for admission as admitted, and " : ""}I will treat the objections in the late responses as waived. Please let me know if you see it differently.</p>`;
};
