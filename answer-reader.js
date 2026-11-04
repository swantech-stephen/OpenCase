// "Read the answer": gets the text of the other side's answer, asks the AI how it responds to the timeline
// items and counts, and shows the proposed changes for review before anything is written to the case.
// The mapping and merge logic is in answer-ingest.js; this file is the browser side (AI calls, dialog).
// Loaded after app.js, which owns caseData and the AI helpers used here.

let answerReadRunning = false;

/** Runs after files are added to the answer drop zone. Quiet when there is nothing to do or no AI. */
async function autoReadAnswer() {
  if (!caseData.answer?.pages?.length) return;
  if (!aiAvailable) {
    notify("Answer added. Connect an AI model in AI settings, then choose Read the answer to update the timeline and counts.", "info");
    return;
  }
  await readTheAnswer({ auto: true });
}

/**
 * Reads the answer and opens the review. `auto` is true when it starts from an upload, where a case with
 * nothing to match the answer against is skipped without an error.
 */
async function readTheAnswer({ auto = false } = {}) {
  if (answerReadRunning) return;
  const answer = caseData.answer;
  if (!answer?.pages?.length) {
    notify("Upload the answer first.", "error");
    return;
  }
  if (!aiAvailable) {
    notify("No AI model is connected. Choose a provider in AI settings first.", "error");
    return;
  }

  const isDefense = caseData.partyRole === "DEFENDANT";
  const tRefs = AnswerIngest.timelineRefs(caseData.timeline);
  const cRefs = isDefense ? [] : AnswerIngest.countRefs(caseData.counts);
  if (tRefs.length === 0 && cRefs.length === 0) {
    if (!auto) notify("Add timeline events or counts first, so there is something to match the answer to.", "error");
    return;
  }

  answerReadRunning = true;
  try {
    logAI("Reading the Answer", `${answer.pages.length} page${answer.pages.length === 1 ? "" : "s"}…`);
    const unreadable = await fillMissingAnswerText(answer);
    const pages = AnswerIngest.answerPages(answer);
    if (!pages.some(p => p.text)) {
      throw new Error(unreadable.reason
        ? `The answer has no readable text. ${unreadable.reason}`
        : "The answer has no readable text.");
    }

    const result = await AnswerIngest.readAnswer({
      pages,
      timeline: caseData.timeline,
      counts: caseData.counts,
      includeCounts: !isDefense,
      ask: (messages, responseFormat) => streamFetchJSON({
        model: MODEL_NAME,
        messages,
        temperature: 0.1,
        response_format: responseFormat
      }, "Reading the answer"),
      onProgress: (done, total) => {
        if (total > 1) logAI("Reading the Answer", `Part ${done} of ${total} done.`);
      }
    });

    if (result.chunks.length > 0 && result.failures.length === result.chunks.length) {
      throw result.failures[0].error;
    }

    const changes = AnswerIngest.proposeChanges(caseData, result.merged, { tRefs: result.tRefs, cRefs: result.cRefs, includeCounts: !isDefense });
    const warnings = answerReadWarnings(result, unreadable, isDefense);

    if (changes.length === 0) {
      answer.readAt = new Date().toISOString();
      renderAll();
      logAI("Reading the Answer", "Nothing in the timeline or counts needs to change.");
      notify(warnings.length
        ? `Nothing to update from the answer. ${warnings[0]}`
        : "The answer doesn't change anything in the timeline or counts.", warnings.length ? "error" : "info");
      return;
    }

    logAI("Reading the Answer", `${changes.length} change${changes.length === 1 ? "" : "s"} to review.`);
    const applied = await reviewAnswerChanges(changes, warnings, pages.length);
    if (applied === null) {
      logAI("Reading the Answer", "Review closed. Nothing was changed.");
      return;
    }
    answer.readAt = new Date().toISOString();
    renderAll();
    logAI("Reading the Answer", `Applied ${applied} of ${changes.length} proposed change${changes.length === 1 ? "" : "s"}.`);
    notify(applied ? `Updated ${applied} ${applied === 1 ? "item" : "items"} from the answer.` : "No changes were applied.", applied ? "success" : "info");
  } catch (err) {
    logAI("Error", `Couldn't read the answer: ${err.message}`);
    notify(`Couldn't read the answer: ${err.message}`, "error");
  } finally {
    answerReadRunning = false;
  }
}

