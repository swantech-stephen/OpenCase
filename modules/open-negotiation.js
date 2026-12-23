// Function Module: Negotiation practice (issue #362). Settlement → Practice negotiating, or Trial → Practice
// negotiating: set an opening number, a private walk-away point and what you know of their position, then talk
// with the AI playing the other side; End and review scores the talk. Logic and prompts are in negotiation.js.

var negotiationUI = { box: null, id: null, busy: false, abort: null };

const negMoney = c => (c ? Damages.money(c) : "");

async function negAsk(messages, format, title) {
  negotiationUI.abort = new AbortController();
  try {
    return await streamFetchJSON({ model: MODEL_NAME, messages, temperature: 0.6, response_format: Negotiation.SCHEMAS[format] }, title, { signal: negotiationUI.abort.signal });
  } catch (err) {
    if (AiRetry.isStop(err)) throw new Error("Stopped.");
    throw err;
  }
}

/** The other side's next line */
window.negotiationTheirTurn = async function negotiationTheirTurn(id) {
  const s = Negotiation.find(caseData, id);
  if (!s || negotiationUI.busy || s.outcome) return null;
  negotiationUI.busy = true; renderNegotiation();
  try {
    const raw = await negAsk(Negotiation.replyMessages(caseData, s), "reply", "Negotiation practice — the other side");
    const r = Negotiation.normalizeReply(raw);
    Negotiation.say(s, "them", r.reply, r.offer);
    if (r.outcome !== "continue") s.outcome = r.outcome;
    saveCaseState();
    return r;
  } catch (err) {
    notify(`The other side couldn't answer: ${err.message}`, "error");
    return null;
  } finally { negotiationUI.busy = false; renderNegotiation(); }
};

/** What you say; your offer is read from the text (or given) */
window.negotiationSay = async function negotiationSay(id, text, offer) {
  const s = Negotiation.find(caseData, id);
  if (!s || !String(text || "").trim() || s.outcome) return null;
  const amount = offer != null && offer !== "" ? Negotiation.offerIn(/^\d/.test(String(offer)) ? `$${offer}` : String(offer)) : Negotiation.offerIn(text);
  if (!Negotiation.say(s, "you", text, amount)) { notify(`This talk has reached ${Negotiation.MAX_TURNS} turns. End and review it.`, "info"); return null; }
  saveCaseState();
  renderNegotiation();
  return negotiationTheirTurn(id);
};

window.negotiationReview = async function negotiationReview(id) {
  const s = Negotiation.find(caseData, id);
  if (!s || negotiationUI.busy) return null;
  if (!s.outcome) s.outcome = "stopped";
  negotiationUI.busy = true; renderNegotiation();
  try {
    s.review = Negotiation.normalizeReview(await negAsk(Negotiation.reviewMessages(caseData, s), "review", "Negotiation practice — review"));
    saveCaseState();
    return s.review;
  } catch (err) {
    notify(`Couldn't review the talk: ${err.message}`, "error");
    saveCaseState();
    return null;
  } finally { negotiationUI.busy = false; renderNegotiation(); }
};

window.negotiationStop = function negotiationStop() {
  if (negotiationUI.abort) negotiationUI.abort.abort();
};

window.negotiationStart = async function negotiationStart(opts = {}) {
  const s = Negotiation.start(caseData, opts);
  negotiationUI.id = s.id;
  saveCaseState();
  renderNegotiation();
  await negotiationTheirTurn(s.id);
  return s;
};

window.negotiationOpen = function negotiationOpen(id) { negotiationUI.id = id || null; renderNegotiation(); };

window.negotiationDelete = async function negotiationDelete(id) {
  if (!(await confirmDialog({ title: "Delete this practice talk?", message: "Its transcript and review are removed from the case.", confirmLabel: "Delete", danger: true }))) return;
  Negotiation.remove(caseData, id);
  if (negotiationUI.id === id) negotiationUI.id = null;
  saveCaseState();
  renderNegotiation();
};

function negListHtml(list) {
  return list.slice().reverse().map(s => {
    const st = Negotiation.stats(s);
    return `<li data-neg="${esc(s.id)}"><span>${esc(DateInput.localDay(s.at))} · ${s.turns.length} turn${s.turns.length === 1 ? "" : "s"}${st.yourLast ? ` · your last offer ${negMoney(st.yourLast)}` : ""}${st.theirLast ? ` · theirs ${negMoney(st.theirLast)}` : ""}${s.outcome ? ` · ${esc(s.outcome.replace("_", " "))}` : ""}</span>
      <span><button type="button" class="btn btn-sm" onclick="negotiationOpen('${esc(s.id)}')">Open</button>
      <button type="button" class="btn-action btn-danger" aria-label="Delete practice talk" onclick="negotiationDelete('${esc(s.id)}')">✕</button></span></li>`;
  }).join("");
}

