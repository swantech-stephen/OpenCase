// After a ruling goes against you: what you can ask for next, by when (counted from the day the order or judgment
// was entered), and a draft motion asking the court to reconsider, built from the errors you name.
// Shared with Node (tests). caseData.rulings = [{ id, title, kind: "order" | "judgment", enteredOn, summary,
//   path, grounds: [{ type, text }], filedOn }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AfterRuling = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = iso => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  const addDays = (iso, n) => new Date(toUtc(iso) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);

  /** The reasons a court reconsiders, in the words courts use */
  const GROUNDS = {
    overlooked: { label: "The court overlooked a fact or argument", heading: "The Order overlooked a material fact or argument that was before the Court" },
    law: { label: "A clear error of law", heading: "The Order rests on a clear error of law" },
    evidence: { label: "New evidence I couldn't have had before", heading: "Newly discovered evidence that could not have been found earlier with reasonable diligence" },
    change: { label: "The law changed since", heading: "An intervening change in the controlling law" },
    injustice: { label: "To prevent a manifest injustice", heading: "Reconsideration is needed to prevent manifest injustice" }
  };

  /**
   * What can be asked for after this ruling, with the time limit counted from entry: [{ id, label, explain, cite,
   * days, due, open }]. Only limits known with confidence are counted; the rest say to check the court's rules.
   */
  function paths(caseData, ruling) {
    const id = str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US";
    const on = ISO.test(str(ruling && ruling.enteredOn)) ? ruling.enteredOn : "";
    const judgment = ruling && ruling.kind === "judgment";
    const due = days => (on && days ? addDays(on, days) : "");
    const out = [];
    if (id === "US") {
      if (judgment) {
        out.push({ id: "alter", label: "Ask the court to change the judgment", explain: "A motion to alter or amend the judgment, for a clear error, new evidence or a change in the law. It must be filed, not just served, within 28 days.", cite: "Fed. R. Civ. P. 59(e)", days: 28 });
        out.push({ id: "new-trial", label: "Ask for a new trial", explain: "After a trial, for errors that affected the outcome. Within 28 days of the judgment.", cite: "Fed. R. Civ. P. 59(b)", days: 28 });
        out.push({ id: "relief", label: "Ask for relief from the judgment", explain: "For mistake, excusable neglect, newly discovered evidence or fraud: within a reasonable time and no more than a year. Other grounds: within a reasonable time.", cite: "Fed. R. Civ. P. 60(b), 60(c)(1)", days: 365 });
        out.push({ id: "appeal", label: "Appeal", explain: "A notice of appeal within 30 days of the judgment (60 when the United States is a party). A timely Rule 59 motion pauses that clock until it's decided.", cite: "Fed. R. App. P. 4(a)(1)(A), 4(a)(4)", days: 30 });
      } else {
        out.push({ id: "reconsider", label: "Ask the court to reconsider the order", explain: "A court may revise an order any time before final judgment. Many local rules set a short time to ask (often 14 days or less): check yours.", cite: "Fed. R. Civ. P. 54(b)", days: 0 });
      }
    } else if (id === "GA") {
      if (judgment) {
        out.push({ id: "new-trial", label: "Ask for a new trial", explain: "Within 30 days of the judgment's entry.", cite: "O.C.G.A. § 5-5-40(a)", days: 30 });
        out.push({ id: "appeal", label: "Appeal", explain: "A notice of appeal within 30 days of the judgment's entry. A timely motion for new trial extends it.", cite: "O.C.G.A. § 5-6-38(a)", days: 30 });
        out.push({ id: "set-aside", label: "Ask to set the judgment aside", explain: "For specific grounds (such as fraud or a defect on the face of the record), with its own time limits.", cite: "O.C.G.A. § 9-11-60", days: 0 });
      } else {
        out.push({ id: "reconsider", label: "Ask the court to reconsider the order", explain: "Check your court's rules for how and when; some orders also need a certificate to appeal right away.", cite: "", days: 0 });
      }
    } else {
      out.push({ id: "reconsider", label: "Ask the court to reconsider", explain: "Your court's rules set how and when. Look them up before the time runs.", cite: "", days: 0 });
      if (judgment) out.push({ id: "appeal", label: "Appeal", explain: "The time to appeal is short (often 30 days). Look up your state's rule now.", cite: "", days: 0 });
    }
    return out.map(p => ({ ...p, due: due(p.days) }));
  }

  function list(caseData) {
    if (!caseData) return [];
    if (!Array.isArray(caseData.rulings)) caseData.rulings = [];
    return caseData.rulings;
  }
  const find = (caseData, id) => list(caseData).find(r => r.id === id) || null;

  function clean(f) {
    return {
      title: str(f.title).trim().slice(0, 300),
      kind: f.kind === "judgment" ? "judgment" : "order",
      enteredOn: ISO.test(str(f.enteredOn)) ? f.enteredOn : "",
      summary: str(f.summary).trim().slice(0, 2000),
      path: str(f.path).slice(0, 40),
      grounds: (Array.isArray(f.grounds) ? f.grounds : []).filter(g => g && GROUNDS[g.type] && str(g.text).trim()).map(g => ({ type: g.type, text: str(g.text).trim().slice(0, 4000) })).slice(0, 20),
      filedOn: ISO.test(str(f.filedOn)) ? f.filedOn : ""
    };
  }

  /** Records a ruling; returns { ruling } or { error } */
  function add(caseData, fields = {}) {
    const c = clean(fields);
    if (!c.title) return { error: "Name the order or judgment (for example, Order denying motion to compel)." };
    if (!c.enteredOn) return { error: "Enter the date it was entered on the docket. The time limits count from that day." };
    const n = list(caseData).reduce((m, r) => Math.max(m, Number(str(r.id).replace(/\D/g, "")) || 0), 0) + 1;
    const ruling = { id: `RL${n}`, ...c };
    list(caseData).push(ruling);
    return { ruling };
  }

  function edit(caseData, id, fields = {}) {
    const r = find(caseData, id);
    if (!r) return { error: `No ruling ${id}.` };
    const c = clean({ ...r, ...fields });
    if (!c.title) return { error: "Name the order or judgment." };
    Object.assign(r, c);
    return { ruling: r };
  }

  function remove(caseData, id) {
    const all = list(caseData);
    const i = all.findIndex(r => r.id === id);
    if (i < 0) return false;
    all.splice(i, 1);
    return true;
  }

  function addGround(caseData, id, type, text) {
    const r = find(caseData, id);
    if (!r) return { error: `No ruling ${id}.` };
    if (!GROUNDS[type]) return { error: "Choose a reason." };
    if (!str(text).trim()) return { error: "Say what the error is, specifically: what the order says, and what it should have said and why." };
    r.grounds.push({ type, text: str(text).trim().slice(0, 4000) });
    return { ruling: r };
  }

  /** The motion's title for the chosen path */
  function title(r) {
    return ({ alter: "Motion to Alter or Amend Judgment", "new-trial": "Motion for New Trial", relief: "Motion for Relief from Judgment", "set-aside": "Motion to Set Aside Judgment" })[r.path] || "Motion for Reconsideration";
  }

  /** The motion's body, as HTML: what the ruling did, each error under its own heading, and what to order */
  function motionHtml(caseData, r, { fmt = d => d, role = "Plaintiff", we = "" } = {}) {
    const path = paths(caseData, r).find(p => p.id === r.path) || paths(caseData, r)[0];
    const p = t => `<p style="text-indent: 36pt;">${t}</p>`;
    const out = [
      p(`${esc(role)}${we ? ` ${esc(we)}` : ""} respectfully moves the Court${path && path.cite ? `, under ${esc(path.cite)},` : ""} to reconsider its ${esc(r.title)}, entered ${esc(fmt(r.enteredOn))}.`),
      r.summary ? p(`In that ${r.kind === "judgment" ? "judgment" : "order"}, the Court ${esc(r.summary.replace(/^the court\s+/i, ""))}`) : "",
      `<h3 style="font-size: 12pt; text-align: center;">ARGUMENT</h3>`
    ];
    r.grounds.forEach((g, i) => {
      out.push(`<p><strong>${String.fromCharCode(65 + i)}. ${esc(GROUNDS[g.type].heading)}.</strong></p>`);
      str(g.text).split(/\n{2,}/).forEach(par => out.push(p(esc(par).replace(/\n/g, "<br>"))));
    });
    if (!r.grounds.length) out.push(p(`[State each error here: what the order says, what it should have said, and where the record shows it.]`));
    out.push(`<h3 style="font-size: 12pt; text-align: center;">CONCLUSION</h3>`);
    out.push(p(`For these reasons, ${esc(role)} asks the Court to grant this motion and ${r.kind === "judgment" ? "alter or amend the judgment" : "vacate or revise the order"} as set out above.`));
    return out.filter(Boolean).join("");
  }

  /** Deadlines for the deadline list (deadline-rules.js): the soonest counted path for each ruling not yet acted on */
  function deadlineEntries(caseData) {
    return list(caseData).filter(r => r.enteredOn && !r.filedOn).flatMap(r => {
      const counted = paths(caseData, r).filter(p => p.due && p.id !== "relief");
      if (!counted.length) return [];
      const first = counted.reduce((a, b) => (a.due <= b.due ? a : b));
      return [{ id: `ruling-${r.id}`, type: "ruling", kind: "ruling", title: `${first.label}: ${r.title}`, due: first.due, rule: first.cite,
        steps: [`Entered ${r.enteredOn}; ${first.days} days.`], servedOn: r.enteredOn, method: "", count: 1, done: false }];
    });
  }

  /** Days left on the soonest counted path, or null */
  function daysLeft(caseData, r, today) {
    const counted = paths(caseData, r).filter(p => p.due);
    if (!counted.length || !ISO.test(str(today))) return null;
    return Math.min(...counted.map(p => daysBetween(today, p.due)));
  }

  return { GROUNDS, paths, list, find, add, edit, remove, addGround, title, motionHtml, deadlineEntries, daysLeft };
});
