// Content takedown (#847). Getting something removed from a website or app: intimate images shared without consent,
// a fake account impersonating someone, a copied photo or post (copyright), harassing posts, or personal information
// posted to cause harm. Each item keeps its link, platform, kind, when it was found, whether it was captured first, the
// report reference and dates; drafts a DMCA notice, an impersonation report, an intimate image removal request and a
// follow-up. Kept as:
//
//   caseData.contentTakedown = { name, email, phone, address, items: [{ id, url, platform, kind, description,
//     foundOn, capturedOn, reportedOn, reportRef, removedOn, workDescription, workUrl, minor: bool }] }
//
// Pure logic with no DOM code, shared by the browser (window.ContentTakedown) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ContentTakedown = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const id = () => Math.random().toString(36).slice(2, 10);

  const KINDS = {
    intimate: { label: "Intimate image shared without consent", route: "Report it to the platform as non-consensual intimate imagery. Under the federal TAKE IT DOWN Act, covered platforms must remove it within 48 hours of a valid request. StopNCII.org can help block copies on participating sites without you sending the image.", waitDays: 2 },
    impersonation: { label: "Fake account pretending to be me", route: "Use the platform's impersonation report. Most ask for a photo of a government ID; send only what the form asks for, through the form.", waitDays: 7 },
    copyright: { label: "My photo, video or writing copied", route: "Send a DMCA takedown notice to the site's designated agent (often a form or an email on its copyright page; the U.S. Copyright Office keeps a directory of agents). It must have the six elements in 17 U.S.C. § 512(c)(3).", waitDays: 10 },
    harassment: { label: "Harassing or threatening posts", route: "Report each post under the platform's harassment or threats policy. Threats of violence can also be reported to police; save them first.", waitDays: 7 },
    doxxing: { label: "My private information posted (address, phone, ID numbers)", route: "Report it as private information posted without consent. Search engines also take removal requests for some personal information in results.", waitDays: 7 },
    other: { label: "Other", route: "Find the platform's report form for the closest policy, and keep the confirmation.", waitDays: 7 }
  };
  const TEXT = ["name", "email", "phone", "address"];
  const ITEM_TEXT = ["url", "platform", "description", "reportRef", "workDescription", "workUrl"];
  const ITEM_DATES = ["foundOn", "capturedOn", "reportedOn", "removedOn"];

  function readItem(x) {
    const out = { id: str(x.id), kind: KINDS[x.kind] ? x.kind : "other", minor: !!x.minor };
    ITEM_TEXT.forEach(k => { out[k] = str(x[k]); });
    ITEM_DATES.forEach(k => { out[k] = ISO.test(str(x[k])) ? str(x[k]) : ""; });
    return out;
  }
  function read(caseData) {
    const t = caseData && caseData.contentTakedown && typeof caseData.contentTakedown === "object" ? caseData.contentTakedown : {};
    const out = { items: (Array.isArray(t.items) ? t.items : []).filter(x => x && typeof x === "object").map(readItem) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    return out;
  }
  const store = c => { if (!c.contentTakedown || typeof c.contentTakedown !== "object") c.contentTakedown = {}; return c.contentTakedown; };
  const bool = v => v === true || v === "yes" || v === "true";
  function set(caseData, f = {}) {
    const t = store(caseData);
    for (const k of TEXT) if (f[k] !== undefined) t[k] = str(f[k]);
    return { record: read(caseData) };
  }
  function checkItem(f) {
    if (f.kind && !KINDS[f.kind]) return `Kind is one of: ${Object.keys(KINDS).join(", ")}.`;
    for (const k of ITEM_DATES) if (f[k] && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    return "";
  }
  function addItem(caseData, f = {}) {
    if (!str(f.url) && !str(f.description)) return { error: "Give the link, or describe where it is." };
    const bad = checkItem(f); if (bad) return { error: bad };
    const t = store(caseData); if (!Array.isArray(t.items)) t.items = [];
    const x = { id: id(), kind: f.kind || "other", minor: bool(f.minor) };
    ITEM_TEXT.concat(ITEM_DATES).forEach(k => { x[k] = str(f[k]); });
    t.items.push(x);
    return { item: readItem(x) };
  }
  function updateItem(caseData, iid, f = {}) {
    const x = (store(caseData).items || []).find(i => i && i.id === iid);
    if (!x) return { error: "No such item." };
    const bad = checkItem(f); if (bad) return { error: bad };
    ITEM_TEXT.concat(ITEM_DATES, ["kind"]).forEach(k => { if (f[k] !== undefined) x[k] = str(f[k]); });
    if (f.minor !== undefined) x.minor = bool(f.minor);
    return { item: readItem(x) };
  }
  function removeItem(caseData, iid) {
    const t = store(caseData), n = (t.items || []).length;
    t.items = (t.items || []).filter(x => x && x.id !== iid);
    return t.items.length < n ? { ok: true } : { error: "No such item." };
  }

  // When to follow up if a reported item is still up
  function followUpBy(item) { return item.reportedOn && !item.removedOn ? addDays(item.reportedOn, KINDS[item.kind].waitDays) : ""; }
  function status(item, today = todayIso()) {
    if (item.removedOn) return "removed";
    if (!item.reportedOn) return item.capturedOn ? "captured" : "found";
    return followUpBy(item) <= today ? "overdue" : "reported";
  }
  function totals(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = { found: 0, captured: 0, reported: 0, overdue: 0, removed: 0 };
    t.items.forEach(i => { out[status(i, today)]++; });
    return { ...out, count: t.items.length };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), w = [];
    if (t.items.some(i => i.minor)) w.push("If the person shown was under 18, report it to the National Center for Missing & Exploited Children (CyberTipline, report.cybertip.org). NCMEC's Take It Down service can help remove it. Do not download, copy or send the image to anyone, including as evidence; describe it and record the link instead.");
    if (t.items.some(i => !i.capturedOn && !i.removedOn && !i.minor)) w.push("Capture first, then report: once it's removed, it may be hard to prove it was there. Take a screenshot showing the link and the date, or use Capture a web page. Write each one in the Incident journal.");
    if (t.items.some(i => i.kind === "intimate")) w.push("A request for an intimate image should identify the image and where it is, say it was shared without your consent, give your contact information and be signed. Many states also make sharing it a crime; you can report it to police.");
    if (t.items.some(i => i.kind === "copyright")) w.push("A DMCA notice is made under penalty of perjury, and the poster can send a counter-notice. Only send one for a work you own or are authorized to act for.");
    const late = t.items.filter(i => status(i, today) === "overdue");
    if (late.length) w.push(`${late.length} reported item${late.length === 1 ? " is" : "s are"} still up past the usual wait. Send a follow-up with the report reference${late.some(i => i.kind === "intimate") ? "; for intimate images a covered platform has 48 hours" : ""}.`);
    if (t.items.some(i => i.reportedOn && !i.reportRef)) w.push("Save the report confirmation number or email for each report; it is the proof you asked.");
    return w;
  }

  const sender = t => `${esc(t.name) || "[your name]"}${t.address ? `<br>${esc(t.address)}` : ""}${t.email ? `<br>${esc(t.email)}` : ""}${t.phone ? `<br>${esc(t.phone)}` : ""}`;
  const pick = (t, kind, iid) => t.items.filter(i => (iid ? i.id === iid : i.kind === kind && !i.removedOn));
  const where = list => `<ul>${list.map(i => `<li>${esc(i.url) || esc(i.description)}${i.platform ? ` (${esc(i.platform)})` : ""}${i.url && i.description ? `: ${esc(i.description)}` : ""}</li>`).join("") || "<li>[link to each item]</li>"}</ul>`;
  function dmcaHtml(caseData, { iid = "", today = todayIso() } = {}) {
    const t = read(caseData), list = pick(t, "copyright", iid), work = list.find(i => i.workDescription || i.workUrl) || {};
    return `<p>${esc(longDate(today))}</p><p>To: Designated copyright agent${list[0] && list[0].platform ? `, ${esc(list[0].platform)}` : ""}</p>
<p><strong>DMCA takedown notice (17 U.S.C. § 512(c)(3))</strong></p>
<p>1. The copyrighted work: ${esc(work.workDescription) || "[describe your photo, video or writing]"}${work.workUrl ? `. Original: ${esc(work.workUrl)}` : ""}</p>
<p>2. The infringing material and where it is:</p>${where(list)}
<p>3. My contact information:<br>${sender(t)}</p>
<p>4. I have a good faith belief that use of the material in the manner complained of is not authorized by the copyright owner, its agent, or the law.</p>
<p>5. The information in this notice is accurate, and under penalty of perjury, I am the owner, or authorized to act on behalf of the owner, of the copyright that is allegedly infringed.</p>
<p>Signed: ${esc(t.name) ? `/${esc(t.name)}/` : "____________________"}</p>`;
  }
  function impersonationHtml(caseData, { iid = "" } = {}) {
    const t = read(caseData), list = pick(t, "impersonation", iid);
    return `<p><strong>Report: account impersonating me</strong></p>
<p>My name is ${esc(t.name) || "[name]"}. The account${list.length === 1 ? "" : "s"} below ${list.length === 1 ? "is" : "are"} pretending to be me, using my name and photos without my permission:</p>${where(list)}
<p>I have not authorized anyone to create or run ${list.length === 1 ? "this account" : "these accounts"}. ${list.some(i => i.description) ? "" : "[Say what it posts or how it contacts people.] "}Please remove ${list.length === 1 ? "it" : "them"} under your impersonation policy. I can confirm my identity through your verification process.</p>
<p>Contact: ${t.email ? esc(t.email) : "[email]"}</p>`;
  }
  function intimateHtml(caseData, { iid = "", today = todayIso() } = {}) {
    const t = read(caseData), list = pick(t, "intimate", iid);
    return `<p>${esc(longDate(today))}</p><p><strong>Request to remove an intimate image shared without consent</strong></p>
<p>The following ${list.length === 1 ? "content shows" : "items show"} me in an intimate image or video that was published without my consent:</p>${where(list)}
<p>I am the person shown${t.name ? `, ${esc(t.name)}` : ""}. I did not consent to its publication, and I have a good faith belief that it was published without my consent.</p>
<p>Please remove it and any identical copies on your service. Covered platforms must remove such content within 48 hours of a valid request under the TAKE IT DOWN Act.</p>
<p>Contact information:<br>${sender(t)}</p>
<p>Signed: ${esc(t.name) ? `/${esc(t.name)}/` : "____________________"}</p>`;
  }
  function followUpHtml(caseData, { iid = "", today = todayIso() } = {}) {
    const t = read(caseData), list = iid ? t.items.filter(i => i.id === iid) : t.items.filter(i => status(i, today) === "overdue");
    return `<p>${esc(longDate(today))}</p><p><strong>Follow-up: content I reported is still up</strong></p>
<ul>${list.map(i => `<li>${esc(i.url) || esc(i.description)}: ${esc(KINDS[i.kind].label)}, reported ${esc(longDate(i.reportedOn) || "[date]")}${i.reportRef ? `, reference ${esc(i.reportRef)}` : ""}</li>`).join("") || "<li>[link, date reported, report reference]</li>"}</ul>
<p>I reported ${list.length === 1 ? "this" : "these"} and ${list.length === 1 ? "it is" : "they are"} still available. Please review and remove ${list.length === 1 ? "it" : "them"}, or tell me what else you need from me.${list.some(i => i.kind === "intimate") ? " For the intimate image, the 48-hour removal period under the TAKE IT DOWN Act has passed." : ""}</p>
<p>${sender(t)}</p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    return read(caseData).items.map(i => ({ i, due: followUpBy(i) })).filter(x => x.due && x.due >= today)
      .map(({ i, due }) => ({ id: `ct-follow-${i.id}`, type: "filing", kind: "content-takedown", title: `Check whether it was removed: ${i.platform || i.url || KINDS[i.kind].label}`, due, rule: i.kind === "intimate" ? "48 hours for covered platforms (TAKE IT DOWN Act)" : "Usual wait before a follow-up (a reminder, not a rule)", steps: [], servedOn: "", method: "", count: 1, done: false }));
  }

  return { KINDS, deadlineEntries, read, set, addItem, updateItem, removeItem, followUpBy, status, totals, warnings, dmcaHtml, impersonationHtml, intimateHtml, followUpHtml };
});
