// Function Module: comments and @mentions (issue #202) — the comment button on exhibits, chronology facts, claims
// and discovery requests, the thread dialog, and File → Comments. Logic is in case-comments.js (CaseComments).
const commentLists = () => ({
  exhibits: CaseDocs.exhibits(caseData), timeline: caseData.timeline || [], counts: caseData.counts || [],
  interrogatories: caseData.interrogatories || [], documentRequests: caseData.documentRequests || [], admissions: caseData.admissions || [],
});
const commentMe = () => (caseAccess && caseAccess.youEmail) || "";
// Everyone with access to the case, for @mentions
const commentPeople = () => {
  if (!caseAccess) return [];
  const all = [caseAccess.ownerEmail, ...(caseAccess.members || []).map(m => m.email)].filter(Boolean);
  return [...new Set(all)].filter(e => e !== commentMe());
};

/** The comment button for one item: a count of open threads when there are any */
window.commentButtonHtml = function commentButtonHtml(kind, index, label) {
  const item = commentLists()[kind]?.[index];
  const open = item ? CaseComments.openCount(caseData, kind, item) : 0;
  return `<button type="button" class="btn-action btn-icon btn-comment ${open ? "has-comments" : ""}" onclick="${esc(`openComments(${JSON.stringify(kind)}, ${Number(index)}, ${JSON.stringify(String(label || ""))})`)}" title="${open ? `${open} open comment${open === 1 ? "" : "s"}` : "Comment"}">${icon("comment", `Comments on ${label}`)}${open ? `<span class="comment-count">${open}</span>` : ""}</button>`;
};

function commentWhen(at) {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(uiLocale(), { dateStyle: "medium", timeStyle: "short" });
}

