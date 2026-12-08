// Function Module: executeMicroAction
window.executeMicroAction = async function executeMicroAction(decision) {
  let payload = decision.payload;

  if (typeof payload === "string" && (payload.startsWith("{") || payload.startsWith("["))) {
    try { payload = JSON.parse(payload); } catch (e) { /* keep string */ }
  }

  switch (decision.action) {
    case "ASK_QUESTION":
      document.getElementById("aiQuestionText").innerText = typeof payload === "string" ? payload : (payload.question || JSON.stringify(payload));
      document.getElementById("aiPromptBox").classList.remove("hidden");
      break;
    case "REIMPORT_EXHIBIT": {
      let targets = [];
      let question = "";

      // 1. Flexible Payload Normalization
      if (typeof payload === "object" && payload !== null) {
        question = payload.question || "";
        
        if (Array.isArray(payload.targets) && payload.targets.length > 0) {
          targets = payload.targets;
        } else if (payload.exhibit) {
          // Fallback for single-exhibit payload shape
          let parsedPages = [1];
          if (Array.isArray(payload.pages)) {
            parsedPages = payload.pages.map(p => parseInt(p, 10)).filter(n => !isNaN(n));
          } else if (typeof payload.pages === "number") {
            parsedPages = [payload.pages];
          } else if (typeof payload.pages === "string") {
            const matches = payload.pages.match(/\d+/g);
            if (matches) parsedPages = matches.map(n => parseInt(n, 10));
          }

          targets = [{
            exhibit: payload.exhibit,
            pages: parsedPages
          }];
        }
      } else if (typeof payload === "string") {
        try {
          const parsed = JSON.parse(payload);
          question = parsed.question || "";
          if (Array.isArray(parsed.targets)) {
            targets = parsed.targets;
          } else if (parsed.exhibit) {
            targets = [{ exhibit: parsed.exhibit, pages: parsed.pages || [1] }];
          }
        } catch (e) {
          targets = [{ exhibit: payload, pages: [1] }];
        }
      }

      if (targets.length === 0) {
        logAI("Re-import Skipped", "No valid exhibit targets provided in payload.");
        setTimeout(() => runOrchestrator(), 100);
        break;
      }

      // Cap at 2 targets total per turn
      const cappedTargets = targets.slice(0, 2);

      // 2. Process each target exhibit
      for (const item of cappedTargets) {
        const rawRefStr = String(item.exhibit || "").trim();
        const digitsMatch = rawRefStr.match(/\d+/);
        const extractedNum = digitsMatch ? digitsMatch[0] : null;

        const targetIndex = CaseDocs.exhibits(caseData).findIndex((e, idx) => {
          const eId = String(e.id || "").toLowerCase().trim();
          const cleanRef = rawRefStr.toLowerCase();

          if (eId === cleanRef) return true;
          if (extractedNum !== null) {
            const targetNum = parseInt(extractedNum, 10);
            if (targetNum === idx + 1 || targetNum === idx) return true;
            if (eId.includes(String(targetNum))) return true;
          }
          return false;
        });

        if (targetIndex !== -1) {
          const ex = CaseDocs.exhibits(caseData)[targetIndex];
          
          // Check & increment loop limit per exhibit
          ex.reimportCount = (ex.reimportCount || 0) + 1;

          if (ex.reimportCount > 3) {
            const blockMsg = `Orchestration Loop Blocked. Exhibit "${ex.id}" re-imported ${ex.reimportCount - 1} times already. Skipping to prevent infinite loop.`;
            logAI("Orchestration Loop Blocked", blockMsg);
            continue;
          }

          // Normalize pages array for target call
          let targetPages = item.pages;
          if (!Array.isArray(targetPages)) {
            targetPages = typeof targetPages === "number" ? [targetPages] : [1];
          }

          // Execute reimport with focused exhibit, question, and page list
          await reimportExhibit(targetIndex, question, targetPages);
        } else {
          logAI("Re-import Skipped", `Exhibit target "${rawRefStr}" not found in case exhibits.`);
        }
      }

      // Resume orchestrator loop for next action after processing all targets
      setTimeout(() => runOrchestrator(), 500);
      break;
    }

    case "COMPLETE":
      logAI("Finished", "Case preparation complete. All exhibits mapped.");
      break;

    default:
      logAI("Warning", `Unknown action "${decision.action}" requested.`);
      break;
  }
}
