// Function Module: Free Law Project tools (issue #77) — checkBadRedactions, findLegalCitations, freelawStatus.
// The server runs Doctor (X-Ray redaction check, text from .doc/.wpd/.rtf) and an eyecite service beside SuperSuit
// in Docker; both are optional. These are the browser sides: Evidence → Check for bad redactions and
// Evidence → Find legal citations. Pure logic is in freelaw.js (FreeLaw).
window.freelawAvailable = null;

/** { doctor, citations }: which tools this server has, asked once per page load */
window.freelawStatus = async function freelawStatus() {
  if (window.freelawAvailable) return window.freelawAvailable;
  if (IS_DEMO) return (window.freelawAvailable = { doctor: false, citations: false });
  try {
    const res = await fetch("/api/freelaw/status");
    window.freelawAvailable = res.ok ? await res.json() : { doctor: false, citations: false };
  } catch {
    window.freelawAvailable = { doctor: false, citations: false };
  }
  return window.freelawAvailable;
};

const freelawNotSetUp = what => openDialog({
  title: window.IS_DEMO ? "Not in the demo" : "Not set up on this server",
  content: window.IS_DEMO
    ? `<p>${what} runs in a Free Law Project service beside SuperSuit on your own computer or server. The demo runs only in this browser tab, so it can't. Everything else here works on the demo case.</p>`
    : `<p>${what} runs in a Free Law Project service beside SuperSuit, and this server doesn't have it. Whoever runs your server can start it with Docker: see <code>docs/DEVELOPMENT.md</code>, "Free Law Project tools".</p>`,
  actions: [{ label: "OK", value: "ok" }]
});

/** The label of a document in the case: "Exhibit 3", or its name */
const freelawDocLabel = doc => String(doc.id || doc.name || doc.title || "Document");

/** "Exhibit 3, Pg 2" as an exhibit tag that jumps to the page, or plain text for other documents */
const freelawPlaceHtml = (doc, kind, pageNo) => {
  const label = `${freelawDocLabel(doc)}${pageNo ? `, Pg ${pageNo}` : ""}`;
  return kind === "exhibit" && typeof exhibitTagHtml === "function" ? exhibitTagHtml(esc(label)) : esc(label);
};

