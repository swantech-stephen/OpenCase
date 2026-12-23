// Reader bench (#1216): how many fields does the model you run get right on a pay stub, an estimate, a utility bill, a
// loan statement, a notice, a lease or a bank statement, next to the text reader alone? Each sample paper (made up, with its right
// answers, in bench/readers/) is read both ways and scored field by field: right, wrong, left out, and the
// time it took. Per reader it recommends the model or the text reader; the person keeps that choice, and the
// reader then skips the model when the text reader did better. Pure logic: the readers' own modules are passed in.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ReaderBench = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const pagesOf = paper => (Array.isArray(paper.pages) ? paper.pages : [paper.text]).map((t, i) => ({ text: str(t), cite: `Sample, Pg ${i + 1}` }));
  const flatFields = r => { const out = {}; for (const [k, v] of Object.entries((r && r.fields) || {})) if (v != null && v !== "" && typeof v !== "object") out[k] = v; return out; };

  /** The readers on the bench: how each reads a paper with the text reader and with the model */
  function readers(mods = {}) {
    const out = [];
    const P = mods.PayStubs, E = mods.RepairEstimates, U = mods.UtilityBills, L = mods.LoanStatements, N = mods.NoticeReader, T = mods.LeaseTerms, O = mods.OrderReader;
    if (P) out.push({ kind: "paystub", label: "Pay stubs", schema: P.SCHEMA,
      text: paper => P.readText(pagesOf(paper).map(p => p.text).join("\n")),
      messages: paper => P.messages(pagesOf(paper).map(p => p.text).join("\n")),
      model: parsed => P.fromModel(parsed) });
    if (E) {
      const pick = r => { const out = {}; for (const k of ["writer", "date", "subtotal", "tax", "total"]) if (r && r[k] != null && r[k] !== "") out[k] = r[k]; return out; };
      out.push({ kind: "estimate", label: "Repair estimates", schema: E.SCHEMA, text: paper => pick(E.readText(pagesOf(paper))),
        messages: paper => E.messages(pagesOf(paper)), model: (parsed, paper) => pick(E.fromModel(parsed, pagesOf(paper))) });
    }
    for (const [mod, kind, label] of [[U, "utility", "Utility bills"], [L, "loanstatement", "Loan statements"], [N, "notice", "Notices and decision letters"]]) {
      if (!mod) continue;
      out.push({ kind, label, schema: mod.SCHEMA, text: paper => flatFields(mod.readText(pagesOf(paper))),
        messages: paper => mod.messages(pagesOf(paper)), model: (parsed, paper) => flatFields(mod.fromModel(parsed, pagesOf(paper))) });
    }
    if (T) {
      const values = terms => { const out = {}; for (const [k, v] of Object.entries(terms || {})) if (v && v.value != null && v.value !== "") out[k] = v.value; return out; };
      out.push({ kind: "lease", label: "Leases", schema: T.SCHEMA, text: paper => values(T.readText(pagesOf(paper))),
        messages: paper => T.messages(pagesOf(paper)), model: (parsed, paper) => values(T.fromModel(parsed, pagesOf(paper))) });
    }
    // Bank and card statements (#1226): the rows the reader finds, summed. The balances are printed and read from the
    // text both ways; the model only reads the rows, so a row missed or read the wrong way round shows in the sums.
    const B = mods.Payments;
    if (B) {
      const sums = (rows, text) => {
        const list = (rows || []).filter(r => r && (r.kind === "deposit" || r.kind === "payment"));
        // On a card statement a payment is printed negative: it's money in, toward what's owed
        const card = /\b(minimum payment|credit limit|available credit)\b/i.test(text);
        const isIn = r => r.kind === "deposit" || (card && r.shownNegative);
        const out = { rows: list.length,
          moneyIn: list.filter(isIn).reduce((t, r) => t + r.amount, 0),
          moneyOut: list.filter(r => !isIn(r)).reduce((t, r) => t + r.amount, 0) };
        const { opening, closing } = B.balances(text);
        if (opening != null) out.opening = opening;
        if (closing != null) out.closing = closing;
        return out;
      };
      const all = paper => pagesOf(paper).map(p => p.text).join("\n");
      out.push({ kind: "statement", label: "Bank and card statements", schema: B.STATEMENT_SCHEMA,
        text: paper => sums(B.statementLines(all(paper)), all(paper)),
        messages: paper => B.statementMessages(all(paper)),
        model: (parsed, paper) => { const y = (/\b(20\d{2})\b/.exec(all(paper)) || [])[1] || ""; return sums(B.fromModel(parsed, { year: y }), all(paper)); } });
    }
    if (O) {
      // An order: the date entered, the judge, and each requirement's due date and each date it sets, in order
      const flat = o => { const out = {}; if (o.fields.entered) out.entered = o.fields.entered; if (o.fields.judge) out.judge = o.fields.judge;
        (o.reqs || []).forEach((q, i) => { const d = O.due(o, q); if (d) out[`due${i + 1}`] = d; }); (o.dates || []).forEach((d, i) => { out[`date${i + 1}`] = d.date; }); return out; };
      out.push({ kind: "order", label: "Court orders", schema: O.SCHEMA, text: paper => flat(O.readText(pagesOf(paper))),
        messages: paper => O.messages(pagesOf(paper)), model: (parsed, paper) => { const ps = pagesOf(paper); return flat(O.merge(O.readText(ps), O.fromModel(parsed, ps))); } });
    }
    // Naming a paper (#1397): Start with your papers asks the model for a title, the date, who was paid and the total.
    // There is no text reader for a name, only the first date on the page, so this row is rated, not compared: how
    // many fields the model got right, and how long a paper took. A title is right when it has the paper's words.
    const S = mods.PaperSort;
    if (S && S.nameMessages) {
      const all = paper => pagesOf(paper).map(p => p.text).join("\n");
      out.push({ kind: "paper", label: "Naming papers", schema: S.NAME_SCHEMA, rated: true,
        text: paper => { const d = S.datesIn(all(paper))[0]; return d ? { date: d.date } : {}; },
        messages: paper => S.nameMessages(all(paper)),
        model: (parsed, paper) => {
          const r = S.fromModel(parsed, all(paper)), found = { kind: r.kind };
          for (const k of ["date", "payee", "amount"]) if (r[k]) found[k] = r[k];
          const words = Array.isArray(paper.titleHas) ? paper.titleHas : [];
          if (r.title) found.title = words.every(w => r.title.toLowerCase().includes(String(w).toLowerCase())) ? "names it" : r.title;
          return found;
        } });
    }
    return out;
  }

  const norm =v => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().toLowerCase() : v);
  /** One reading against the right answers: fields right, wrong (and which), left out; extra fields aren't counted */
  function score(expect, got) {
    const right = [], wrong = [], missing = [];
    for (const [k, want] of Object.entries(expect || {})) {
      const have = (got || {})[k];
      if (have == null || have === "") missing.push(k);
      else if (norm(have) === norm(want)) right.push(k);
      else wrong.push({ field: k, want, got: have });
    }
    return { right: right.length, wrong: wrong.length, missing: missing.length, fields: Object.keys(expect || {}).length, wrongFields: wrong, missingFields: missing };
  }
  const add = (a, b) => ({ right: a.right + b.right, wrong: a.wrong + b.wrong, missing: a.missing + b.missing, fields: a.fields + b.fields, ms: a.ms + (b.ms || 0), failed: a.failed + (b.failed ? 1 : 0) });
  const zero = () => ({ right: 0, wrong: 0, missing: 0, fields: 0, ms: 0, failed: 0 });

  /**
   * Ask again (#1244): where the text reader and the model disagree on a field, the model is asked about that field
   * alone (as the readers do) and the answer is scored against the right one. Needs mods.AskAgain and mods.ToCheck.
   */
  async function askAgainRuns({ kind, paper, textGot, found, mods, callModel }) {
    const A = mods.AskAgain, T = mods.ToCheck, runs = [];
    if (!A || !T) return runs;
    const area = (T.AREAS || []).find(a => a.kind === kind);
    const fields = area && Array.isArray(area.fields) ? area.fields : [];
    const page = pagesOf(paper).map(p => p.text).join("\n");
    for (const [k, want] of Object.entries(paper.expect || {})) {
      const f = fields.find(x => x[0] === k), a = found[k], b = textGot[k];
      if (!f || a == null || a === "" || b == null || b === "" || norm(a) === norm(b)) continue;
      const shownOf = v => (f[2] === "money" ? T.money(v) : str(v));
      const item = { id: `${kind}:${str(paper.id)}:${k}`, label: f[1], shown: shownOf(a), altShown: shownOf(b) };
      item.needles = T.needles({ type: f[2], value: a, shown: item.shown, quote: "" });
      item.altNeedles = T.needles({ type: f[2], value: b, shown: item.altShown, quote: "" });
      const truth = norm(a) === norm(want) ? "kept" : norm(b) === norm(want) ? "other" : null;
      const q = A.question(item, page);
      if (!q) continue;
      let winner = null;
      try { let reply = await callModel({ messages: q.messages, response_format: q.schema }); if (typeof reply === "string") reply = JSON.parse(reply); winner = A.judge(item, q, reply, page); } catch { winner = null; }
      runs.push({ field: k, winner, truth });
    }
    return runs;
  }

  /**
   * Reads every paper both ways. callModel({ messages, response_format }) -> the parsed reply (or a JSON string).
   * Without callModel only the text reader is scored. Returns { readers: [{ kind, label, papers, text, model, recommend, why }] }.
   */
  async function run({ papers = [], mods = {}, callModel = null, now = () => Date.now(), onPaper = null } = {}) {
    const list = readers(mods), out = [];
    for (const r of list) {
      const mine = papers.filter(p => p && p.kind === r.kind);
      if (!mine.length) continue;
      const row = { kind: r.kind, label: r.label, papers: [], text: zero(), model: callModel ? zero() : null, ...(r.rated ? { rated: true } : {}) };
      for (const paper of mine) {
        let t0 = now();
        const textGot = r.text(paper);
        const text = { ...score(paper.expect, textGot), ms: now() - t0 };
        let model = null;
        if (callModel) {
          t0 = now();
          try {
            let reply = await callModel({ messages: r.messages(paper), response_format: r.schema });
            if (typeof reply === "string") reply = JSON.parse(reply);
            // The reader keeps the text reader's fields and adds what the model found (as the readers do)
            // A stand-in model (the CLI's --mock) answers { __bench: fields } in place of the reader's own shape
            const found = reply && reply.__bench && typeof reply.__bench === "object" ? reply.__bench : r.model(reply, paper);
            model = { ...score(paper.expect, { ...textGot, ...found }), ms: now() - t0 };
            const runs = await askAgainRuns({ kind: r.kind, paper, textGot, found, mods, callModel });
            if (runs.length) row.askAgain = (row.askAgain || []).concat(runs);
          } catch (err) { model = { ...score(paper.expect, textGot), ms: now() - t0, failed: true, error: str(err && err.message) || "The model's reply couldn't be read." }; }
        }
        row.papers.push({ id: str(paper.id), text, model });
        row.text = add(row.text, text);
        if (model) row.model = add(row.model, model);
        if (onPaper) onPaper({ kind: r.kind, id: paper.id, text, model });
      }
      if (row.askAgain && mods.AskAgain) row.askAgain = mods.AskAgain.score(row.askAgain);
      Object.assign(row, recommend(row));
      out.push(row);
    }
    return { readers: out };
  }

  /** The model if it gets more fields right without getting more wrong; else the text reader */
  function recommend(row) {
    if (!row.model) return { recommend: "", why: "Only the text reader was scored (no model)." };
    const t = row.text, m = row.model;
    // A rated row has nothing to choose between: it says how well the model did and how long a paper took
    if (row.rated) {
      if (m.failed === row.papers.length) return { recommend: "", why: "The model's replies couldn't be read." };
      const per = row.papers.length ? m.ms / row.papers.length / 1000 : 0;
      return { recommend: "", why: `The model got ${m.right} of ${m.fields} right${m.wrong ? `, ${m.wrong} wrong` : ""}${m.failed ? `, ${m.failed} unreadable` : ""}, about ${per < 10 ? per.toFixed(1) : Math.round(per)} s a paper. Only the model names papers; check a name before you keep it.` };
    }
    if (m.failed === row.papers.length) return { recommend: "text", why: "The model's replies couldn't be read." };
    if (m.right > t.right && m.wrong <= t.wrong) return { recommend: "model", why: `The model got ${m.right} of ${m.fields} right, the text reader ${t.right}, with no more wrong.` };
    if (m.right > t.right) return { recommend: m.right - m.wrong > t.right - t.wrong ? "model" : "text", why: `The model got ${m.right - t.right} more right but ${m.wrong - t.wrong} more wrong.` };
    return { recommend: "text", why: `The model didn't get more right than the text reader (${m.right} against ${t.right} of ${m.fields}).` };
  }

  /** The choices to keep from a bench run: { kind: "model"|"text" } */
  function choices(result) {
    const out = {};
    for (const r of (result && result.readers) || []) if (r.recommend) out[r.kind] = r.recommend;
    return out;
  }
  /** Whether a reader asks the model, given the kept choices and whether a model is connected */
  function useModel(kind, kept, aiAvailable) { return !!aiAvailable && !(kept && kept[kind] === "text"); }

  /** A plain-text report */
  function report(result, { model = "" } = {}) {
    const pct = (a, n) => (n ? `${Math.round((a / n) * 100)}%` : "-");
    const lines = [`Reader bench${model ? ` with ${model}` : ""}`, ""];
    for (const r of result.readers) {
      lines.push(`${r.label} (${r.papers.length} paper${r.papers.length === 1 ? "" : "s"}, ${r.text.fields} fields)`);
      lines.push(`  text reader: ${r.text.right} right (${pct(r.text.right, r.text.fields)}), ${r.text.wrong} wrong, ${r.text.missing} left out, ${Math.round(r.text.ms / r.papers.length)} ms a paper`);
      if (r.model) lines.push(`  with the model: ${r.model.right} right (${pct(r.model.right, r.model.fields)}), ${r.model.wrong} wrong, ${r.model.missing} left out, ${Math.round(r.model.ms / r.papers.length)} ms a paper${r.model.failed ? `, ${r.model.failed} unreadable repl${r.model.failed === 1 ? "y" : "ies"}` : ""}`);
      if (r.recommend) lines.push(`  use: ${r.recommend === "model" ? "the model" : "the text reader"}. ${r.why}`);
      else if (r.rated && r.model) lines.push(`  ${r.why}`);
      lines.push("");
    }
    return lines.join("\n");
  }

  return { readers, score, run, recommend, choices, useModel, report, pagesOf };
});
