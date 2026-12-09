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