/** Evidence → Check for bad redactions: X-Ray, through Doctor, on every PDF original in the case */
window.checkBadRedactions = async function checkBadRedactions() {
  if (!(await freelawStatus()).doctor) return freelawNotSetUp("The redaction check");
  const jobs = [];
  CaseDocs.entries(caseData).forEach(({ doc, kind }) => {
    const pages = doc.pages || [];
    originalsOf(doc).filter(o => /\.pdf$/i.test(o.name || "") || o.type === "application/pdf").forEach(o => {
      jobs.push({ doc, kind, original: o, offset: pages.findIndex(p => p?.original?.id === o.id) });
    });
  });
  if (!jobs.length) {
    notify("No PDFs with a kept original to check. Originals are kept for files uploaded since originals were added.", "info");
    return;
  }
  const results = [];
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    notify(`Checking redactions: ${freelawDocLabel(job.doc)} (${i + 1} of ${jobs.length})…`, "info");
    try {
      const res = await fetch(`/api/freelaw/redactions/${encodeURIComponent(job.original.id)}`, { method: "POST" });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
      job.doc.redactionCheck = { at: new Date().toISOString(), original: job.original.id, findings: out.findings.length };
      results.push({ ...job, findings: out.findings });
    } catch (err) {
      results.push({ ...job, error: err.message });
    }
  }
  saveCaseState();
  const bad = results.filter(r => r.findings && r.findings.length);
  const failed = results.filter(r => r.error);
  const box = document.createElement("div");
  box.className = "freelaw-results";
  box.innerHTML = `
    <p>${bad.length
      ? `<strong>${bad.length} of ${results.length} PDF${results.length === 1 ? "" : "s"} ${bad.length === 1 ? "has" : "have"} text still under a black box.</strong> Anyone can copy it out. Redact with SuperSuit's Redact tool, which removes the text when producing, or fix the file and upload it again.`
      : `No bad redactions found in ${results.length - failed.length} PDF${results.length - failed.length === 1 ? "" : "s"}.`}</p>
    ${bad.map(r => `<h3>${freelawPlaceHtml(r.doc, r.kind)} <span class="muted">${esc(r.original.name || "")}</span></h3>
      <ul class="freelaw-findings">${r.findings.map(f => `<li>${freelawPlaceHtml(r.doc, r.kind, r.offset >= 0 ? r.offset + f.page : f.page)}: “${esc(f.text)}”</li>`).join("")}</ul>`).join("")}
    ${failed.length ? `<p class="muted">Not checked: ${failed.map(r => `${esc(freelawDocLabel(r.doc))} (${esc(r.error)})`).join("; ")}</p>` : ""}`;
  await openDialog({ title: "Bad redactions", content: box, actions: [{ label: "Close", value: "close" }] });
};

/** Evidence → Find legal citations: eyecite on the text of every page in the case, grouped by authority */
window.findLegalCitations = async function findLegalCitations() {
  if (!(await freelawStatus()).citations) return freelawNotSetUp("The citation finder");
  // One text with every page, so the service is called once; spans map back to the page they came from
  const spans = [];
  let text = "";
  CaseDocs.entries(caseData).forEach(({ doc, kind }) => {
    (doc.pages || []).forEach((page, i) => {
      const t = String(page?.rawText || "");
      if (!t.trim()) return;
      spans.push({ start: text.length, end: text.length + t.length, doc, kind, pageNo: i + 1 });
      text += `${t}\n\n`;
    });
  });
  if (!text.trim()) { notify("No document text to search yet.", "info"); return; }
  notify("Finding legal citations…", "info");
  let citations;
  try {
    const res = await fetch("/api/freelaw/citations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
    citations = out.citations;
  } catch (err) {
    notify(`Couldn't find citations: ${err.message}`, "error");
    return;
  }
  const where = start => spans.find(s => start >= s.start && start < s.end);
  const places = new Map();
  const groups = FreeLaw.groupCitations(citations.map(c => {
    const s = where(Number(c.start));
    if (!s) return { citation: c, where: "" };
    const key = `${s.kind}|${freelawDocLabel(s.doc)}|${s.pageNo}`;
    places.set(key, s);
    return { citation: c, where: key };
  }));
  const box = document.createElement("div");
  box.className = "freelaw-results";
  const sections = [["case", "Cases"], ["statute", "Statutes and rules"], ["journal", "Articles"]];
  box.innerHTML = groups.length ? `
    <p class="muted">${groups.length} authorit${groups.length === 1 ? "y" : "ies"} cited in the case documents. Each link searches CourtListener for it.</p>
    ${sections.map(([type, heading]) => {
      const list = groups.filter(g => g.type === type);
      return list.length ? `<h3>${heading}</h3><ul class="freelaw-citations">${list.map(g => `<li>
        <a href="${esc(g.url)}" target="_blank" rel="noopener noreferrer">${esc(FreeLaw.fullLabel(g))}</a>
        <div class="freelaw-places">${g.places.map(p => {
          const s = places.get(p.where);
          return s ? `${freelawPlaceHtml(s.doc, s.kind, s.pageNo)}${p.pinCite ? ` <span class="muted">${esc(p.pinCite)}</span>` : ""}` : "";
        }).filter(Boolean).join(" ")}</div></li>`).join("")}</ul>` : "";
    }).join("")}` : `<p>No legal citations found in the case documents.</p>`;
  await openDialog({ title: "Legal citations", content: box, actions: [{ label: "Close", value: "close" }] });
};

/** Text of a .doc, .wpd or .rtf file from Doctor, or null when Doctor isn't here or can't read it */
window.freelawFileText = async function freelawFileText(original) {
  if (!original?.id || !(await freelawStatus()).doctor) return null;
  try {
    const res = await fetch(`/api/freelaw/text/${encodeURIComponent(original.id)}`, { method: "POST" });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
    return out.text;
  } catch (err) {
    logAI("Doctor Text Failed", `${original.name}: ${err.message}`);
    return null;
  }
};
