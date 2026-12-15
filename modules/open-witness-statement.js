// Function Module: Witness statements (issue #364). People → Statement, or Case → Witness statements: an
// interview sheet with questions from the case file (dictation works in every answer box), paragraphs in the
// witness's own words, sent/signed tracking with the signed copy attached, and a declaration draft to sign.
// Logic is in witness-statements.js.

var statementUI = { box: null, personId: null, busy: false };

/** Paragraphs from the answers as given (no AI) */
window.statementUseAnswers = function statementUseAnswers(personId) {
  const s = WitnessStatements.forPerson(caseData, personId);
  if (!s) return null;
  s.paragraphs = WitnessStatements.paragraphsFromAnswers(s);
  saveCaseState();
  renderWitnessStatement();
  return s.paragraphs;
};

/** The AI tidies the answers into numbered paragraphs in the same words, adding nothing */
window.statementTidyWithAi = async function statementTidyWithAi(personId, { outside = false } = {}) {
  const s = WitnessStatements.forPerson(caseData, personId);
  if (!s || statementUI.busy) return null;
  if (!s.questions.some(q => String(q.a || "").trim())) { notify("Write down some answers first.", "info"); return null; }
  statementUI.busy = true; renderWitnessStatement();
  const person = People.list(caseData).find(p => p.id === personId);
  try {
    const run = () => streamFetchJSON({ model: MODEL_NAME, temperature: 0.2, messages: WitnessStatements.draftMessages(caseData, s), response_format: WitnessStatements.SCHEMA }, `Witness statement — ${person ? person.name : ""}`);
    const raw = window.agentPool ? await agentPool.run(run, { label: `Statement · ${person ? person.name : ""}`, group: "statements", outside }) : await run();
    const paragraphs = WitnessStatements.normalizeDraft(s, raw);
    if (!paragraphs.length) throw new Error("The AI gave back no paragraphs.");
    s.paragraphs = paragraphs;
    saveCaseState();
    notify("Paragraphs drafted from the answers. Read each one with the witness: it must be true in their words before they sign.", "info");
    return paragraphs;
  } catch (err) {
    notify(`Couldn't draft the paragraphs: ${err.message}`, "error");
    return null;
  } finally { statementUI.busy = false; renderWitnessStatement(); }
};

window.statementSetStatus = function statementSetStatus(personId, status) {
  const s = WitnessStatements.forPerson(caseData, personId);
  if (!s || !WitnessStatements.setStatus(s, status)) return false;
  saveCaseState();
  renderWitnessStatement();
  return true;
};

/** Attach the signed copy as an exhibit and mark the statement signed */
window.statementAttachSigned = async function statementAttachSigned(personId, file) {
  const s = WitnessStatements.forPerson(caseData, personId);
  if (!s || !file) return null;
  const before = new Set(CaseDocs.exhibits(caseData));
  targetAppendExhibitIndex = null;
  window._currentPdfGroup = null;
  await processUploadedFile(file, "exhibits");
  const added = CaseDocs.exhibits(caseData).find(x => !before.has(x));
  if (!added) { notify("The signed copy couldn't be added.", "error"); return null; }
  const person = People.list(caseData).find(p => p.id === personId);
  added.userDescription = added.userDescription || `Signed declaration of ${person ? person.name : "witness"}`;
  s.signedExhibit = added.id;
  WitnessStatements.setStatus(s, "signed");
  saveCaseState();
  renderAll();
  renderWitnessStatement();
  return added.id;
};

