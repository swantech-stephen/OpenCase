// Deposition errata (issue #657): after a deposition, the witness may read the transcript and sign a sheet
// of changes within the review period (FRCP 30(e)(1); O.C.G.A. § 9-11-30(e)), if review was asked for before
// the deposition ended. This keeps the changes by page:line next to the original line, flags changes of
// substance (a yes to a no, a new date or number), and drafts the errata sheet and its signature.
// Pure logic shared by the browser and the tests.
//
//   Stored on the transcript: ex.deposition.errata = { reviewRequested, availableOn, days, changes: [{ page, line, change, reason }], signedOn }
//   DepoErrata.state / set / addChange / removeChange / original / isSubstantive / dueOn / missing / errataHtml / deadlineEntries
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DepoErrata = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const depos = () => (isNode ? require("./depositions") : self.Depositions);
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  const RULES = {
    US: { rule: "Fed. R. Civ. P. 30(e)(1)", days: 30, signature: "declaration" },
    GA: { rule: "O.C.G.A. § 9-11-30(e)", days: 30, signature: "notary" }
  };
  const law = l => RULES[str(l).toUpperCase()] || RULES.US;

  function state(ex) {
    const d = ex && ex.deposition;
    if (!d) return null;
    if (!d.errata || typeof d.errata !== "object") d.errata = {};
    const e = d.errata;
    if (!Array.isArray(e.changes)) e.changes = [];
    if (!(Number(e.days) > 0)) e.days = 30;
    return e;
  }

  function set(ex, fields = {}) {
    const e = state(ex);
    if (!e) return null;
    if ("reviewRequested" in fields) e.reviewRequested = !!fields.reviewRequested;
    for (const k of ["availableOn", "signedOn"]) if (k in fields) e[k] = iso(fields[k]);
    if ("days" in fields && Number(fields.days) > 0) e.days = Math.round(Number(fields.days));
    return e;
  }

  /** "42:7" or (42, 7) -> { page, line } */
  function ref(page, line) {
    if (line == null && /:/.test(str(page))) { const [p, l] = str(page).split(":"); return { page: Number(p), line: Number(l) }; }
    return { page: Number(page), line: Number(line) };
  }

  /** The transcript's words at page:line, or "" */
  function original(ex, page, line) {
    const r = ref(page, line);
    const hit = depos().lines(ex).find(l => l.page === r.page && l.line === r.line);
    return hit ? hit.text : "";
  }

  const NEG = /\b(no|not|never|didn'?t|don'?t|wasn'?t|weren'?t|isn'?t|haven'?t|hadn'?t|can'?t|cannot|won'?t|none|nobody|nothing)\b/i;
  const YES = /^\s*(yes|yeah|yep|correct|right)\b/i;
  const NO = /^\s*(no|nope|incorrect|wrong)\b/i;
  const nums = t => (str(t).match(/\d+(?:[.,:/-]\d+)*/g) || []).join(" ");
  const words = t => str(t).toLowerCase().match(/[a-z0-9']+/g) || [];

  /**
   * Whether the change alters what was said, not just how it was written: a yes becomes a no, a negation is
   * added or dropped, a number or date changes, or most of the words are new. Courts differ on whether
   * Rule 30(e) allows changes of substance; flagging them lets the user decide.
   */
  function isSubstantive(orig, change) {
    const a = str(orig), b = str(change);
    if (!a.trim() || !b.trim()) return false;
    if ((YES.test(a) && NO.test(b)) || (NO.test(a) && YES.test(b))) return true;
    if (NEG.test(a) !== NEG.test(b)) return true;
    if (nums(a) !== nums(b)) return true;
    const wa = new Set(words(a)), wb = words(b);
    if (!wb.length) return false;
    const fresh = wb.filter(w => !wa.has(w)).length;
    return fresh / wb.length > 0.5 && fresh >= 3;
  }

  function addChange(ex, { page, line, change, reason } = {}) {
    const e = state(ex);
    if (!e) return { error: "That exhibit isn't marked as a transcript." };
    const r = ref(page, line);
    if (!(r.page > 0) || !(r.line > 0)) return { error: "Give the page and line, like 42:7." };
    if (!str(change).trim()) return { error: "Write what the line should say." };
    if (!str(reason).trim()) return { error: "Give the reason for the change; the rule asks for one." };
    const item = { page: r.page, line: r.line, change: str(change).trim(), reason: str(reason).trim() };
    const at = e.changes.findIndex(c => c.page === item.page && c.line === item.line);
    if (at >= 0) e.changes[at] = item; else e.changes.push(item);
    e.changes.sort((x, y) => x.page - y.page || x.line - y.line);
    return { change: item, original: original(ex, item.page, item.line), substantive: isSubstantive(original(ex, item.page, item.line), item.change) };
  }

  function removeChange(ex, page, line) {
    const e = state(ex);
    if (!e) return false;
    const r = ref(page, line);
    const before = e.changes.length;
    e.changes = e.changes.filter(c => !(c.page === r.page && c.line === r.line));
    return e.changes.length < before;
  }

  /** Days run from when the officer says the transcript is available */
  function dueOn(ex) {
    const e = state(ex);
    return e && e.availableOn ? addDays(e.availableOn, e.days) : "";
  }

  function missing(ex) {
    const e = state(ex);
    if (!e) return ["Mark the exhibit as a transcript first."];
    const out = [];
    if (!e.reviewRequested) out.push("Review must be asked for before the deposition ends; if it wasn't, the witness may have no right to change the transcript.");
    if (!e.availableOn) out.push("Enter the date the court reporter said the transcript was available; the review period runs from it.");
    if (!e.changes.length) out.push("No changes entered. If the transcript is right, the witness can sign that it is.");
    const lines = depos().lines(ex);
    e.changes.forEach(c => { if (lines.length && !original(ex, c.page, c.line)) out.push(`Page ${c.page}, line ${c.line} isn't in the transcript's numbered lines; check the reference.`); });
    return out;
  }

  /** The errata sheet: each change by page:line with the original words and the reason, then the signature */
  function errataHtml(ex, { law: l = "US", caption = "", signer = "" } = {}) {
    const e = state(ex) || { changes: [] };
    const rule = law(l);
    const d = ex.deposition || {};
    const witness = signer || d.witness || "";
    const rows = e.changes.length ? e.changes.map(c => `<tr><td style="border:1px solid #000;padding:4px;">${c.page}</td><td style="border:1px solid #000;padding:4px;">${c.line}</td><td style="border:1px solid #000;padding:4px;">${esc(original(ex, c.page, c.line))}</td><td style="border:1px solid #000;padding:4px;">${esc(c.change)}</td><td style="border:1px solid #000;padding:4px;">${esc(c.reason)}</td></tr>`).join("")
      : `<tr><td colspan="5" style="border:1px solid #000;padding:4px;">No changes.</td></tr>`;
    const sig = rule.signature === "notary"
      ? `<p>Sworn to and subscribed before me this ____ day of __________, 20__.</p><p>______________________________<br>Notary Public</p>`
      : `<p>I declare under penalty of perjury that I have read the transcript of my deposition, and that it is true and correct with the changes listed above.</p>`;
    return `<div data-template="deposition-errata">${caption}
      <h2 style="text-align:center;">ERRATA SHEET AND SIGNATURE</h2>
      <p>Deposition of ${esc(witness)}${d.date ? `, taken ${esc(d.date)}` : ""}. Under ${esc(rule.rule)}, the witness has reviewed the transcript and makes the following changes, with the reason for each:</p>
      <table style="border-collapse:collapse;width:100%;font-size:11pt;"><thead><tr><th style="border:1px solid #000;padding:4px;">Page</th><th style="border:1px solid #000;padding:4px;">Line</th><th style="border:1px solid #000;padding:4px;">Reads</th><th style="border:1px solid #000;padding:4px;">Should read</th><th style="border:1px solid #000;padding:4px;">Reason</th></tr></thead><tbody>${rows}</tbody></table>
      ${sig}
      <p>Date: ${esc(e.signedOn || "____________")}</p>
      <p>______________________________<br>${esc(witness)}</p>
    </div>`;
  }

  /** The review deadline for each transcript under review and not yet signed */
  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    return depos().transcripts(caseData).map(ex => ({ ex, e: ex.deposition.errata })).filter(x => x.e && x.e.reviewRequested && x.e.availableOn && !x.e.signedOn)
      .map(({ ex, e }) => ({ ex, e, due: addDays(e.availableOn, Number(e.days) > 0 ? e.days : 30) })).filter(x => x.due >= today)
      .map(({ ex, e, due }) => ({ id: `errata-${ex.id}`, type: "discovery", kind: "errata", title: `Errata sheet: ${ex.deposition.witness}'s deposition`, due, rule: `${e.days} days after the transcript is available (Fed. R. Civ. P. 30(e)(1); O.C.G.A. § 9-11-30(e)); check your court's rules`, steps: ["Read the transcript; list changes by page and line, with a reason for each.", "Sign and return the sheet to the court reporter."], servedOn: e.availableOn, method: "", count: 1, done: false }));
  }

  return { RULES, state, set, addChange, removeChange, original, isSubstantive, dueOn, missing, errataHtml, deadlineEntries };
});
