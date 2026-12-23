// Important papers (#1090): a household index of the papers that are hard to replace and that someone else may need
// to find: birth certificates, passports, IDs, Social Security cards, deeds, vehicle titles, wills, powers of attorney,
// health care directives, insurance policies, account lists, tax returns, marriage and divorce papers, military
// discharge papers. For each: whose it is, where the original is kept, a scan (an exhibit), an expiration date and who
// should know where it is. Numbers are never kept in full: only the last four characters. Expirations feed the deadline
// list; the "If something happens to me" printout lists where everything is.
//
//   caseData.importantPapers = [{ id: P1, kind, whose, label, where, last4, expires, exhibitUid, tellWho, notes }]
//
// Pure logic with no DOM code, shared by the browser (window.ImportantPapers) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ImportantPapers = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const nextId = list => `P${list.reduce((m, y) => Math.max(m, Number(String(y.id).slice(1)) || 0), 0) + 1}`;
  /** Only the last four letters or digits of a number are kept */
  const last4 = v => str(v).replace(/[^A-Za-z0-9]/g, "").slice(-4);

  // renewBefore: days before expiry to start renewing (passports take weeks; many countries want 6 months left)
  const KINDS = {
    birth: { label: "Birth certificate" }, passport: { label: "Passport", expires: true, renewBefore: 270 }, id: { label: "Driver's license or ID", expires: true, renewBefore: 60 },
    ssn: { label: "Social Security card" }, deed: { label: "Deed" }, title: { label: "Vehicle title" }, will: { label: "Will or trust", core: true },
    poa: { label: "Power of attorney", core: true }, health: { label: "Health care directive", core: true }, insurance: { label: "Insurance policy", expires: true, renewBefore: 30 },
    accounts: { label: "List of accounts" }, tax: { label: "Tax returns" }, marriage: { label: "Marriage or divorce papers" }, military: { label: "Military discharge (DD-214)" },
    medical: { label: "Medical records or card", expires: true, renewBefore: 30 }, other: { label: "Other", expires: true, renewBefore: 30 }
  };
  const TAG = "important-papers";

  const readOne = x => ({ id: str(x.id), kind: KINDS[x.kind] ? x.kind : "other", whose: str(x.whose), label: str(x.label), where: str(x.where), last4: last4(x.last4),
    expires: date(x.expires), exhibitUid: str(x.exhibitUid), tellWho: str(x.tellWho), notes: str(x.notes) });
  function read(caseData) { return (caseData && Array.isArray(caseData.importantPapers) ? caseData.importantPapers : []).filter(x => x && x.id).map(readOne); }
  const save = (caseData, list) => { caseData.importantPapers = list; return list; };
  const FIELDS = ["whose", "label", "where", "tellWho", "notes", "exhibitUid"];
  const check = f => {
    if ("kind" in f && !KINDS[f.kind]) return `kind is one of ${Object.keys(KINDS).join(", ")}.`;
    if ("expires" in f && str(f.expires) && !ISO.test(str(f.expires))) return "expires should be YYYY-MM-DD.";
    return "";
  };
  const name = x => x.label || KINDS[x.kind].label;

  function add(caseData, f = {}) {
    const e = check(f); if (e) return { error: e };
    if (!f.kind && !str(f.label)) return { error: "Say what the paper is." };
    const list = read(caseData), x = readOne({ ...f, id: nextId(list), last4: f.number != null ? f.number : f.last4 });
    list.push(x); save(caseData, list); return { paper: x };
  }
  function update(caseData, id, f = {}) {
    const list = read(caseData), x = list.find(y => y.id === id); if (!x) return { error: `No paper ${id}.` };
    const e = check(f); if (e) return { error: e };
    for (const k of FIELDS) if (k in f) x[k] = str(f[k]);
    if ("kind" in f) x.kind = f.kind; if ("expires" in f) x.expires = date(f.expires);
    if ("number" in f || "last4" in f) x.last4 = last4("number" in f ? f.number : f.last4);
    save(caseData, list); return { paper: x };
  }
  function remove(caseData, id) {
    const list = read(caseData), out = list.filter(x => x.id !== id);
    if (out.length === list.length) return { error: `No paper ${id}.` }; save(caseData, out); return { removed: id };
  }

  function analysis(caseData, { today = todayIso() } = {}) {
    const list = read(caseData), people = [...new Set(list.map(x => x.whose).filter(Boolean))];
    const renewBy = x => (x.expires && KINDS[x.kind].renewBefore ? addDays(x.expires, -KINDS[x.kind].renewBefore) : x.expires);
    return { count: list.length, people, scanned: list.filter(x => x.exhibitUid).length, noPlace: list.filter(x => !x.where).map(x => x.id),
      expired: list.filter(x => x.expires && x.expires < today).map(x => x.id), renewNow: list.filter(x => x.expires && x.expires >= today && renewBy(x) <= today).map(x => x.id),
      missingCore: Object.keys(KINDS).filter(k => KINDS[k].core && !list.some(x => x.kind === k)), renewBy };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const list = read(caseData), A = analysis(caseData, { today }), out = [], byId = id => list.find(x => x.id === id);
    if (!list.length) out.push("Start with the papers that are hardest to replace: birth certificates, passports, Social Security cards, deeds, titles and a will.");
    for (const id of A.expired) { const x = byId(id); out.push(`${name(x)}${x.whose ? ` (${x.whose})` : ""} expired ${x.expires}.`); }
    for (const id of A.renewNow) { const x = byId(id); out.push(`${name(x)}${x.whose ? ` (${x.whose})` : ""} expires ${x.expires}. Start renewing now${x.kind === "passport" ? "; many countries won't let you in with less than six months left" : ""}.`); }
    if (A.noPlace.length) out.push(`${A.noPlace.length} paper${A.noPlace.length === 1 ? " doesn't say" : "s don't say"} where the original is kept.`);
    if (list.length && A.missingCore.length) out.push(`Not listed yet: ${A.missingCore.map(k => KINDS[k].label.toLowerCase()).join(", ")}. If you have them, add where they are; if not, it may be worth asking about them.`);
    if (list.length && A.scanned < list.length) out.push(`${list.length - A.scanned} of ${list.length} have no scan. A copy helps replace a lost original.`);
    out.push("Keep originals somewhere safe from fire and water, and make sure someone you trust knows where. Don't write full account or ID numbers here; only the last four are kept.");
    return out;
  }

  /** "If something happens to me": what each paper is, where it is and who knows, grouped by place; numbers masked */
  function printoutHtml(caseData, { owner = "", today = todayIso() } = {}) {
    const list = read(caseData), places = [...new Set(list.map(x => x.where || "Place not written down"))];
    return `<h3>Where my important papers are${owner ? `: ${esc(owner)}` : ""}</h3><p>${longDate(today)}</p>`
      + (list.length ? places.map(pl => `<h4>${esc(pl)}</h4><ul>${list.filter(x => (x.where || "Place not written down") === pl).map(x => `<li>${esc(name(x))}${x.whose ? `, ${esc(x.whose)}` : ""}${x.last4 ? ` (ending ${esc(x.last4)})` : ""}${x.expires ? `, expires ${longDate(x.expires)}` : ""}${x.tellWho ? `. Knows where: ${esc(x.tellWho)}` : ""}${x.notes ? `. ${esc(x.notes)}` : ""}</li>`).join("")}</ul>`).join("") : "<p>[No papers listed yet.]</p>")
      + "<p>This list says where papers are kept. It is not a will and does not give anyone authority to act.</p>";
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const A = analysis(caseData, { today });
    return read(caseData).filter(x => x.expires && x.expires >= today).map(x => ({ type: "deadline", kind: "important-papers", servedOn: "", method: "", count: 1, done: false,
      id: `papers-${x.id}`, title: `Renew: ${name(x)}${x.whose ? ` (${x.whose})` : ""}`, due: A.renewBy(x), rule: `Expires ${x.expires}${KINDS[x.kind].renewBefore ? `; start ${KINDS[x.kind].renewBefore} days ahead` : ""}`, steps: ["Start the renewal and update the expiration date here."] }));
  }

  return { KINDS, TAG, read, add, update, remove, analysis, warnings, printoutHtml, deadlineEntries, last4 };
});