function negSetupHtml() {
  const list = Negotiation.sessions(caseData);
  const st = Settlement.standing(caseData);
  return `
    <p class="neg-disclaimer">${esc(Negotiation.DISCLAIMER)}</p>
    <div class="neg-setup" role="group" aria-label="New practice talk">
      <label>Across the table <select class="field-input" name="counterpart"><option value="lawyer">Their lawyer</option><option value="party">The other party</option></select></label>
      <label>Your opening number <input class="field-input" name="opening" inputmode="decimal" placeholder="$50,000" value="${st.ours ? esc(negMoney(st.ours.amount)) : ""}"></label>
      <label>Your walk-away point <input class="field-input" name="walkAway" inputmode="decimal" placeholder="$30,000"><span class="field-hint">Private: the AI's side never sees it. Only the review does.</span></label>
      <label class="neg-wide">What you know about their position <textarea class="field-input" name="theirInfo" rows="2" placeholder="${st.theirs ? `Their last offer was ${esc(negMoney(st.theirs.amount))}.` : "For example: their insurer has said the limit is $100,000"}">${st.theirs ? `Their last offer was ${esc(negMoney(st.theirs.amount))}${st.theirs.terms ? ` (${esc(st.theirs.terms)})` : ""}.` : ""}</textarea></label>
      <button type="button" class="btn btn-primary" data-start>Start the talk</button>
    </div>
    ${list.length ? `<h4>Past practice talks</h4><ul class="neg-past">${negListHtml(list)}</ul>` : ""}`;
}

function negTalkHtml(s) {
  const st = Negotiation.stats(s);
  const crossed = Negotiation.crossed(caseData, s);
  const turns = s.turns.map(t => `<div class="neg-turn is-${t.who}"><div class="neg-who">${t.who === "you" ? "You" : s.counterpart === "party" ? "Them" : "Their lawyer"}</div><div class="neg-text">${esc(t.text)}${t.offer ? `<span class="neg-offer">${negMoney(t.offer)}</span>` : ""}</div></div>`).join("");
  const r = s.review;
  const sec = (title, items) => (items && items.length ? `<h5>${esc(title)}</h5><ul>${items.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
  return `
    <div class="neg-bar">
      <button type="button" class="btn btn-sm" onclick="negotiationOpen(null)">← All talks</button>
      <span class="muted">Opening ${negMoney(s.opening) || "not set"} · walk-away ${negMoney(s.walkAway) || "not set"} (private)</span>
      ${negotiationUI.busy ? `<span class="neg-busy" role="status">Thinking…</span><button type="button" class="btn-action" onclick="negotiationStop()">Stop</button>` : ""}
    </div>
    <div class="neg-talk" aria-live="polite">${turns || `<p class="muted">Waiting for the other side to open…</p>`}</div>
    ${s.outcome ? `<p class="neg-outcome">${s.outcome === "accepted" ? "They accepted your offer." : s.outcome === "walked_away" ? "They ended the talk." : "Talk ended."}</p>` : `
    <div class="neg-say">
      <textarea class="field-input" name="say" rows="2" placeholder="What you say. Put an amount in to make an offer, like $45,000." ${negotiationUI.busy ? "disabled" : ""}></textarea>
      <button type="button" class="btn btn-primary" data-say ${negotiationUI.busy ? "disabled" : ""}>Say it</button>
    </div>`}
    <div class="neg-stats">
      ${st.yourOffers ? `<span>Your offers: ${st.yourOffers} (moved ${negMoney(st.youMoved) || "$0.00"})</span>` : ""}
      ${st.theirOffers ? `<span>Theirs: ${st.theirOffers} (moved ${negMoney(st.theyMoved) || "$0.00"})</span>` : ""}
      ${st.gap != null ? `<span>Gap now <strong>${negMoney(st.gap) || "$0.00"}</strong></span>` : ""}
      ${crossed ? `<span class="neg-warn">An offer of yours went past your walk-away point.</span>` : ""}
    </div>
    ${r ? `<div class="neg-review"><h4>Review</h4><p>${esc(r.summary)}</p>${sec("What worked", r.worked)}${sec("Points given away", r.gaveAway)}${sec("Evidence that backs you", r.evidence)}${sec("Next time", r.nextTime)}<p class="muted">${esc(Negotiation.DISCLAIMER)}</p></div>`
      : `<button type="button" class="btn" data-review ${negotiationUI.busy || !s.turns.length ? "disabled" : ""}>${s.outcome ? "Review the talk" : "End and review"}</button>`}`;
}

window.renderNegotiation = function renderNegotiation() {
  const box = negotiationUI.box; // drawn before the dialog attaches it, so no isConnected check
  if (!box) return;
  const s = negotiationUI.id && Negotiation.find(caseData, negotiationUI.id);
  box.innerHTML = s ? negTalkHtml(s) : negSetupHtml();
  const talk = box.querySelector(".neg-talk");
  if (talk) talk.scrollTop = talk.scrollHeight;
  const say = box.querySelector('[name="say"]');
  if (say && !negotiationUI.busy) say.focus();
};

window.openNegotiation = async function openNegotiation() {
  const box = negotiationUI.box = document.createElement("div");
  box.className = "neg";
  box.addEventListener("click", ev => {
    if (ev.target.closest("[data-start]")) {
      const f = {}; box.querySelectorAll(".neg-setup [name]").forEach(el => { f[el.name] = el.value; });
      negotiationStart(f);
    } else if (ev.target.closest("[data-say]")) {
      const t = box.querySelector('[name="say"]');
      if (t && t.value.trim()) negotiationSay(negotiationUI.id, t.value);
    } else if (ev.target.closest("[data-review]")) negotiationReview(negotiationUI.id);
  });
  box.addEventListener("keydown", ev => {
    if (ev.key === "Enter" && !ev.shiftKey && ev.target.matches('[name="say"]')) { ev.preventDefault(); box.querySelector("[data-say]")?.click(); }
  });
  renderNegotiation();
  await openDialog({ title: "Practice negotiating", content: box, actions: [{ label: "Close", value: "close" }] });
  negotiationStop();
  negotiationUI.box = null;
};
