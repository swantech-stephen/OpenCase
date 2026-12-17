// Function Module: Their affirmative defenses (#614). One card per defense in the Answer: its words and page, what
// it needs, the facts pled behind it, and flags for defenses with no facts, ones that aren't defenses and ones that
// don't fit the claims. Buttons add contention discovery aimed at a defense and draft a motion to strike the flagged
// ones. Logic: affirmative-defenses.js.

/** The Answer's defenses, reviewed: { defenses, flagged, error? } */
window.reviewAffirmativeDefenses = function reviewAffirmativeDefenses() {
  return AffirmativeDefenses.analyze(caseData);
};

const adLaw = () => { try { return Jurisdictions.forCase(caseData).id === "GA" ? "GA" : "US"; } catch { return "US"; } };

/** Adds an interrogatory and a document request asking for the facts behind defense n: { added, error? } */
window.addDefenseDiscovery = function addDefenseDiscovery(n, { kinds = ["interrogatory", "rfp"] } = {}) {
  const r = reviewAffirmativeDefenses();
  const d = r.defenses.find(x => x.n === Number(n));
  if (!d) return { error: r.error || `No defense ${n} in the Answer.` };
  const q = AffirmativeDefenses.discoveryFor(d);
  const lim = DiscoveryGaps.limits(caseData);
  const servedBy = PartySide.ourSide(caseData.partyRole);
  const added = [], skipped = [];
  for (const kind of kinds) {
    const list = kind === "interrogatory" ? "interrogatories" : "documentRequests";
    const text = q[kind];
    if (!text) continue;
    if (!Array.isArray(caseData[list])) caseData[list] = [];
    if (caseData[list].some(x => x.text === text)) { skipped.push(`${kind === "interrogatory" ? "The interrogatory" : "The document request"} is already there`); continue; }
    const l = lim[kind];
    if (l && l.left === 0) { skipped.push(`The limit of ${l.limit} ${kind === "interrogatory" ? "interrogatories" : "document requests"} is reached`); continue; }
    caseData[list].push({ id: newDiscoveryId(), text, response: "", servedBy, status: "Pending", servedOn: "", forDefense: d.heading });
    added.push(kind);
  }
  if (added.length) { saveCaseState(); renderAll(); }
  return { added, skipped, ...(added.length ? {} : { error: skipped.join(". ") || "Nothing to add." }) };
};

/** Drafts a motion to strike the given defenses (default: every flagged one): { draft, error? } */
window.draftDefenseMotion = function draftDefenseMotion(numbers = null) {
  const r = reviewAffirmativeDefenses();
  const picked = r.defenses.filter(d => (numbers && numbers.length ? numbers.map(Number).includes(d.n) : d.flags.length));
  if (!picked.length) return { error: r.error || "No defenses are flagged. Pick the ones to include." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = "MOTION TO STRIKE AFFIRMATIVE DEFENSES";
  const html = `<div data-template="strike-defenses" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    ${AffirmativeDefenses.motionBody(picked, { law: adLaw(), filer: ctx.activeParty || ctx.activeRole || "The undersigned", other: ctx.opposingParty || "the other party" })}
    ${chrome.signatureBlock(ctx)}</div>`;
  createDraft("strike-defenses", "Motion to Strike Affirmative Defenses", html);
  saveCaseState();
  return { draft: caseData.drafts[0], count: picked.length };
};

/** The window */
window.openAffirmativeDefenses = function openAffirmativeDefenses() {
  const box = document.createElement("div");
  box.className = "ad-box";
  box.id = "affirmativeDefensesBox";
  const draw = () => {
    const r = reviewAffirmativeDefenses();
    const L = AffirmativeDefenses.lawOf(adLaw());
    box.innerHTML = r.error && !r.defenses.length ? `<p>${esc(r.error)}</p>` : `
      <p class="field-hint">Each affirmative defense in the Answer, with the facts pled behind it. A defense with no facts can be asked about in discovery or challenged with a motion to strike (${esc(L.cite)}, usually ${esc(L.time)}). Courts differ on how much a defense must plead; this is a reading aid, not legal advice.</p>
      <p class="ad-summary"><strong>${r.defenses.length}</strong> defense${r.defenses.length === 1 ? "" : "s"}; <strong>${r.flagged}</strong> flagged.</p>
      <ol class="ad-list">${r.defenses.map(d => `
        <li class="ad-card${d.flags.length ? " is-flagged" : ""}" data-defense="${d.n}">
          <div class="ad-head"><strong>${esc(d.heading)}</strong>${d.kind && !d.heading.toLowerCase().includes(d.kindName.toLowerCase()) ? ` <span class="badge">${esc(d.kindName)}</span>` : ""} <span class="ad-page">Answer, Pg ${d.page}</span></div>
          ${d.text ? `<blockquote class="ad-text">${esc(d.text.length > 600 ? `${d.text.slice(0, 599)}…` : d.text)}</blockquote>` : ""}
          ${d.flags.map(f => `<p class="ad-flag ad-${esc(f.id)}">${esc(f.text)}</p>`).join("")}
          ${d.elements.length ? `<div class="ad-elements"><span class="field-hint">It needs:</span><ul>${d.elements.map(e => `<li>${esc(e)}</li>`).join("")}</ul></div>` : ""}
          <div class="field-hint">Facts pled: ${d.facts.length ? d.facts.map(f => `“${esc(f)}”`).join(" ") : "none"}</div>
          <div class="ad-actions"><button type="button" class="btn-action" data-ad-discovery="${d.n}">Ask about it in discovery</button></div>
        </li>`).join("")}</ol>`;
    const n = r.defenses.filter(d => d.flags.length).length;
    const btn = box.closest(".app-dialog")?.querySelector('button[value="motion"]');
    if (btn) btn.disabled = !n;
  };
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ad-discovery]");
    if (!b) return;
    const out = addDefenseDiscovery(b.dataset.adDiscovery);
    if (out.error) return notify(out.error, "error");
    notify(`Added ${out.added.map(k => (k === "interrogatory" ? "an interrogatory" : "a document request")).join(" and ")} asking for the facts behind it.${out.skipped.length ? ` ${out.skipped.join(". ")}.` : ""}`);
    b.disabled = true;
    b.textContent = "Added to discovery";
  });
  const done = openDialog({ title: "Their affirmative defenses", content: withRuleSourceNote(box), actions: [
    { label: "Draft motion to strike the flagged ones", value: "motion" },
    { label: "Close", value: "close", variant: "primary" }
  ] });
  draw();
  return Promise.resolve(done).then(v => {
    if (v !== "motion") return v;
    const out = draftDefenseMotion();
    if (out.error) notify(out.error, "error");
    else { notify(`Drafted a motion to strike ${out.count} defense${out.count === 1 ? "" : "s"}. It's in Drafts; read and edit it before filing.`); }
    return v;
  });
};
