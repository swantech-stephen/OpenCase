// Function Module: the chronology's Atomic and Testimony kinds (logic in fact-kind.js).
// A testimony entry holds a person's account at length; "Split into atomic facts" has the AI suggest one-sentence
// facts from it (each shown with the words it comes from), and the ones the person adds go in right after it,
// tagged Atomic. The agent tool atomize_testimony calls the same functions.

window.factKindBadge = function factKindBadge(item) {
  const kind = FactKind.kindOf(item);
  return kind ? `<span class="badge fact-kind fact-kind-${kind}" title="${esc(FactKind.TITLES[kind])}">${esc(FactKind.LABELS[kind])}</span>` : "";
};

window.factKindSelect = function factKindSelect(id, current, onchange = "") {
  return `<div class="field">
    <label class="field-label" for="${id}">Kind</label>
    <select id="${id}" class="field-input" ${onchange ? `onchange="${onchange}"` : ""}>
      <option value="" ${!current ? "selected" : ""}>Fact</option>
      <option value="atomic" ${current === "atomic" ? "selected" : ""}>Atomic: one fact to admit or deny</option>
      <option value="testimony" ${current === "testimony" ? "selected" : ""}>Testimony: an account to split up</option>
    </select>
  </div>`;
};

/** The add form swaps its one-line box for a large one when the kind is Testimony */
window.newFactKindChanged = function newFactKindChanged(kind) {
  const line = document.getElementById("new-tl-event"), big = document.getElementById("new-tl-testimony");
  if (!line || !big) return;
  const testimony = kind === "testimony";
  if (testimony && !big.value) big.value = line.value;
  if (!testimony && !line.value) line.value = big.value.replace(/\s+/g, " ").trim();
  line.closest(".field").hidden = testimony;
  big.closest(".field").hidden = !testimony;
};

window.setFactKindFilter = function setFactKindFilter(kind) {
  window.factKindFilter = ["atomic", "testimony", "plain"].includes(kind) ? kind : "all";
  renderTimeline();
};

window.factKindFilterBar = function factKindFilterBar(items) {
  const n = k => items.filter(t => FactKind.kindOf(t) === k).length;
  const atomic = n("atomic"), testimony = n("testimony");
  if (!atomic && !testimony) return "";
  const current = window.factKindFilter || "all";
  const choices = [["all", "All kinds", items.length], ["atomic", "Atomic", atomic], ["testimony", "Testimony", testimony], ["plain", "Other", items.length - atomic - testimony]];
  return `<div class="side-filter fact-kind-filter" role="group" aria-label="Show entries by kind">
    ${choices.map(([v, text, count]) => `<button type="button" class="btn-action side-filter-btn" aria-pressed="${current === v}" onclick="setFactKindFilter('${v}')">${text} (${count})</button>`).join("")}
  </div>`;
};

window.factKindMatches = function factKindMatches(item) {
  const f = window.factKindFilter || "all";
  if (f === "all") return true;
  const k = FactKind.kindOf(item);
  return f === "plain" ? !k : k === f;
};

var atomizing = new Set();   // tids being split now

/**
 * Splits a testimony entry into suggested atomic facts. Each part of a long account is its own request in the
 * shared pool, so they run side by side and each gets the model's whole attention. Returns { suggested } or { error }.
 */
