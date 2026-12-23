// Reply brief (#647): after we file a motion and they oppose it, answer each point they made. Splits their response
// into its arguments, sets each beside the part of our motion it attacks, suggests facts (with record cites) and
// authorities already in the case for the answer, and drafts the reply within a page limit. Pure logic, shared with
// the tests; the window is open-reply-brief.js.
//
//   caseData.replyBriefs = [{ id, theirRef, theirTitle, ourDraftId, servedOn, replyDays, pageLimit, filedOn,
//                             points: [{ id, heading, text, section, decision: "answer"|"concede"|"skip", answer, facts: [idx], authorities: [label] }] }]
//
//   ReplyBrief.splitArguments(text) -> [{ heading, text }]
//   ReplyBrief.sections(html) -> [{ heading, text }]         (our motion's parts)
//   ReplyBrief.matchSection(point, sections) -> index or -1
//   ReplyBrief.suggest(caseData, point, { ourText }) -> { facts: [{ index, cite, text }], authorities: [label] }
//   ReplyBrief.create / find / list / setPoint / dueOn / estimatePages / draftHtml / deadlineEntries
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ReplyBrief = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const auth = () => (isNode ? require("./authorities") : self.Authorities);
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const clip = (t, n) => { const s = str(t).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const TAG = /#\[([^\]]+)\]/g;
  const MAX_POINTS = 30;
  const DECISIONS = { answer: "Answer it", concede: "Concede", skip: "Not worth answering" };

  // Words that carry no meaning for matching
  const STOP = new Set("a an and are as at be been but by can could did do does for from had has have he her his i if in into is it its may me might must my no not of on or our shall she should so such than that the their them then there these they this those to under upon us was we were what when where which who will with would you your plaintiff plaintiffs defendant defendants court motion response brief argument respectfully therefore further also any all each".split(" "));
  const words = t => str(t).toLowerCase().replace(/#\[[^\]]*\]/g, " ").match(/[a-z][a-z'-]{2,}/g) || [];
  const bag = t => new Set(words(t).filter(w => !STOP.has(w)).map(w => w.replace(/(?:ing|ed|es|s)$/, "")));
  const overlap = (a, b) => { if (!a.size || !b.size) return 0; let n = 0; a.forEach(w => { if (b.has(w)) n++; }); return n / Math.sqrt(a.size * b.size); };

  // A heading line: "I. ARGUMENT", "A. Plaintiff's requests are overbroad", "1. The ...", "ARGUMENT AND CITATION OF AUTHORITY"
  const HEAD_MARK = /^\s*(?:[IVXL]{1,5}|[A-Z])[.)]\s+\S/;
  const HEAD_NUM = /^\s*\d{1,2}[.)]\s+\S/;
  const HEAD_CAPS = /^[A-Z][A-Z0-9 ,;:'’&\-().]{6,120}$/;
  const isHeading = l => l.length <= 170 && (HEAD_CAPS.test(l) || HEAD_MARK.test(l) || (HEAD_NUM.test(l) && l.length <= 120 && !/[,;:]$/.test(l)));
  const SKIP_HEAD = /^\s*(?:(?:[IVXL]{1,5}|[A-Z]|\d{1,2})[.)]\s+)?(?:introduction|conclusion|certificate of service|table of (?:contents|authorities)|respectfully submitted|prayer for relief|statement of (?:the )?facts|background|procedural history|legal standard|standard of review|argument(?: and citation (?:of|to) authorit(?:y|ies))?|in the .* court.*|civil action.*|case no.*)\s*[.:]?\s*$/i;

  /** Their response, split into the points it makes: [{ heading, text }] */
  function splitArguments(text) {
    const lines = str(text).replace(/\r/g, "").split("\n");
    const out = [];
    let cur = null;
    const flush = () => { if (cur && cur.text.trim().length > 40 && !SKIP_HEAD.test(cur.heading)) out.push({ heading: clip(cur.heading, 160), text: clip(cur.text, 4000) }); };
    for (const line of lines) {
      const l = line.trim();
      if (!l) { if (cur) cur.text += "\n"; continue; }
      if (isHeading(l)) {
        flush();
        cur = { heading: l.replace(/\s+/g, " "), text: "" };
      } else if (cur) cur.text += ` ${l}`;
    }
    flush();
    if (out.length >= 2) return out.slice(0, MAX_POINTS);
    // No headings: paragraphs of some length, each a point
    return str(text).split(/\n\s*\n/).map(p => p.replace(/\s+/g, " ").trim()).filter(p => p.length > 120 && !SKIP_HEAD.test(p))
      .slice(0, MAX_POINTS).map(p => ({ heading: clip(p.split(/(?<=[.!?])\s/)[0], 140), text: clip(p, 4000) }));
  }

  /** Our motion's parts, from its HTML or text: [{ heading, text }] */
  function sections(html) {
    const text = str(html).replace(/<\/(p|div|h[1-6]|li|tr)>/gi, "\n").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'");
    const parts = splitArguments(text);
    return parts.length ? parts : (text.trim() ? [{ heading: "Our motion", text: clip(text, 4000) }] : []);
  }

  /** The part of our motion this point attacks (best word overlap), or -1 */
  function matchSection(point, secs) {
    const b = bag(`${point.heading} ${point.heading} ${point.text}`);
    let best = -1, score = 0.08;
    (secs || []).forEach((s, i) => { const v = overlap(b, bag(`${s.heading} ${s.heading} ${s.text}`)); if (v > score) { score = v; best = i; } });
    return best;
  }

  /** Facts (with their record cites) and authorities from the case that bear on the point */
  function suggest(caseData, point, { ourText = "", max = 4 } = {}) {
    const b = bag(`${point.heading} ${point.text}`);
    const facts = (caseData.timeline || []).map((t, index) => ({ index, t })).filter(({ t }) => t && t.event)
      .map(({ index, t }) => ({ index, score: overlap(b, bag(t.event)) + (/admit/i.test(str(t.status)) ? 0.05 : 0) + ([...str(t.event).matchAll(TAG)].length ? 0.03 : 0), t }))
      .filter(x => x.score > 0.1).sort((a, b2) => b2.score - a.score).slice(0, max)
      .map(({ index, t }) => ({ index, date: str(t.date), status: str(t.status), cite: [...str(t.event).matchAll(TAG)].map(m => m[1]).join("; "), text: clip(str(t.event).replace(TAG, ""), 300) }));
    const A = auth();
    const seen = new Set();
    const pool = [];
    const add = (label, ctx) => { const k = label.toLowerCase(); if (!seen.has(k)) { seen.add(k); pool.push({ label, ctx }); } else { const e = pool.find(x => x.label.toLowerCase() === k); if (e) e.ctx += ` ${ctx}`; } };
    // Each authority our motion cites, with the words of the part of the motion it's cited in
    if (A && ourText) sections(ourText).forEach(sec => A.find(`${sec.heading}\n${sec.text}`).forEach(a => add(a.label, `${sec.heading} ${sec.text}`)));
    (Array.isArray(caseData.statutes) ? caseData.statutes : []).forEach(s => s && s.citation && add(str(s.citation), `${str(s.title)} ${str(s.text || s.summary)}`));
    const theirs = A ? A.find(point.text).map(a => a.label) : [];
    const authorities = pool.map(p => ({ label: p.label, score: overlap(b, bag(p.ctx)) })).filter(p => p.score > 0.12).sort((a, b2) => b2.score - a.score).slice(0, max).map(p => p.label);
    return { facts, authorities, theirAuthorities: theirs };
  }

  const list = caseData => (Array.isArray(caseData.replyBriefs) ? caseData.replyBriefs : (caseData.replyBriefs = []));
  const find = (caseData, id) => list(caseData).find(r => r.id === id) || null;

  /** Starts a reply from their response's text and our motion's HTML; returns { reply } */
  function create(caseData, { theirRef = "", theirTitle = "", theirText = "", ourDraftId = "", ourHtml = "", servedOn = "", replyDays = 14, pageLimit = 15, points = null } = {}) {
    const given = Array.isArray(points) ? points.map(p => ({ heading: clip(p.heading || p.text, 160), text: clip(p.text || p.heading, 4000) })).filter(p => p.text) : null;
    const split = given && given.length ? given.slice(0, MAX_POINTS) : splitArguments(theirText);
    if (!split.length) return { error: "Couldn't find their arguments. Pick their response, or add the points yourself." };
    const secs = sections(ourHtml);
    const n = list(caseData).reduce((m, r) => Math.max(m, Number(str(r.id).replace(/\D/g, "")) || 0), 0) + 1;
    const reply = {
      id: `RB${n}`, theirRef: str(theirRef), theirTitle: clip(theirTitle || theirRef || "Their response", 200), ourDraftId: str(ourDraftId),
      servedOn: iso(servedOn), replyDays: Math.max(1, Math.min(60, Number(replyDays) || 14)), pageLimit: Math.max(1, Math.min(100, Number(pageLimit) || 15)), filedOn: "",
      sections: secs.map(s => ({ heading: s.heading, text: clip(s.text, 600) })),
      points: split.map((p, i) => {
        const s = suggest(caseData, p, { ourText: ourHtml });
        return { id: `P${i + 1}`, heading: p.heading, text: p.text, section: matchSection(p, secs), decision: "answer", answer: "", facts: [], authorities: s.authorities.slice(0, 1), theirAuthorities: s.theirAuthorities };
      })
    };
    list(caseData).push(reply);
    return { reply };
  }

  function set(caseData, id, fields = {}) {
    const r = find(caseData, id);
    if (!r) return { error: `No reply ${id}.` };
    ["servedOn", "filedOn"].forEach(k => { if (k in fields) r[k] = iso(fields[k]); });
    if ("replyDays" in fields) r.replyDays = Math.max(1, Math.min(60, Number(fields.replyDays) || 14));
    if ("pageLimit" in fields) r.pageLimit = Math.max(1, Math.min(100, Number(fields.pageLimit) || 15));
    return { reply: r };
  }

  function setPoint(caseData, id, pointId, fields = {}) {
    const r = find(caseData, id);
    const p = r && r.points.find(x => x.id === pointId);
    if (!p) return { error: `No point ${pointId} in ${id}.` };
    if ("decision" in fields && DECISIONS[fields.decision]) p.decision = fields.decision;
    if ("answer" in fields) p.answer = str(fields.answer).trim().slice(0, 8000);
    if ("section" in fields) p.section = Math.max(-1, Math.min((r.sections || []).length - 1, Number(fields.section)));
    if ("facts" in fields) { const n = (caseData.timeline || []).length; p.facts = [...new Set((fields.facts || []).map(Number).filter(i => Number.isInteger(i) && i >= 0 && i < n))]; }
    if ("authorities" in fields) p.authorities = [...new Set((fields.authorities || []).map(str).map(s => s.trim()).filter(Boolean))].slice(0, 12);
    return { point: p };
  }

  const dueOn = r => (r && r.servedOn ? addDays(r.servedOn, r.replyDays || 14) : "");
  /** Double-spaced pages, at about 250 words a page */
  const estimatePages = html => Math.max(1, Math.ceil(words(str(html).replace(/<[^>]+>/g, " ")).length / 250));

  /** What's left before drafting: [text] */
  function missing(r) {
    const out = [];
    (r.points || []).forEach(p => { if (p.decision === "answer" && !p.answer && !(p.facts || []).length && !(p.authorities || []).length) out.push(`${p.id} (${clip(p.heading, 60)}): write the answer, or pick facts or authorities for it.`); });
    return out;
  }

  const factLine = (caseData, i) => {
    const t = (caseData.timeline || [])[i];
    if (!t) return "";
    const cites = [...str(t.event).matchAll(TAG)].map(m => m[1]);
    const text = clip(str(t.event).replace(TAG, ""), 400).replace(/\s+([.,;])/g, "$1");
    return `${esc(text)}${/admit/i.test(str(t.status)) ? ` (admitted${t.response ? `: ${esc(clip(t.response, 120))}` : ""})` : ""}${cites.length ? ` (${cites.map(esc).join("; ")})` : ""}`;
  };

  /** The reply's body (inside the caption and signature the page adds) */
  function draftHtml(caseData, id, { role = "Plaintiff", other = "Defendant" } = {}) {
    const r = find(caseData, id);
    if (!r) return "";
    const pp = t => `<p style="text-indent: 36pt;">${t}</p>`;
    const h = t => `<p style="font-weight: bold;">${t}</p>`;
    const answered = r.points.filter(p => p.decision === "answer");
    const conceded = r.points.filter(p => p.decision === "concede");
    const auths = [...new Set(answered.flatMap(p => p.authorities || []))];
    const parts = [pp(`${esc(role)} files this reply to ${esc(other)}'s ${esc(r.theirTitle)}. ${esc(other)}'s response does not overcome the grounds for the motion, for the reasons below.`)];
    answered.forEach((p, i) => {
      const sec = r.sections && r.sections[p.section];
      parts.push(h(`${String.fromCharCode(65 + (i % 26))}. As to ${esc(other)}'s point: ${esc(p.heading.replace(/^\s*(?:[IVXL]{1,5}|[A-Z]|\d{1,2})[.)]\s+/, "").replace(/\.$/, ""))}`));
      parts.push(pp(`${esc(other)} argues: "${esc(clip(p.text, 300))}"${sec ? ` This goes to the part of the motion headed "${esc(clip(sec.heading, 100))}."` : ""}`));
      if (p.answer) parts.push(pp(esc(p.answer)));
      const facts = (p.facts || []).map(i2 => factLine(caseData, i2)).filter(Boolean);
      if (facts.length) parts.push(pp(`The record shows: ${facts.join(" ")}`));
      if ((p.authorities || []).length) parts.push(pp(`See ${p.authorities.map(esc).join("; ")}.`));
      if (!p.answer && !facts.length && !(p.authorities || []).length) parts.push(pp("[Answer this point.]"));
    });
    if (conceded.length) parts.push(pp(`${esc(role)} does not contest ${conceded.length === 1 ? "the point" : "the points"} headed ${conceded.map(p => `"${esc(clip(p.heading, 80))}"`).join(", ")}, which ${conceded.length === 1 ? "does" : "do"} not change the result on the motion.`));
    parts.push(h("CONCLUSION"));
    parts.push(pp(`For these reasons and those in the motion, ${esc(role)} asks the Court to grant the motion.`));
    const toa = auths.length >= 3 ? `<p style="font-weight: bold; text-align: center;">TABLE OF AUTHORITIES</p><ul>${auths.sort((a, b) => a.localeCompare(b)).map(a => `<li>${esc(a)}</li>`).join("")}</ul>` : "";
    return toa + parts.join("");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    return list(caseData).filter(r => r.servedOn && !r.filedOn).map(r => ({ r, due: dueOn(r) })).filter(x => x.due >= today)
      .map(({ r, due }) => ({ id: `reply-${r.id}`, type: "motion", kind: "reply", title: `Reply to ${clip(r.theirTitle, 60)}`, due, rule: `${r.replyDays} days from service, as entered; check your court's local rules`, steps: [`Page limit as entered: ${r.pageLimit}.`, "Entered by you; check the local rules."], servedOn: r.servedOn, method: "", count: 1, done: false }));
  }

  return { DECISIONS, MAX_POINTS, splitArguments, sections, matchSection, suggest, list, find, create, set, setPoint, dueOn, estimatePages, missing, draftHtml, deadlineEntries };
});
