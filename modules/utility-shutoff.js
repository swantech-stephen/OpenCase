// Utility shutoff (#831). A disconnection notice for power, gas or water leaves a short window. Many states delay a
// shutoff for a medical certificate or in extreme weather, utilities offer payment plans, energy assistance (LIHEAP)
// can pay part of the bill, and the state utility commission takes complaints about regulated utilities. This keeps
// the account, the notice and shutoff dates, who's in the household, what's been asked for, and drafts a payment plan
// request, a medical certificate cover letter, a commission complaint and an assistance checklist. Kept as:
//
//   caseData.utilityShutoff = { state, utility, service: electric|gas|water|other, owner: regulated|municipal|coop|unsure,
//     account, pastDue (cents), noticeOn, shutoffOn, shutOffOn, medical: yes|no, elderly: yes|no, children: yes|no,
//     medicalCertOn, planAskedOn, planResult: ""|offered|accepted|refused, assistanceOn, complaintOn }
//
// Pure logic with no DOM code, shared by the browser (window.UtilityShutoff) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.UtilityShutoff = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = c => `$${(Number(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => { if (v === "" || v == null) return 0; if (typeof v === "number") return Math.round(v); const n = Number(String(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };

  // The commission that takes complaints about regulated utilities. Protections are starting points to check.
  const STATES = {
    GA: { name: "Georgia", commission: "Georgia Public Service Commission" },
    FL: { name: "Florida", commission: "Florida Public Service Commission" },
    TX: { name: "Texas", commission: "Public Utility Commission of Texas", rule: "16 Tex. Admin. Code § 25.29 (disconnection of electric service)" },
    CA: { name: "California", commission: "California Public Utilities Commission" },
    NC: { name: "North Carolina", commission: "North Carolina Utilities Commission" },
    US: { name: "Another state", commission: "the state public service or utility commission" }
  };
  const SERVICES = { electric: "Electric", gas: "Gas", water: "Water", other: "Other" };
  const OWNERS = { regulated: "Investor-owned (regulated by the commission)", municipal: "City or county utility", coop: "Electric cooperative", unsure: "Not sure" };
  const RESULTS = { "": "Not asked", offered: "Offered", accepted: "On a plan", refused: "Refused" };
  const YN = ["medical", "elderly", "children"];
  const TEXT = ["utility", "account"];
  const DATES = ["noticeOn", "shutoffOn", "shutOffOn", "medicalCertOn", "planAskedOn", "assistanceOn", "complaintOn"];
  const CERT_DAYS = 30; // a common length for a medical certificate delay; the state's rule controls

  function read(caseData) {
    const t = caseData && caseData.utilityShutoff && typeof caseData.utilityShutoff === "object" ? caseData.utilityShutoff : {};
    const out = { state: STATES[t.state] ? t.state : "", service: SERVICES[t.service] ? t.service : "", owner: OWNERS[t.owner] ? t.owner : "",
      planResult: RESULTS[t.planResult] != null ? t.planResult || "" : "", pastDue: Number(t.pastDue) || 0 };
    YN.forEach(k => { out[k] = ["yes", "no"].includes(t[k]) ? t[k] : ""; });
    TEXT.concat(DATES).forEach(k => { out[k] = str(t[k]); });
    return out;
  }
  function set(caseData, f = {}) {
    if (f.state && !STATES[f.state]) return { error: `State is one of: ${Object.keys(STATES).join(", ")}.` };
    if (f.service && !SERVICES[f.service]) return { error: `Service is one of: ${Object.keys(SERVICES).join(", ")}.` };
    if (f.owner && !OWNERS[f.owner]) return { error: `Owner is one of: ${Object.keys(OWNERS).join(", ")}.` };
    if (f.planResult !== undefined && RESULTS[f.planResult] == null) return { error: `Plan result is one of: ${Object.keys(RESULTS).filter(Boolean).join(", ")}.` };
    for (const k of YN) if (f[k] && !["yes", "no"].includes(f[k])) return { error: `${k}: yes or no.` };
    for (const k of DATES) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    let due;
    if (f.pastDue !== undefined) { due = cents(f.pastDue); if (Number.isNaN(due)) return { error: "Past due should be a number." }; }
    if (!caseData.utilityShutoff || typeof caseData.utilityShutoff !== "object") caseData.utilityShutoff = {};
    const t = caseData.utilityShutoff;
    for (const k of TEXT.concat(DATES, YN, ["state", "service", "owner", "planResult"])) if (f[k] !== undefined) t[k] = str(f[k]);
    if (due !== undefined) t.pastDue = due;
    return { shutoff: read(caseData) };
  }

  function dates(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const certUntil = t.medicalCertOn ? addDays(t.medicalCertOn, CERT_DAYS) : "";
    return { daysLeft: t.shutoffOn && !t.shutOffOn ? daysBetween(today, t.shutoffOn) : null, certUntil };
  }
  const weather = d => { const m = Number(str(d).slice(5, 7)); return m >= 11 || m <= 3 ? "cold" : m >= 6 && m <= 9 ? "heat" : ""; };

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), s = STATES[t.state], d = dates(caseData, { today }), out = [];
    const who = s ? s.commission : "the state utility commission";
    if (!t.shutoffOn && !t.shutOffOn) out.push("Enter the shutoff date on the notice.");
    if (t.shutOffOn) out.push(`Service was shut off ${longDate(t.shutOffOn)}. Ask what it takes to reconnect today (an amount, a plan, a deposit) and whether a medical certificate restores service in your state.`);
    else if (d.daysLeft != null) out.push(d.daysLeft < 0 ? `The shutoff date (${longDate(t.shutoffOn)}) has passed; service could be cut any time. Call the utility today.` : `${d.daysLeft} day${d.daysLeft === 1 ? "" : "s"} until the shutoff date (${longDate(t.shutoffOn)}). Call the utility before then and write down who you spoke with.`);
    if (t.medical === "yes" && !t.medicalCertOn) out.push("Someone in the home has a medical condition. Many states delay a shutoff when a doctor certifies it would endanger health; ask the utility for its medical certificate form and get it to the doctor today.");
    if (t.medicalCertOn) out.push(`Medical certificate sent ${longDate(t.medicalCertOn)}. Delays are often about ${CERT_DAYS} days (around ${longDate(d.certUntil)}), sometimes renewable; confirm the length with the utility and use the time to set up a plan or assistance.`);
    if (t.elderly === "yes" || t.children === "yes") out.push("Tell the utility there are older adults or young children in the home; some states have extra protections or notice rules for them.");
    const w = weather(t.shutoffOn || today);
    if (w) out.push(w === "cold" ? "Many states bar shutoffs on very cold days or during a winter period. Ask the utility and the commission about the cold-weather rule." : "Some states bar shutoffs during extreme heat. Ask about the heat rule.");
    if (!t.planAskedOn) out.push("Ask for a payment plan (deferred payment agreement): pay part of the past-due amount over several months along with each new bill.");
    else if (t.planResult === "refused") out.push(`The plan was refused. Ask for the reason in writing; for a regulated utility, a complaint to the ${who} can ask it to review.`);
    if (!t.assistanceOn) out.push("Apply for energy assistance (LIHEAP, crisis assistance) at the local community action agency; many programs have emergency help when there's a shutoff notice. 211 can point you to local programs.");
    if (t.owner === "municipal" || t.owner === "coop") out.push(`City utilities and co-ops are often not regulated by the ${who}; complaints go to the city council or the co-op board, and their own policies set the protections.`);
    else if (!t.complaintOn) out.push(`If the utility won't work with you, file a complaint with the ${who}. Some commissions ask the utility to hold off while they review.`);
    if (s && s.rule) out.push(`To check: ${s.rule}.`);
    return out;
  }

  const sign = name => `<p>Sincerely,<br><br>${esc(name || "[Your name]")}<br>[Service address]<br>[Phone]</p>`;
  const re = t => `<p><strong>Re: Account ${esc(t.account || "[number]")}${t.shutoffOn ? `, shutoff date ${esc(longDate(t.shutoffOn))}` : ""}</strong></p>`;
  function planHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData);
    return `<p>${esc(longDate(date))}</p><p>${esc(t.utility || "[Utility]")}<br>Customer service</p>${re(t)}
<p>I received a disconnection notice${t.noticeOn ? ` dated ${esc(longDate(t.noticeOn))}` : ""}${t.pastDue ? ` for ${esc(money(t.pastDue))} past due` : ""}. I can't pay it all at once, and I ask for a payment plan: $[amount] now and the rest over [number] months, along with each new bill.</p>
${t.medical === "yes" || t.elderly === "yes" || t.children === "yes" ? `<p>${[t.medical === "yes" && "someone in my home has a medical condition", t.elderly === "yes" && "an older adult lives here", t.children === "yes" && "young children live here"].filter(Boolean).join("; ").replace(/^./, c => c.toUpperCase())}. Please keep service on while this is arranged.</p>` : "<p>Please keep service on while this is arranged.</p>"}
${t.assistanceOn ? `<p>I applied for energy assistance on ${esc(longDate(t.assistanceOn))}.</p>` : ""}
${sign(name)}`;
  }
  function certCoverHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData);
    return `<p>${esc(longDate(date))}</p><p>${esc(t.utility || "[Utility]")}</p>${re(t)}
<p>Enclosed is a medical certificate from [doctor's name] stating that shutting off ${esc((SERVICES[t.service] || "utility").toLowerCase())} service would endanger the health of a member of my household. Please note it on the account and do not disconnect service.</p>
<p>Please confirm in writing how long the certificate delays disconnection and whether it can be renewed. I'd also like to set up a payment plan.</p>
${sign(name)}`;
  }
  function complaintHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData), s = STATES[t.state] || STATES.US;
    return `<p>${esc(longDate(date))}</p><p>${esc(s.commission.replace(/^the /, "").replace(/^./, c => c.toUpperCase()))}<br>Consumer affairs</p>
<p><strong>Complaint about ${esc(t.utility || "[utility]")}, account ${esc(t.account || "[number]")}</strong></p>
<ol>
<li>${esc(t.utility || "The utility")} sent a disconnection notice${t.noticeOn ? ` dated ${esc(longDate(t.noticeOn))}` : ""}${t.pastDue ? ` for ${esc(money(t.pastDue))}` : ""}${t.shutoffOn ? `, with a shutoff date of ${esc(longDate(t.shutoffOn))}` : ""}.${t.shutOffOn ? ` Service was shut off on ${esc(longDate(t.shutOffOn))}.` : ""}</li>
<li>${t.planAskedOn ? `I asked for a payment plan on ${esc(longDate(t.planAskedOn))}${t.planResult === "refused" ? " and was refused" : t.planResult ? ` (${esc(RESULTS[t.planResult].toLowerCase())})` : ""}.` : "[What you asked the utility for and what it said.]"}</li>
${t.medicalCertOn ? `<li>I sent a medical certificate on ${esc(longDate(t.medicalCertOn))}.</li>` : ""}
${t.assistanceOn ? `<li>I applied for energy assistance on ${esc(longDate(t.assistanceOn))}.</li>` : ""}
<li>I ask the commission to review this and ask the utility to ${t.shutOffOn ? "restore" : "keep"} service while a reasonable payment plan is set up.</li>
</ol>
${sign(name)}
<p><em>Many commissions take complaints online or by phone; this lays out the facts. Information, not legal advice.</em></p>`;
  }
  function checklistHtml(caseData) {
    const t = read(caseData);
    return `<h2>Utility shutoff: what to gather and who to call</h2>
<ul>
<li>The disconnection notice${t.noticeOn ? ` (${esc(longDate(t.noticeOn))})` : ""} and the last two bills.</li>
<li>Photo ID and proof of address; Social Security numbers or other IDs for the household (assistance programs ask).</li>
<li>Proof of income for the last 30 days, and any benefit letters (SNAP, SSI, TANF).</li>
${t.medical === "yes" ? "<li>The utility's medical certificate form, signed by the doctor.</li>" : ""}
<li>Call: ${esc(t.utility || "the utility")} (payment plan); the local community action agency (LIHEAP or crisis help); 211 (other local programs).</li>
<li>Write down every call: date, time, name and what was said.</li>
</ul>
<p><em>Information, not legal advice.</em></p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData, { today }), out = [];
    const push = (id, title, due, rule) => { if (due && due >= today) out.push({ id, type: "filing", kind: "utility", title, due, rule, steps: [], servedOn: t.noticeOn, method: "", count: 1, done: false }); };
    if (!t.shutOffOn && t.planResult !== "accepted") push("ut-shutoff", `${SERVICES[t.service] || "Utility"} shutoff date${t.utility ? `: ${t.utility}` : ""}`, t.shutoffOn, "Date on the disconnection notice");
    if (d.certUntil && t.planResult !== "accepted") push("ut-cert", "Medical certificate delay may end (confirm with the utility)", d.certUntil, `About ${CERT_DAYS} days is common; the state's rule controls`);
    return out;
  }

  return { STATES, SERVICES, OWNERS, RESULTS, CERT_DAYS, read, set, dates, warnings, planHtml, certCoverHtml, complaintHtml, checklistHtml, deadlineEntries, money };
});
