// Function Module: runAgentAction
// Carries out one action tool call from the chat's Agent mode (issue #80) and returns { result, step }: result goes
// back to the model, step is the line shown in the chat thread (null when nothing was done). A step may carry
// `ref` (a document label, for its Show link) or `timelineIndex` (an event, for its Show link).
window.runAgentAction = async function runAgentAction(name, rawArgs, run) {
  const args = ChatAgent.parseArgs(rawArgs);
  const fail = error => ({ result: { error }, step: null });

  const exhibits = CaseDocs.exhibits(caseData);
  // Finds the exhibit a tool call names, or explains why it can't
  const exhibitFor = ref => {
    if (!exhibits.length) return { error: "No exhibits uploaded yet." };
    const index = ChatAgent.findExhibitIndex(exhibits, ref);
    return index === -1 ? { error: `Exhibit "${ref}" not found.` } : { ex: exhibits[index], index };
  };
  // A page that exists in the exhibit, or null for the whole exhibit
  const pageIn = (ex, page) => {
    const n = parseInt(page, 10);
    const count = Array.isArray(ex.pages) && ex.pages.length ? ex.pages.length : 1;
    return n >= 1 && n <= count ? n : null;
  };

  switch (name) {
    case "reanalyze_exhibit": {
      const found = exhibitFor(args.exhibitId);
      if (found.error) return fail(found.error);
      const { ex, index } = found;
      const blocked = ChatAgent.claimAction(run, ex.id);
      if (blocked) return fail(blocked);

      const pageCount = Array.isArray(ex.pages) && ex.pages.length ? ex.pages.length : 1;
      const pages = ChatAgent.pickPages(args.pages, pageCount);
      const question = typeof args.question === "string" ? args.question.trim() : "";

      const ok = await reimportExhibit(index, question || null, pages);
      // Read back from the same object: the exhibit may have been renumbered while the AI was working
      const label = ex.id;
      if (!ok) {
        return {
          result: { error: `Re-analysis of ${label} failed. See the Activity panel for the reason.` },
          step: { text: ChatAgent.stepText(label, pages, question, "failed"), ref: label, failed: true }
        };
      }
      return {
        result: {
          exhibit: label,
          pages,
          description: String(ex.description || "").slice(0, 4000),
          relevance: String(ex.relevance || "").slice(0, 2000)
        },
        step: { text: ChatAgent.stepText(label, pages, question), ref: label }
      };
    }

    case "add_timeline_event": {
      const event = ChatAgent.cleanEventText(args.event);
      if (!event) return fail("Describe the event.");
      const date = String(args.date || "").trim().slice(0, 60);
      if (!Array.isArray(caseData.timeline)) caseData.timeline = [];
      const same = ChatAgent.findSimilarEvent(caseData.timeline, date, event);
      if (same !== -1) {
        return fail(`The chronology already has this as event ${same + 1}. Use cite_exhibit_in_event to add a citation to it instead.`);
      }

      // Citations only to exhibits and pages that exist
      const cites = [];
      const skipped = [];
      for (const ref of Array.isArray(args.exhibits) ? args.exhibits : []) {
        const found = exhibitFor(ref?.exhibitId);
        if (found.error) skipped.push(found.error);
        else cites.push(ChatAgent.citationTag(found.ex.id, pageIn(found.ex, ref.page)));
      }

      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);

      caseData.timeline.push({
        date,
        event: ChatAgent.withCitations(event, cites),
        status: "Pending",
        response: "",
        servedBy: PartySide.defaultSide("timeline", caseData.partyRole, "manual")
      });
      const index = caseData.timeline.length - 1;
      renderAll();
      logAI("Agent: Event Added", `${date || "Undated"}: ${event}`);
      return {
        result: { added: true, eventNumber: index + 1, date, event: caseData.timeline[index].event, ...(skipped.length ? { citationsSkipped: skipped } : {}) },
        step: { text: `Added to the chronology: ${date ? `${date} — ` : ""}${event}`, timelineIndex: index }
      };
    }

    case "cite_exhibit_in_event": {
      const timeline = Array.isArray(caseData.timeline) ? caseData.timeline : [];
      const number = parseInt(args.eventNumber, 10);
      const item = timeline[number - 1];
      if (!item || typeof item !== "object") return fail(`Event ${args.eventNumber} not found (the chronology has ${timeline.length}).`);
      const found = exhibitFor(args.exhibitId);
      if (found.error) return fail(found.error);

      const tag = ChatAgent.citationTag(found.ex.id, pageIn(found.ex, args.page));
      const updated = ChatAgent.withCitations(item.event, [tag]);
      if (updated === String(item.event || "").trim()) return { result: { unchanged: true, note: `Event ${number} already cites ${tag}.` }, step: null };

      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      item.event = updated;
      renderAll();
      logAI("Agent: Citation Added", `Event ${number}: ${tag}`);
      return {
        result: { eventNumber: number, event: updated },
        step: { text: `Cited ${tag.slice(2, -1)} in event ${number}`, timelineIndex: number - 1 }
      };
    }

    case "tag_document": {
      const found = exhibitFor(args.exhibitId);
      if (found.error) return fail(found.error);
      const { ex } = found;
      const wanted = CaseDocs.cleanTag(args.tag);
      if (wanted && !CaseDocs.isStandardTag(wanted) && CaseDocs.hasTag(ex, wanted)) return { result: { unchanged: true, note: `${ex.id} already has the tag "${wanted}".` }, step: null };

      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      const added = CaseDocs.addTag(caseData, ex, args.tag);
      if (!added.ok) {
        run.edits -= 1; // nothing changed, so it doesn't count
        const why = { empty: "The tag is empty.", standard: "evidence, answer and discovery are categories, not tags.", duplicate: `${ex.id} already has that tag.` };
        return fail(why[added.reason] || "The tag couldn't be added.");
      }
      renderAll();
      logAI("Agent: Tag Added", `${ex.id}: ${added.name}`);
      return {
        result: { exhibit: ex.id, tags: CaseDocs.customTags(ex) },
        step: { text: `Tagged ${ex.id} “${added.name}”`, ref: ex.id }
      };
    }

    case "link_exhibits_to_request": {
      const keysFor = refs => {
        const keys = [];
        for (const ref of Array.isArray(refs) ? refs : []) {
          const found = exhibitFor(ref);
          if (found.error) return { error: found.error };
          keys.push(ProductionExport.keyOf(found.ex));
        }
        return { keys };
      };
      const add = keysFor(args.exhibitIds);
      if (add.error) return fail(add.error);
      const drop = keysFor(args.removeExhibitIds);
      if (drop.error) return fail(drop.error);
      const pageList = Array.isArray(args.pages) ? args.pages.filter(x => x && x.exhibitId) : [];
      const hasPages = pageList.length > 0;
      if (!add.keys.length && !drop.keys.length && !args.replace && !hasPages) return fail("Name the exhibits to link (exhibitIds) or unlink (removeExhibitIds), or the pages to produce (pages).");
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      const pageMap = {};
      for (const { exhibitId: ref, pages: list } of pageList) {
        const found = exhibitFor(ref);
        if (found.error) { run.edits -= 1; return fail(found.error); }
        const count = (found.ex.pages || []).length || 1;
        const bad = (Array.isArray(list) ? list : []).filter(n => !(Number.isInteger(Number(n)) && n >= 1 && n <= count));
        if (bad.length) { run.edits -= 1; return fail(`${found.ex.id} has ${count} page${count === 1 ? "" : "s"}; page ${bad.join(", ")} doesn't exist.`); }
        pageMap[ProductionExport.keyOf(found.ex)] = list;
      }
      const out = ProductionExport.linkExhibits(caseData, args.requestNumber, add.keys, { replace: Boolean(args.replace), remove: drop.keys, pages: pageMap });
      if (out.error) { run.edits -= 1; return fail(out.error); }
      const labelOf = key => (exhibits.find(ex => ex.uid === key) || {}).id || key;
      const linked = out.exhibits.map(labelOf);
      renderAll();
      const pagesNow = ProductionExport.requests(caseData).find(r => r.number === out.request.number)?.pages || {};
      const withPages = key => `${labelOf(key)}${pagesNow[key] ? `, Pg ${ProductionExport.pagesText(pagesNow[key])}` : ""}`;
      const text = add.keys.length
        ? `Linked ${add.keys.map(withPages).join("; ")} to RFP ${out.request.number}`
        : hasPages && !drop.keys.length ? `Set the pages produced for RFP ${out.request.number}: ${Object.keys(pageMap).map(withPages).join("; ")}`
        : `Updated the exhibits for RFP ${out.request.number}: ${linked.length ? linked.join(", ") : "none"}`;
      logAI("Agent: Production Link", `${text} (now ${linked.join(", ") || "none"})`);
      return {
        result: { request: out.request.number, linkedExhibits: linked },
        step: { text, ...(add.keys.length === 1 ? { ref: labelOf(add.keys[0]) } : {}) }
      };
    }

    case "suggest_exhibits_for_request": {
      const picks = [];
      for (const sug of Array.isArray(args.suggestions) ? args.suggestions : []) {
        const found = exhibitFor(sug && sug.exhibitId);
        if (found.error) return fail(found.error);
        const count = (found.ex.pages || []).length || 1;
        const pages = Array.isArray(sug.pages) ? sug.pages : [];
        const bad = pages.filter(n => !(Number.isInteger(Number(n)) && n >= 1 && n <= count));
        if (bad.length) return fail(`${found.ex.id} has ${count} page${count === 1 ? "" : "s"}; page ${bad.join(", ")} doesn't exist.`);
        picks.push({ key: ProductionExport.keyOf(found.ex), reason: sug.reason, pages });
      }
      if (!picks.length) return fail("Give the exhibits to suggest, each with a reason.");
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      const out = ProductionExport.suggestExhibits(caseData, args.requestNumber, picks);
      const labelOf = key => (exhibits.find(ex => ex.uid === key) || {}).id || key;
      const skipped = (out.skipped || []).map(x => `${labelOf(x.key)}: ${x.why}`);
      if (out.error || !out.added.length) {
        run.edits -= 1;
        if (out.error) return fail(out.error);
        saveCaseState();
        return { result: { request: out.request.number, suggested: [], skipped }, step: null };
      }
      saveCaseState();
      renderAll();
      const pagesOf = key => { const p = (picks.find(x => x.key === key) || {}).pages || []; return p.length ? `, Pg ${ProductionExport.pagesText(p)}` : ""; };
      const text = `Suggested ${out.added.map(k => `${labelOf(k)}${pagesOf(k)}`).join(", ")} for RFP ${out.request.number}`;
      logAI("Agent: Production Suggestion", text);
      return {
        result: { request: out.request.number, suggested: out.added.map(labelOf), skipped, note: "The user accepts or rejects suggestions in Evidence → Produce evidence." },
        step: { text, open: "production" }
      };
    }

    case "review_production_suggestions": {
      const all = ProductionExport.requests(caseData);
      const targets = args.requestNumber == null ? all : all.filter(r => r.number === Number(args.requestNumber));
      if (!targets.length) return fail(args.requestNumber == null ? "The case has none of their requests for production." : `RFP ${args.requestNumber} not found.`);
      const keysFor = refs => (Array.isArray(refs) ? refs : []).map(ref => exhibitFor(ref)).filter(f => !f.error).map(f => ProductionExport.keyOf(f.ex));
      const accept = args.acceptAll ? "all" : keysFor(args.accept);
      const reject = keysFor(args.reject);
      const labelOf = key => (exhibits.find(ex => ex.uid === key) || {}).id || key;
      const done = [];
      for (const r of targets) {
        if (!r.suggestions.length) continue;
        const blocked = ChatAgent.claimEdit(run);
        if (blocked) { done.push(blocked); break; }
        const out = ProductionExport.decideSuggestions(caseData, r.index, { accept, reject });
        if (!out.accepted.length && !out.rejected.length) { run.edits -= 1; continue; }
        done.push(`RFP ${r.number}: ${[out.accepted.length ? `accepted ${out.accepted.map(labelOf).join(", ")}` : "", out.rejected.length ? `rejected ${out.rejected.map(labelOf).join(", ")}` : ""].filter(Boolean).join("; ")}`);
      }
      if (!done.length) return fail("No matching suggestions to accept or reject. get_production_requests lists them.");
      saveCaseState();
      renderAll();
      const text = `Production suggestions: ${done.join(" · ")}`;
      logAI("Agent: Production Suggestions", text);
      return { result: { ok: true, done }, step: { text, open: "production" } };
    }

    case "write_production_response": {
      const request = ProductionExport.requests(caseData).find(r => r.number === Number(args.requestNumber));
      if (!request) return fail(`RFP ${args.requestNumber} not found. Call get_production_requests for their numbers.`);
      if (request.response) return fail(`RFP ${request.number} already has a response. Only the user changes a response that's written.`);
      let text = String(args.text || "").trim().slice(0, 4000);
      if (!text) {
        const plan = ProductionExport.plan(caseData);
        text = ProductionExport.responseFor(request.exhibits.map(k => plan.find(e => e.ex.uid === k)).filter(Boolean));
        if (!text) return fail(`No exhibits are linked to RFP ${request.number}. Link them first, or give the response's text.`);
      }
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      const item = caseData.documentRequests[request.index];
      item.response = text;
      item.status = DiscoveryIngest.responseStatusFor("documentRequests", text);
      renderAll();
      logAI("Agent: Production Response", `RFP ${request.number}: ${text}`);
      return { result: { request: request.number, response: text }, step: { text: `Wrote the response to RFP ${request.number}: ${text.length > 140 ? `${text.slice(0, 139)}…` : text}` } };
    }

    case "set_bates_numbering": {
      const current = BatesNumbering.getBatesConfig(caseData);
      const prefix = typeof args.prefix === "string" ? args.prefix.trim().slice(0, 20) : current.prefix;
      const startNumber = parseInt(args.startNumber, 10) > 0 ? parseInt(args.startNumber, 10) : current.startNumber;
      const digits = Math.min(12, parseInt(args.digits, 10) > 0 ? parseInt(args.digits, 10) : current.digits);
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      caseData.batesConfig = { ...(caseData.batesConfig || {}), prefix, startNumber, digits };
      BatesNumbering.updateCaseBates(caseData);
      renderAll();
      const first = BatesNumbering.formatBates(startNumber, prefix, digits);
      logAI("Agent: Bates Numbering", `Prefix "${prefix}", from ${first}`);
      return { result: { prefix, startNumber, digits, firstNumber: first }, step: { text: `Set Bates numbering to start at ${first}` } };
    }

    case "download_production": {
      const hasRequests = ProductionExport.requests(caseData).length > 0;
      const forRequests = typeof args.forRequests === "boolean" ? args.forRequests : hasRequests;
      let keys = null;
      if (!forRequests && Array.isArray(args.exhibitIds) && args.exhibitIds.length) {
        keys = [];
        for (const ref of args.exhibitIds) {
          const found = exhibitFor(ref);
          if (found.error) return fail(found.error);
          keys.push(ProductionExport.keyOf(found.ex));
        }
      }
      if (run.downloaded) return fail("The production was already downloaded in this run. Tell the user where it is instead.");
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      run.downloaded = true;
      const outcome = await runProduction({ forRequests, exhibits: keys, format: args.format, fill: Boolean(args.fillResponses), supplemental: Boolean(args.supplemental), layout: args.folders === true ? "folders" : "single", includeUnlinked: args.includeUnlinked === true });
      if (!outcome.ok) return fail(outcome.message);
      const pending = ProductionExport.requests(caseData).reduce((n, r) => n + r.suggestions.length, 0);
      return {
        result: { ...(pending ? { pendingSuggestionsNotProduced: pending } : {}), downloaded: outcome.zipName, exhibits: outcome.exhibits, files: outcome.files.slice(0, 60), requestsWithDocuments: outcome.answered, withheldAsPrivileged: outcome.withheld, requests: outcome.requests, responsesFilled: outcome.filled, noOriginalStored: outcome.fellBack },
        step: { text: `Downloaded the production: ${outcome.message.replace(/^Downloaded /, "")}` }
      };
    }

    case "withhold_exhibit": {
      const found = exhibitFor(args.exhibitId);
      if (found.error) return fail(found.error);
      const { ex } = found;
      const withhold = args.withhold !== false;
      if (!withhold && !ProductionExport.privilegeOf(ex)) return { result: { unchanged: true, note: `${ex.id} isn't withheld.` }, step: null };
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      if (!withhold) {
        ProductionExport.setPrivilege(ex, null);
        renderAll();
        logAI("Agent: Privilege", `${ex.id} produced again`);
        return { result: { exhibit: ex.id, withheld: false }, step: { text: `${ex.id} will be produced again (no longer withheld)`, ref: ex.id } };
      }
      const defaults = ProductionExport.privilegeDefaults(ex);
      const before = ProductionExport.privilegeOf(ex) || {};
      const pick = name => (typeof args[name] === "string" && args[name].trim() ? args[name] : before[name] || defaults[name] || "");
      const entry = ProductionExport.setPrivilege(ex, {
        basis: pick("basis"), description: pick("description"), date: pick("date"), docType: pick("docType"), author: pick("author"), recipients: pick("recipients")
      });
      renderAll();
      logAI("Agent: Privilege", `${ex.id} withheld: ${entry.basis}`);
      const missing = ["date", "author", "description"].filter(k => !entry[k]);
      return {
        result: { exhibit: ex.id, withheld: true, logEntry: entry, ...(missing.length ? { stillBlank: missing } : {}) },
        step: { text: `Withheld ${ex.id} (${entry.basis})${entry.description ? `: ${entry.description}` : ""}`, ref: ex.id }
      };
    }

    case "set_confidentiality": {
      const found = exhibitFor(args.exhibitId);
      if (found.error) return fail(found.error);
      const { ex } = found;
      const level = ProductionExport.CONFIDENTIALITY[args.level] ? args.level : "";
      if (ProductionExport.confidentialityOf(ex) === level) return { result: { unchanged: true, exhibit: ex.id }, step: null };
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      ProductionExport.setConfidentiality(ex, level);
      renderAll();
      const legend = level ? ProductionExport.CONFIDENTIALITY[level].legend : "";
      logAI("Agent: Confidentiality", `${ex.id}: ${legend || "not confidential"}`);
      return {
        result: { exhibit: ex.id, confidentiality: legend || "none" },
        step: { text: level ? `Designated ${ex.id} ${legend}` : `${ex.id} is no longer designated confidential`, ref: ex.id }
      };
    }

    case "download_privilege_log": {
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      const out = downloadPrivilegeLog();
      if (!out.ok) { run.edits -= 1; return fail("No exhibits are withheld, so there is no privilege log."); }
      return { result: { downloaded: true, entries: out.count }, step: { text: `Downloaded the privilege log (${out.count} entr${out.count === 1 ? "y" : "ies"})` } };
    }

    case "add_claim_elements": {
      const ref = CaseBoard.resolveRef(caseData, args.count);
      if (!ref || ref.type !== "count") return fail(`"${args.count}" isn't a claim. Use 'Count 1', 'Count 2', … (get_case_board lists them).`);
      const count = caseData.counts.find(c => c.id === ref.key);
      const board = CaseBoard.boardOf(caseData);
      const have = new Set(board.elements.filter(e => e.countKey === ref.key).map(e => e.text.trim().toLowerCase()));
      const wanted = (Array.isArray(args.elements) && args.elements.length ? args.elements : CaseBoard.suggestedElements(count))
        .map(t => String(t || "").trim()).filter(t => t && !have.has(t.toLowerCase()));
      if (!wanted.length) return { result: { unchanged: true, note: "The claim already has those elements (or no usual elements are known for it: give them)." }, step: null };
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      CaseBoard.addCard(caseData, "count", ref.key);
      wanted.forEach(t => CaseBoard.addElement(caseData, ref.key, t));
      CaseBoard.autoLayout(caseData, "claims");
      if (typeof renderCaseBoard === "function") renderCaseBoard();
      const label = CaseBoard.describe(caseData, { type: "count", key: ref.key }).label;
      logAI("Agent: Case board", `${label}: ${wanted.join("; ")}`);
      return {
        result: { count: label, added: wanted, elements: CaseBoard.summary(caseData).claims.find(c => c.count === label)?.elements.map(e => e.ref) },
        step: { text: `Added ${wanted.length} element${wanted.length === 1 ? "" : "s"} to ${label} on the case board: ${wanted.join("; ")}` }
      };
    }

    // --- Case board (#132): the agent builds out the board by references such as "Fact 4" -----------------
    case "link_board_items": {
      const specs = (Array.isArray(args.links) ? args.links : [args]).filter(l => l && l.from && l.to).slice(0, 40);
      if (!specs.length) return fail("Give links: [{ from, to, type, note }].");
      const confirmed = args.confirmed === true;
      const results = [];
      const made = [];
      for (const spec of specs) {
        const blocked = ChatAgent.claimEdit(run);
        if (blocked) { results.push({ from: spec.from, to: spec.to, status: "not made", error: blocked }); break; }
        const out = CaseBoard.linkRefs(caseData, spec, { confirmed });
        if (out.status === "error" || out.status === "unchanged") run.edits -= 1;   // nothing changed, so it doesn't count
        results.push(out);
        if (out.status === "added" || out.status === "accepted" || out.status === "pages added") made.push(`${out.from} ${out.type} ${out.to}`);
      }
      if (!made.length) return { result: { results }, step: null };
      if (typeof renderCaseBoard === "function") renderCaseBoard();
      logAI("Agent: Case board", `${confirmed ? "Linked" : "Suggested"}: ${made.join("; ")}`);
      const shown = made.slice(0, 3).join("; ") + (made.length > 3 ? `; and ${made.length - 3} more` : "");
      return {
        result: { results, ...(confirmed ? {} : { note: "Suggestions show dashed on the board until the user accepts them." }) },
        step: { text: `${confirmed ? "Linked" : "Suggested"} on the case board: ${shown}` }
      };
    }

    case "review_board_suggestions": {
      const board = CaseBoard.boardOf(caseData);
      const accept = args.decision !== "reject";
      let targets = board.links.filter(l => l.proposed);
      if (Array.isArray(args.links) && args.links.length) {
        targets = args.links.map(l => CaseBoard.linkBetween(caseData, l.from, l.to)).filter(l => l && l.proposed);
      }
      if (!targets.length) return { result: { unchanged: true, note: "No matching suggestions on the board." }, step: null };
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      targets.forEach(l => (accept ? CaseBoard.acceptLink(caseData, l.id) : CaseBoard.removeLink(caseData, l.id)));
      if (typeof renderCaseBoard === "function") renderCaseBoard();
      const text = `${accept ? "Accepted" : "Rejected"} ${targets.length} suggested link${targets.length === 1 ? "" : "s"} on the case board`;
      logAI("Agent: Case board", text);
      return { result: { [accept ? "accepted" : "rejected"]: targets.length }, step: { text } };
    }

    case "remove_board_link": {
      const link = CaseBoard.linkBetween(caseData, args.from, args.to);
      if (!link) return fail(`No link between ${args.from} and ${args.to} on the board.`);
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      CaseBoard.removeLink(caseData, link.id);
      if (typeof renderCaseBoard === "function") renderCaseBoard();
      logAI("Agent: Case board", `Removed the link between ${args.from} and ${args.to}`);
      return { result: { removed: true }, step: { text: `Removed the link between ${args.from} and ${args.to} on the case board` } };
    }

    case "add_to_board": {
      const refs = (Array.isArray(args.items) ? args.items : []).slice(0, 40);
      const board = CaseBoard.boardOf(caseData);
      const added = [];
      const errors = [];
      for (const ref of refs) {
        const before = board.cards.length;
        const out = CaseBoard.cardForRef(caseData, ref);
        if (out.error) errors.push(out.error);
        else if (board.cards.length > before) added.push(out.label);
      }
      if (!added.length) return { result: { added: [], ...(errors.length ? { errors } : { note: "Already on the board." }) }, step: null };
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      if (typeof renderCaseBoard === "function") renderCaseBoard();
      logAI("Agent: Case board", `Added ${added.join(", ")}`);
      return { result: { added, ...(errors.length ? { errors } : {}) }, step: { text: `Put ${added.join(", ")} on the case board` } };
    }

    case "add_board_note": {
      const text = String(args.text || "").trim();
      if (!text) return fail("Give the note's text.");
      const target = args.connect_to ? CaseBoard.cardForRef(caseData, args.connect_to) : null;
      if (target && target.error) return fail(target.error);
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      const note = CaseBoard.addNote(caseData, text);
      const ref = `Note ${CaseBoard.boardOf(caseData).notes.length}`;
      if (target) CaseBoard.connect(caseData, note.card.id, target.card.id, args.type || "related");
      if (typeof renderCaseBoard === "function") renderCaseBoard();
      logAI("Agent: Case board", `${ref}: ${text}`);
      return { result: { note: ref, ...(target ? { connectedTo: target.label } : {}) }, step: { text: `Added a note to the case board${target ? ` on ${target.label}` : ""}: ${text}` } };
    }

    case "edit_claim_element": {
      const ref = CaseBoard.resolveRef(caseData, args.element);
      if (!ref || ref.type !== "element") return fail(`"${args.element}" isn't an element. Use 'Count 1 element 2' (get_case_board lists them).`);
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      const board = CaseBoard.boardOf(caseData);
      const before = (board.elements.find(e => e.id === ref.key) || {}).text || "";
      let text;
      if (args.remove) {
        const card = board.cards.find(c => c.type === "element" && c.key === ref.key);
        if (card) CaseBoard.removeCard(caseData, card.id);
        text = `Removed the element "${before}" from the case board`;
      } else {
        if (!String(args.text || "").trim()) { run.edits -= 1; return fail("Give the new wording, or remove: true."); }
        CaseBoard.setElementText(caseData, ref.key, args.text);
        text = `Reworded an element on the case board: "${before}" → "${String(args.text).trim()}"`;
      }
      if (typeof renderCaseBoard === "function") renderCaseBoard();
      logAI("Agent: Case board", text);
      return { result: { done: true, note: args.remove ? "Later elements of this claim are renumbered." : undefined }, step: { text } };
    }

    case "arrange_board": {
      const layout = CaseBoardLayout.IDS.includes(args.layout) ? args.layout : "best";
      const open = document.getElementById("caseBoard") && !document.getElementById("caseBoard").hidden;
      let out = open ? await caseBoardArrange(layout, { quiet: true }) : null;
      if (!out) {
        // Board closed (or the arranging was cancelled): arrange in the background without the board's sizes
        const res = await caseBoardJob("arrange", Object.assign(CaseBoard.layoutInput(caseData), { mode: layout }), "Arranging the board");
        if (!res) return fail("Arranging was cancelled.");
        CaseBoard.applyLayout(caseData, res.positions);
        saveCaseState();
        out = res;
      }
      const name = (CaseBoardLayout.LAYOUTS.find(l => l.id === out.layout) || {}).label || out.layout;
      return {
        result: { arranged: out.layout, crossingLines: out.crossings, linesBehindCards: out.throughCards },
        step: { text: `Arranged the case board (${name}): ${out.crossings ? `${out.crossings} crossing line${out.crossings === 1 ? "" : "s"}` : "no crossing lines"}` }
      };
    }

    case "add_discovery_request": {
      const found = DiscoveryAudit.findDocument(caseData, args.document);
      if (!found) return fail(`Document "${args.document}" not found. Call read_document without a document to list them.`);
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      const out = DiscoveryAudit.addRequest(caseData, found.doc, args, { newId: newDiscoveryId });
      if (out.error) {
        run.edits -= 1; // nothing changed, so it doesn't count
        return fail(out.error);
      }
      const what = DiscoveryAudit.requestName(out.kind, out.number);
      const where = `${found.label}${out.page ? `, page ${out.page}` : ""}`;
      const text = out.action === "responded" ? `Filled in the response to ${what} from ${where}` : `Added ${what} from ${where}`;
      renderAll();
      logAI("Agent: Discovery Request", text);
      return { result: { ...out, document: found.label }, step: { text, ref: found.label } };
    }

    case "propose_people": {
      const added = [], skipped = [];
      for (const p of Array.isArray(args.people) ? args.people : []) {
        const blocked = ChatAgent.claimEdit(run);
        if (blocked) { skipped.push(blocked); break; }
        const out = People.add(caseData, { name: p.name, role: p.role, organization: p.organization, contact: p.contact, aliases: p.alsoCalled, notes: p.whatTheyKnow, proposed: true });
        if (out.error || !out.added) { run.edits -= 1; skipped.push(out.error ? `${p.name || "?"}: ${out.error}` : `${out.person.name} is listed already.`); continue; }
        added.push(`${out.person.name} (${out.person.role.toLowerCase()})`);
      }
      if (!added.length) return fail(skipped.join(" ") || "No people to propose.");
      saveCaseState();
      renderAll();
      const text = `Proposed ${added.length} ${added.length === 1 ? "person" : "people"}: ${added.join(", ")}`;
      logAI("Agent: People", text);
      return { result: { ok: true, proposed: added.length, skipped, note: "The user keeps or drops them under Case → People." }, step: { text } };
    }

    case "read_scanned_pages": {
      let doc = null;
      if (args.document) {
        const found = DiscoveryAudit.findDocument(caseData, args.document);
        if (!found) return fail(`Document "${args.document}" not found.`);
        doc = found.doc;
      }
      const waiting = OcrPages.pending(caseData, doc).reduce((n, x) => n + x.pages.length, 0);
      if (!waiting) return { result: { ok: true, pages: 0, note: "No scanned pages are waiting for OCR there." } };
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      const out = await ocrScannedPages({ doc, quiet: true });
      if (out.busy) { run.edits -= 1; return fail("OCR is already reading pages; try again when it's done."); }
      if (!out.pages) { run.edits -= 1; return fail("OCR couldn't read the pages (the OCR library may not have loaded)."); }
      return {
        result: { ok: true, pages: out.pages, words: out.words, lowConfidencePages: out.low, failed: out.failed },
        step: { text: `Read ${out.pages} scanned ${out.pages === 1 ? "page" : "pages"} with OCR${args.document ? ` in ${args.document}` : ""}${out.low ? ` (${out.low} hard to read)` : ""}` }
      };
    }

    case "mark_transcript": {
      const found = exhibitFor(args.exhibitId);
      if (found.error) return fail(found.error);
      const witness = String(args.witness || "").trim().slice(0, 120);
      if (!witness) return fail("Name the witness.");
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      found.ex.deposition = { witness, date: DiscoveryResponse.parseDate(args.date) || "" };
      const n = Depositions.lines(found.ex).length;
      saveCaseState();
      renderAll();
      return { result: { ok: true, numberedLines: n, ...(n ? {} : { note: "No numbered lines were found in its text, so it can't be quoted by page:line." }) }, step: { text: `Marked ${found.ex.id} as ${witness}'s deposition (${n} lines)` } };
    }

    case "quote_deposition": {
      const q = Depositions.quote(caseData, args.exhibitId, args.from, args.to || args.from);
      if (q.error) return fail(q.error);
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      const ex = Depositions.find(caseData, args.exhibitId);
      const date = String(args.date || "").trim().slice(0, 60) || DiscoveryResponse.formatDate(ex.deposition.date) || "";
      if (!Array.isArray(caseData.timeline)) caseData.timeline = [];
      caseData.timeline.push({ ...Depositions.chronologyFact(q, { date }), servedBy: PartySide.defaultSide("timeline", caseData.partyRole, "manual") });
      saveCaseState();
      renderAll();
      return { result: { ok: true, fact: caseData.timeline.length, cite: q.cite }, step: { text: `Quoted ${q.cite} in the chronology (Fact ${caseData.timeline.length})`, timelineIndex: caseData.timeline.length - 1 } };
    }

    case "draft_deposition_outline": {
      const name = String(args.person || "").trim().toLowerCase();
      const person = People.list(caseData).find(p => [p.name, ...(p.aliases || [])].some(n => n.toLowerCase() === name));
      if (!person) return fail(`${args.person} isn't under People. Add them with propose_people first.`);
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      const topics = (Array.isArray(args.topics) ? args.topics : []).filter(t => t && t.topic).slice(0, 40)
        .map(t => ({ topic: String(t.topic).slice(0, 300), source: String(t.source || "").slice(0, 120), questions: (Array.isArray(t.questions) ? t.questions : []).map(q => String(q).slice(0, 400)).slice(0, 20) }));
      makeDepositionOutline(person, topics);
      return { result: { ok: true, furtherTopics: topics.length }, step: { text: `Drafted a deposition outline for ${person.name}${topics.length ? ` with ${topics.length} further topic${topics.length === 1 ? "" : "s"}` : ""}` } };
    }

    case "propose_damages": {
      const lines = Array.isArray(args.lines) ? args.lines : [];
      const added = [], problems = [];
      for (const l of lines) {
        const cite = String(l.exhibit || "").replace(/^#\[|\]$/g, "").trim();
        const target = ExhibitRef.resolve(caseData, cite);
        if (!target || target.kind !== "exhibit") { problems.push(`${l.item || "A line"}: "${cite}" isn't an exhibit page in the case.`); continue; }
        const blocked = ChatAgent.claimEdit(run);
        if (blocked) { problems.push(blocked); break; }
        const line = Damages.addLine(caseData, { category: l.category, description: l.item, amount: l.amount, date: l.date, cite, proposed: true });
        if (line.error) { run.edits -= 1; problems.push(`${l.item || "A line"}: ${line.error}`); continue; }
        added.push(`${Damages.money(line.amount)} (${line.cite})`);
      }
      if (!added.length) return fail(problems.join(" ") || "No lines to propose.");
      saveCaseState();
      renderAll();
      const text = `Proposed ${added.length} damages line${added.length === 1 ? "" : "s"}: ${added.join(", ")}`;
      logAI("Agent: Damages", text);
      return { result: { ok: true, proposed: added.length, problems, note: "The user keeps or drops them in the Damages dialog (Relief section or Case → Damages)." }, step: { text } };
    }

    case "ingest_discovery_document": {
      const found = DiscoveryAudit.findDocument(caseData, args.document);
      if (!found) return fail(`Document "${args.document}" not found. Call read_document without a document to list them.`);
      const index = CaseDocs.discovery(caseData).indexOf(found.doc);
      if (index < 0) return fail(`${found.label} isn't a discovery document. Read it with read_document and use add_discovery_request or suggest_responses instead.`);
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      const out = await ingestDiscoveryDoc(index);
      if (!out || out.error || out.closed || !(out.added || out.updated)) {
        run.edits -= 1; // nothing changed, so it doesn't count
        const why = !out ? "It couldn't be read." : out.error || (out.closed ? "The user closed the review without adding anything." : "Nothing new was kept.");
        return { result: { ok: false, document: found.label, ...(out || {}), message: why }, step: { text: `Ingested ${found.label}: nothing added`, ref: found.label } };
      }
      const parts = [];
      if (out.added) parts.push(`added ${out.added} ${out.added === 1 ? "request" : "requests"}`);
      if (out.updated) parts.push(`filled in ${out.updated} ${out.updated === 1 ? "response" : "responses"}`);
      const text = `Ingested ${found.label}: ${parts.join(", ")}`;
      logAI("Agent: Ingest", text);
      return { result: { ok: true, document: found.label, ...out }, step: { text, ref: found.label } };
    }

    case "suggest_responses": {
      const kind = args.kind;
      if (!DiscoveryResponse.isKind(kind)) return fail("kind must be interrogatories, documentRequests or admissions.");
      const side = args.side === "ours" ? "ours" : "theirs";
      const built = ResponseAI.suggestionsFrom(caseData, kind, side, args.suggestions);
      if (!built.items.length) return fail(built.problems.join(" ") || "No suggestions to review.");
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      const k = DiscoveryResponse.KINDS[kind];
      const applied = await reviewSuggestedResponses(kind, built, {
        title: side === "ours" ? `Their responses to our ${k.plural}` : `Suggested responses: ${k.plural}`
      });
      if (!applied) {
        run.edits -= 1;
        return { result: { ok: false, applied: 0, skipped: built.problems, message: applied === null ? "The user closed the review without adding." : "Nothing was added." }, step: { text: `Suggested ${built.items.length} ${built.items.length === 1 ? "response" : "responses"}: none kept` } };
      }
      const left = built.problems.length ? ` (${built.problems.length} left out: ${built.problems.join(" ")})` : "";
      const text = `Filled in ${applied} ${applied === 1 ? "response" : "responses"} to ${side === "ours" ? "our" : "their"} ${k.plural}${left}`;
      renderAll();
      logAI("Agent: Responses", text);
      return { result: { ok: true, applied, offered: built.items.length, skipped: built.problems }, step: { text } };
    }

    case "record_contradictions": {
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      const findings = Array.isArray(args.findings) ? args.findings : [];
      const out = Contradictions.accept(caseData, { findings });
      out.added.forEach(f => {
        const asked = findings.find(x => x && x.on_board && x.a && String(x.a.cite).toLowerCase() === f.a.cite.toLowerCase() && x.b && String(x.b.cite).toLowerCase() === f.b.cite.toLowerCase());
        if (asked) Contradictions.toBoard(caseData, f);
      });
      if (!out.added.length) { run.edits -= 1; return fail(out.dropped.join(" ") || "No findings to record."); }
      saveCaseState();
      renderAll();
      const text = `Recorded ${out.added.length} ${out.added.length === 1 ? "contradiction" : "contradictions"}: ${out.added.map(f => `${f.a.cite} vs ${f.b.cite}`).join(", ")}${out.dropped.length ? ` (${out.dropped.length} left out)` : ""}`;
      logAI("Agent: Contradictions", text);
      return { result: { ok: true, recorded: out.added.length, left_out: out.dropped }, step: { text } };
    }

    default:
      return fail(`Unknown action: ${name}`);
  }
};
