// Function Module: runFilingCheck, openFilingCheck, acceptFilingFinding
// Discovery → Check against filings, and the agent's check_filings tool. Every request, response and complaint
// fact that came from a filing is checked against the filed documents (filing-check.js): first the checks that
// need no AI, then one AI read per item, run through the shared subagent pool so several go at once. The
// findings wait in a review list; a fix is only written when accepted.

window.filingCheckFindings = [];   // the last run's findings, still to review
window.filingCheckState = null;    // { total, done, running, stopped } while a run is going

const fcListeners = new Set();
const fcNotify = () => fcListeners.forEach(fn => { try { fn(); } catch { /* a closed dialog */ } });

const fcTextOf = (kind, item) => { try { return item ? String(ResponseFinder.kindInfo(kind).textOf(item) || "") : ""; } catch { return ""; } };

/**
 * Keeps the findings still to review on the case (caseData.filingCheckPending), so they are there after the page
 * reloads (a night shift's results, say). Each remembers its item's wording to find it again.
 */
window.saveFilingCheckFindings = function saveFilingCheckFindings() {
  const kept = filingCheckFindings.map(({ item, ...f }) => ({ ...f, text: fcTextOf(f.kind, item) }));
  if (kept.length) caseData.filingCheckPending = kept;
  else delete caseData.filingCheckPending;
  saveCaseState();
};

/** Brings back the findings kept on the case, each tied to its item again (ones whose item is gone are dropped) */
window.restoreFilingCheckFindings = function restoreFilingCheckFindings() {
  if (filingCheckFindings.length || (filingCheckState && filingCheckState.running)) return filingCheckFindings;
  const kept = Array.isArray(caseData.filingCheckPending) ? caseData.filingCheckPending : [];
  window.filingCheckFindings = kept.map(f => {
    const info = DiscoveryResponse.KINDS[f.kind];
    if (!info) return null;
    const list = caseData[info.listKey] || [];
    let item = list[f.index];
    if (!item || (f.text && fcTextOf(f.kind, item) !== f.text)) item = list.find(x => fcTextOf(f.kind, x) === f.text);
    if (!item) return null;
    const { text, ...rest } = f;
    return { ...rest, item, index: list.indexOf(item) };
  }).filter(Boolean);
  return filingCheckFindings;
};

/** The second reading's result on a fix */
function fcCheckHtml(f) {
  const c = f && f.check;
  if (!c) return "";
  if (c.failed) return `<div class="ingest-check is-failed">${esc(c.why)}</div>`;
  if (c.agreed) return `<div class="ingest-check is-agreed" title="${esc(c.model ? `Checked by ${c.model}` : "")}">✓ Confirmed by 2 models</div>`;
  const o = c.other || {};
  return `<div class="ingest-check is-disagreed"><strong>${c.picked ? "You picked the second reading. The first said:" : `The second reading disagrees. ${esc(c.why)}`}</strong>
    ${o.found ? `<span class="ingest-other">“${esc(o.response)}”${o.status ? ` <em>(${esc(o.status)})</em>` : ""} <cite>${esc(o.page)}</cite></span>` : `<span class="muted">${esc(o.reason || "")}</span>`}
    <span class="muted">Check the page before you accept${c.model ? ` · checked by ${esc(c.model)}` : ""}.</span></div>`;
}

/** Adds the user's earlier accepted and dismissed findings as examples (feedback-memory.js) */
function fcLearn(kind, idx, messages) {
  if (typeof learnFromChoicesOn === "function" && !learnFromChoicesOn()) return messages;
  const item = (caseData[DiscoveryResponse.KINDS[kind].listKey] || [])[idx];
  return item ? FeedbackMemory.withExamples(caseData, "check-filings", fcTextOf(kind, item), messages) : messages;
}

