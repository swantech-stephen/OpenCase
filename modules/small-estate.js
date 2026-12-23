// Small estate (#821). When someone dies with a small estate, family can often collect bank accounts, a car or final
// wages with an affidavit or a short court process instead of full probate. This keeps the person who died, the heirs,
// each asset and its value, and which assets pass outside probate (a named beneficiary or joint owner), totals what
// counts against the state's limit, and computes the earliest date to use the affidavit. The limits change; each is a
// starting point to check. Kept as:
//
//   caseData.smallEstate = { state, name, diedOn, county, will: yes|no|unknown, heirs: [{ id, name, relation }],
//                            assets: [{ id, kind, description, holder, value (cents), outside, sentOn, receivedOn }] }
//
// Pure logic with no DOM code, shared by the browser (window.SmallEstate) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SmallEstate = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = c => `$${(Number(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => { if (v === "" || v == null) return 0; if (typeof v === "number") return Math.round(v); const n = Number(String(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
  const arr = v => (Array.isArray(v) ? v : []);

  // limit in cents; realCounts: real estate counts toward this limit (else it needs its own process); noWill: the
  // affidavit is only for an estate without a will
  const STATES = {
    CA: { name: "California", law: "Cal. Prob. Code § 13100", process: "Small estate affidavit (personal property)", limit: 20885000, waitDays: 40, realCounts: false, noWill: false, note: "Real estate has its own short process (§ 13200 or a petition under § 13151). The limit is adjusted every three years." },
    TX: { name: "Texas", law: "Tex. Est. Code ch. 205", process: "Small estate affidavit filed with the court", limit: 7500000, waitDays: 30, realCounts: false, noWill: true, note: "Only when there's no will; the limit excludes the homestead and exempt property, and the judge must approve the affidavit." },
    FL: { name: "Florida", law: "Fla. Stat. § 735.201", process: "Summary administration (court petition)", limit: 7500000, waitDays: 0, realCounts: true, noWill: false, note: "Available if the estate, less exempt property, is $75,000 or less, or the person died more than 2 years ago. Disposition without administration (§ 735.301) covers very small estates." },
    NC: { name: "North Carolina", law: "N.C. Gen. Stat. § 28A-25-1", process: "Collection by affidavit (filed with the clerk)", limit: 2000000, spouseLimit: 3000000, waitDays: 30, realCounts: false, noWill: false, note: "Personal property only; the limit is higher when the surviving spouse is the sole heir." },
    GA: { name: "Georgia", law: "O.C.G.A. §§ 53-2-40, 53-3-1, 7-1-239", process: "Petition for no administration, or year's support", limit: null, waitDays: 0, realCounts: true, noWill: false, note: "Georgia has no general small estate affidavit. Heirs who agree and have no unpaid debts can ask the probate court for an order that no administration is necessary; a spouse or minor children can ask for year's support. A bank may pay a small balance to family without a court order." },
    US: { name: "Another state", law: "the state's small estate law", process: "Small estate affidavit or summary procedure", limit: null, waitDays: 0, realCounts: false, noWill: false, note: "Most states have one; look up the current limit and waiting period." }
  };
  const KINDS = { bank: "Bank or credit union account", vehicle: "Car, truck or boat", wages: "Final wages or refund", personal: "Household goods or other personal property", real: "Real estate", retirement: "Retirement account or annuity", insurance: "Life insurance", other: "Other" };
  const RELATIONS = { spouse: "Spouse", child: "Child", parent: "Parent", sibling: "Brother or sister", grandchild: "Grandchild", other: "Other" };

  function read(caseData) {
    const t = caseData && caseData.smallEstate && typeof caseData.smallEstate === "object" ? caseData.smallEstate : {};
    return { state: STATES[t.state] ? t.state : "", name: str(t.name), diedOn: str(t.diedOn), county: str(t.county), will: ["yes", "no"].includes(t.will) ? t.will : "unknown", heirs: arr(t.heirs), assets: arr(t.assets) };
  }
  function store(caseData) {
    if (!caseData.smallEstate || typeof caseData.smallEstate !== "object") caseData.smallEstate = {};
    const t = caseData.smallEstate; t.heirs = arr(t.heirs); t.assets = arr(t.assets);
    return t;
  }
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    if (f.state && !STATES[f.state]) return { error: `State is one of: ${Object.keys(STATES).join(", ")}.` };
    if (f.diedOn && !ISO.test(str(f.diedOn))) return { error: "Date of death should be YYYY-MM-DD." };
    if (f.will && !["yes", "no", "unknown"].includes(f.will)) return { error: "Will is yes, no or unknown." };
    const t = store(caseData);
    for (const k of ["state", "name", "diedOn", "county", "will"]) if (f[k] !== undefined) t[k] = str(f[k]);
    return { estate: read(caseData) };
  }
  function addHeir(caseData, f = {}) {
    if (!str(f.name)) return { error: "Enter the heir's name." };
    const t = store(caseData), h = { id: nextId(t.heirs, "H"), name: str(f.name), relation: RELATIONS[f.relation] ? f.relation : "other" };
    t.heirs.push(h);
    return { heir: h };
  }
  function cleanAsset(f, base) {
    const a = { ...base };
    if (f.kind !== undefined) { if (!KINDS[f.kind]) return { error: `Kind is one of: ${Object.keys(KINDS).join(", ")}.` }; a.kind = f.kind; }
    for (const k of ["description", "holder"]) if (f[k] !== undefined) a[k] = str(f[k]);
    if (f.value !== undefined) { const c = cents(f.value); if (Number.isNaN(c) || c < 0) return { error: "Value should be a number, like 4,200.00." }; a.value = c; }
    if (f.outside !== undefined) a.outside = !(f.outside === false || f.outside === "false");
    for (const k of ["sentOn", "receivedOn"]) if (f[k] !== undefined) { if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` }; a[k] = str(f[k]); }
    return { asset: a };
  }
  function addAsset(caseData, f = {}) {
    if (!str(f.description) && !f.kind) return { error: "Describe the asset." };
    const r = cleanAsset({ kind: f.kind || "other", ...f }, { kind: "other", description: "", holder: "", value: 0, outside: ["insurance", "retirement"].includes(f.kind), sentOn: "", receivedOn: "" });
    if (r.error) return r;
    const t = store(caseData), a = { id: nextId(t.assets, "A"), ...r.asset };
    if (!a.description) a.description = KINDS[a.kind];
    t.assets.push(a);
    return { asset: a };
  }
  function updateAsset(caseData, id, f = {}) {
    const t = store(caseData), i = t.assets.findIndex(a => a.id === id);
    if (i < 0) return { error: `No asset ${id}.` };
    const r = cleanAsset(f, t.assets[i]);
    if (r.error) return r;
    t.assets[i] = r.asset;
    return { asset: r.asset };
  }
  function remove(caseData, list, id) {
    const t = store(caseData);
    if (!["heirs", "assets"].includes(list)) return false;
    const before = t[list].length; t[list] = t[list].filter(x => x.id !== id);
    return t[list].length !== before;
  }

  /** What counts toward the limit, the limit, and the earliest date */
  function review(caseData) {
    const t = read(caseData), s = STATES[t.state];
    const counted = t.assets.filter(a => !a.outside && (a.kind !== "real" || (s && s.realCounts)));
    const total = counted.reduce((n, a) => n + (a.value || 0), 0);
    const outside = t.assets.filter(a => a.outside).reduce((n, a) => n + (a.value || 0), 0);
    const spouseOnly = t.heirs.length === 1 && t.heirs[0].relation === "spouse";
    const limit = s ? (spouseOnly && s.spouseLimit ? s.spouseLimit : s.limit) : null;
    const earliest = s && t.diedOn && s.waitDays ? addDays(t.diedOn, s.waitDays) : t.diedOn || "";
    return { total, outside, limit, underLimit: limit == null ? null : total <= limit, earliest, real: t.assets.some(a => a.kind === "real" && !a.outside) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), s = STATES[t.state], r = review(caseData), out = [];
    if (!t.state) out.push("Pick the state where the person lived; its law decides the process.");
    if (!t.diedOn) out.push("Enter the date of death, and order several certified death certificates.");
    if (!t.heirs.length) out.push("List the heirs (spouse, children, and so on); most affidavits must name all of them.");
    if (s && r.underLimit === false) out.push(`What counts is ${money(r.total)}, over the ${money(r.limit)} limit in ${s.law}; a regular probate case may be needed.`);
    if (s && r.underLimit === true) out.push(`What counts is ${money(r.total)}, under the ${money(r.limit)} limit in ${s.law}.`);
    if (s && r.earliest && r.earliest > today && s.waitDays) out.push(`The affidavit can't be used until ${longDate(r.earliest)} (${s.waitDays} days after death).`);
    if (s && s.noWill && t.will === "yes") out.push(`${s.name}'s small estate affidavit is only for an estate without a will; ask the court about other options.`);
    if (t.will === "unknown") out.push("Find out whether there's a will; it can change who inherits and which process applies.");
    if (r.real && s && !s.realCounts) out.push("Real estate usually needs its own process; ask the clerk.");
    if (r.outside) out.push(`${money(r.outside)} passes outside probate (named beneficiary or joint owner); contact those companies directly with a death certificate.`);
    out.push("Debts, funeral costs and taxes may have to be paid first. Signing a false affidavit can make you personally responsible.");
    if (s) out.push(`${s.process} (${s.law}). ${s.note}`);
    return out;
  }

  function affidavitOutlineHtml(caseData) {
    const t = read(caseData), s = STATES[t.state] || STATES.US, r = review(caseData);
    return `<h2>Outline: ${esc(s.process.toLowerCase())}</h2>
<p><em>Use the court's or state's official form if there is one. This lists what such an affidavit usually covers.</em></p>
<ol>
<li><strong>The person who died:</strong> ${esc(t.name || "[name]")}, died ${esc(longDate(t.diedOn) || "[date]")}${t.county ? `, a resident of ${esc(t.county)} County` : ""}. A certified death certificate is attached.</li>
<li><strong>Time:</strong> at least ${s.waitDays || "[the required number of]"} days have passed since the death${r.earliest ? ` (on or after ${esc(longDate(r.earliest))})` : ""}.</li>
<li><strong>Will:</strong> ${t.will === "yes" ? "a will exists [describe, and whether it was probated]" : t.will === "no" ? "the person died without a will" : "[whether there is a will]"}. No probate or administration is pending.</li>
<li><strong>Value:</strong> the property subject to this affidavit is worth ${esc(money(r.total))}, not more than the limit in ${esc(s.law)}.</li>
<li><strong>Heirs:</strong><ul>${t.heirs.map(h => `<li>${esc(h.name)}, ${esc(RELATIONS[h.relation].toLowerCase())}</li>`).join("") || "<li>[each heir and relationship]</li>"}</ul></li>
<li><strong>Property:</strong><ul>${t.assets.filter(a => !a.outside).map(a => `<li>${esc(a.description)}${a.holder ? `, held by ${esc(a.holder)}` : ""}: ${esc(money(a.value))}</li>`).join("") || "<li>[each item]</li>"}</ul></li>
<li><strong>Request:</strong> that each holder pay or deliver the property to the persons entitled to it.</li>
<li>Signed under penalty of perjury, before a notary.</li>
</ol>
<p><em>Information, not legal advice.</em></p>`;
  }
  function assetLetterHtml(caseData, assetId, { name = "", date = todayIso() } = {}) {
    const t = read(caseData), a = t.assets.find(x => x.id === assetId);
    if (!a) return "";
    return `<p>${esc(longDate(date))}</p><p>${esc(a.holder || "[Bank, employer or agency]")}<br>[Address]</p>
<p><strong>Re: ${esc(a.description)} of ${esc(t.name || "[name]")}, deceased${t.diedOn ? ` ${esc(longDate(t.diedOn))}` : ""}</strong></p>
<p>${a.outside ? `I am a named beneficiary or joint owner of this ${esc(KINDS[a.kind].toLowerCase())}. A certified death certificate is enclosed. Please tell me what else you need to pay or transfer it.` : `Enclosed are a certified death certificate and the ${esc((STATES[t.state] || STATES.US).process.toLowerCase())}. Please pay or transfer this ${esc(KINDS[a.kind].toLowerCase())} as the affidavit directs, or tell me what else you need.`}</p>
<p>Sincerely,<br><br>${esc(name || "[Your name]")}<br>[Address and phone]</p>`;
  }
  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), s = STATES[t.state], r = review(caseData);
    if (!s || !s.waitDays || !r.earliest || r.earliest < today) return [];
    return [{ id: "small-estate-wait", type: "watch", kind: "small-estate", title: "Small estate affidavit can be used", due: r.earliest, rule: `${s.law}: ${s.waitDays} days after death`, steps: ["Get certified death certificates and the heirs' signatures."], servedOn: t.diedOn, method: "", count: 1, done: false }];
  }

  return { STATES, KINDS, RELATIONS, read, set, addHeir, addAsset, updateAsset, remove, review, warnings, affidavitOutlineHtml, assetLetterHtml, deadlineEntries, money };
});
