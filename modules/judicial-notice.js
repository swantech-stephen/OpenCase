// Judicial notice (#520): facts a court can accept without a witness because they come from sources whose accuracy
// can't reasonably be questioned (court records, government records, official weather data, maps) or are generally
// known. This suggests candidates from the case's exhibits (web captures, court records), keeps the list of facts
// to ask about, marks the chronology facts they cover, and drafts the request, citing each exhibit with its address,
// capture time and SHA-256.
//
//   caseData.judicialNotice = { facts: [{ id: "JN1", text, exhibit, kind, factIndexes: [] }] }
//   a chronology fact covered by one gets fact.judicialNotice = "JN1"
//
// Pure logic, no DOM code; shared with Node.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.JudicialNotice = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const RULES = {
    US: { cite: "Fed. R. Evid. 201", b: "Rule 201(b)", c: "Rule 201(c)(2)" },
    GA: { cite: "O.C.G.A. § 24-2-201", b: "O.C.G.A. § 24-2-201(b)", c: "O.C.G.A. § 24-2-201(c)(2)" }
  };
  const rulesOf = law => RULES[law === "GA" ? "GA" : "US"];

  // Kinds of source, how to recognize one, and why a court may notice it
  const KINDS = {
    court: { label: "Court records", test: /(^|\.)(uscourts\.gov|courts?\.[a-z.]+|[a-z]+courts?\.(gov|us|org)|gaappeals\.us|gasupreme\.us|pacer\.gov)$|\b(docket|clerk of court|case summary|register of actions|court records?)\b/i,
      why: "Courts may take notice of their own records and those of other courts, to show what was filed and when (not that what a filing says is true)." },
    weather: { label: "Official weather records", test: /(^|\.)(weather\.gov|noaa\.gov|ncei\.noaa\.gov|ncdc\.noaa\.gov)$|\b(national weather service|noaa|climatological data)\b/i,
      why: "Official National Weather Service and NOAA records of past weather are routinely noticed." },
    map: { label: "Maps and distances", test: /(^|\.)(maps\.google\.com|maps\.apple\.com|openstreetmap\.org|earth\.google\.com)$|google\.[a-z.]+\/maps|\b(driving distance|map of)\b/i,
      why: "Geographic facts such as locations and distances can be noticed from reliable maps; some courts want an official source or a stipulation." },
    calendar: { label: "Dates and calendars", test: /\b(day of the week|was a (monday|tuesday|wednesday|thursday|friday|saturday|sunday)|federal holiday|daylight saving)\b/i,
      why: "Calendar facts (what day of the week a date fell on, holidays) are generally known and easily checked." },
    government: { label: "Government records", test: /(^|\.)([a-z0-9-]+\.)*(gov|mil)$|(^|\.)state\.[a-z]{2}\.us$|\b(secretary of state|department of|county assessor|tax assessor|public records?)\b/i,
      why: "Public records and information on official government websites are generally treated as sources whose accuracy can't reasonably be questioned." }
  };

  const hostOf = url => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
  const exLabel = (ex, i) => str(ex.id) || `Exhibit ${i + 1}`;
  const exText = ex => [ex.name, ex.userDescription, ex.description, ...(ex.pages || []).slice(0, 3).map(p => str(p && p.rawText).slice(0, 1500))].map(str).join(" ");

  /** The kind of source an exhibit is, or "" */
  function kindOf(ex) {
    const url = ex.capture ? str(ex.capture.finalUrl || ex.capture.url) : str(ex.sourceUrl);
    const host = hostOf(url);
    const full = url.replace(/^https?:\/\//, "");
    for (const [k, d] of Object.entries(KINDS)) if (host && (d.test.test(host) || d.test.test(full))) return k;
    const text = exText(ex);
    for (const [k, d] of Object.entries(KINDS)) if (k !== "map" && d.test.test(text)) return k;
    return "";
  }

  /** Exhibits that could support judicial notice: [{ exhibit, name, kind, label, why, url, at, sha256 }] */
  function suggestions(caseData, exhibits) {
    const used = new Set(list(caseData).map(f => f.exhibit));
    return (exhibits || []).map((ex, i) => ({ ex, i })).map(({ ex, i }) => {
      const kind = kindOf(ex);
      if (!kind) return null;
      const c = ex.capture || {};
      const primary = (c.files || []).find(f => !f.manifest) || null;
      return { exhibit: exLabel(ex, i), name: str(ex.name), kind, label: KINDS[kind].label, why: KINDS[kind].why,
        url: str(c.finalUrl || c.url || ex.sourceUrl), at: str(c.at), sha256: primary ? str(primary.sha256) : "", requested: used.has(exLabel(ex, i)) };
    }).filter(Boolean);
  }

  function state(caseData) {
    const s = caseData.judicialNotice && typeof caseData.judicialNotice === "object" && !Array.isArray(caseData.judicialNotice) ? caseData.judicialNotice : {};
    if (!Array.isArray(s.facts)) s.facts = [];
    caseData.judicialNotice = s;
    return s;
  }
  const list = caseData => state(caseData).facts;
  const find = (caseData, id) => list(caseData).find(f => str(f.id).toLowerCase() === str(id).toLowerCase()) || null;

  /** The chronology facts this one covers get a mark, so trial prep knows they need no witness */
  function syncMarks(caseData) {
    const tl = Array.isArray(caseData.timeline) ? caseData.timeline : [];
    tl.forEach(t => { if (t && typeof t === "object") delete t.judicialNotice; });
    for (const f of list(caseData)) for (const i of f.factIndexes || []) if (tl[i] && typeof tl[i] === "object") tl[i].judicialNotice = f.id;
  }

  function add(caseData, { text, exhibit = "", kind = "", factIndexes = [] } = {}) {
    const t = str(text);
    if (!t) return { error: "State the fact to be noticed, in one sentence." };
    if (!exhibit) return { error: "Name the exhibit that is the source." };
    const tl = Array.isArray(caseData.timeline) ? caseData.timeline : [];
    const n = list(caseData).reduce((m, f) => Math.max(m, Number(str(f.id).replace(/\D/g, "")) || 0), 0) + 1;
    const f = { id: `JN${n}`, text: t, exhibit: str(exhibit), kind: KINDS[kind] ? kind : "",
      factIndexes: [...new Set((factIndexes || []).map(Number).filter(i => Number.isInteger(i) && i >= 0 && i < tl.length))] };
    list(caseData).push(f);
    syncMarks(caseData);
    return { fact: f };
  }

  function remove(caseData, id) {
    const s = state(caseData);
    const before = s.facts.length;
    s.facts = s.facts.filter(f => str(f.id).toLowerCase() !== str(id).toLowerCase());
    syncMarks(caseData);
    return s.facts.length < before;
  }

  /** Chronology facts that mention the exhibit (#[Exhibit 3]) — likely the ones a notice of it would cover */
  function factsCiting(caseData, exhibit) {
    const tl = Array.isArray(caseData.timeline) ? caseData.timeline : [];
    const re = new RegExp(`#\\[${str(exhibit).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\b[^\\]]*)?\\]`, "i");
    return tl.map((t, i) => ({ t, i })).filter(({ t }) => t && typeof t === "object" && re.test(str(t.event))).map(({ i }) => i);
  }

  /** The request's body (between the caption and the signature) */
  function requestBody(caseData, { law = "US", filer = "The undersigned", exhibits = [] } = {}) {
    const R = rulesOf(law);
    const facts = list(caseData);
    const info = {};
    (exhibits || []).forEach((ex, i) => { info[exLabel(ex, i)] = ex; });
    const p = t => `<p style="text-indent: 0.5in;">${t}</p>`;
    const source = f => {
      const ex = info[f.exhibit];
      const c = (ex && ex.capture) || {};
      const primary = (c.files || []).find(x => !x.manifest);
      const bits = [esc(f.exhibit)];
      if (c.finalUrl || c.url) bits.push(`retrieved from ${esc(c.finalUrl || c.url)}`);
      if (c.at) bits.push(`captured ${esc(str(c.at).replace("T", " ").slice(0, 19))} UTC`);
      if (primary && primary.sha256) bits.push(`SHA-256 ${esc(primary.sha256)}`);
      return bits.join(", ");
    };
    const kinds = [...new Set(facts.map(f => f.kind).filter(Boolean))];
    return p(`${esc(filer)} asks the Court to take judicial notice of the facts below under ${esc(R.cite)}. Each is not subject to reasonable dispute because it can be accurately and readily determined from sources whose accuracy cannot reasonably be questioned (${esc(R.b)}). Under ${esc(R.c)}, the court must take judicial notice if a party requests it and the court is supplied with the necessary information; a copy of each source is attached.`)
      + `<ol>${facts.map(f => `<li style="margin-bottom: 8pt;">${esc(f.text.replace(/\.?$/, "."))} (Source: ${source(f)}.)</li>`).join("")}</ol>`
      + (kinds.length ? kinds.map(k => p(`${esc(KINDS[k].label)}: ${esc(KINDS[k].why)}`)).join("") : "")
      + p(`${esc(filer)} asks only that the Court notice the facts stated, not the truth of any other matter in the sources.`)
      + `<p><strong>Attached:</strong> ${[...new Set(facts.map(f => f.exhibit))].map(esc).join(", ")}.</p>`;
  }

  return { RULES, rulesOf, KINDS, kindOf, suggestions, state, list, find, add, remove, syncMarks, factsCiting, requestBody };
});