/** Remembers the user's decision on an AI finding (the rule checks' findings aren't the model's) */
window.rememberFilingFinding = function rememberFilingFinding(f, verdict) {
  if (!f || !f.page || f.question) return;
  FeedbackMemory.record(caseData, "check-filings", { verdict, request: `${f.field}: ${fcTextOf(f.kind, f.item)}`.trim(), answer: `${f.current || ""} → ${f.proposed || ""}`, page: f.page, model: f.model || "" });
};

/** Where a finding's item is now (the list may have changed since), or -1. */
function fcIndexOf(f) {
  const list = caseData[DiscoveryResponse.KINDS[f.kind].listKey] || [];
  if (f.item && list[f.index] === f.item) return f.index;
  return f.item ? list.indexOf(f.item) : f.index;
}

/**
 * Runs the check. Resolves { findings, checked, unread, stopped, note }. `outside` runs the AI reads without
 * waiting for a pool slot (for a tool called from inside a subagent).
 */
window.runFilingCheck = async function runFilingCheck({ kinds = FilingCheck.KINDS, outside = false, skip = [] } = {}) {
  // One check at a time: a second one (another subagent, say) waits for the first, then checks its own lists
  while (window.filingCheckRun) await window.filingCheckRun.catch(() => {});
  const run = fcRun(kinds, outside, skip);
  window.filingCheckRun = run;
  try { return await run; } finally { if (window.filingCheckRun === run) window.filingCheckRun = null; }
};

/** An item's key in the run journal: its list and wording, so a resumed check finds it after the list changed */
const fcDoneKey = (kind, item) => `${kind}:${fcTextOf(kind, item).slice(0, 160)}`;

