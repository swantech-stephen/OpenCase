// Court day checklist (issue #557): what to bring and where to be for a hearing or trial on the court calendar, built
// from the case: copies of each exhibit (judge, each other side, the witness, you) and the originals, the papers the
// hearing is about, the outlines and lists to print, and the logistics (where, when to arrive, ID, security, parking,
// interpreter). Ticks are kept per hearing.
//
//   CourtDay.build(caseData, hearing)          ->  { hearing, trial, arriveBy, copies, sections: [{ id, title, items: [{ id, text, detail, done }] }] }
//   CourtDay.setCheck(caseData, hearing, id, on)
//   CourtDay.html(list) / text(list)           ->  printable checklist
//
// Pure logic with no DOM code, shared by the browser (window.CourtDay) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CourtDay = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (name, file) => (isNode ? require(file) : self[name]);
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const slug = v => str(v).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

  const isTrial = h => /trial/i.test(`${str(h && h.type)} ${str(h && h.title)}`);
  const minus = (t, mins) => {
    if (!/^\d\d:\d\d/.test(str(t))) return "";
    const [h, m] = t.split(":").map(Number);
    const total = Math.max(0, h * 60 + m - mins);
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  };

  const clock = t => { if (!/^\d\d:\d\d/.test(str(t))) return str(t); let h = Number(t.slice(0, 2)); const m = t.slice(3, 5); const ap = h >= 12 ? "p.m." : "a.m."; h = h % 12 || 12; return `${h}:${m} ${ap}`; };

  /** The hearings to choose from: what's on the court calendar from today on */
  const hearings = (caseData, opts) => need("HearingPrep", "./hearing-prep").hearings(caseData, opts);

  /** How many sets of copies: the judge, one per other side, the witness stand (trial), and you */
  function copyPlan(caseData, trial) {
    let others = 1;
    try { others = Math.max(1, need("ServiceLog", "./service-log").otherParties(caseData).length); } catch {}
    const who = ["the judge", ...Array.from({ length: others }, (_, i) => (others > 1 ? `other side ${i + 1}` : "the other side")), ...(trial ? ["the witness"] : []), "you"];
    return { count: who.length, who };
  }

  const ticks = (caseData, hearing) => {
    const all = caseData && caseData.courtDay && caseData.courtDay[hearing.key];
    return new Set(all && Array.isArray(all.checked) ? all.checked : []);
  };

  function build(caseData, hearing) {
    const c = caseData || {};
    const info = c.caseInfo || {};
    const trial = isTrial(hearing);
    const copies = copyPlan(c, trial);
    const done = ticks(c, hearing);
    const arriveBy = minus(hearing.time, trial ? 60 : 30);
    const item = (section, text, detail = "") => ({ id: `${section}:${slug(text)}`, text, detail });
    const sections = [];

    // Where and when
    const where = [];
    where.push(item("where", `Go to ${hearing.location || info.court || "the courthouse"}`, hearing.location ? "" : "Check the courtroom number on the notice or the court's website."));
    where.push(item("where", arriveBy ? `Arrive by ${clock(arriveBy)} (it starts at ${clock(hearing.time)})` : "Arrive early: 30 minutes for a hearing, an hour for trial", "Allow for parking and the security line."));
    where.push(item("where", "Photo ID"));
    where.push(item("where", "Check the court's rules on phones and laptops in the building", "Some courts don't allow them; bring paper copies of anything you need."));
    where.push(item("where", "Parking or transit planned, with change or a card for the meter"));
    const needs = [];
    try { need("WitnessLogistics", "./witness-logistics").rows(c).filter(w => w.needs).forEach(w => needs.push(`${w.name}: ${w.needs}`)); } catch {}
    where.push(item("where", "Interpreter or accommodation booked, if anyone needs one", needs.join("; ")));
    sections.push({ id: "where", title: "Where and when", items: where });

    // Exhibits with copies
    const ex = [];
    const caseDocs = need("CaseDocs", "./case-documents");
    if (trial) {
      let list = [];
      try { list = need("TrialExhibits", "./trial-exhibits").list(c); } catch {}
      list.forEach(t => ex.push({ ...item("exhibits", `${t.label}: ${str(t.ex.userDescription || t.ex.description || t.ex.title || t.ex.fileName || t.ex.id)}`), detail: `Original, plus ${copies.count} copies (${copies.who.join(", ")}). Pre-mark it ${t.label}.` }));
      if (list.length) ex.push(item("exhibits", `Trial exhibit list, ${copies.count} copies`));
      else ex.push(item("exhibits", "Pick and number your trial exhibits (Trial exhibits) so they can be listed here"));
    } else {
      const saved = need("HearingPrep", "./hearing-prep").saved(c, hearing);
      const refs = need("ExhibitRef", "./exhibit-ref");
      (saved && saved.cards && saved.cards.exhibits || []).forEach(e => {
        const tag = str(e.ref).replace(/^#\[|\]$/g, "");
        let name = tag;
        try {
          const hit = refs.resolve(c, tag);
          const found = hit && hit.kind === "exhibit" ? (caseDocs.exhibits(c) || [])[hit.index] : null;
          if (found) name = `${tag}: ${str(found.userDescription || found.description || found.title || "")}`.replace(/: $/, "");
        } catch {}
        ex.push({ ...item("exhibits", name), detail: `${copies.count} copies (${copies.who.join(", ")})${e.why ? `. ${e.why}` : ""}` });
      });
      if (!ex.length) ex.push(item("exhibits", "Copies of any exhibit you'll hand up", `${copies.count} copies each (${copies.who.join(", ")}). Hearing prep picks the exhibits to have ready.`));
    }
    sections.push({ id: "exhibits", title: "Exhibits", items: ex });

    // Papers
    const papers = [];
    const words = str(hearing.title).toLowerCase().split(/[^a-z]+/).filter(w => w.length > 4 && !/hearing|motion|conference|status|court/.test(w));
    (Array.isArray(c.drafts) ? c.drafts : []).filter(d => d && words.some(w => str(d.title).toLowerCase().includes(w))).slice(0, 6)
      .forEach(d => papers.push({ ...item("papers", `${d.title}`), detail: `${copies.count} copies, file-stamped if it was filed` }));
    papers.push(item("papers", "The order or notice setting this date"));
    if (need("HearingPrep", "./hearing-prep").saved(c, hearing)) papers.push(item("papers", "Your hearing prep cards"));
    if (trial) {
      if (c.witnessPlan) papers.push(item("papers", "Witness call sheet"));
      try { if (need("People", "./people").kept(c).some(p => ["Witness", "Expert"].includes(p.role))) papers.push(item("papers", "Your question outline for each witness")); } catch {}
      papers.push(item("papers", "Opening statement and closing argument notes"));
      papers.push(item("papers", "Proposed jury instructions or proposed findings, if the court asked for them"));
      if (Array.isArray(c.stipulations) && c.stipulations.length) papers.push(item("papers", "Signed stipulations"));
    }
    papers.push(item("papers", "Pens, a notepad, sticky tabs, and a folder for anything handed to you"));
    sections.push({ id: "papers", title: "Papers to bring", items: papers });

    sections.forEach(s => s.items.forEach(i => { i.done = done.has(i.id); }));
    const total = sections.reduce((n, s) => n + s.items.length, 0);
    const checked = sections.reduce((n, s) => n + s.items.filter(i => i.done).length, 0);
    return { hearing, trial, arriveBy, copies, sections, total, checked, caseTitle: [info.plaintiff, info.defendant].filter(Boolean).join(" v. ") };
  }

  function setCheck(caseData, hearing, id, on) {
    if (!caseData.courtDay || typeof caseData.courtDay !== "object") caseData.courtDay = {};
    const entry = caseData.courtDay[hearing.key] || (caseData.courtDay[hearing.key] = { checked: [] });
    const set = new Set(entry.checked || []);
    if (on) set.add(id); else set.delete(id);
    entry.checked = [...set];
    return entry;
  }

  function text(list) {
    const h = list.hearing;
    const lines = [`${h.title}, ${h.date}${h.time ? ` at ${h.time}` : ""}`];
    list.sections.forEach(s => {
      lines.push("", s.title.toUpperCase());
      s.items.forEach(i => lines.push(`[${i.done ? "x" : " "}] ${i.text}${i.detail ? `\n    ${i.detail}` : ""}`));
    });
    return lines.join("\n");
  }

  function html(list) {
    const h = list.hearing;
    return `<div class="cd-print">
      <h1>${esc(h.title)}</h1>
      <p>${esc(list.caseTitle)}${list.caseTitle ? "<br>" : ""}${esc(h.date)}${h.time ? ` at ${esc(h.time)}` : ""}${h.location ? `, ${esc(h.location)}` : ""}</p>
      ${list.sections.map(s => `<h2>${esc(s.title)}</h2><ul style="list-style: none; padding-left: 0;">${s.items.map(i => `<li style="margin: 4pt 0;">${i.done ? "☑" : "☐"} ${esc(i.text)}${i.detail ? `<br><span style="font-size: 9pt; margin-left: 1.4em;">${esc(i.detail)}</span>` : ""}</li>`).join("")}</ul>`).join("")}
    </div>`;
  }

  return { isTrial, hearings, copyPlan, build, setCheck, text, html };
});
