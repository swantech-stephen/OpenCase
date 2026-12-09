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
      if (!add.keys.length && !drop.keys.length && !args.replace) return fail("Name the exhibits to link (exhibitIds) or unlink (removeExhibitIds).");
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      const out = ProductionExport.linkExhibits(caseData, args.requestNumber, add.keys, { replace: Boolean(args.replace), remove: drop.keys });
      if (out.error) { run.edits -= 1; return fail(out.error); }
      const labelOf = key => (exhibits.find(ex => ex.uid === key) || {}).id || key;
      const linked = out.exhibits.map(labelOf);
      renderAll();
      const text = add.keys.length
        ? `Linked ${add.keys.map(labelOf).join(", ")} to RFP ${out.request.number}`
        : `Updated the exhibits for RFP ${out.request.number}: ${linked.length ? linked.join(", ") : "none"}`;
      logAI("Agent: Production Link", `${text} (now ${linked.join(", ") || "none"})`);
      return {
        result: { request: out.request.number, linkedExhibits: linked },
        step: { text, ...(add.keys.length === 1 ? { ref: labelOf(add.keys[0]) } : {}) }
      };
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
      const outcome = await runProduction({ forRequests, exhibits: keys, format: args.format, fill: Boolean(args.fillResponses) });
      if (!outcome.ok) return fail(outcome.message);
      return {
        result: { downloaded: outcome.zipName, exhibits: outcome.exhibits, files: outcome.files.slice(0, 60), requestsWithDocuments: outcome.answered, withheldAsPrivileged: outcome.withheld, requests: outcome.requests, responsesFilled: outcome.filled, noOriginalStored: outcome.fellBack },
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

    case "propose_board_link": {
      const from = CaseBoard.resolveRef(caseData, args.from);
      const to = CaseBoard.resolveRef(caseData, args.to);
      if (!from) return fail(`"${args.from}" not found. Use 'Fact 4', 'Exhibit 3', 'Their Interrogatory 2' or 'Count 1 element 2'.`);
      if (!to) return fail(`"${args.to}" not found. Use 'Count 1 element 2' (get_case_board lists them).`);
      const type = CaseBoard.LINK_TYPES.some(t => t.id === args.type) ? args.type : "supports";
      const board = CaseBoard.boardOf(caseData);
      const a = CaseBoard.addCard(caseData, from.type, from.key);
      const b = CaseBoard.addCard(caseData, to.type, to.key);
      if (board.links.some(l => l.from === a.id && l.to === b.id && l.type === type)) return { result: { unchanged: true, note: "That link is already on the board." }, step: null };
      const blocked = ChatAgent.claimEdit(run);
      if (blocked) return fail(blocked);
      CaseBoard.connect(caseData, a.id, b.id, type, { note: String(args.note || "").slice(0, 300), proposed: true });
      if (typeof renderCaseBoard === "function") renderCaseBoard();
      const fromLabel = CaseBoard.describe(caseData, a).label;
      const toLabel = CaseBoard.describe(caseData, b).label;
      logAI("Agent: Case board", `Suggested ${fromLabel} ${type} ${toLabel}: ${args.note || ""}`);
      return {
        result: { suggested: true, from: fromLabel, to: toLabel, type, note: "Shown dashed on the board until the user accepts it." },
        step: { text: `Suggested on the case board: ${fromLabel} ${type} ${toLabel}${args.note ? ` (${args.note})` : ""}` }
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

    default:
      return fail(`Unknown action: ${name}`);
  }
};