/** The declaration as a draft document to print and sign */
window.makeDeclaration = function makeDeclaration(personId) {
  const s = WitnessStatements.forPerson(caseData, personId);
  if (!s) return null;
  const d = WitnessStatements.declaration(caseData, s);
  if (!d.paragraphs.length) { notify("Write down the witness's answers first.", "info"); return null; }
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = `DECLARATION OF ${String(d.name || "WITNESS").toUpperCase()}`;
  const p = (n, text) => `<p style="text-indent: 36pt;">${n}. ${esc(text)}</p>`;
  const html = `<div data-template="declaration" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    <p>${esc(d.opening)}</p>
    ${p(1, d.first)}
    ${d.paragraphs.map((t, i) => p(i + 2, t)).join("")}
    ${d.exhibits.length ? `<p>${esc(`I have looked at ${d.exhibits.join(", ")}, and each is what this declaration says it is.`)}</p>` : ""}
    <p style="text-indent: 36pt;">${esc(d.sworn)}</p>
    <p>Executed on ____________________, 20___, at ______________________________.</p>
    <p style="margin-top: 36pt;">______________________________<br>${esc(d.name || "[name]")}</p>
    ${d.notary ? `<p style="margin-top: 24pt;">Sworn to and subscribed before me on ____________________, 20___.<br><br>______________________________<br>Notary Public</p>` : ""}
  </div>`;
  createDraft("declaration", `Declaration of ${d.name || "witness"}`, html);
  return title;
};

function wsFactsHtml(keys, exhibits) {
  const facts = keys.map(k => WitnessStatements.factOf(caseData, k)).filter(Boolean);
  const bits = [...facts.map(f => `Fact ${f.number}${f.date ? ` (${esc(f.date)})` : ""}`), ...exhibits.map(esc)];
  return bits.length ? `<span class="ws-links">Supports: ${bits.join(" · ")}</span>` : "";
}

window.renderWitnessStatement = function renderWitnessStatement() {
  const box = statementUI.box;
  if (!box) return;
  const s = WitnessStatements.forPerson(caseData, statementUI.personId);
  if (!s) { box.innerHTML = `<p class="muted">That person isn't in People any more.</p>`; return; }
  const d = WitnessStatements.declaration(caseData, s);
  const statusText = s.status === "signed" ? `Signed ${esc(s.signedAt)}${s.signedExhibit ? ` · ${esc(s.signedExhibit)}` : ""}` : s.status === "sent" ? `Sent ${esc(s.sentAt)} · waiting for the signed copy` : "Draft";
  box.innerHTML = `
    <div class="ws-status">
      <span class="ws-badge is-${esc(s.status)}">${statusText}</span>
      ${s.status === "draft" ? `<button type="button" class="btn btn-sm" data-status="sent">Mark sent</button>` : ""}
      ${s.status !== "signed" ? `<label class="btn btn-sm ws-upload">Attach signed copy<input type="file" data-signed hidden accept=".pdf,image/*"></label>` : `<button type="button" class="btn btn-sm" data-status="draft">Back to draft</button>`}
    </div>
    <details class="ws-section" open><summary>Interview (${s.questions.filter(q => String(q.a || "").trim()).length} of ${s.questions.length} answered)</summary>
      <p class="muted">Write down what they tell you, in their words. These questions come from the facts and exhibits that mention them; add your own.</p>
      <ol class="ws-questions">${s.questions.map((q, i) => `
        <li data-q="${i}"><div class="ws-q"><strong>${i + 1}.</strong> ${esc(q.q)} ${wsFactsHtml(q.facts, q.exhibits)}</div>
          <textarea class="field-input" rows="2" data-answer="${i}" aria-label="Answer to question ${i + 1}">${esc(q.a)}</textarea>
          <button type="button" class="btn-action" data-drop-q="${i}" aria-label="Remove question ${i + 1}">✕</button></li>`).join("")}</ol>
      <div class="ws-add"><input class="field-input" data-new-q placeholder="Another question"><button type="button" class="btn btn-sm" data-add-q>Add</button>
        <button type="button" class="btn btn-sm" data-refresh>Add questions from the case</button></div>
    </details>
    <details class="ws-section" open><summary>Declaration paragraphs (${s.paragraphs.length})</summary>
      <div class="ws-buttons">
        <button type="button" class="btn btn-sm" data-use>Use the answers as paragraphs</button>
        <button type="button" class="btn btn-sm" data-tidy ${statementUI.busy ? "disabled" : ""}>${statementUI.busy ? "Drafting…" : "Tidy into paragraphs with AI (same words)"}</button>
      </div>
      <ol class="ws-paragraphs" start="2">${s.paragraphs.map((p, i) => `
        <li data-p="${i}"><span class="ws-n">${i + 2}.</span><textarea class="field-input" rows="2" data-para="${i}" aria-label="Paragraph ${i + 2}">${esc(p.text)}</textarea>${wsFactsHtml(p.facts, p.exhibits)}
          <button type="button" class="btn-action" data-drop-p="${i}" aria-label="Remove paragraph ${i + 2}">✕</button></li>`).join("")}</ol>
      <p class="muted">Paragraph 1 says they're over eighteen and know these facts themselves. Every paragraph must be true in the witness's own words before they sign.</p>
      <p class="ws-sworn">Closing line: “${esc(d.sworn)}”${d.notary ? " · signed before a notary" : ""}${d.unchecked ? ` <span class="ws-unchecked">Check your court's rule for declarations; this wording isn't confirmed for your court.</span>` : ""}</p>
    </details>`;
};