function commentTextHtml(text) {
  return esc(text).replace(/@([^\s@<>(),;:"']+@[^\s@<>(),;:"']+\.[A-Za-z]{2,})/g, '<span class="comment-mention">@$1</span>');
}

function commentThreadHtml(t) {
  return `<li class="comment-thread ${t.resolved ? "is-resolved" : ""}" data-thread="${esc(t.id)}">
    <div class="comment-thread-head"><strong>${esc(CaseComments.placeOf(t))}</strong>${t.resolved ? ` <span class="muted">Resolved${t.resolvedBy ? ` by ${esc(t.resolvedBy)}` : ""}</span>` : ""}</div>
    <ul class="comment-messages">${t.messages.map(m => `<li><span class="comment-author">${esc(m.author || "You")}</span> <span class="muted">${esc(commentWhen(m.at))}</span><div class="comment-text">${commentTextHtml(m.text)}</div></li>`).join("")}</ul>
    <div class="comment-reply">
      <textarea class="field-input" rows="2" aria-label="Reply" placeholder="Reply… (@email to mention someone)"></textarea>
      <div class="comment-reply-actions">
        <button type="button" class="btn btn-small" data-reply>Reply</button>
        <button type="button" class="btn btn-small" data-resolve>${t.resolved ? "Reopen" : "Resolve"}</button>
        <button type="button" class="btn btn-small btn-danger" data-delete>Delete</button>
      </div>
    </div>
  </li>`;
}

function commentMentionPicker() {
  const people = commentPeople();
  return people.length ? `<label class="comment-mention-pick">Mention <select data-mention><option value="">Choose…</option>${people.map(e => `<option>${esc(e)}</option>`).join("")}</select></label>` : "";
}

function commentSaved() {
  saveCaseState();
  renderAll();
}

/** The threads on one item, with a box to start a new one */
window.openComments = function openComments(kind, index, label) {
  const item = commentLists()[kind]?.[index];
  if (!item || typeof item !== "object") return;
  const pages = kind === "exhibits" && Array.isArray(item.pages) ? item.pages.length : 0;
  const box = document.createElement("div");
  box.className = "comments";
  const draw = () => {
    const list = CaseComments.threadsFor(caseData, kind, item).sort((a, b) => Number(a.resolved) - Number(b.resolved));
    box.innerHTML = `
      ${list.length ? `<ul class="comment-threads">${list.map(commentThreadHtml).join("")}</ul>` : `<p class="muted">No comments yet.</p>`}
      <div class="comment-new">
        <label for="commentNewText"><strong>New comment</strong></label>
        <textarea id="commentNewText" class="field-input" rows="3" placeholder="e.g. @name@firm.com can you get the certified copy?"></textarea>
        <div class="comment-reply-actions">
          ${pages > 1 ? `<label>On <select data-page><option value="">the whole exhibit</option>${Array.from({ length: pages }, (_, i) => `<option value="${i + 1}">page ${i + 1}</option>`).join("")}</select></label>` : ""}
          ${commentMentionPicker()}
          <button type="button" class="btn btn-primary btn-small" data-post>Comment</button>
        </div>
        <p class="muted comment-private">Comments are for the people on this case. They aren't included in exports, productions or court documents.</p>
      </div>`;
  };
  draw();
  box.addEventListener("change", e => {
    const pick = e.target.closest("[data-mention]");
    if (!pick || !pick.value) return;
    const area = pick.closest(".comment-new, .comment-reply").querySelector("textarea");
    area.value = `${area.value.replace(/\s*$/, area.value.trim() ? " " : "")}@${pick.value} `;
    pick.value = "";
    area.focus();
  });
  box.addEventListener("click", e => {
    const btn = e.target.closest("button");
    if (!btn) return;
    const li = btn.closest("[data-thread]");
    try {
      if (btn.matches("[data-post]")) {
        const text = box.querySelector("#commentNewText").value;
        const page = box.querySelector("[data-page]")?.value || null;
        checkpointCase("adding a comment");
        CaseComments.start(caseData, { kind, item, label, page, author: commentMe(), text });
      } else if (li && btn.matches("[data-reply]")) {
        checkpointCase("replying to a comment");
        CaseComments.reply(caseData, li.dataset.thread, { author: commentMe(), text: li.querySelector("textarea").value });
      } else if (li && btn.matches("[data-resolve]")) {
        const t = CaseComments.threadsFor(caseData, kind, item).find(x => x.id === li.dataset.thread);
        CaseComments.resolve(caseData, li.dataset.thread, { by: commentMe(), resolved: !t.resolved });
      } else if (li && btn.matches("[data-delete]")) {
        checkpointCase("deleting a comment");
        CaseComments.remove(caseData, li.dataset.thread);
      } else return;
    } catch (err) {
      notify(err.message, "error");
      return;
    }
    commentSaved();
    draw();
  });
  openDialog({ title: `Comments: ${label}`, content: box, actions: [{ value: "close", label: "Close" }] });
};

/** File → Comments: every thread on the case, open ones first */
window.openAllComments = function openAllComments() {
  const lists = commentLists();
  const all = (caseData.comments || []).slice().sort((a, b) => Number(a.resolved) - Number(b.resolved));
  const box = document.createElement("div");
  box.className = "comments";
  box.innerHTML = all.length ? `<ul class="comment-threads">${all.map(t => {
    const last = t.messages[t.messages.length - 1] || {};
    const at = CaseComments.locate(caseData, t, lists);
    return `<li class="comment-thread ${t.resolved ? "is-resolved" : ""}">
      <div class="comment-thread-head"><strong>${esc(CaseComments.placeOf(t))}</strong> <span class="muted">${t.messages.length} message${t.messages.length === 1 ? "" : "s"}${t.resolved ? " · resolved" : ""}</span>
        ${at ? `<button type="button" class="btn btn-small" data-open="${esc(JSON.stringify([at.kind, at.index, t.label]))}">Open</button>` : `<span class="muted">(item deleted)</span>`}</div>
      <div class="comment-text"><span class="comment-author">${esc(last.author || "You")}:</span> ${commentTextHtml(last.text || "")}</div>
    </li>`;
  }).join("")}</ul>` : `<p class="muted">No comments yet. Use the comment button on an exhibit, chronology fact, claim or discovery request.</p>`;
  box.addEventListener("click", e => {
    const btn = e.target.closest("[data-open]");
    if (!btn) return;
    const [kind, index, label] = JSON.parse(btn.dataset.open);
    btn.closest("dialog")?.querySelector("button[value=close]")?.click();
    openComments(kind, index, label);
  });
  openDialog({ title: "Comments", content: box, actions: [{ value: "close", label: "Close" }] });
};

/** Actions required: comments that @mention you and are still open */
window.commentMentionsHtml = function commentMentionsHtml() {
  const hits = CaseComments.mentionsFor(caseData, commentMe());
  if (!hits.length) return "";
  const lists = commentLists();
  return `<div class="action-group comment-mentions"><p class="notice-warning">${icon("comment")} ${hits.length} comment${hits.length === 1 ? "" : "s"} mention${hits.length === 1 ? "s" : ""} you:</p>
    <ul>${hits.map(({ thread, message }) => {
      const at = CaseComments.locate(caseData, thread, lists);
      return `<li><strong>${esc(CaseComments.placeOf(thread))}</strong>: <span class="comment-author">${esc(message.author || "Someone")}</span> ${commentTextHtml(message.text)}
        ${at ? `<button type="button" class="btn btn-small" onclick="${esc(`openComments(${JSON.stringify(at.kind)}, ${at.index}, ${JSON.stringify(thread.label)})`)}">Open</button>` : ""}</li>`;
    }).join("")}</ul></div>`;
};