async function fcRun(kinds, outside, skip = []) {
  const listOf = kind => caseData[DiscoveryResponse.KINDS[kind].listKey];
  // Resuming a check a reload cut off: the items it finished keep their findings and aren't read again
  const skipped = new Set(skip);
  if (skipped.size) restoreFilingCheckFindings();
  const wasDone = f => f.item && skipped.has(fcDoneKey(f.kind, f.item));
  const items = FilingCheck.items(caseData, kinds).filter(({ kind, index }) => !skipped.has(fcDoneKey(kind, listOf(kind)[index])));
  const tag = f => ({ ...f, item: listOf(f.kind)[f.index], label: FilingCheck.itemLabel(caseData, f.kind, f.index) });
  const findings = FilingCheck.ruleChecks(caseData, kinds).map(tag);
  // Findings on lists this run doesn't check stay waiting for review, and so do those of items a resumed run skips
  const kept = filingCheckFindings.filter(f => !kinds.includes(f.kind) || (wasDone(f) && !findings.some(g => g.item === f.item && g.field === f.field && g.proposed === f.proposed)));
  findings.unshift(...kept);
  window.filingCheckFindings = findings;
  const state = window.filingCheckState = { total: items.length, done: 0, running: true, stopped: false, unread: 0 };
  fcNotify();

  await checkAiAvailability();
  let note = "";
  if (!aiAvailable) {
    note = "No AI model is connected, so only the checks that need no AI ran. Connect one in AI settings to compare every item with the filings.";
    state.done = state.total;
  } else if (!FilingCheck.filedPages(caseData).length) {
    note = "There are no filed documents with text to compare against. Upload the complaint, the answer and the discovery documents first.";
    state.done = state.total;
  } else {
    const jid = typeof journalBegin === "function" ? journalBegin("check-filings", { kinds }, "Check against filings") : null;
    if (jid) skipped.forEach(k => journalProgress(jid, k));
    await Promise.all(items.map(({ kind, index }) => {
      const item = listOf(kind)[index];
      const label = FilingCheck.itemLabel(caseData, kind, index);
      return agentPool.run(async job => {
        try {
          const idx = listOf(kind).indexOf(item);
          if (idx < 0 || job.stopped()) return;
          const likely = FilingCheck.pagesFor(caseData, kind, idx);
          // The subagent looks through the filings itself: lists them, skims the likely ones, reads what it picks
          const browsed = await fcBrowse(kind, idx, likely, job).catch(() => null);
          if (job.stopped()) return;
          let reply, pages;
          if (browsed) ({ reply, pages } = browsed);
          else {
            // The model couldn't browse: send it the likeliest pages instead
            if (!likely.length) { state.unread++; return; }
            pages = likely;
            reply = await streamFetchJSON({
              model: MODEL_NAME,
              messages: fcLearn(kind, idx, FilingCheck.buildMessages(caseData, kind, idx, pages)),
              temperature: 0,
              response_format: FilingCheck.buildSchema()
            }, `Checking ${label} against the filings`, { signal: job.signal });
            if (job.stopped()) return;
          }
          if (!pages.length) { state.unread++; return; }
          const read = FilingCheck.findingsFromReply(caseData, kind, idx, reply, pages);
          await fcSecondReading(kind, idx, label, read, pages, likely, job);
          if (job.stopped()) return;
          read
            // The rules already said it: don't say it twice
            .filter(f => !findings.some(g => g.item === item && g.field === f.field && g.proposed === f.proposed))
            .forEach(f => findings.push(tag(f)));
        } catch (err) {
          if (!job.stopped()) findings.push(tag({ kind, index: listOf(kind).indexOf(item), field: "check", question: true, reason: `Couldn't check it: ${err && err.message ? err.message : "AI error"}` }));
        } finally {
          state.done++;
          // Each finished item is kept, so a reload loses at most the ones being read
          if (jid && !job.stopped()) { journalProgress(jid, fcDoneKey(kind, item)); saveFilingCheckFindings(); }
          fcNotify();
        }
      }, { label: `Check · ${label}`, group: "filing-check", outside, onStop: () => { state.stopped = true; } });
    }));
    if (jid) journalEnd(jid);
  }
  state.running = false;
  state.note = note;
  // Order: by list, then by item, fixes before questions
  const order = k => FilingCheck.KINDS.indexOf(k);
  findings.sort((a, b) => order(a.kind) - order(b.kind) || fcIndexOf(a) - fcIndexOf(b) || (a.question ? 1 : 0) - (b.question ? 1 : 0));
  fcNotify();
  saveFilingCheckFindings();
  const own = findings.filter(f => kinds.includes(f.kind));
  return { findings: own, checked: items.length, unread: state.unread, stopped: state.stopped, note };
}

/**
 * One item checked by browsing (DocBrowser, browse-documents.js): the model lists the documents, skims and reads
 * the filings it picks, then reports. Resolves with { reply, pages } (pages: the filed pages it read, the only
 * ones its quotes are checked against), or null when it never reported.
 */
async function fcBrowse(kind, idx, likely, job) {
  const [system, user] = fcLearn(kind, idx, FilingCheck.buildMessages(caseData, kind, idx, []));
  const out = await browseDocuments({
    signal: job.signal,
    system: system.content.replace("From the pages below:", "Look through the filings for it. Only the complaint, the answer and the discovery documents are filings; exhibits are not. Then report:"),
    user: user.content.trim(),
    seed: likely.map(p => p.label),
    answer: { name: "report_check", description: "Reports what the filings say about this item.", schema: FilingCheck.buildSchema().json_schema.schema },
    stopped: () => job.stopped()
  });
  if (!out.answer) return null;
  const filed = new Set(FilingCheck.filedPages(caseData).map(p => p.label.toLowerCase()));
  return { reply: out.answer, pages: out.read.filter(p => filed.has(p.label.toLowerCase())) };
}

/**
 * A second reading (#453, AI settings → Second reading): the checking model reads the pages the fixes came from,
 * with a fresh request, and each fix says whether the two readings agree. Questions aren't checked.
 */
