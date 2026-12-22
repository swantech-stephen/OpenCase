// People and organizations (issue #126): one list of who is in the case (parties, witnesses, counsel, experts), with
// where each is mentioned. Pure logic shared by the browser and the tests.
//
//   caseData.people = [{ id, name, role, organization, contact, aliases: [], notes, proposed }]
//   People.mentions(caseData, person) -> { exhibits: [{ label, pages }], events: [{ number, date, text }], discovery: [...] }
//   People.fromCaseInfo(caseData)     -> proposals for the parties and counsel named in the case details
//   People.possiblyPrivileged(caseData) -> exhibits that mention someone marked as counsel
//   People.witnessListHtml / personsWithKnowledge -> for documents and interrogatory answers
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.People = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const ROLES = ["Party", "Witness", "Counsel", "Expert", "Organization", "Other"];
  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const side = () => (isNode ? require("./party-side") : self.PartySide);
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const clip = (v, n) => { const s = str(v).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

  let seq = 0;
  const newId = () => `per-${Date.now().toString(36)}-${(seq++).toString(36)}`;

  function list(caseData) {
    if (!Array.isArray(caseData.people)) caseData.people = [];
    return caseData.people;
  }
  const kept = caseData => list(caseData).filter(p => !p.proposed);

  const norm = s => str(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  /** Adds a person, or returns the one already listed under that name or alias: { person, added } or { error } */
  function add(caseData, { name, role, organization, contact, aliases, notes, proposed = false } = {}) {
    const clean = clip(name, 120);
    if (!clean) return { error: "A name is needed." };
    const same = list(caseData).find(p => [p.name, ...(p.aliases || [])].some(n => norm(n) === norm(clean)));
    if (same) return { person: same, added: false };
    const person = {
      id: newId(), name: clean,
      role: ROLES.includes(role) ? role : "Other",
      organization: clip(organization, 120), contact: clip(contact, 300),
      aliases: (Array.isArray(aliases) ? aliases : str(aliases).split(/[;,]/)).map(a => clip(a, 80)).filter(Boolean),
      notes: clip(notes, 500), proposed: Boolean(proposed)
    };
    list(caseData).push(person);
    return { person, added: true };
  }

  /** The names to look for: the name, its aliases, and the last name when it is distinctive enough */
  const SURNAME_STOP = new Set("jr sr ii iii iv esq md phd the and llc inc corp company group bank city county state office department".split(" "));
  // Worked out once per person, until their name, aliases or organization change, or the list of people does
  const needlesOf = new WeakMap();
  function needles(person, caseData) {
    if (!person || typeof person !== "object") return [];
    const sig = `${person.name}\u0001${(person.aliases || []).join("\u0002")}\u0001${person.organization || ""}\u0001${caseData ? kept(caseData).map(p => `${p.id}:${p.name}`).join("\u0002") : ""}`;
    const had = needlesOf.get(person);
    if (had && had.sig === sig) return had.value;
    const value = needlesNow(person, caseData);
    needlesOf.set(person, { sig, value });
    return value;
  }
  function needlesNow(person, caseData) {
    const names = [person.name, ...(person.aliases || [])].map(norm).filter(n => n.length >= 3);
    // "Carol Diaz" is also "Diaz" (Ms. Diaz, DIAZ:) and "Diaz Carol" (Diaz, Carol), unless the case has another Diaz
    const words = norm(person.name).split(" ").filter(w => !SURNAME_STOP.has(w));
    if (words.length >= 2 && !person.organization && !/\b(llc|inc|corp|co|company|ltd|lp|llp|pc|pa|bank|city|county|state)\b/.test(norm(person.name))) {
      const last = words[words.length - 1];
      const shared = caseData && kept(caseData).some(p => p !== person && p.id !== person.id && norm(p.name).split(" ").includes(last));
      if (last.length >= 4 && !shared) names.push(last);
      names.push(`${last} ${words.slice(0, -1).join(" ")}`);
    }
    return [...new Set(names)];
  }
  const mentionsText = (text, words) => { const t = ` ${norm(text)} `; return words.some(w => t.includes(` ${w} `)); };
  // The People window looks for every person on every page: the page's text is made plain once and kept with the
  // page object (rebuilt when its text changes), not once per person. 60 people on 1,900 pages took about 6 seconds.
  const plainOf = new WeakMap();
  // Kept with each page, fact and discovery item: its text made plain, and for each name already looked for whether
  // it is there (#1332). The witness list, the trial notebook, disclosures and the rest all ask the same question;
  // the first one pays for the search and the others read the answer. A text that changes starts over.
  function mentionsIn(holder, a, b, c, words) {
    let m = plainOf.get(holder);
    if (!m || m.a !== a || m.b !== b || m.c !== c) {
      m = { a, b, c, plain: ` ${norm(`${a || ""} ${b || ""} ${c || ""}`)} `, hits: new Map() };
      plainOf.set(holder, m);
    }
    for (const w of words) {
      let hit = m.hits.get(w);
      if (hit === undefined) { hit = m.plain.includes(` ${w} `); m.hits.set(w, hit); }
      if (hit) return true;
    }
    return false;
  }

  /** Where a person is named. With { exhibits }, only those exhibits are looked at (not the facts or discovery). */
  function mentions(caseData, person, { exhibits = null } = {}) {
    const words = needles(person, caseData);
    const out = { exhibits: [], events: [], discovery: [] };
    if (!words.length) return out;
    (exhibits || docs().exhibits(caseData)).forEach(ex => {
      const pages = [];
      (ex.pages || []).forEach((p, i) => { if (p && typeof p === "object" && mentionsIn(p, p.rawText, p.textExtract, p.extractedText, words)) pages.push(i + 1); });
      if (pages.length || mentionsText(`${ex.userDescription || ""} ${ex.description || ""}`, words)) out.exhibits.push({ label: ex.id, pages });
    });
    if (exhibits) return out;
    (caseData.timeline || []).forEach((e, i) => {
      if (e && typeof e === "object" && mentionsIn(e, e.event || e.description, e.response, undefined, words)) out.events.push({ number: i + 1, date: str(e.date), text: clip(e.event || e.description, 120) });
    });
    const role = caseData.partyRole;
    [["interrogatories", "Interrogatory"], ["documentRequests", "Request for production"]].forEach(([key, word]) => {
      const seen = { ours: 0, theirs: 0 };
      (caseData[key] || []).forEach(item => {
        const ours = side().isOurs(item, role);
        const n = Number(item.number) > 0 ? Number(item.number) : seen[ours ? "ours" : "theirs"] + 1;
        seen[ours ? "ours" : "theirs"] = n;
        if (mentionsIn(item, item.text, item.response, undefined, words)) out.discovery.push({ label: `${ours ? "Our" : "Their"} ${word} ${n}`, text: clip(item.response || item.text, 120) });
      });
    });
    return out;
  }

  /**
   * The people as the agent reads them. Without a name, each list of mentions is cut to the first `max` with a count
   * (a party is named on most pages of a large case: the full lists ran to half a megabyte). With a name, that
   * person (or the people whose name or alias contains it) with every mention.
   */
  function forAgent(caseData, name = "", { max = 8 } = {}) {
    const q = norm(name);
    const names = p => [p.name, ...(p.aliases || [])].map(norm);
    const exact = q ? list(caseData).filter(p => names(p).includes(q)) : [];
    const people = exact.length ? exact : list(caseData).filter(p => !q || names(p).some(n => n.includes(q)));
    // A long list of people: counts only, so the whole list still fits in what a small model can read
    const keep = people.length > 30 ? 0 : people.length > 12 ? Math.min(max, 3) : max;
    const some = items => (q || items.length <= keep ? items : [...items.slice(0, keep), `and ${items.length - keep} more (ask for this person by name for all of them)`]);
    return people.map(p => {
      const m = mentions(caseData, p);
      return {
        name: p.name, role: p.role, organization: p.organization, contact: p.contact, alsoCalled: p.aliases, whatTheyKnow: p.notes,
        ...(p.proposed ? { proposed: true } : {}),
        mentionedIn: {
          exhibits: some(m.exhibits.map(e => `${e.label}${e.pages.length ? `, Pg ${e.pages.join(", ")}` : ""}`)),
          facts: some(m.events.map(e => `Fact ${e.number}`)),
          discovery: some(m.discovery.map(d => d.label)),
          ...(q ? {} : { counts: { exhibits: m.exhibits.length, facts: m.events.length, discovery: m.discovery.length } })
        }
      };
    });
  }

  /** Proposals for the parties and counsel the case details name, that aren't listed yet */
  function fromCaseInfo(caseData) {
    const info = caseData.caseInfo || {};
    const found = [];
    const push = (name, role, organization = "", contact = "", aliases = []) => {
      const n = clip(name, 120);
      if (n && !found.some(f => norm(f.name) === norm(n))) found.push({ name: n, role, organization, contact, aliases });
    };
    // A side with one party is "Plaintiff" or "Defendant" in the chronology and discovery, so that is an alias too
    [["plaintiff", "Plaintiff"], ["defendant", "Defendant"]].forEach(([key, word]) => {
      const names = str(info[key]).split(/\s*(?:[;,]|\band\b|&)\s*/).map(n => n.trim()).filter(Boolean);
      names.forEach(n => push(n, "Party", "", word, names.length === 1 ? [word] : []));
    });
    push(info.counselName, "Counsel", info.counselFirm, [info.filerAddress, info.filerPhone, info.filerEmail].filter(Boolean).join(", "));
    const serve = str(info.serveOnName).replace(/,.*$/, "");
    if (serve && /\b(esq|attorney|counsel|law)\b/i.test(info.serveOnName)) push(serve, "Counsel", "", str(info.serveOnAddress).replace(/\n/g, ", "));
    return found.filter(f => !list(caseData).some(p => [p.name, ...(p.aliases || [])].some(n => norm(n) === norm(f.name))));
  }

  /** Exhibits mentioning someone listed as counsel: [{ label, counsel: [names] }] (a hint for the privilege log) */
  function possiblyPrivileged(caseData) {
    const counsel = kept(caseData).filter(p => p.role === "Counsel");
    const byLabel = new Map();
    counsel.forEach(p => mentions(caseData, p).exhibits.forEach(e => {
      if (!byLabel.has(e.label)) byLabel.set(e.label, []);
      byLabel.get(e.label).push(p.name);
    }));
    return [...byLabel].map(([label, names]) => ({ label, counsel: names }));
  }

  const describeOne = p => [p.name, p.organization, p.contact].filter(Boolean).join(", ");

  /** "Persons with knowledge" for an interrogatory answer: each witness or party, how to reach them, and what they know */
  function personsWithKnowledge(caseData) {
    return kept(caseData).filter(p => ["Party", "Witness", "Expert"].includes(p.role)).map(p => {
      const m = mentions(caseData, p);
      const about = m.events.slice(0, 3).map(e => `${e.date ? `${e.date}: ` : ""}${e.text}`).join("; ");
      const line = `${describeOne(p)} (${p.role.toLowerCase()})${p.notes ? `: ${p.notes}` : about ? `: knowledge of ${about}` : ""}`;
      return /[.!?…]$/.test(line) ? line : `${line}.`;
    });
  }

  /** The witness list as an HTML table: name, role, contact, and the subjects of the testimony */
  function witnessListHtml(caseData) {
    const cell = "border: 1px solid #000; padding: 4pt 6pt; vertical-align: top; text-align: left;";
    const rows = kept(caseData).filter(p => ["Party", "Witness", "Expert"].includes(p.role)).map((p, i) => {
      const m = mentions(caseData, p);
      const subject = p.notes || m.events.slice(0, 3).map(e => e.text).join("; ") || "[subject of testimony]";
      return `<tr><td style="${cell}">${i + 1}</td><td style="${cell}"><strong>${esc(p.name)}</strong>${p.organization ? `<br>${esc(p.organization)}` : ""}</td><td style="${cell}">${esc(p.role)}${p.role === "Expert" ? " (expert)" : ""}</td><td style="${cell}">${esc(p.contact)}</td><td style="${cell}">${esc(subject)}</td></tr>`;
    }).join("");
    return `<table data-witness-list style="width: 100%; border-collapse: collapse; font-size: 10pt; line-height: 1.3;">
      <thead><tr>${["No.", "Name", "Role", "Contact", "Expected testimony"].map(h => `<th style="${cell}">${h}</th>`).join("")}</tr></thead>
      <tbody>${rows}</tbody></table>`;
  }

  return { ROLES, list, kept, add, needles, mentions, forAgent, fromCaseInfo, possiblyPrivileged, personsWithKnowledge, witnessListHtml };
});