window.atomizeTestimony = async function atomizeTestimony(index, { outside = false } = {}) {
  const item = (caseData.timeline || [])[index];
  if (!FactKind.isTestimony(item)) return { error: "That entry isn't testimony. Set its kind to Testimony first." };
  if (!String(item.event || "").trim()) return { error: "The testimony is empty." };
  FactKind.setKind(item, "testimony");
  if (atomizing.has(item.tid)) return { error: "Already splitting that testimony." };
  const tid = item.tid;
  const role = caseData.partyRole, info = caseData.caseInfo || {};
  const ours = PartySide.isOurs(item, role);
  const plaintiffIsUs = PartySide.ourSide(role) === "PLAINTIFF";
  const nameOf = us => String((us === plaintiffIsUs ? info.plaintiff : info.defendant) || "").replace(/["“][^"“”]*["”]/g, " ").split(/,|;|\b(?:a\.?\/?\s?k\.?\/?\s?a|f\.?\/?\s?k\.?\/?\s?a|d\.?\/?\s?b\.?\/?\s?a)\b\.?|\balso known as\b/i)[0].replace(/\s+/g, " ").trim();
  const text = String(item.event);
  // The parties are "Plaintiff" and "Defendant" in the facts, as in a filed request for admission
  const parties = [FactKind.party(info.plaintiff, "Plaintiff"), FactKind.party(info.defendant, "Defendant")].filter(Boolean);
  const roleOf = us => { const side = us === plaintiffIsUs ? "Plaintiff" : "Defendant"; return parties.some(p => p.label === side) ? side : ""; };
  const parts = FactKind.parts(text);
  const known = (caseData.timeline || []).filter(t => t && t !== item && !FactKind.isTestimony(t)).map(t => t.event);
  atomizing.add(tid);
  renderTimeline();
  const label = `Atomic facts · ${text.replace(/\s+/g, " ").slice(0, 40)}`;
  try {
    // Each part: a draft, then (when the plain checks find a compound, vague or pronoun-laden fact) a review that
    // splits and tightens the drafts. Both in one pool slot, and the parts side by side.
    const ask = (messages, title) => streamFetchJSON({ model: MODEL_NAME, temperature: 0.1, response_format: FactKind.SCHEMA, messages }, title);
    const replies = await Promise.all(parts.map((part, i) => {
      const opts = { speaker: nameOf(ours), otherSide: nameOf(!ours), speakerRole: roleOf(ours), otherRole: roleOf(!ours), date: item.date, before: i ? parts[i - 1] : "", known };
      const run = async () => {
        const draft = await ask(FactKind.messages(part, opts), "Split testimony");
        const drafts = FactKind.clean(draft, text, [], { parties });
        const review = drafts.length ? FactKind.reviseMessages(part, drafts, opts) : null;
        if (!review) return draft;
        try {
          const final = await ask(review, "Tighten atomic facts");
          // The review stands only if it kept something that is really in the account
          return FactKind.clean(final, text, [], { parties }).length ? { facts: final.facts, gaps: [...(draft.gaps || []), ...(final.gaps || [])] } : draft;
        } catch { return draft; }
      };
      const job = window.agentPool ? agentPool.run(() => run(), { label: parts.length > 1 ? `${label} (${i + 1}/${parts.length})` : label, group: "atomize", outside }) : run();
      return Promise.resolve(job).then(r => ({ r }), error => ({ error }));
    }));
    const failed = replies.filter(x => x.error);
    if (failed.length === replies.length) throw failed[0].error;
    const offered = replies.flatMap(x => (x.r && Array.isArray(x.r.facts) ? x.r.facts : []));
    const facts = FactKind.clean({ facts: offered }, text, known, { parties });
    const gaps = FactKind.gapsOf(replies.map(x => x.r));
    // The entry may have moved while the AI worked; find it again by its id
    const now = (caseData.timeline || []).find(t => t && t.tid === tid);
    if (!now) return { error: "That testimony was removed while it was being split." };
    const added = FactKind.suggest(now, facts, gaps);
    saveCaseState();
    return { suggested: added.length, facts: added, gaps, offered: offered.length, ...(failed.length ? { partsFailed: failed.length } : {}) };
  } catch (err) {
    return { error: `Couldn't split the testimony: ${err.message || err}` };
  } finally {
    atomizing.delete(tid);
    renderTimeline();
  }
};

/** The button's handler: runs the split and says what came of it */
window.splitTestimony = async function splitTestimony(index) {
  const r = await atomizeTestimony(index);
  if (r.error) notify(r.error, "error");
  else if (!r.suggested) notify(r.offered
    ? `The AI drafted ${r.offered} fact${r.offered === 1 ? "" : "s"}, but none could be matched to the words of the testimony or all are already in the chronology. Press Split again, or try a larger model.`
    : "No new atomic facts found in that testimony.", "info");
  else notify(`${r.suggested} atomic fact${r.suggested === 1 ? "" : "s"} suggested under the testimony${r.partsFailed ? ` (${r.partsFailed} part${r.partsFailed === 1 ? "" : "s"} couldn't be read; press Split again)` : ""}.`, "success");
};

window.acceptAtomicFacts = function acceptAtomicFacts(index, id = null) {
  const r = FactKind.accept(caseData, index, id ? [id] : null);
  if (r.error) { notify(r.error, "error"); return r; }
  saveCaseState();
  renderAll();
  return r;
};

window.dismissAtomicFact = function dismissAtomicFact(index, id = null) {
  const item = (caseData.timeline || [])[index];
  const ids = id ? [id] : FactKind.pending(item).map(a => a.id);
  const n = ids.filter(x => FactKind.dismiss(item, x)).length;
  if (n) { saveCaseState(); renderTimeline(); }
  return n;
};

/** Under a testimony entry: the Split button, how many facts came from it, and the suggestions waiting */
window.testimonyToolsHtml = function testimonyToolsHtml(index, item) {
  if (!FactKind.isTestimony(item)) return "";
  const busy = item.tid && atomizing.has(item.tid);
  const waiting = FactKind.pending(item);
  const made = FactKind.madeFrom(caseData, item);
  return `<div class="testimony-tools">
    <div class="testimony-bar">
      <button type="button" class="btn btn-sm" onclick="splitTestimony(${index})" ${busy || !window.aiAvailable ? "disabled" : ""} title="${window.aiAvailable ? "The AI suggests one-sentence facts from this account, for you to add" : "Connect an AI model in AI settings to use this"}">${busy ? "Splitting…" : made || waiting.length ? "Split again" : "Split into atomic facts"}</button>
      ${made ? `<span class="muted">${made} atomic fact${made === 1 ? "" : "s"} added from this.</span>` : ""}
      ${waiting.length ? `<span class="row-actions"><button type="button" class="btn btn-sm btn-primary" onclick="acceptAtomicFacts(${index})">Add all ${waiting.length}</button><button type="button" class="btn btn-sm" onclick="dismissAtomicFact(${index})">Dismiss all</button></span>` : ""}
    </div>
    ${waiting.length ? `<ul class="atom-list">${waiting.map(a => `<li class="atom-sugg">
      <div><strong>${esc(a.date || "No date")}</strong> ${esc(a.event)}<div class="atom-quote">From: “${esc(a.quote)}”</div>${a.notes && a.notes.length ? `<div class="atom-note">Check before adding: ${esc(a.notes.join("; "))}.</div>` : ""}</div>
      <div class="atom-btns"><button type="button" class="btn btn-sm" onclick="acceptAtomicFacts(${index}, '${esc(a.id)}')">Add</button><button type="button" class="btn-action" onclick="dismissAtomicFact(${index}, '${esc(a.id)}')" aria-label="Dismiss this suggestion">✕</button></div>
    </li>`).join("")}</ul>` : ""}
    ${waiting.length && Array.isArray(item.atomGaps) && item.atomGaps.length ? `<div class="atom-gaps"><strong>To make these harder to deny, add to your account and split again:</strong><ul>${item.atomGaps.map(g => `<li>${esc(g)}</li>`).join("")}</ul></div>` : ""}
  </div>`;
};
