// Proceed under a pseudonym (#712). Some cases involve matters so sensitive (sexual assault, medical or mental-health
// conditions, a minor, risk of retaliation) that a party asks to proceed as "Jane Doe". Courts presume parties are
// named (Fed. R. Civ. P. 10(a)) and weigh the need for privacy against the public's interest in open courts; the
// factors vary by circuit. Records the sensitive matter and the harm, weighs the common factors, finds the true name
// in drafts, and drafts the motion and a sealed notice of the true name. Pure logic shared with the tests; the window
// is open-pseudonym.js.
//   caseData.pseudonym = { name, trueName, matters: [key], harm, theyKnow, public, filedOn, outcome }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Pseudonym = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const plain = html => str(html).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ");

  const MATTERS = {
    sexual: "Sexual assault, abuse or sexual matters",
    medical: "A medical condition (for example HIV or reproductive health)",
    mental: "Mental-health treatment or diagnosis",
    minor: "I am (or the party is) a minor",
    retaliation: "Risk of physical harm, harassment or retaliation",
    illegal: "I would have to admit conduct that could be illegal",
    government: "The case challenges a government action",
    other: "Something else very personal"
  };
  const PHRASE = { sexual: "sexual assault or abuse", medical: "a private medical condition", mental: "mental-health treatment", minor: "a minor party",
    retaliation: "a real risk of harm or retaliation if the party's identity is disclosed", illegal: "facts that could require admitting possibly unlawful conduct",
    government: "a challenge to government action", other: "matters of a highly personal nature" };
  const KNOWS = { yes: "Yes, they know who I am", no: "No", unsure: "Not sure" };
  const OUTCOMES = { "": "Not decided yet", granted: "Granted", denied: "Denied", partial: "Granted in part (for example, until trial)" };
  /** The factors most courts weigh, with what the answers say about each. */
  const FACTORS = [
    { id: "intimacy", label: "The matter is highly sensitive and personal", for: v => ["sexual", "medical", "mental"].some(m => v.matters.includes(m)) },
    { id: "harm", label: "Disclosure risks physical or mental harm or retaliation", for: v => v.matters.includes("retaliation") || !!v.harm },
    { id: "minor", label: "A minor is involved", for: v => v.matters.includes("minor") },
    { id: "illegal", label: "It would require admitting possibly illegal conduct", for: v => v.matters.includes("illegal") },
    { id: "government", label: "The defendant is the government (less harm to a private reputation)", for: v => v.matters.includes("government") },
    { id: "prejudice", label: "The other side already knows the identity, so there's no unfairness to them", for: v => v.theyKnow === "yes", against: v => v.theyKnow === "no" },
    { id: "public", label: "The identity hasn't already been made public", for: v => v.public === false, against: v => v.public === true }
  ];

  /** Read-only: never adds caseData.pseudonym just by looking. */
  function state(caseData) {
    const v = caseData && caseData.pseudonym && typeof caseData.pseudonym === "object" ? caseData.pseudonym : {};
    return { name: str(v.name) || "Jane Doe", trueName: str(v.trueName), matters: (Array.isArray(v.matters) ? v.matters : []).filter(m => MATTERS[m]),
      harm: str(v.harm), theyKnow: KNOWS[v.theyKnow] ? v.theyKnow : "unsure", public: typeof v.public === "boolean" ? v.public : null,
      filedOn: iso(v.filedOn), outcome: OUTCOMES[v.outcome] != null ? v.outcome || "" : "" };
  }
  function set(caseData, f = {}) {
    const v = state(caseData);
    if ("name" in f) v.name = str(f.name).slice(0, 80) || "Jane Doe";
    if ("trueName" in f) v.trueName = str(f.trueName).slice(0, 200);
    if (Array.isArray(f.matters)) v.matters = [...new Set(f.matters.filter(m => MATTERS[m]))];
    if ("harm" in f) v.harm = str(f.harm).slice(0, 4000);
    if (KNOWS[f.theyKnow]) v.theyKnow = f.theyKnow;
    if ("public" in f) v.public = f.public === true || f.public === "true" ? true : f.public === false || f.public === "false" ? false : null;
    if ("filedOn" in f) v.filedOn = iso(f.filedOn);
    if ("outcome" in f && OUTCOMES[f.outcome] != null) v.outcome = f.outcome;
    caseData.pseudonym = v;
    return v;
  }
  function toggleMatter(caseData, key, on) {
    const v = state(caseData);
    if (!MATTERS[key]) return v;
    return set(caseData, { matters: on ? [...v.matters, key] : v.matters.filter(m => m !== key) });
  }

  /** Each factor: "for" (favors a pseudonym), "against", or "open" */
  function weigh(caseData) {
    const v = state(caseData);
    return FACTORS.map(f => ({ id: f.id, label: f.label, result: f.for(v) ? "for" : f.against && f.against(v) ? "against" : "open" }));
  }

  /** Drafts that still contain the true name (whole words, case-insensitive), with a count of mentions. */
  function mentions(caseData) {
    const v = state(caseData);
    if (v.trueName.length < 3) return [];
    const re = new RegExp(`\\b${v.trueName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}\\b`, "gi");
    return (Array.isArray(caseData.drafts) ? caseData.drafts : []).map(d => ({ id: d.id, title: str(d.title) || "Untitled", count: (plain(d.html).match(re) || []).length })).filter(d => d.count);
  }

  /** Replaces the true name with the pseudonym in every draft's text (not inside tags). Returns the number of replacements. */
  function replaceInDrafts(caseData) {
    const v = state(caseData);
    if (v.trueName.length < 3) return 0;
    const re = new RegExp(`\\b${v.trueName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}\\b`, "gi");
    let n = 0;
    for (const d of Array.isArray(caseData.drafts) ? caseData.drafts : []) {
      d.html = str(d.html).replace(/(<[^>]*>)|([^<]+)/g, (all, tag, text) => tag || text.replace(re, () => { n++; return esc(v.name); }));
    }
    return n;
  }

  function warnings(caseData, { law: l = "US" } = {}) {
    const v = state(caseData), out = [], w = weigh(caseData), ga = str(l).toUpperCase() === "GA";
    if (!v.matters.length) out.push("Pick what makes the case sensitive. Embarrassment or harm to reputation alone is usually not enough.");
    if (!v.harm) out.push("Describe the specific harm disclosure would cause (for example, threats received, a doctor's opinion on the effect, loss of a job). Specific facts, ideally in a sworn declaration, carry more weight than general worries.");
    const forN = w.filter(f => f.result === "for").length, against = w.filter(f => f.result === "against");
    if (against.length) out.push(`Weighs against: ${against.map(f => f.label.toLowerCase()).join("; ")}.`);
    if (v.matters.length && forN < 2) out.push("Only one factor favors a pseudonym so far; courts grant these motions sparingly. Consider whether sealing particular exhibits or a protective order would be enough.");
    if (!v.filedOn) out.push("File the motion with or before your first filing. Until the court rules, some courts require the true name to be filed under seal; ask the clerk.");
    const m = mentions(caseData);
    if (m.length) out.push(`Your true name still appears in ${m.length} draft${m.length === 1 ? "" : "s"}: ${m.map(d => `${d.title} (${d.count})`).join(", ")}. Replace it with ${v.name} and redact exhibits (Case → Find private details).`);
    if (v.matters.includes("minor")) out.push("Fed. R. Civ. P. 5.2(a) already requires a minor's initials instead of a full name in federal filings.");
    out.push(ga ? "In Georgia courts, ask the clerk about the court's practice; sealing and limiting access to records follows Uniform Superior Court Rule 21." : "The factors differ by circuit (for example, 11th Cir.: Plaintiff B v. Francis, 631 F.3d 1310 (2011); 2d Cir.: Sealed Plaintiff v. Sealed Defendant, 537 F.3d 185 (2008)). Check your circuit's test and local rules.");
    out.push("This is information, not legal advice.");
    return out;
  }

  const P = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
  function motionHtml(caseData, { party = "Plaintiff", law = "US" } = {}) {
    const v = state(caseData), w = weigh(caseData).filter(f => f.result === "for"), ga = str(law).toUpperCase() === "GA";
    const out = [P(`${esc(party)} asks leave to proceed in this case under the pseudonym "${esc(v.name)}" and for an order that ${esc(party)}'s true name be filed under seal and not disclosed in the public record.`)];
    out.push(P(`1. This case concerns ${v.matters.length ? v.matters.map(m => PHRASE[m]).join("; ") : "[the sensitive matter]"}.`));
    out.push(P(`2. Disclosure of ${esc(party)}'s identity would cause harm beyond ordinary embarrassment: ${esc(v.harm) || "[the specific harm, supported by a declaration]"}`));
    if (w.length) out.push(P(`3. The factors courts weigh favor a pseudonym here: ${w.map(f => esc(f.label.charAt(0).toLowerCase() + f.label.slice(1))).join("; ")}.`));
    out.push(P(`${w.length ? 4 : 3}. Proceeding under a pseudonym will not prejudice ${/defendant/i.test(party) ? "Plaintiff" : "Defendant"}${v.theyKnow === "yes" ? ", who already knows " + esc(party) + "'s identity" : ""}. ${esc(party)} will disclose the true name to the Court under seal and to the other parties subject to a protective order.`));
    out.push(P(`${esc(party)} recognizes the presumption that parties are named${ga ? "" : " (Fed. R. Civ. P. 10(a))"} and the public's interest in open proceedings, and asks only that the name be withheld; the filings themselves remain public.`));
    out.push(P(`For these reasons, ${esc(party)} asks the Court to grant leave to proceed as "${esc(v.name)}" and to direct that ${esc(party)}'s true name be filed under seal.`));
    return out.join("");
  }
  function noticeHtml(caseData, { party = "Plaintiff" } = {}) {
    const v = state(caseData);
    return [P(`FILED UNDER SEAL. ${esc(party)}, proceeding as "${esc(v.name)}", gives notice to the Court that ${esc(party)}'s true name is ${esc(v.trueName) || "[true name]"}.`),
      P(`This notice is filed under seal with the motion to proceed under a pseudonym and should not be placed on the public docket.`)].join("");
  }

  return { MATTERS, KNOWS, OUTCOMES, FACTORS, state, set, toggleMatter, weigh, mentions, replaceInDrafts, warnings, motionHtml, noticeHtml };
});