window.openWitnessStatement = async function openWitnessStatement(personId) {
  const kept = People.kept(caseData);
  if (!kept.length) { notify("Add the person to People first (Case → People).", "info"); return; }
  if (!personId || !kept.some(p => p.id === personId)) {
    const pick = document.createElement("div");
    pick.className = "ws-pick";
    const list = kept.filter(p => p.role !== "Counsel");
    pick.innerHTML = `<p class="muted">Whose statement?</p>${list.map(p => {
      const st = (caseData.statements || []).find(x => x.personId === p.id);
      return `<button type="button" class="btn" data-pick="${esc(p.id)}">${esc(p.name)} <span class="muted">${esc(p.role)}${st ? ` · ${esc(st.status)}` : ""}</span></button>`;
    }).join("") || `<p class="muted">No witnesses in People yet.</p>`}`;
    let chosen = null;
    pick.addEventListener("click", ev => { const b = ev.target.closest("[data-pick]"); if (b) { chosen = b.dataset.pick; b.closest("dialog")?.close(); } });
    await openDialog({ title: "Witness statements", content: pick, actions: [{ label: "Close", value: "close" }] });
    if (!chosen) return;
    personId = chosen;
  }
  const person = kept.find(p => p.id === personId);
  WitnessStatements.forPerson(caseData, personId);
  saveCaseState();
  const box = statementUI.box = document.createElement("div");
  statementUI.personId = personId;
  box.className = "ws";
  const s = () => WitnessStatements.forPerson(caseData, personId);
  box.addEventListener("input", ev => {
    const t = ev.target;
    if (t.dataset.answer != null) { s().questions[Number(t.dataset.answer)].a = t.value; saveCaseState(); }
    else if (t.dataset.para != null) { s().paragraphs[Number(t.dataset.para)].text = t.value; saveCaseState(); }
  });
  box.addEventListener("change", ev => {
    if (ev.target.matches("[data-signed]") && ev.target.files[0]) statementAttachSigned(personId, ev.target.files[0]);
  });
  box.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    const st = s();
    if (b.dataset.status) { statementSetStatus(personId, b.dataset.status); return; }
    if (b.dataset.dropQ != null) st.questions.splice(Number(b.dataset.dropQ), 1);
    else if (b.dataset.dropP != null) st.paragraphs.splice(Number(b.dataset.dropP), 1);
    else if (b.hasAttribute("data-add-q")) { const i = box.querySelector("[data-new-q]"); if (!WitnessStatements.addQuestion(st, i.value)) return; }
    else if (b.hasAttribute("data-refresh")) { const n = WitnessStatements.refreshQuestions(caseData, st); notify(n ? `Added ${n} question${n === 1 ? "" : "s"} from the case.` : "No new facts or exhibits mention them.", "info"); }
    else if (b.hasAttribute("data-use")) { statementUseAnswers(personId); return; }
    else if (b.hasAttribute("data-tidy")) { statementTidyWithAi(personId); return; }
    else return;
    saveCaseState();
    renderWitnessStatement();
  });
  box.addEventListener("keydown", ev => { if (ev.key === "Enter" && ev.target.matches("[data-new-q]")) { ev.preventDefault(); box.querySelector("[data-add-q]").click(); } });
  renderWitnessStatement();
  const choice = await openDialog({ title: `Witness statement: ${person.name}`, content: box, actions: [{ label: "Close", value: "close" }, { label: "Make the declaration", value: "declaration", variant: "primary" }] });
  statementUI.box = null;
  saveCaseState();
  if (choice === "declaration") makeDeclaration(personId);
};
