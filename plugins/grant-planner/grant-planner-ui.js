// Grant planner plugin (issue #1064): the panel (Case → More → Grant planner), the deadlines it adds and the
// grant_planner agent tool. Both the panel and the tool call GrantPlanner (grant-planner.js).
(function () {
  const G = GrantPlanner;
  const gpEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const opts = (list, val) => list.map(x => `<option value="${x.id}"${x.id === val ? " selected" : ""}>${gpEsc(x.label)}</option>`).join("");
  const docLabels = () => {
    try { return (CaseDocs.entries(caseData) || []).map(e => e.doc.title || e.doc.name || e.doc.id).filter(Boolean); } catch { return []; }
  };
  const persist = () => { try { saveCaseState(); } catch { /* saved with the next change */ } try { renderDeadlines(); } catch { /* not on this page */ } };

  function grantHtml(g) {
    const t = G.totals(g);
    const flags = G.check(g);
    const docs = docLabels();
    const rows = g.items.map(it => `
      <tr data-item="${gpEsc(it.id)}">
        <td><select class="field-input" data-f="category" aria-label="Category">${opts(G.CATEGORIES, it.category)}</select></td>
        <td><input class="field-input" data-f="description" value="${gpEsc(it.description)}" placeholder="What it is" aria-label="Description"></td>
        <td><input class="field-input gp-num" data-f="qty" type="number" min="0" step="any" value="${gpEsc(it.qty)}" aria-label="Quantity"></td>
        <td><input class="field-input gp-num" data-f="unitCost" type="number" min="0" step="any" value="${gpEsc(it.unitCost || "")}" aria-label="Unit cost"></td>
        <td class="gp-money">${G.money(G.itemTotal(it))}</td>
        <td><input class="field-input gp-num" data-f="matchShare" type="number" min="0" step="any" value="${gpEsc(it.matchShare || "")}" aria-label="Your share (match)"></td>
        <td><input class="field-input" data-f="vendor" value="${gpEsc(it.vendor)}" placeholder="Vendor" aria-label="Vendor"></td>
        <td><input class="field-input" data-f="quote" value="${gpEsc(it.quote)}" list="gpDocs" placeholder="Quote (document)" aria-label="Quote document"></td>
        <td><button type="button" class="btn btn-small" data-gp="remove-item" aria-label="Remove this line">✕</button></td>
      </tr>
      <tr class="gp-why-row" data-item="${gpEsc(it.id)}"><td></td><td colspan="8"><input class="field-input" data-f="why" value="${gpEsc(it.why)}" placeholder="Why the project needs it (for the budget justification)" aria-label="Justification"></td></tr>`).join("");
    const cats = G.CATEGORIES.filter(c => t.byCategory[c.id]).map(c => `<li>${gpEsc(c.label)}: ${G.money(t.byCategory[c.id].total)} <span class="muted">(asked ${G.money(t.byCategory[c.id].grant)}, match ${G.money(t.byCategory[c.id].match)})</span></li>`).join("");
    return `<article class="gp-grant" data-grant="${gpEsc(g.id)}">
      <header class="gp-grant-head">
        <strong>${gpEsc(G.grantName(g))}</strong>
        <select class="field-input gp-status" data-g="status" aria-label="Status">${opts(G.STATUSES, g.status)}</select>
        <button type="button" class="btn btn-small" data-gp="remove-grant">Remove</button>
      </header>
      <div class="gp-fields">
        <label>Funder <input class="field-input" data-g="funder" value="${gpEsc(g.funder)}" placeholder="USDA NRCS, state ag dept…"></label>
        <label>Program <input class="field-input" data-g="program" value="${gpEsc(g.program)}" placeholder="EQIP, VAPG, REAP, SARE…"></label>
        <label>Deadline <input class="field-input" type="date" data-g="deadline" value="${gpEsc(g.deadline)}"></label>
        <label>Cap (most you can ask) <input class="field-input gp-num" type="number" min="0" step="any" data-g="cap" value="${gpEsc(g.cap || "")}"></label>
        <label>Match <select class="field-input" data-g="matchType">${opts(G.MATCH_TYPES, g.matchType)}</select></label>
        ${g.matchType !== "none" ? `<label>${g.matchType === "amount" ? "Match amount ($)" : "Match (%)"} <input class="field-input gp-num" type="number" min="0" step="any" data-g="match" value="${gpEsc(g.match || "")}"></label>` : ""}
        <label>Indirect rate allowed (%) <input class="field-input gp-num" type="number" min="0" step="any" data-g="indirectRate" value="${gpEsc(g.indirectRate || "")}"></label>
      </div>
      <label class="gp-wide">Who can apply and other rules from the notice <textarea class="field-input" rows="2" data-g="eligibility">${gpEsc(g.eligibility)}</textarea></label>
      <h4>Budget</h4>
      <div class="gp-table-wrap"><table class="gp-table">
        <thead><tr><th>Category</th><th>Item</th><th>Qty</th><th>Unit cost</th><th>Total</th><th>Your share</th><th>Vendor</th><th>Quote</th><th></th></tr></thead>
        <tbody>${rows || `<tr><td colspan="9" class="muted">No line items yet.</td></tr>`}</tbody>
      </table></div>
      <div class="gp-row">
        <button type="button" class="btn btn-small" data-gp="add-item">Add a line</button>
        ${G.data(caseData).grants.length > 1 ? `<select class="field-input gp-copy-from" aria-label="Copy lines from"><option value="">Copy lines from…</option>${G.data(caseData).grants.filter(x => x !== g).map(x => `<option value="${gpEsc(x.id)}">${gpEsc(G.grantName(x))}</option>`).join("")}</select>` : ""}
      </div>
      <datalist id="gpDocs">${docs.map(d => `<option value="${gpEsc(d)}">`).join("")}</datalist>
      <div class="gp-totals">
        <ul>${cats}</ul>
        <p><strong>Total ${G.money(t.total)}</strong> · Asked of the funder <strong>${G.money(t.request)}</strong>${t.cap ? ` of ${G.money(t.cap)} cap` : ""} · Your match <strong>${G.money(t.match)}</strong>${t.required ? ` of ${G.money(t.required)} required` : ""}</p>
      </div>
      ${flags.length ? `<ul class="gp-flags">${flags.map(f => `<li class="gp-flag is-${f.level}">${gpEsc(f.text)}</li>`).join("")}</ul>` : `<p class="gp-ok">Nothing to fix in this budget.</p>`}
      <div class="gp-row gp-drafts">${Object.entries(G.DRAFTS).map(([k, d]) => `<button type="button" class="btn btn-small" data-gp="draft" data-kind="${k}">Draft: ${gpEsc(d.label.toLowerCase())}</button>`).join("")}</div>
      <div class="gp-draft" hidden><textarea class="field-input" rows="12" readonly aria-label="Draft"></textarea>
        <div class="gp-row"><button type="button" class="btn btn-small btn-primary" data-gp="copy">Copy</button><button type="button" class="btn btn-small" data-gp="download">Download as text</button></div></div>
    </article>`;
  }

  function panelHtml() {
    const d = G.data(caseData);
    const p = d.project;
    return `<p class="field-hint">Plan what to ask a grant for and itemize it. Enter the cap, match and rules from the funder's notice: no program's rules are built in. ${gpEsc(G.NOTICE)}</p>
      <details class="gp-project" ${p.need || p.title ? "" : "open"}><summary><strong>The project</strong>${p.title ? `: ${gpEsc(p.title)}` : ""}</summary>
        <label class="gp-wide">Project title <input class="field-input" data-p="title" value="${gpEsc(p.title)}" placeholder="Cold storage for direct-market produce"></label>
        <label class="gp-wide">The need <textarea class="field-input" rows="3" data-p="need" placeholder="What problem does this solve, for whom, and how big is it?">${gpEsc(p.need)}</textarea></label>
        <label class="gp-wide">Goals <textarea class="field-input" rows="2" data-p="goals" placeholder="What the project will do">${gpEsc(p.goals)}</textarea></label>
        <label class="gp-wide">Outcomes you'll measure <textarea class="field-input" rows="2" data-p="outcomes" placeholder="Pounds sold, acres covered, water saved, customers reached">${gpEsc(p.outcomes)}</textarea></label>
        <label class="gp-wide">Timeline and milestones <textarea class="field-input" rows="2" data-p="timeline" placeholder="Order in March, install by June, first harvest stored in July">${gpEsc(p.timeline)}</textarea></label>
      </details>
      <div class="gp-grants">${d.grants.map(grantHtml).join("") || `<p class="muted">No grants yet. Add the first one you're looking at.</p>`}</div>
      <div class="gp-row"><button type="button" class="btn btn-primary" data-gp="add-grant">Add a grant</button>
        <button type="button" class="btn" data-gp="ask-agent" data-requires-ai>Plan it with the agent</button></div>`;
  }

  function openGrantPlanner() {
    const wrap = document.createElement("div");
    wrap.className = "grant-planner";
    const draw = () => { wrap.innerHTML = panelHtml(); };
    const grantOf = el => el.closest("[data-grant]")?.dataset.grant;
    const change = e => {
      const el = e.target;
      if (el.dataset.p) { G.updateProject(caseData, { [el.dataset.p]: el.value }); persist(); return; }
      if (el.dataset.g) { G.updateGrant(caseData, grantOf(el), { [el.dataset.g]: el.value }); persist(); if (e.type === "change") draw(); return; }
      if (el.dataset.f) { G.updateItem(caseData, grantOf(el), el.closest("[data-item]").dataset.item, { [el.dataset.f]: el.value }); persist(); if (e.type === "change") draw(); return; }
      if (el.classList.contains("gp-copy-from") && el.value) { G.copyItems(caseData, el.value, grantOf(el)); persist(); draw(); }
    };
    wrap.addEventListener("change", change);
    wrap.addEventListener("click", e => {
      const b = e.target.closest("[data-gp]");
      if (!b) return;
      const gid = grantOf(b);
      const act = b.dataset.gp;
      if (act === "add-grant") { G.addGrant(caseData, { status: "researching" }); persist(); draw(); wrap.querySelector(".gp-grant:last-child [data-g='funder']")?.focus(); }
      if (act === "remove-grant" && confirm("Remove this grant and its budget?")) { G.removeGrant(caseData, gid); persist(); draw(); }
      if (act === "add-item") { G.addItem(caseData, gid, {}); persist(); draw(); [...wrap.querySelectorAll(`[data-grant="${gid}"] [data-f="description"]`)].pop()?.focus(); }
      if (act === "remove-item") { G.removeItem(caseData, gid, b.closest("[data-item]").dataset.item); persist(); draw(); }
      if (act === "draft") {
        const box = b.closest(".gp-grant").querySelector(".gp-draft");
        box.hidden = false;
        box.dataset.kind = b.dataset.kind;
        box.querySelector("textarea").value = G.draft(caseData, G.findGrant(caseData, gid), b.dataset.kind);
      }
      if (act === "copy") { const ta = b.closest(".gp-draft").querySelector("textarea"); navigator.clipboard?.writeText(ta.value).catch(() => {}); ta.select(); }
      if (act === "download") {
        const box = b.closest(".gp-draft");
        const blob = new Blob([box.querySelector("textarea").value], { type: "text/plain" });
        const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${box.dataset.kind || "grant-draft"}.txt` });
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
      if (act === "ask-agent") {
        b.closest("dialog")?.close("close");
        if (typeof openChatWidget === "function" && !(window.chatWidgetState && chatWidgetState.open)) openChatWidget();
        const input = document.getElementById("chatInput");
        if (input) { input.value = "Help me plan a grant application with grant_planner: ask me about the project one question at a time, then add the line items with costs and a reason for each, and check the budget."; input.focus(); }
      }
    });
    draw();
    openDialog({ title: "Grant planner", content: wrap, actions: [{ label: "Close", value: "close" }] });
  }
  window.openGrantPlanner = openGrantPlanner;

  OpenCasePlugins.addPanel({ id: "grant-planner", title: "Grant planner", description: "Plan and itemize a grant application: budget, match, cap and drafts", open: openGrantPlanner });
  OpenCasePlugins.addDeadlines(c => G.deadlineEntries(c));

  OpenCasePlugins.registerTool({
    name: "grant_planner",
    description: "Grant planner: plan and itemize a grant application (farm, small business or nonprofit). Read the plan, add or change a grant (funder, program, deadline, cap, match, indirect rate), set the project (need, goals, outcomes, timeline), add budget line items with costs and justifications, check the budget, or draft the budget table, budget narrative, project summary or statement of need.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["summary", "set_project", "add_grant", "update_grant", "add_items", "remove_item", "check", "draft"], description: "What to do" },
        grant: { type: "string", description: "Which grant: its id, or words from its funder or program. Leave out when there's only one." },
        project: { type: "object", description: "For set_project: title, need, goals, outcomes, timeline", properties: { title: { type: "string" }, need: { type: "string" }, goals: { type: "string" }, outcomes: { type: "string" }, timeline: { type: "string" } } },
        fields: { type: "object", description: "For add_grant or update_grant: funder, program, deadline (YYYY-MM-DD), cap, matchType (none, percent-total, percent-grant, amount), match, indirectRate, eligibility, status (researching, drafting, submitted, awarded, declined)" },
        items: { type: "array", description: "For add_items: line items", items: { type: "object", properties: {
          category: { type: "string", enum: GrantPlanner.CATEGORIES.map(c => c.id) }, description: { type: "string" }, qty: { type: "number" }, unitCost: { type: "number" },
          matchShare: { type: "number", description: "What the applicant pays of this item" }, vendor: { type: "string" }, quote: { type: "string", description: "Label of the quote document, such as Exhibit 4" }, why: { type: "string", description: "Why the project needs it" } } } },
        item_id: { type: "string", description: "For remove_item" },
        kind: { type: "string", enum: Object.keys(GrantPlanner.DRAFTS), description: "For draft" }
      },
      required: ["action"]
    },
    edits: true,
    guide: "grant_planner plans a grant application: ask the person about the project and what it needs, then set_project, add_grant with the cap and match from the notice, add_items with costs and a reason for each, and check before drafting.",
    run: async (args, ctx) => {
      const a = args || {};
      const read = ["summary", "check", "draft"].includes(a.action);
      if (!read) { const claim = ctx && ctx.claimEdit ? ctx.claimEdit() : null; if (claim && claim.error) return { result: { error: claim.error } }; }
      const g = () => G.findGrant(caseData, a.grant);
      const noGrant = { result: { error: G.data(caseData).grants.length ? "Say which grant (its id, funder or program)." : "There's no grant yet: add_grant first." } };
      let out, step;
      switch (a.action) {
        case "summary": out = G.summary(caseData); step = "Read the grant plan"; break;
        case "set_project": out = { project: G.updateProject(caseData, a.project || {}) }; step = "Updated the grant project"; break;
        case "add_grant": { const x = G.addGrant(caseData, a.fields || {}); out = { grant: { id: x.id, name: G.grantName(x) } }; step = `Added grant ${G.grantName(x)}`; break; }
        case "update_grant": { const x = G.updateGrant(caseData, a.grant, a.fields || {}); if (!x) return noGrant; out = { grant: { id: x.id, name: G.grantName(x) } }; step = `Updated ${G.grantName(x)}`; break; }
        case "add_items": {
          const x = g(); if (!x) return noGrant;
          const added = (Array.isArray(a.items) ? a.items : []).slice(0, 60).map(i => G.addItem(caseData, x.id, i));
          const t = G.totals(x);
          out = { added: added.length, total: t.total, request: t.request, match: t.match, flags: G.check(x).map(f => f.text) };
          step = `Added ${added.length} budget line${added.length === 1 ? "" : "s"} to ${G.grantName(x)}`; break;
        }
        case "remove_item": { const x = g(); if (!x) return noGrant; if (!G.removeItem(caseData, x.id, a.item_id)) return { result: { error: `No line ${a.item_id}.` } }; out = { removed: a.item_id }; step = "Removed a budget line"; break; }
        case "check": { const x = g(); if (!x) return noGrant; out = { totals: G.totals(x), flags: G.check(x) }; step = `Checked the budget for ${G.grantName(x)}`; break; }
        case "draft": { const x = g(); if (!x) return noGrant; if (!G.DRAFTS[a.kind]) return { result: { error: `kind must be one of ${Object.keys(G.DRAFTS).join(", ")}` } }; out = { text: G.draft(caseData, x, a.kind) }; step = `Drafted the ${G.DRAFTS[a.kind].label.toLowerCase()}`; break; }
        default: return { result: { error: "Unknown action." } };
      }
      if (!read) persist();
      return { result: { ok: true, ...out, note: G.NOTICE }, step };
    }
  });
})();