/**
 * Scanned pages have no text layer, so a model that can read images transcribes them, once; the text is kept on
 * the page. If the first attempt fails the model likely can't read images, so the rest are skipped.
 * Returns { pages: [page numbers left without text], reason }.
 */
async function fillMissingAnswerText(answer) {
  const left = { pages: [], reason: "" };
  let visionFailed = false;

  for (let i = 0; i < answer.pages.length; i++) {
    const page = answer.pages[i];
    if (AnswerIngest.pageText(page)) continue;
    if (!AnswerIngest.needsVision(page) || visionFailed) {
      left.pages.push(i + 1);
      continue;
    }
    try {
      logAI("Reading a Scanned Page", `Answer, Pg ${i + 1}: no text layer, reading the image…`);
      const reply = await streamFetchJSON({
        model: MODEL_NAME,
        messages: [{
          role: "user",
          content: [
            { type: "text", text: "Copy all of the text on this page exactly as written, in reading order. Do not summarize or add anything." },
            { type: "image_url", image_url: { url: page.imageBase64 } }
          ]
        }],
        temperature: 0,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "page_text",
            strict: true,
            schema: { type: "object", properties: { text: { type: "string", description: "The text on the page." } }, required: ["text"] }
          }
        }
      }, `Reading Answer, Pg ${i + 1}`);
      const text = String(reply?.text ?? "").trim();
      if (text) {
        page.rawText = text;
        page.textSource = "image";
      } else {
        left.pages.push(i + 1);
      }
    } catch (err) {
      visionFailed = true;
      left.pages.push(i + 1);
      left.reason = `Scanned pages need an AI model that can read images (${err.message})`;
    }
  }
  if (answer.pages.some(p => p.textSource === "image")) saveCaseState();
  return left;
}

function answerReadWarnings(result, unreadable, isDefense) {
  const warnings = [];
  if (unreadable.pages.length) {
    const list = unreadable.pages.map(n => `Pg ${n}`).join(", ");
    warnings.push(`No text could be read from ${list}.${unreadable.reason ? ` ${unreadable.reason}` : ""}`);
  }
  if (result.failures.length) {
    const spans = result.failures.map(f => (f.chunk.pageFrom === f.chunk.pageTo ? `Pg ${f.chunk.pageFrom}` : `Pg ${f.chunk.pageFrom}–${f.chunk.pageTo}`)).join(", ");
    warnings.push(`Part of the answer (${spans}) couldn't be read: ${result.failures[0].error.message}`);
  }
  if (isDefense) warnings.push("Counts were left alone: as the defendant, the counts are the plaintiff's claims and the answer field holds your own answer.");
  return warnings;
}

// --- Review dialog -----------------------------------------------------------------------------

function statusBadge(status) {
  return `<span class="badge ${TIMELINE_STATUS_BADGES[status] || ""}">${esc(TIMELINE_STATUS_LABELS[status] || status)}</span>`;
}

function valueWas(text) {
  return text ? `<span class="ingest-was">${esc(text)}</span>` : `<span class="ingest-empty">Empty</span>`;
}

