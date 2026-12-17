// Sur-reply and supplemental authority (#711). When the other side's reply brief raises arguments, exhibits or cases
// that weren't in their motion, a party may ask leave to file a short sur-reply limited to that new matter. When a new
// decision comes out while a motion is pending, a party files a notice of supplemental authority (on appeal, a FRAP
// 28(j) letter). Finds what's new in their reply by comparing it with their motion, tracks what to answer, and drafts
// the motion for leave, the proposed sur-reply and the notice. Pure logic shared with the tests; the window is
// open-sur-reply.js.
//   caseData.surReply = { motionTitle, replyTitle, replyServedOn, filedOn, appeal, points: [{ kind, text, keep, answer }],
//                         authorities: [{ cite, decidedOn, pages, reason, filedOn }] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SurReply = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clip = (t, n) => { const s = str(t).replace(/\s+/g, " "); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const KINDS = { argument: "New argument", exhibit: "New exhibit or evidence", authority: "New case cited" };
  const MAX_POINTS = 15;
  const LETTER_WORDS = 350; // FRAP 28(j): the body of the letter must not exceed 350 words
  const STOP = new Set("about above after again against because been before being below between both could does doing during each from further have having here into itself more most once only other over same should some such than that their theirs them then there these they this those through under until very were what when where which while whom with would your yours plaintiff defendant court motion reply response brief party parties argues argument case shall also cannot without".split(" "));

  const words = t => (str(t).toLowerCase().match(/[a-z][a-z'-]{4,}/g) || []).filter(w => !STOP.has(w));
  /** Exhibit labels like "Exhibit 7", "Ex. B-2" */
  function exhibitsIn(text) {
    const out = new Set(), re = /\b(?:Exhibit|Exh?\.)\s*([A-Z]{1,2}(?:-\d+)?|\d+(?:-\d+)?)\b/g;
    let m; while ((m = re.exec(str(text)))) out.add(m[1].toUpperCase());
    return [...out];
  }
  /** Reporter citations like "550 U.S. 544" or "312 Ga. App. 101" */
  function citesIn(text) {
    const out = new Map(), re = /\b(\d{1,4})\s+(U\.\s?S\.|S\.\s?Ct\.|L\.\s?Ed\.(?:\s?2d)?|F\.(?:\s?(?:2d|3d|4th))?|F\.\s?Supp\.(?:\s?(?:2d|3d))?|F\.\s?App'x|Ga\.(?:\s?App\.)?|S\.E\.(?:2d)?|B\.R\.)\s+(\d{1,5})\b/g;
    let m; while ((m = re.exec(str(text)))) {
      const key = `${m[1]} ${m[2].replace(/\s+/g, "")} ${m[3]}`;
      if (!out.has(key)) { const start = Math.max(0, str(text).lastIndexOf("\n", m.index) + 1, m.index - 80); out.set(key, clip(str(text).slice(start, m.index + m[0].length), 140)); }
    }
    return [...out].map(([key, context]) => ({ key, context }));
  }
  function paragraphs(text) {
    const t = str(text).replace(/\r/g, "");
    let parts = t.split(/\n\s*\n/).map(s => s.replace(/\s+/g, " ").trim()).filter(Boolean);
    if (parts.length < 3) { // one block: group sentences in threes
      const sent = t.replace(/\s+/g, " ").split(/(?<=[a-z0-9)\]"”][.!?])\s+(?=[A-Z])/);
      parts = []; for (let i = 0; i < sent.length; i += 3) parts.push(sent.slice(i, i + 3).join(" "));
    }
    return parts.filter(p => p.split(/\s+/).length >= 12);
  }

  /** What their reply has that their motion didn't: arguments (by vocabulary), exhibits, reporter citations. */
  function detectNew(motionText, replyText, { threshold = 0.5 } = {}) {
    const mv = new Set(words(motionText)), mEx = new Set(exhibitsIn(motionText)), mCites = new Set(citesIn(motionText).map(c => c.key));
    const out = [];
    for (const p of paragraphs(replyText)) {
      const w = [...new Set(words(p))];
      if (w.length < 6) continue;
      const shared = w.filter(x => mv.has(x)).length / w.length;
      if (shared < threshold) out.push({ kind: "argument", text: clip(p, 600), score: Math.round((1 - shared) * 100) / 100 });
    }
    out.sort((a, b) => b.score - a.score);
    const args = out.slice(0, MAX_POINTS - 0).map(({ kind, text }) => ({ kind, text }));
    const around = label => { // the sentence that mentions the exhibit
      const t = str(replyText).replace(/\s+/g, " "), m = new RegExp(`\\b(?:Exhibit|Exh?\\.)\\s*${label.replace(/-/g, "\\-")}\\b`, "i").exec(t);
      if (!m) return "";
      const dot = t.lastIndexOf(". ", m.index), start = Math.max(dot < 0 ? 0 : dot + 2, m.index - 160), end = t.indexOf(". ", m.index);
      return clip(t.slice(start, end < 0 ? undefined : end + 1), 240);
    };
    const ex = exhibitsIn(replyText).filter(e => !mEx.has(e)).map(e => ({ kind: "exhibit", text: `Exhibit ${e}${around(e) ? `: ${around(e)}` : ""}` }));
    const cites = citesIn(replyText).filter(c => !mCites.has(c.key)).map(c => ({ kind: "authority", text: c.context }));
    return [...ex, ...cites, ...args].slice(0, MAX_POINTS);
  }

  const cleanPoint = p => ({ kind: KINDS[p && p.kind] ? p.kind : "argument", text: clip(p && p.text, 600), keep: !!(p && p.keep), answer: str(p && p.answer).slice(0, 4000) });
  const cleanAuth = a => ({ cite: str(a && a.cite).slice(0, 300), decidedOn: iso(a && a.decidedOn), pages: str(a && a.pages).slice(0, 200), reason: str(a && a.reason).slice(0, 3000), filedOn: iso(a && a.filedOn) });

  /** Read-only: never adds caseData.surReply just by looking. */
  function state(caseData) {
    const v = caseData && caseData.surReply && typeof caseData.surReply === "object" ? caseData.surReply : {};
    const onAppeal = typeof v.appeal === "boolean" ? v.appeal : !!(caseData && caseData.appeal && caseData.appeal.noticeFiledOn);
    return { motionTitle: str(v.motionTitle), replyTitle: str(v.replyTitle), replyServedOn: iso(v.replyServedOn), filedOn: iso(v.filedOn), appeal: onAppeal,
      points: (Array.isArray(v.points) ? v.points : []).filter(p => p && str(p.text)).map(cleanPoint),
      authorities: (Array.isArray(v.authorities) ? v.authorities : []).filter(a => a && str(a.cite)).map(cleanAuth) };
  }
  function set(caseData, f = {}) {
    const v = state(caseData);
    for (const k of ["motionTitle", "replyTitle"]) if (k in f) v[k] = str(f[k]).slice(0, 300);
    for (const k of ["replyServedOn", "filedOn"]) if (k in f) v[k] = iso(f[k]);
    if ("appeal" in f) v.appeal = f.appeal === true || f.appeal === "true" || f.appeal === "on";
    if (Array.isArray(f.points)) v.points = f.points.filter(p => p && str(p.text)).map(cleanPoint).slice(0, MAX_POINTS);
    caseData.surReply = v;
    return v;
  }
  /** Compares the texts and replaces the points (keeps answers already written for the same text). */
  function findNew(caseData, { motionText = "", replyText = "", motionTitle, replyTitle } = {}) {
    if (!str(replyText)) return { error: "Their reply has no text to compare. Pick it from the case or paste it." };
    if (!str(motionText)) return { error: "Their motion has no text to compare. Pick it from the case or paste it." };
    const old = new Map(state(caseData).points.map(p => [p.text, p]));
    const found = detectNew(motionText, replyText).map(p => old.get(clip(p.text, 600)) || { ...p, keep: p.kind !== "argument", answer: "" });
    const v = set(caseData, { points: found, ...(motionTitle != null ? { motionTitle } : {}), ...(replyTitle != null ? { replyTitle } : {}) });
    return { points: v.points };
  }
  function addPoint(caseData, p = {}) {
    if (!str(p.text)) return { error: "Describe the new point." };
    const v = set(caseData, {});
    const item = cleanPoint({ keep: true, ...p });
    v.points.push(item);
    return { item };
  }
  function setPoint(caseData, i, f = {}) {
    const v = set(caseData, {}), p = v.points[Number(i)];
    if (!p) return v;
    if ("keep" in f) p.keep = !!f.keep;
    if ("answer" in f) p.answer = str(f.answer).slice(0, 4000);
    return v;
  }
  function removePoint(caseData, i) { const v = set(caseData, {}); v.points.splice(Number(i), 1); return v; }
  function addAuthority(caseData, a = {}) {
    if (!str(a.cite)) return { error: "Enter the citation of the new decision." };
    const v = set(caseData, {}), item = cleanAuth(a);
    v.authorities.push(item);
    return { item, index: v.authorities.length - 1 };
  }
  function setAuthority(caseData, i, f = {}) {
    const v = set(caseData, {}), a = v.authorities[Number(i)];
    if (!a) return v;
    Object.assign(a, cleanAuth({ ...a, ...f }));
    return v;
  }
  function removeAuthority(caseData, i) { const v = set(caseData, {}); v.authorities.splice(Number(i), 1); return v; }

  const wordCount = t => (str(t).match(/\S+/g) || []).length;

  function warnings(caseData, { appeal = state(caseData).appeal } = {}) {
    const v = state(caseData), out = [], kept = v.points.filter(p => p.keep);
    if (v.points.length && !kept.length) out.push("Tick the new points you want to answer. A sur-reply may address only what was new in their reply.");
    const blank = kept.filter(p => !str(p.answer)).length;
    if (blank) out.push(`${blank} point${blank === 1 ? " has" : "s have"} no answer yet.`);
    if (kept.length) out.push("Courts disfavor sur-replies and usually require leave first. File the motion for leave with the proposed sur-reply attached, keep it short, and answer only the new matter. Check your court's local rules for page limits and whether leave is required.");
    v.authorities.forEach(a => {
      if (!a.reason) out.push(`Say in a sentence or two how ${a.cite} bears on the pending motion.`);
      if (appeal && wordCount(a.reason) > LETTER_WORDS) out.push(`The letter about ${a.cite} is ${wordCount(a.reason)} words; FRAP 28(j) limits the body to ${LETTER_WORDS}.`);
      if (!a.pages) out.push(`Name the pages or arguments of the briefing that ${a.cite} bears on.`);
    });
    if (v.authorities.length) out.push(appeal ? "On appeal, send a FRAP 28(j) letter promptly; the other side may respond the same way." : "Many courts allow only a short notice of supplemental authority without argument. File it promptly after the decision comes out.");
    out.push("This is information, not legal advice.");
    return out;
  }

  const P = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
  function leaveHtml(caseData, { party = "Plaintiff", other = "Defendant" } = {}) {
    const v = state(caseData), kept = v.points.filter(p => p.keep);
    const out = [P(`${esc(party)} asks leave of Court to file the attached sur-reply to ${esc(other)}'s reply${v.replyTitle ? ` (${esc(v.replyTitle)})` : ""}${v.motionTitle ? ` in support of ${esc(v.motionTitle)}` : ""}.`)];
    out.push(P(`${esc(other)}'s reply raises ${kept.length ? "the following matters for the first time; they were not in the motion" : "[new matters that were not in the motion]"}:`));
    if (kept.length) out.push(`<ol style="margin: 0 0 0 0.75in;">${kept.map(p => `<li>${esc(KINDS[p.kind])}: ${esc(clip(p.text, 220))}</li>`).join("")}</ol>`);
    out.push(P(`${esc(party)} has had no opportunity to respond to these matters. The proposed sur-reply is limited to them and is brief. ${esc(party)} asks the Court to grant leave and to accept the attached sur-reply as filed.`));
    return out.join("");
  }
  function surReplyHtml(caseData, { party = "Plaintiff", other = "Defendant" } = {}) {
    const v = state(caseData), kept = v.points.filter(p => p.keep);
    const out = [P(`${esc(party)} files this sur-reply, limited to the matters ${esc(other)} raised for the first time in its reply.`)];
    kept.forEach((p, i) => out.push(`<p style="margin: 12px 0 0;"><strong>${i + 1}. ${esc(KINDS[p.kind])}</strong></p>`, P(`<em>${esc(clip(p.text, 300))}</em>`), P(esc(p.answer) || "[Your answer to this point, with record cites.]")));
    if (!kept.length) out.push(P("[Each new point and your answer.]"));
    out.push(P(`For these reasons and those in ${esc(party)}'s response, ${esc(party)} asks the Court to ${v.motionTitle ? `deny ${esc(v.motionTitle)}` : "rule in its favor on the pending motion"}.`));
    return out.join("");
  }
  function noticeHtml(caseData, i = 0, { party = "Plaintiff", appeal = state(caseData).appeal } = {}) {
    const v = state(caseData), a = v.authorities[Number(i)] || cleanAuth({});
    const cite = esc(a.cite) || "[citation]", when = a.decidedOn ? `, decided ${esc(a.decidedOn)}` : "";
    if (appeal) return [P("Under Federal Rule of Appellate Procedure 28(j), " + `${esc(party)} advises the Court of the following authority${when}: ${cite}.`),
      P(`It bears on ${esc(a.pages) || "[the pages of the brief or the point argued at oral argument]"}. ${esc(a.reason) || "[One or two sentences on how it bears on the issue.]"}`)].join("");
    return [P(`${esc(party)} gives notice of supplemental authority that came out after briefing${v.motionTitle ? ` on ${esc(v.motionTitle)}` : ""}: ${cite}${when}. A copy is attached.`),
      P(`It bears on ${esc(a.pages) || "[the pages or arguments of the briefing]"}. ${esc(a.reason) || "[One sentence on why it matters.]"}`)].join("");
  }

  return { KINDS, MAX_POINTS, LETTER_WORDS, exhibitsIn, citesIn, paragraphs, detectNew, state, set, findNew, addPoint, setPoint, removePoint, addAuthority, setAuthority, removeAuthority, wordCount, warnings, leaveHtml, surReplyHtml, noticeHtml };
});
