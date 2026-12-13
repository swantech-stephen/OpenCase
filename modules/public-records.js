// Public records research (issue #217): where to look up a person or organization in People, CourtListener and
// OpenCorporates results turned into plain rows, and the findings saved on the person with their source and date.
// No data brokers: only courts, official registries and plain web searches the user opens themselves.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PublicRecords = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const enc = encodeURIComponent;
  const ORG_WORDS = /\b(llc|l\.l\.c|inc|incorporated|corp|corporation|company|co|lp|llp|pc|pllc|ltd|bank|trust|association|partners|group|holdings|properties|management)\b\.?/i;

  const isOrganization = person => person?.role === "Organization" || ORG_WORDS.test(str(person?.name));

  /** Where to look: lookups shown in place (api) first, then searches the user opens in a new tab */
  function sources(person, { state = "" } = {}) {
    const name = str(person?.name);
    if (!name) return [];
    const q = `"${name}"`;
    const where = state ? ` ${state}` : "";
    const inWhere = state ? ` in ${state}` : "";
    const web = query => `https://www.google.com/search?q=${enc(query)}`;
    const out = [
      { id: "dockets", group: "Courts", label: "Federal court cases (CourtListener / RECAP)", api: true, url: `https://www.courtlistener.com/?q=${enc(q)}&type=r&order_by=dateFiled%20desc` },
      { id: "opinions", group: "Courts", label: "Court opinions naming them (CourtListener)", url: `https://www.courtlistener.com/?q=${enc(q)}&type=o&order_by=dateFiled%20desc` },
      { id: "pacer", group: "Courts", label: "PACER Case Locator (all federal courts, needs a PACER account)", url: "https://pcl.uscourts.gov/pcl/index.jsf" },
      { id: "state-courts", group: "Courts", label: `State court records${inWhere} (web search)`, url: web(`${q}${where} court case search`) }
    ];
    if (isOrganization(person)) {
      out.push(
        { id: "companies", group: "Business", label: "Company registrations, officers and registered agent (OpenCorporates)", api: true, url: `https://opencorporates.com/companies?q=${enc(name)}` },
        { id: "sos", group: "Business", label: `Secretary of State business search${inWhere} (web search)`, url: web(`${where.trim() || ""} Secretary of State business entity search ${q}`.trim()) },
        { id: "ucc", group: "Business", label: `UCC filings${inWhere} (web search)`, url: web(`${q}${where} UCC filing search`) },
        { id: "sec", group: "Business", label: "SEC filings (EDGAR)", url: `https://www.sec.gov/cgi-bin/browse-edgar?company=${enc(name)}&owner=include&count=40` }
      );
    }
    out.push(
      { id: "property", group: "Property", label: `Property and tax records${inWhere} (web search)`, url: web(`${q}${where} county property tax assessor records`) },
      { id: "license", group: "Licenses", label: `Professional licenses${inWhere} (web search)`, url: web(`${q}${where} professional license lookup`) }
    );
    // Social accounts and public posts (issue #279): plain site searches the user opens; nothing is scraped
    [["facebook.com", "Facebook"], ["instagram.com", "Instagram"], ["x.com", "X (Twitter)"], ["linkedin.com", "LinkedIn"],
      ["tiktok.com", "TikTok"], ["youtube.com", "YouTube"], ["reddit.com", "Reddit"]].forEach(([site, label]) =>
      out.push({ id: `social-${site.split(".")[0]}`, group: "Social", label, url: web(`site:${site} ${q}`) }));
    return out;
  }

  /** The Internet Archive's list of saved copies of a page (archived pages, including ones since deleted) */
  function archiveUrl(url) {
    return /^https?:\/\//.test(str(url)) ? `https://web.archive.org/web/*/${str(url)}` : "";
  }

  /** CourtListener's v4 search for dockets naming a party */
  function docketSearchPath(name) {
    const q = str(name).replace(/"/g, "").slice(0, 200);
    if (!q) return "";
    const p = new URLSearchParams({ q: `"${q}"`, type: "r", order_by: "dateFiled desc" });
    return `/api/rest/v4/search/?${p}`;
  }

  function normalizeDockets(json, site = "https://www.courtlistener.com") {
    const rows = Array.isArray(json?.results) ? json.results : [];
    return {
      count: Number(json?.count) || rows.length,
      results: rows.slice(0, 20).map(r => ({
        caseName: str(r.caseName || r.case_name) || "(no case name)",
        court: str(r.court || r.court_citation_string || r.court_id),
        docketNumber: str(r.docketNumber || r.docket_number),
        dateFiled: str(r.dateFiled || r.date_filed).slice(0, 10),
        dateTerminated: str(r.dateTerminated || r.date_terminated).slice(0, 10),
        parties: (Array.isArray(r.party) ? r.party : []).map(str).filter(Boolean).slice(0, 8),
        url: (() => { const u = str(r.docket_absolute_url || r.absolute_url); return u ? (/^https?:/.test(u) ? u : site + u) : ""; })()
      }))
    };
  }

  function normalizeCompanies(json) {
    const rows = json?.results?.companies || [];
    return {
      count: Number(json?.results?.total_count) || rows.length,
      results: rows.slice(0, 20).map(({ company: c = {} }) => ({
        name: str(c.name),
        number: str(c.company_number),
        jurisdiction: str(c.jurisdiction_code).replace(/^us_/, "").toUpperCase(),
        status: str(c.current_status),
        type: str(c.company_type),
        incorporated: str(c.incorporation_date),
        address: str(c.registered_address_in_full),
        agent: str(c.agent_name),
        agentAddress: str(c.agent_address),
        url: str(c.opencorporates_url)
      }))
    };
  }

  const docketTitle = d => `${d.caseName}${d.docketNumber ? `, No. ${d.docketNumber}` : ""}${d.court ? ` (${d.court}` : ""}${d.dateFiled ? `${d.court ? ", " : " ("}filed ${d.dateFiled}` : ""}${d.court || d.dateFiled ? ")" : ""}`;
  const docketSummary = d => [d.dateTerminated ? `Closed ${d.dateTerminated}.` : "Open or no close date listed.", d.parties.length ? `Parties: ${d.parties.join("; ")}.` : ""].filter(Boolean).join(" ");
  const companyTitle = c => `${c.name}${c.jurisdiction ? ` (${c.jurisdiction}` : ""}${c.number ? `${c.jurisdiction ? ", " : " ("}No. ${c.number}` : ""}${c.jurisdiction || c.number ? ")" : ""}`;
  const companySummary = c => [c.status && `Status: ${c.status}.`, c.type && `Type: ${c.type}.`, c.incorporated && `Formed ${c.incorporated}.`,
    c.agent && `Registered agent: ${c.agent}${c.agentAddress ? `, ${c.agentAddress}` : ""}.`, c.address && `Registered address: ${c.address}.`].filter(Boolean).join(" ");

  const records = person => (Array.isArray(person.records) ? person.records : (person.records = []));

  /** Saves a finding on the person (once per source URL): { finding, added } or { error } */
  function addFinding(person, { kind = "note", source = "", title = "", summary = "", url = "", exhibit = "", at } = {}) {
    if (!person) return { error: "Person not found." };
    const clean = { kind: str(kind).slice(0, 20) || "note", source: str(source).slice(0, 80), title: str(title).slice(0, 300), summary: str(summary).slice(0, 1000),
      url: /^https?:\/\//.test(str(url)) ? str(url).slice(0, 1000) : "", exhibit: str(exhibit).slice(0, 40) };
    if (!clean.title) return { error: "A finding needs a title." };
    const list = records(person);
    const same = clean.url && list.find(r => r.url === clean.url);
    if (same) { if (clean.exhibit) same.exhibit = clean.exhibit; return { finding: same, added: false }; }
    const finding = { id: `rec-${Date.now().toString(36)}-${list.length}`, ...clean, at: at || new Date().toISOString() };
    list.push(finding);
    return { finding, added: true };
  }

  function removeFinding(person, id) {
    const list = records(person);
    const i = list.findIndex(r => r.id === id);
    if (i >= 0) list.splice(i, 1);
    return i >= 0;
  }

  /** One-paragraph summary of other lawsuits found for the person */
  function otherCasesText(name, dockets) {
    const n = dockets?.count || 0;
    if (!n) return `No federal cases naming "${name}" were found on CourtListener. State and county courts aren't covered there.`;
    const list = dockets.results.slice(0, 10).map(d => `- ${docketTitle(d)}. ${docketSummary(d)}`).join("\n");
    return `${n} federal case${n === 1 ? "" : "s"} on CourtListener name "${name}"${n > dockets.results.length ? ` (the ${dockets.results.length} most recent below)` : ""}:\n${list}\nA name match isn't proof it's the same person or company: check the parties and addresses.`;
  }

  return { isOrganization, sources, docketSearchPath, normalizeDockets, normalizeCompanies, docketTitle, docketSummary, companyTitle, companySummary, addFinding, removeFinding, otherCasesText, archiveUrl };
});