async function fcSecondReading(kind, idx, label, read, pages, likely, job) {
  const cfg = SecondCheck.settings(aiSettings);
  if (!cfg.on || !read.some(f => !f.question) || job.stopped()) return;
  const model = cfg.model || (typeof activeAiModel === "function" ? activeAiModel() : MODEL_NAME);
  const cited = new Set(read.map(f => f.page).filter(Boolean));
  const all = [...pages, ...likely];
  const checkPages = [...all.filter(p => cited.has(p.label)), ...all.filter(p => !cited.has(p.label))]
    .filter((p, i, a) => a.findIndex(q => q.label === p.label) === i).slice(0, 4);
  try {
    const reply = await streamFetchJSON({
      model,
      messages: FilingCheck.buildMessages(caseData, kind, idx, checkPages),
      temperature: 0,
      response_format: FilingCheck.buildSchema()
    }, `Second reading of ${label} (${model})`, { signal: job.signal, model: cfg.model });
    SecondCheck.checkFindings(read, FilingCheck.findingsFromReply(caseData, kind, idx, reply, checkPages), { model });
  } catch (err) {
    if (job.stopped()) return;
    read.filter(f => !f.question).forEach(f => { f.check = { failed: true, why: `The second reading failed: ${err && err.message ? err.message : "AI error"}`, model }; });
  }
}

window.stopFilingCheck = function stopFilingCheck() {
  if (filingCheckState) filingCheckState.stopped = true;
  agentPool.stopGroup("filing-check");
  fcNotify();
};

/** Writes one fix. Returns false, with a message, when it can't be. */
window.acceptFilingFinding = function acceptFilingFinding(f, { quiet = false } = {}) {
  const index = fcIndexOf(f);
  if (index < 0) { if (!quiet) notify("That item is no longer in the case.", "error"); return false; }
  const item = caseData[DiscoveryResponse.KINDS[f.kind].listKey][index];
  if (item && item.filed) { if (!quiet) notify("That item is marked as filed. Unlock it first to change it.", "error"); return false; }
  const ok = FilingCheck.apply(caseData, { ...f, index });
  if (ok) rememberFilingFinding(f, "accepted");
  if (ok) window.filingCheckFindings = filingCheckFindings.filter(g => g !== f && !(g.item === f.item && g.field === f.field));
  return ok;
};

/**
 * The review: live while a run goes, then each finding with Accept / Dismiss. `rerun: false` shows the last
 * findings; left out, it shows them when some still wait (from the agent, say) and runs a new check otherwise.
 */
