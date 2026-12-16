// Function Module: openHearingPrep, buildHearingCards, printHearingCards (issue #272)
// Motions & trial → Hearing prep: pick a hearing on the court calendar (and the motion it's about, from the drafts),
// and the AI builds three cards: a one-page argument, the judge's likely questions with prepared answers, and the
// exhibits to have open. Citations that point at nothing in the case are dropped (hearing-prep.js). The cards are
// saved with the case and print one per page.

const hearingDraftText = draft => (draft ? CaseSearch.htmlToText(draft.html || "") : "");

/** The draft a hearing is most likely about: the newest whose title shares the motion's kind */
window.hearingMotionDraft = function hearingMotionDraft(hearing) {
  const drafts = (caseData.drafts || []).filter(d => d && d.html);
  const kind = HearingPrep.motionKind(hearing.title);
  const match = drafts.filter(d => kind !== "any" && HearingPrep.motionKind(d.title) === kind);
  return (match.length ? match : drafts.filter(d => /motion|brief|response|opposition/i.test(d.title || ""))).slice(-1)[0] || null;
};

/** Builds and saves the cards for a hearing: { cards, hearing, motionTitle } */
window.buildHearingCards = async function buildHearingCards(hearing, { draftId = null, outside = false } = {}) {
  const draft = draftId != null ? (caseData.drafts || []).find(d => String(d.id) === String(draftId)) : hearingMotionDraft(hearing);
  const ctx = getDocumentContext();
  const messages = HearingPrep.buildMessages(caseData, hearing, {
    motion: hearingDraftText(draft), motionTitle: draft ? draft.title : "",
    role: ctx.activeRole.toLowerCase(), today: DiscoveryResponse.todayIso()
  });
  const run = () => streamFetchJSON({
    model: MODEL_NAME, temperature: 0.2, messages,
    response_format: { type: "json_schema", json_schema: { name: "hearing_cards", strict: true, schema: HearingPrep.SCHEMA } }
  }, `Preparing for ${hearing.title}`);
  const reply = window.agentPool ? await agentPool.run(() => run(), { label: `Hearing prep · ${hearing.title}`, group: "hearing-prep", outside }) : await run();
  if (!reply) throw new Error("No cards came back.");
  const cards = HearingPrep.normalize(reply, caseData);
  HearingPrep.save(caseData, hearing, cards, { motionTitle: draft ? draft.title : "" });
  saveCaseState();
  return { cards, hearing, motionTitle: draft ? draft.title : "" };
};

window.printHearingCards = function printHearingCards(hearing) {
  const entry = HearingPrep.saved(caseData, hearing);
  if (!entry) return;
  let host = document.getElementById("hearingPrint");
  if (!host) { host = document.createElement("div"); host.id = "hearingPrint"; document.body.appendChild(host); }
  host.innerHTML = HearingPrep.cardsHtml(entry.cards, hearing, { caseTitle: CalendarExport.caseTitle(caseData), motionTitle: entry.motionTitle });
  document.body.classList.add("printing-hearing-cards");
  const done = () => { document.body.classList.remove("printing-hearing-cards"); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  window.print();
  setTimeout(done, 1000);
};

window.openHearingPrep = async function openHearingPrep() {
  const content = document.createElement("div");
  content.className = "hearing-prep";
  const done = openDialog({ title: "Hearing prep", content, actions: [{ label: "Close", value: null }] });
  const today = DiscoveryResponse.todayIso();
  const list = HearingPrep.hearings(caseData, { today });
  let picked = list[0] || null;
  let busy = false, error = "";

  const render = () => {
    if (!list.length) {
      content.innerHTML = `<p>No hearings on the court calendar from today on. Add one in Court &amp; clerk → Court calendar (type Hearing), then come back.</p>`;
      return;
    }
    const entry = picked && HearingPrep.saved(caseData, picked);
    const suggested = picked && hearingMotionDraft(picked);
    const drafts = (caseData.drafts || []).filter(d => d && d.html);
    content.innerHTML = `
      <p class="hp-intro">Three cards for the podium: your argument on one page, the questions the judge is most likely to ask with answers, and the exhibits to have open. Built from the motion, the record and what you've saved about the judge.</p>
      <div class="hp-controls">
        <label>Hearing <select data-hp-hearing>${list.map((h, i) => `<option value="${i}"${h === picked ? " selected" : ""}>${esc(DiscoveryResponse.formatDate(h.date))}${h.time ? ` ${esc(h.time)}` : ""}: ${esc(h.title)}</option>`).join("")}</select></label>
        <label>Motion <select data-hp-draft><option value="">None</option>${drafts.map(d => `<option value="${esc(d.id)}"${suggested && d.id === suggested.id ? " selected" : ""}>${esc(d.title || "Untitled")}</option>`).join("")}</select></label>
        <button type="button" class="btn btn-primary" data-hp-build${busy ? " disabled" : ""}>${busy ? "Preparing…" : entry ? "Rebuild cards" : "Build cards"}</button>
        ${entry ? `<button type="button" class="btn" data-hp-print>Print cards</button>` : ""}
      </div>
      ${error ? `<p class="notice-error" role="alert">${esc(error)}</p>` : ""}
      ${picked && UnavailableDates.covering(caseData, picked.date) ? `<p class="notice-error hp-away" data-hp-away>You marked ${esc(UnavailableDates.rangeText(UnavailableDates.covering(caseData, picked.date)))} as a date you can't make. Ask the court early to reset this hearing: tell the other side, then file the court's request to reschedule.</p>` : ""}
      ${!aiAvailable && !entry ? `<p class="hp-note">Building the cards needs an AI model. Connect one in AI settings.</p>` : ""}
      ${entry ? `<p class="hp-note">Built ${esc(new Date(entry.at).toLocaleString(uiLocale()))}${entry.cards.dropped ? `; ${entry.cards.dropped} citation${entry.cards.dropped === 1 ? "" : "s"} that pointed at nothing in the case ${entry.cards.dropped === 1 ? "was" : "were"} left out` : ""}.</p>
        <div class="hp-cards">${HearingPrep.cardsHtml(entry.cards, picked, { caseTitle: CalendarExport.caseTitle(caseData), motionTitle: entry.motionTitle })}</div>` : ""}`;
  };
  render();

  content.addEventListener("change", e => {
    if (e.target.matches("[data-hp-hearing]")) { picked = list[Number(e.target.value)]; error = ""; render(); }
  });
  content.addEventListener("click", async e => {
    if (e.target.closest("[data-hp-print]")) return printHearingCards(picked);
    if (!e.target.closest("[data-hp-build]") || busy || !picked) return;
    if (!aiAvailable) { error = "Building the cards needs an AI model. Connect one in AI settings."; return render(); }
    const draftId = content.querySelector("[data-hp-draft]").value;
    busy = true; error = ""; render();
    try {
      await buildHearingCards(picked, { draftId: draftId || "" });
    } catch (err) {
      error = `Couldn't build the cards: ${err.message || err}`;
    }
    busy = false;
    render();
  });
  return done;
};