function changeCardHtml(change, idx) {
  const flags = [];
  if (change.overwrites) flags.push(`Replaces a value you already have`);
  if (!change.quoteFound && change.quote) flags.push(`This quote wasn't found in the answer's text. Check it before accepting.`);
  if (change.alternatives.length) {
    flags.push(`Another part of the answer says ${change.alternatives.map(a => `${TIMELINE_STATUS_LABELS[a.status] || a.status}${a.page ? ` (Pg ${a.page})` : ""}`).join(", ")}.`);
  }

  let rows;
  if (change.kind === "timeline") {
    const statusChanged = change.fromStatus !== change.toStatus;
    rows = `
      <div class="ingest-row"><span class="ingest-field">Position</span>
        ${statusChanged ? `${statusBadge(change.fromStatus)} <span aria-label="changes to">→</span> ${statusBadge(change.toStatus)}` : `${statusBadge(change.toStatus)} <span class="muted">no change</span>`}
      </div>
      <div class="ingest-row"><span class="ingest-field">Note</span>
        <span class="ingest-values">
          ${valueWas(change.fromResponse)}
          <span aria-label="changes to">→</span>
          <span class="ingest-now">${esc(change.toResponse)}</span>
        </span>
      </div>`;
  } else {
    rows = `
      <div class="ingest-row"><span class="ingest-field">Answer</span>
        <span class="ingest-values">
          ${valueWas(change.fromAnswer)}
          <span aria-label="changes to">→</span>
          <span class="ingest-now">${esc(change.toAnswer)}</span>
        </span>
      </div>`;
  }

  const checked = !change.overwrites && (change.quoteFound || !change.quote);
  return `
    <label class="ingest-change">
      <input type="checkbox" data-change="${idx}" ${checked ? "checked" : ""}>
      <span class="ingest-body">
        <span class="ingest-title"><strong>${esc(change.label)}</strong> ${esc(change.subject)}</span>
        ${rows}
        ${change.kind === "count" && change.quote ? `<blockquote class="ingest-quote">“${esc(change.quote)}”${change.page ? ` <cite>Answer, Pg ${change.page}</cite>` : ""}</blockquote>` : ""}
        ${flags.map(flag => `<span class="ingest-flag">${esc(flag)}</span>`).join("")}
      </span>
    </label>`;
}

/**
 * Lists every proposed change with a checkbox. Resolves with the number written after "Apply selected changes",
 * or null if the review was closed without applying.
 */
async function reviewAnswerChanges(changes, warnings, pageCount) {
  const wrap = document.createElement("div");
  wrap.className = "ingest-review";

  const groups = [
    ["Timeline", changes.map((c, i) => [c, i]).filter(([c]) => c.kind === "timeline")],
    ["Counts", changes.map((c, i) => [c, i]).filter(([c]) => c.kind === "count")]
  ].filter(([, list]) => list.length);

  wrap.innerHTML = `
    <p class="muted">Read ${pageCount} page${pageCount === 1 ? "" : "s"}. Nothing is changed until you apply. Items that replace something you already entered start unchecked.</p>
    ${warnings.map(w => `<p class="ingest-warning" role="alert">${esc(w)}</p>`).join("")}
    <div class="ingest-toolbar">
      <button type="button" class="btn-action" data-ingest="all">Accept all</button>
      <button type="button" class="btn-action" data-ingest="none">Reject all</button>
      <span class="muted ingest-count" aria-live="polite"></span>
    </div>
    <div class="ingest-list">
      ${groups.map(([name, list]) => `
        <h3 class="ingest-group">${name}</h3>
        ${list.map(([change, idx]) => changeCardHtml(change, idx)).join("")}
      `).join("")}
    </div>
  `;

  const boxes = [...wrap.querySelectorAll("input[data-change]")];
  const counter = wrap.querySelector(".ingest-count");
  const updateCount = () => {
    const n = boxes.filter(b => b.checked).length;
    counter.textContent = `${n} of ${boxes.length} selected`;
  };
  boxes.forEach(box => box.addEventListener("change", updateCount));
  wrap.querySelector('[data-ingest="all"]').addEventListener("click", () => { boxes.forEach(b => { b.checked = true; }); updateCount(); });
  wrap.querySelector('[data-ingest="none"]').addEventListener("click", () => { boxes.forEach(b => { b.checked = false; }); updateCount(); });
  updateCount();

  const choice = await openDialog({
    title: "Update from the answer",
    content: wrap,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: "Apply selected changes", value: "apply", variant: "primary" }
    ]
  });
  if (choice !== "apply") return null;

  const acceptedIds = boxes.filter(b => b.checked).map(b => changes[Number(b.dataset.change)].id);
  return AnswerIngest.applyChanges(caseData, changes, acceptedIds);
}