window.openFilingCheck = async function openFilingCheck({ rerun, kinds } = {}) {
  restoreFilingCheckFindings();
  if (rerun === undefined) rerun = !filingCheckFindings.length && !(filingCheckState && filingCheckState.running);
  const box = document.createElement("div");
  box.className = "filing-check";
  const fieldName = { text: "Wording", response: "Response", status: "Status", duplicate: "Listed twice", check: "Check", };
  const render = () => {
    const s = filingCheckState;
    const fixes = filingCheckFindings.filter(f => !f.question);
    const progress = s && s.running
      ? `<div class="filing-check-progress" role="status">Checking ${s.done} of ${s.total} against the filings… <button type="button" class="btn btn-small" data-act="stop">Stop</button></div>`
      : `<div class="filing-check-progress" role="status">${s ? `Checked ${s.total} item${s.total === 1 ? "" : "s"}${s.stopped ? " (stopped)" : ""}. ` : ""}${filingCheckFindings.length ? `${fixes.length} fix${fixes.length === 1 ? "" : "es"} and ${filingCheckFindings.length - fixes.length} question${filingCheckFindings.length - fixes.length === 1 ? "" : "s"} to review.` : s && !s.running ? "Everything matches the filings." : ""}${s && s.unread ? ` ${s.unread} couldn't be found in any filing.` : ""}</div>${s && s.note ? `<p class="panel-hint">${esc(s.note)}</p>` : ""}`;
    box.innerHTML = `
      <p class="panel-hint">Each request, response and complaint fact is compared with the filed documents. A fix is only offered when the filing's exact words were found on the page named; nothing changes until you accept it.</p>
      ${progress}
      <ul class="filing-check-list">
        ${filingCheckFindings.map((f, i) => `<li class="filing-check-item${f.question ? " is-question" : ""}" data-i="${i}">
          <div class="filing-check-head"><strong>${esc(f.label || "")}</strong> <span class="filing-check-field">${esc(f.question ? "Question" : fieldName[f.field] || f.field)}</span></div>
          <div class="filing-check-why">${esc(f.reason || "")}</div>
          ${fcCheckHtml(f)}
          ${!f.question && f.current !== undefined ? `<div class="filing-check-diff"><div class="filing-check-old"><span>Now</span> ${esc(f.current || "(empty)")}</div><div class="filing-check-new"><span>Filed</span> ${esc(f.proposed)}${f.status && f.field === "response" ? ` <em>(${esc(f.status)})</em>` : ""}</div></div>` : ""}
          <div class="filing-check-actions">
            ${f.page ? `<button type="button" class="btn btn-small" data-act="page" title="Open the filed page">${esc(f.page)}</button>` : ""}
            ${f.question ? "" : `<button type="button" class="btn btn-small btn-primary" data-act="accept">Accept</button>`}
            ${SecondCheck.unsettled(f) && f.check.other && f.check.other.found ? `<button type="button" class="btn btn-small" data-act="other">Use the second reading</button>` : ""}
            <button type="button" class="btn btn-small" data-act="dismiss">Dismiss</button>
          </div>
        </li>`).join("")}
      </ul>`;
  };
  fcListeners.add(render);
  render();
  box.addEventListener("click", ev => {
    const b = ev.target.closest("[data-act]");
    if (!b) return;
    if (b.dataset.act === "stop") { stopFilingCheck(); return; }
    const f = filingCheckFindings[Number(b.closest("[data-i]").dataset.i)];
    if (!f) return;
    if (b.dataset.act === "page") { goToExhibitRef(f.page); return; }
    if (b.dataset.act === "other") {
      const i = filingCheckFindings.indexOf(f);
      filingCheckFindings[i] = SecondCheck.useOtherFinding(f);
    }
    if (b.dataset.act === "accept") {
      if (!acceptFilingFinding(f)) return;
      saveCaseState();
      renderAll();
    }
    if (b.dataset.act === "dismiss") { rememberFilingFinding(f, "rejected"); window.filingCheckFindings = filingCheckFindings.filter(g => g !== f); }
    saveFilingCheckFindings();
    render();
  });
  const run = rerun ? runFilingCheck(kinds ? { kinds } : {}) : null;
  const choice = await openDialog({
    title: "Check against filings",
    content: box,
    actions: [
      ...(rerun ? [] : [{ label: "Check again", value: "again" }]),
      { label: "Accept all fixes", value: "all" },
      { label: "Done", value: "done", variant: "primary" }
    ]
  });
  fcListeners.delete(render);
  if (choice === "again") return openFilingCheck({ rerun: true, kinds });
  if (choice === "all") {
    const fixes = filingCheckFindings.filter(f => !f.question && !SecondCheck.unsettled(f));
    const left = filingCheckFindings.filter(f => !f.question && SecondCheck.unsettled(f)).length;
    const n = fixes.filter(f => acceptFilingFinding(f, { quiet: true })).length;
    saveFilingCheckFindings();
    if (n) renderAll();
    notify(`${n ? `${n} fix${n === 1 ? "" : "es"} accepted.` : "No fixes to accept."}${left ? ` ${left} where the two readings disagree ${left === 1 ? "is" : "are"} left for you to pick.` : ""}`);
  }
  if (run && filingCheckState && filingCheckState.running) notify("The check keeps running; open Check against filings again to see what it finds.");
  return run;
};
