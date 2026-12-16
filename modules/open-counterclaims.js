// Counterclaims window (#578): for a defendant, possible claims of our own from our facts, the rule on raising
// them with the answer, adding one as a Count, and drafting the counterclaim section. Logic in counterclaims.js.
const ccEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
window.counterclaimsUI = { busy: false, box: null, ai: [] };

/** Adds a counterclaim as one of our Counts, with its elements on the board (same as Add as counterclaim) */
window.addCounterclaim = function addCounterclaim(claim) {
  const out = Counterclaims.add(caseData, claim, { newCountId });
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

/** Asks the AI for possible counterclaims from our facts; returns { claims } or { error } */
window.suggestCounterclaimsAI = async function suggestCounterclaimsAI({ outside = false } = {}) {
  const ctx = getDocumentContext();
  const ask = () => streamFetchJSON({ model: MODEL_NAME, temperature: 0.2, response_format: Counterclaims.SCHEMA,
    messages: Counterclaims.messages(caseData, { plaintiff: ctx.opposingParty || "Plaintiff" }) }, "Counterclaims");
  try {
    const raw = window.agentPool ? await agentPool.run(() => ask(), { label: "Counterclaims", group: "counterclaims", outside }) : await ask();
    if (!raw) return { claims: [], error: "Stopped." };
    return { claims: Counterclaims.clean(raw, caseData) };
  } catch (err) {
    return { claims: [], error: `Couldn't get suggestions: ${err.message}` };
  }
};

/** Drafts the counterclaim section (numbered paragraphs and counts) to Drafts; returns the draft or null */
window.draftCounterclaims = function draftCounterclaims(ids = null) {
  const ctx = getDocumentContext();
  const ourName = "Defendant", theirName = "Plaintiff";
  const s = Counterclaims.section(caseData, { ids, ourName, theirName });
  if (!s) return null;
  const chrome = courtDocumentChrome();
  const t = Counterclaims.timing(caseData);
  const title = t.word === "cross-complaint" ? "CROSS-COMPLAINT" : "COUNTERCLAIM";
  const heads = new Map(s.heads.map(h => [h.at, h.title]));
  const body = s.paragraphs.map(p => `${heads.has(p.n) ? `<p style="text-align:center; font-weight:bold; margin-top: 18pt;">${ccEsc(heads.get(p.n))}</p>` : ""}<p>${p.n}. ${ccEsc(p.text)}</p>`).join("");
  const prayer = `<p style="margin-top: 12pt;">WHEREFORE, ${ourName} asks the Court to enter judgment for ${ourName} on these counterclaims, award damages in an amount to be proved, costs, and any other relief the Court finds just.</p>`;
  const html = `<div data-template="counterclaim" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    <p style="text-align:center; font-weight:bold;">FACTS</p>
    ${body}${prayer}
    ${chrome.signatureBlock(ctx)}
  </div>`;
  createDraft("counterclaim", title === "COUNTERCLAIM" ? "Counterclaim" : "Cross-Complaint", html);
  saveCaseState(); renderAll();
  return caseData.drafts[0];
};

function ccClaimHtml(c, i, source) {
  const facts = (c.facts || []).map(n => { const t = (caseData.timeline || [])[n - 1]; return t ? `<li>Fact ${n}: ${ccEsc(String(t.event || "").replace(/#\[[^\]]*\]/g, "").trim())}</li>` : ""; }).join("");
  return `<li data-src="${source}" data-i="${i}">
    <div class="cc-title">${ccEsc(c.title)}${c.against && c.against !== "Plaintiff" ? ` <span class="muted">against ${ccEsc(c.against)}</span>` : ""}${source === "ai" ? ` <span class="muted">· AI</span>` : ""}</div>
    ${c.why ? `<div class="muted cc-why">${ccEsc(c.why)}</div>` : ""}
    ${c.elements.length ? `<div class="cc-label">Usually needs proven</div><ul class="cc-elements">${c.elements.map(e => `<li>${ccEsc(e)}</li>`).join("")}</ul>` : ""}
    ${facts ? `<div class="cc-label">Your facts that may support it</div><ul class="cc-facts">${facts}</ul>` : ""}
    <div class="cc-row"><button type="button" class="btn btn-sm btn-primary" data-add>Add as counterclaim</button></div></li>`;
}

function drawCounterclaims() {
  const wrap = counterclaimsUI.box;
  if (!wrap) return;
  if (!Counterclaims.weDefend(caseData)) {
    wrap.innerHTML = `<p class="empty-state">Counterclaims are claims a defendant brings back against the plaintiff. Set <strong>Our side</strong> to Defendant to use this.</p>`;
    return;
  }
  const t = Counterclaims.timing(caseData);
  const mine = Counterclaims.ours(caseData);
  const cands = Counterclaims.candidates(caseData);
  const ai = counterclaimsUI.ai.filter(c => !mine.some(m => m.title.toLowerCase() === `counterclaim: ${c.title.toLowerCase()}`));
  wrap.innerHTML = `
    <p class="field-hint">Claims of your own you might bring against the plaintiff (or someone else), from the facts in your chronology. These are possibilities to look into, not legal advice.</p>
    <div class="cc-rule" role="note">
      <p><strong>When:</strong> ${ccEsc(t.due)}</p>
      <p>${ccEsc(t.note)}${t.thirdParty ? ` Claims against someone who isn't a party yet use a third-party complaint (${ccEsc(t.thirdParty)}).` : ""}</p>
      ${t.source ? `<p><a href="${ccEsc(t.source)}" target="_blank" rel="noopener">Check the rule</a></p>` : ""}
    </div>
    <h3>Your counterclaims <span class="muted">${mine.length}</span></h3>
    ${mine.length ? `<ul class="cc-mine">${mine.map(c => `<li>${ccEsc(c.title)}${c.against && c.against !== "Plaintiff" ? ` <span class="muted">against ${ccEsc(c.against)}</span>` : ""}</li>`).join("")}</ul>
      <div class="cc-actions"><button type="button" class="btn btn-sm" data-draft>Draft the ${t.word} section</button>
        <button type="button" class="btn btn-sm" data-board>Open the proof chart</button></div>`
      : `<p class="muted">None yet.</p>`}
    <h3>Possible counterclaims</h3>
    <div class="cc-actions"><button type="button" class="btn btn-sm btn-primary" data-ai ${counterclaimsUI.busy ? "disabled" : ""}>${counterclaimsUI.busy ? "Reading your facts…" : "Suggest from my facts with AI"}</button></div>
    ${cands.length || ai.length ? `<ul class="cc-list">${ai.map((c, i) => ccClaimHtml(c, i, "ai")).join("")}${cands.map((c, i) => ccClaimHtml(c, i, "words")).join("")}</ul>`
      : `<p class="muted">Nothing in your facts points to a claim yet. Add what happened to the chronology, or add a claim yourself in the Counts section with its title starting "Counterclaim:".</p>`}`;
}

window.openCounterclaims = function openCounterclaims() {
  const wrap = document.createElement("div");
  wrap.className = "cc";
  counterclaimsUI.box = wrap;
  wrap.addEventListener("click", async ev => {
    const li = ev.target.closest("li[data-src]");
    if (ev.target.closest("[data-add]") && li) {
      const c = li.dataset.src === "ai" ? counterclaimsUI.ai[Number(li.dataset.i)] : Counterclaims.candidates(caseData)[Number(li.dataset.i)];
      const out = c ? addCounterclaim(c) : { error: "That suggestion is gone." };
      if (out.error) notify(out.error, "error"); else notify(`Added ${out.count.title} to your counts, with ${out.elements} elements on the case board.`, "success");
    } else if (ev.target.closest("[data-ai]")) {
      counterclaimsUI.busy = true; drawCounterclaims();
      const r = await suggestCounterclaimsAI();
      counterclaimsUI.busy = false;
      if (r.error) notify(r.error, "error");
      else if (!r.claims.length) notify("The AI found no new claims your facts support.", "info");
      counterclaimsUI.ai = r.claims;
    } else if (ev.target.closest("[data-draft]")) {
      if (draftCounterclaims()) notify("Saved to Drafts.", "success");
    } else if (ev.target.closest("[data-board]")) {
      if (typeof openCaseBoard === "function") openCaseBoard("chart");
      return;
    } else return;
    drawCounterclaims();
  });
  drawCounterclaims();
  openDialog({ title: "Counterclaims", content: wrap, actions: [{ label: "Close", value: "close" }] }).then(() => { counterclaimsUI.box = null; });
};
