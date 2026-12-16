// Negotiation practice (issue #362): the AI plays the other side in a settlement talk, then reviews it.
// The person sets an opening number, a walk-away point (never shown to the AI's side) and what they know about the
// other side's position. The AI's side reads the case file (claims, proof, damages, the offer log) and pushes on
// the weak spots it shows. Afterwards a review lists the offers, what worked, what was given away and what the
// evidence supports. Practice only: nothing here says what to accept.
//   caseData.negotiations = [{ id, at, counterpart: "party" | "lawyer", opening, walkAway, theirInfo,
//                              turns: [{ who: "you" | "them", text, offer (cents or null) }], outcome, review }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Negotiation = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const MT = () => (isNode ? require("./mock-trial") : self.MockTrial);
  const S = () => (isNode ? require("./settlement") : self.Settlement);
  const D = () => (isNode ? require("./damages") : self.Damages);
  const str = v => (v == null ? "" : String(v));

  const DISCLAIMER = "Practice only. The other side here is an AI playing a part; how a real person negotiates will differ, and nothing here says what to offer or accept.";
  const MAX_TURNS = 60;
  let seq = 0;

  const schema = (name, properties, required) => ({ type: "json_schema", json_schema: { name, strict: true, schema: { type: "object", additionalProperties: false, properties, required } } });
  const SCHEMAS = {
    reply: schema("negotiation_reply", {
      reply: { type: "string" },
      offer: { type: "number", description: "Their offer in dollars in this reply, or 0 if none" },
      outcome: { type: "string", enum: ["continue", "accepted", "walked_away"] }
    }, ["reply", "offer", "outcome"]),
    review: schema("negotiation_review", {
      summary: { type: "string" },
      worked: { type: "array", items: { type: "string" } },
      gave_away: { type: "array", items: { type: "string" } },
      evidence: { type: "array", items: { type: "string" } },
      next_time: { type: "array", items: { type: "string" } }
    }, ["summary", "worked", "gave_away", "evidence", "next_time"])
  };

  function sessions(caseData) {
    if (!Array.isArray(caseData.negotiations)) caseData.negotiations = [];
    return caseData.negotiations;
  }

  const cents = v => (typeof v === "number" ? Math.round(v) : offerIn(/\$/.test(str(v)) || /k\b/i.test(str(v)) ? str(v) : `$${str(v)}`)) || 0;

  function start(caseData, { counterpart = "lawyer", opening = "", walkAway = "", theirInfo = "" } = {}) {
    const s = {
      id: `neg-${Date.now().toString(36)}-${(seq++).toString(36)}`, at: new Date().toISOString(),
      counterpart: counterpart === "party" ? "party" : "lawyer",
      opening: cents(opening), walkAway: cents(walkAway), theirInfo: str(theirInfo).slice(0, 2000),
      turns: [], outcome: "", review: null
    };
    sessions(caseData).push(s);
    return s;
  }

  const find = (caseData, id) => sessions(caseData).find(s => s.id === id) || null;

  /** The dollar figure in what the person said, in cents, if any: "$40,000", "40k", "$1.5 million", "2 million dollars".
   *  With several figures, the one right after offer/propose/settle/counter/accept/pay wins, else the first.
   *  Words ("forty thousand") are left to the AI. */
  const SCALE = { k: 1e3, thousand: 1e3, m: 1e6, mm: 1e6, million: 1e6 };
  function offerIn(text) {
    const t = str(text);
    const re = /(\$\s?)?(\d[\d,]*(?:\.\d+)?)\s?(k|thousand|mm|m|million)?\b(\s?dollars|\s?bucks)?/gi;
    const found = [];
    let m;
    while ((m = re.exec(t))) {
      const [all, dollar, num, scale, word] = m;
      if (!dollar && !scale && !word) continue;          // a bare number ("5 days", "No. 3") isn't money
      if (!dollar && scale && /^m$/i.test(scale) && !word) continue; // "5 m" is more likely metres or minutes
      const n = Number(num.replace(/,/g, ""));
      if (!Number.isFinite(n) || n <= 0) continue;
      const value = Math.round(n * (scale ? SCALE[scale.toLowerCase()] : 1) * 100);
      found.push({ at: m.index, end: m.index + all.length, value });
    }
    if (!found.length) return null;
    const cue = /\b(offer(?:ing)?|propos(?:e|ing)|settle(?:ment)?|counter(?:offer)?|accept|take|pay|do|at)\b[^$\d]{0,24}$/i;
    const cued = found.find(f => cue.test(t.slice(Math.max(0, f.at - 40), f.at)));
    return (cued || found[0]).value;
  }

  function say(session, who, text, offer = null) {
    if (session.turns.length >= MAX_TURNS) return null;
    const turn = { who: who === "them" ? "them" : "you", text: str(text).trim().slice(0, 4000), offer: offer && offer > 0 ? Math.round(offer) : null };
    session.turns.push(turn);
    return turn;
  }

  /** Offers made so far, in order: [{ who, amount }] */
  function offers(session) {
    return session.turns.filter(t => t.offer).map(t => ({ who: t.who, amount: t.offer }));
  }

  const money = c => D().money(c);

  /** What both sides know: the case file and the offer log. The walk-away point is never in here. */
  function caseText(caseData) {
    const M = MT();
    const out = [M.brief(caseData, { maxChars: 12000 })];
    try {
      const t = D().totals(caseData, new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10));
      if (t && t.total) out.push("", `DAMAGES CLAIMED (from the damages table): ${money(t.total)}`);
    } catch { /* no damages table */ }
    const log = S().offers(caseData);
    if (log.length) out.push("", "SETTLEMENT OFFERS SO FAR:", ...log.map(o => `- ${o.date || "undated"}: ${o.from === "us" ? "our side" : "their side"} offered ${money(o.amount)}${o.terms ? ` (${o.terms})` : ""}`));
    return out.join("\n");
  }

  function transcript(session, { youName = "You", themName = "Them" } = {}) {
    return session.turns.map(t => `${t.who === "you" ? youName : themName}: ${t.text}${t.offer ? ` [offer ${money(t.offer)}]` : ""}`).join("\n");
  }

  /** Messages for the AI playing the other side. It never sees the walk-away point. */
  function replyMessages(caseData, session) {
    const M = MT();
    const us = M.ourSide(caseData), them = M.otherSide(us);
    const usName = M.partyName(caseData, us), themName = M.partyName(caseData, them);
    const role = session.counterpart === "party" ? `${themName} yourself, the ${them.toLowerCase()}, speaking for yourself` : `the lawyer for ${themName}, the ${them.toLowerCase()}`;
    const system = [
      `You are playing ${role} in a practice settlement talk with ${usName}, the ${us.toLowerCase()}. Stay in that role.`,
      M.whoIsWho(caseData),
      "Negotiate the way a careful, realistic opponent would: start from your own side's interest, push on the weak spots the case file shows (elements with no proof, disputed facts, damages without support), and use the strong ones on your side. Make counteroffers in dollars, move in realistic steps, and concede only for a reason. Don't be a pushover and don't be absurd.",
      "Keep each reply short, like a real conversation (2 to 6 sentences). Say an amount only when you are making an offer.",
      "Set outcome to \"accepted\" only if you accept their latest offer, \"walked_away\" only if you end the talk; otherwise \"continue\". Put your offer in dollars in offer (0 if none in this reply).",
      session.theirInfo ? `What the other side believes about your position (you may confirm or correct it as your character would): ${session.theirInfo}` : "",
      "",
      "CASE FILE:",
      caseText(caseData)
    ].filter(x => x !== "").join("\n");
    const messages = [{ role: "system", content: system }];
    for (const t of session.turns) messages.push({ role: t.who === "you" ? "user" : "assistant", content: t.text });
    if (!session.turns.length || session.turns[session.turns.length - 1].who !== "you") messages.push({ role: "user", content: "(The talk is starting. Open the conversation as your character would.)" });
    return messages;
  }

  /** A reply from the model -> { reply, offer (cents or null), outcome } */
  function normalizeReply(raw) {
    let r = raw;
    // A small model may wrap its JSON in a code fence or prose, or leave a trailing comma
    if (typeof r === "string") { try { r = JSON.parse(r); } catch { r = (function (t) { const r = (typeof module === "object" && module.exports ? require("./model-json") : self.ModelJSON).read(t); return r && r.value && typeof r.value === "object" ? r.value : null; })(r); } }
    r = r && typeof r === "object" ? r : {};
    // 25000, "25000", "$25,000", "$25,000.50", "25k", "$1.5 million"
    const m = /(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|m|mm|million)?\b/i.exec(str(r.offer));
    const scale = m && m[2] ? (/^(m|mm|million)$/i.test(m[2]) ? 1e6 : 1000) : 1;
    const dollars = typeof r.offer === "number" ? r.offer : m ? Number(m[1].replace(/,/g, "")) * scale : NaN;
    const outcome = str(r.outcome).toLowerCase().replace(/[\s-]+/g, "_");
    return {
      reply: str(r.reply).trim() || "…",
      offer: Number.isFinite(dollars) && dollars > 0 ? Math.round(dollars * 100) : null,
      outcome: /^accept/.test(outcome) ? "accepted" : /^walk/.test(outcome) ? "walked_away" : "continue"
    };
  }

  /** Messages for the review, which does see the walk-away point and the opening */
  function reviewMessages(caseData, session) {
    const M = MT();
    const us = M.ourSide(caseData);
    const usName = M.partyName(caseData, us);
    const list = offers(session);
    const system = [
      `You are reviewing a practice settlement talk for ${usName}, the ${us.toLowerCase()}, who is learning to negotiate. ${DISCLAIMER}`,
      "Review how they negotiated, not whether the case is worth a given amount: say what worked, which points they gave away (moved without getting anything, revealed their limit, conceded a fact), which evidence in the case file backs their position and could have been used, and what to try next time.",
      "Do not tell them what amount to accept or demand. Be specific and quote the talk. Each list item is one short sentence.",
      "",
      `Their opening number: ${session.opening ? money(session.opening) : "not set"}. Their private walk-away point: ${session.walkAway ? money(session.walkAway) : "not set"}.`,
      `Offers in order: ${list.length ? list.map(o => `${o.who === "you" ? "they" : "other side"} ${money(o.amount)}`).join(", ") : "none"}. Outcome: ${session.outcome || "stopped"}.`,
      "",
      "CASE FILE:",
      caseText(caseData)
    ].join("\n");
    return [{ role: "system", content: system }, { role: "user", content: `THE TALK:\n${transcript(session, { youName: usName, themName: "Other side" })}` }];
  }

  const list = v => (Array.isArray(v) ? v.map(x => str(x).trim()).filter(Boolean).slice(0, 12) : []);
  function normalizeReview(raw) {
    const r = raw && typeof raw === "object" ? raw : {};
    return { summary: str(r.summary).trim(), worked: list(r.worked), gaveAway: list(r.gave_away), evidence: list(r.evidence), nextTime: list(r.next_time) };
  }

  /** Simple facts for the review, without the AI: offers, how far each side moved, whether the walk-away held */
  function stats(session) {
    const list = offers(session);
    const yours = list.filter(o => o.who === "you").map(o => o.amount);
    const theirs = list.filter(o => o.who === "them").map(o => o.amount);
    const moved = a => (a.length > 1 ? Math.abs(a[a.length - 1] - a[0]) : 0);
    const last = a => (a.length ? a[a.length - 1] : null);
    return {
      yourOffers: yours.length, theirOffers: theirs.length,
      youMoved: moved(yours), theyMoved: moved(theirs),
      yourLast: last(yours), theirLast: last(theirs),
      gap: last(yours) != null && last(theirs) != null ? Math.abs(last(yours) - last(theirs)) : null
    };
  }

  /** Did any of your offers go past your walk-away point? (plaintiff: below it; defendant: above it) */
  function crossed(caseData, session) {
    if (!session.walkAway) return null;
    const plaintiff = MT().ourSide(caseData) === "PLAINTIFF";
    return offers(session).some(o => o.who === "you" && (plaintiff ? o.amount < session.walkAway : o.amount > session.walkAway));
  }

  function remove(caseData, id) {
    caseData.negotiations = sessions(caseData).filter(s => s.id !== id);
  }

  return { DISCLAIMER, MAX_TURNS, SCHEMAS, sessions, start, find, offerIn, say, offers, caseText, transcript, replyMessages, normalizeReply, reviewMessages, normalizeReview, stats, crossed, remove };
});
