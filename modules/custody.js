// Chain of custody and authentication (issue #223): an exhibit's history, built from what SuperSuit already keeps
// (each original file's checksum and upload time, the web capture record, message and email imports, forensic
// checks, productions) plus the checksum checks recorded here; a custody report; and drafts of the declarations
// courts accept to authenticate evidence. Pure logic shared by the browser and the tests.
//
//   Custody.events(caseData, ex)                    ->  [{ at, what, detail, sha256 }] oldest first
//   Custody.recordCheck(ex, { original, sha256, at }) ->  the check (also kept on ex.custody)
//   Custody.reportHtml(caseData, exhibits, opts)     ->  the custody report body (an HTML table per exhibit)
//   Custody.KINDS / suggestedKind(ex) / declaration(caseData, ex, kind) -> { title, rule, paragraphs, sworn }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Custody = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (name, file) => (isNode ? require(file) : self[name]);
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const keyOf = ex => { try { return str(need("ProductionExport", "./production-export").keyOf(ex)); } catch { return ""; } };

  function originalsOf(ex) {
    const found = new Map();
    (ex && ex.pages || []).forEach(p => { if (p && p.original && p.original.id && !found.has(p.original.id)) found.set(p.original.id, p.original); });
    return [...found.values()];
  }

  const size = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n || 0} bytes`);
  const iso = v => { const d = new Date(v); return Number.isNaN(d.getTime()) ? "" : d.toISOString(); };

  /** The exhibit's history, oldest first */
  function events(caseData, ex) {
    const out = [];
    const push = (at, what, detail = "", sha256 = "") => out.push({ at: iso(at), what, detail, sha256: str(sha256) });
    const cap = ex && ex.capture;
    originalsOf(ex).forEach(o => {
      if (o.lastModified) push(o.lastModified, "File last modified (as reported by the device it came from)", o.name);
      const via = cap ? "web capture" : ex.messageImport ? "message export" : "upload";
      push(o.uploadedAt, `Original file received (${via})`, `${o.name} · ${o.type || "unknown type"} · ${size(o.size)}`, o.sha256);
    });
    if (cap) {
      push(cap.at, "Web page captured by the server", [`${cap.finalUrl || cap.url}`, cap.ip ? `server IP ${cap.ip}` : "", cap.status ? `HTTP ${cap.status}` : "", cap.archiveUrl ? `Internet Archive copy ${cap.archiveUrl}` : ""].filter(Boolean).join(" · "));
      (cap.files || []).forEach(f => push(cap.at, "Capture file", f.name, f.sha256));
    }
    if (ex && ex.messageImport) {
      const m = ex.messageImport;
      push(originalsOf(ex)[0] && originalsOf(ex)[0].uploadedAt, "Messages imported", `${m.count} messages, ${m.kind}${(m.participants || []).length ? `, between ${m.participants.join(", ")}` : ""}`, m.sha256);
    }
    if (ex && ex.phoneSource) {
      const ps = ex.phoneSource;
      push(ps.at, "Taken from a phone (Search a phone)", [ps.where, ps.path ? `file ${ps.path}` : "", ps.reason ? `found because: ${ps.reason}` : ""].filter(Boolean).join(" · "), ps.sha256);
    }
    if (ex && ex.companionSource) {
      const cs = ex.companionSource;
      push(cs.at, `Sent from the ${cs.appName || cs.app} app on a phone`, [cs.savedAt ? `saved on the phone ${String(cs.savedAt).replace("T", " ")}` : "", cs.where ? `at ${cs.where}` : "", `${(cs.files || []).length} file${(cs.files || []).length === 1 ? "" : "s"}`].filter(Boolean).join(" · "));
      if (cs.phoneSha256) push(cs.savedAt || cs.at, "Fingerprinted on the phone when the recording stopped", cs.matches ? "the file received matches it" : "the file received does NOT match it", cs.phoneSha256);
      (cs.files || []).forEach(f => push(cs.at, "File as received from the phone", f.name, f.sha256));
    }
    if (ex && ex.recordsRequest) {
      const rr = ex.recordsRequest;
      push(rr.at, "Received from a public agency (records request)", [rr.agency, `request ${rr.id}`, rr.sentOn ? `sent ${rr.sentOn}` : "", rr.law ? `under ${rr.law}` : ""].filter(Boolean).join(" · "), rr.sha256);
    }
    if (ex && Array.isArray(ex.emailAttachments) && ex.emailAttachments.length) push(originalsOf(ex)[0] && originalsOf(ex)[0].uploadedAt, "Email attachments saved as their own exhibits", `${ex.emailAttachments.length} attachment${ex.emailAttachments.length === 1 ? "" : "s"}`);
    (ex && ex.forensics || []).forEach(f => push(f.at, "Forensic check of the file", `page ${Number(f.page) + 1}${(f.warnings || []).length ? `, ${f.warnings.length} warning${f.warnings.length === 1 ? "" : "s"}` : ", no warnings"}`, f.sha256));
    const key = keyOf(ex);
    (Array.isArray(caseData && caseData.productions) ? caseData.productions : []).forEach(p => (p.exhibits || []).forEach(e => {
      if (!key || e.key !== key) return;
      const hashes = str(e.fingerprint).split("|")[3] || "";
      const range = e.batesStart && e.batesEnd && e.batesStart !== e.batesEnd ? `${e.batesStart} – ${e.batesEnd}` : str(e.batesStart);
      push(p.date, e.withheld ? `Withheld from production ${p.number} as privileged` : `Produced (production ${p.number})`,
        [range ? `Bates ${range}` : "", p.servedTo ? `to ${p.servedTo}` : "", (e.requests || []).length ? `for RFP ${e.requests.join(", ")}` : ""].filter(Boolean).join(" · "),
        /^[0-9a-f]{64}$/.test(hashes.split(",")[0]) ? hashes.split(",")[0] : "");
    }));
    (ex && ex.custody || []).forEach(c => push(c.at, c.ok ? "Checksum checked: unchanged" : "Checksum checked: DOES NOT MATCH", c.file, c.sha256));
    return out.filter(e => e.at).sort((a, b) => a.at.localeCompare(b.at));
  }

  /** Records a checksum check of an original: ok when it matches the checksum taken when the file came in */
  function recordCheck(ex, { original, sha256, at = new Date().toISOString() }) {
    const check = { at, file: str(original && original.name), sha256: str(sha256), expected: str(original && original.sha256), ok: !!sha256 && sha256 === str(original && original.sha256) };
    ex.custody = (Array.isArray(ex.custody) ? ex.custody : []).concat(check);
    return check;
  }

  const when = v => (v ? `${v.slice(0, 10)} ${v.slice(11, 19)} UTC` : "");

  /** The custody report: a table for each exhibit */
  function reportHtml(caseData, exhibits) {
    return exhibits.map(ex => {
      const rows = events(caseData, ex);
      return `<h3 style="font-size:12pt;margin:18pt 0 6pt">${esc(ex.id)}${ex.userDescription ? ` — ${esc(ex.userDescription)}` : ""}</h3>
<table style="width:100%;border-collapse:collapse;font-size:10pt;line-height:1.3">
<thead><tr>${["Date and time", "Event", "Details", "SHA-256"].map(h => `<th style="border:1px solid #000;padding:3pt;text-align:left">${h}</th>`).join("")}</tr></thead>
<tbody>${rows.length ? rows.map(r => `<tr><td style="border:1px solid #000;padding:3pt;white-space:nowrap">${esc(when(r.at))}</td><td style="border:1px solid #000;padding:3pt">${esc(r.what)}</td><td style="border:1px solid #000;padding:3pt">${esc(r.detail)}</td><td style="border:1px solid #000;padding:3pt;font-family:monospace;font-size:8pt;word-break:break-all">${esc(r.sha256)}</td></tr>`).join("")
  : `<tr><td colspan="4" style="border:1px solid #000;padding:3pt">No custody history is recorded for this exhibit (no original file was kept).</td></tr>`}</tbody></table>`;
    }).join("\n");
  }

  const KINDS = {
    custodian: { title: "Declaration of Records Custodian", about: "Business records, kept by a company or office (bank statements, invoices, medical records)" },
    electronic: { title: "Certification of Electronic Records", about: "Web pages, files and device data, identified by their checksums" },
    personal: { title: "Declaration of Personal Knowledge", about: "Photos, screenshots and messages you took or received yourself" }
  };

  function suggestedKind(ex) {
    if (ex && (ex.capture || ex.messageImport)) return "electronic";
    const o = originalsOf(ex)[0];
    if (o && /^image\//.test(str(o.type))) return "personal";
    return "custodian";
  }

  function rules(caseData) {
    let j = null;
    try { const J = need("Jurisdictions", "./jurisdictions"); j = J.isSet(caseData) ? J.forCase(caseData) : null; } catch {}
    if (j && j.kind === "federal") return {
      custodian: "Federal Rules of Evidence 803(6) and 902(11)", electronic: "Federal Rules of Evidence 902(13) and 902(14)",
      personal: "Federal Rule of Evidence 901(b)(1)", sworn: "I declare under penalty of perjury under the laws of the United States of America that the foregoing is true and correct (28 U.S.C. § 1746).", notary: false
    };
    if (j && j.id === "GA") return {
      custodian: "O.C.G.A. §§ 24-8-803(6) and 24-9-902(11)", electronic: "O.C.G.A. § 24-9-901 [check whether O.C.G.A. § 24-9-902 allows self-authentication of electronic records in your court]",
      personal: "O.C.G.A. § 24-9-901(b)(1)", sworn: "I swear or affirm that the foregoing is true and correct.", notary: true
    };
    return {
      custodian: "[the business records rule and self-authentication rule of your court, such as Fed. R. Evid. 803(6) and 902(11)]",
      electronic: "[your court's rule, such as Fed. R. Evid. 902(13) and 902(14)]", personal: "[your court's rule, such as Fed. R. Evid. 901(b)(1)]",
      sworn: "I declare under penalty of perjury that the foregoing is true and correct. [Check whether your court requires a notarized affidavit instead.]", notary: false
    };
  }

  /** A declaration authenticating one exhibit: { title, rule, paragraphs, sworn, notary } */
  function declaration(caseData, ex, kind = suggestedKind(ex)) {
    const r = rules(caseData);
    const label = str(ex && ex.id) || "the exhibit";
    const desc = str(ex && ex.userDescription).trim();
    const what = `${label}${desc ? ` (${desc.replace(/\.$/, "")})` : ""}`;
    const originals = originalsOf(ex);
    const hashLines = originals.map(o => `${o.name}: SHA-256 ${o.sha256}`).concat(((ex && ex.capture && ex.capture.files) || []).map(f => `${f.name}: SHA-256 ${f.sha256}`));
    const checks = (ex && ex.custody || []).filter(c => c.ok);
    const paragraphs = [];
    const name = "[YOUR FULL NAME]";
    if (kind === "custodian") {
      paragraphs.push(`My name is ${name}. I am over 18 years of age and competent to make this declaration. I am the custodian of records, or another person qualified to certify records, for [NAME OF BUSINESS OR OFFICE].`);
      paragraphs.push(`${what} is a true and correct copy of records kept by [NAME OF BUSINESS OR OFFICE].`);
      paragraphs.push("The records were made at or near the time of the acts, events or conditions they describe, by, or from information sent by, someone with knowledge of those matters.");
      paragraphs.push("The records were kept in the course of the regularly conducted activity of the business, and making them was a regular practice of that activity.");
      paragraphs.push(`This declaration is made under ${r.custodian}.`);
    } else if (kind === "electronic") {
      const cap = ex && ex.capture;
      paragraphs.push(`My name is ${name}. I am over 18 years of age and competent to make this declaration. I have knowledge of how the electronic records described below were collected and preserved.`);
      if (cap) paragraphs.push(`On ${when(cap.at)}, the web page at ${cap.finalUrl || cap.url} was captured by the SuperSuit server, which requested the page directly${cap.ip ? ` from the server at IP address ${cap.ip}` : ""} and saved the response it received, a screenshot and a web archive (WARC) file${cap.archiveUrl ? `. A copy was also saved by the Internet Archive at ${cap.archiveUrl}` : ""}.`);
      else if (ex && ex.messageImport) paragraphs.push(`${what} was created from an export of ${ex.messageImport.count} messages made with the ${ex.messageImport.kind} application's own export feature, which I [made / received from ____] on [DATE].`);
      else paragraphs.push(`${what} is a copy of an electronic file that I [created / received from ____ / copied from ____ device] on [DATE].`);
      if (hashLines.length) paragraphs.push(`When the file${hashLines.length === 1 ? " was" : "s were"} received, ${hashLines.length === 1 ? "its" : "each one's"} SHA-256 hash value, a digital fingerprint that changes if even one bit of a file changes, was computed and recorded: ${hashLines.join("; ")}.`);
      if (checks.length) paragraphs.push(`On ${when(checks[checks.length - 1].at)}, the hash value was computed again and matched the value recorded when the file was received, showing that the file has not changed.`);
      paragraphs.push(`The copy offered as ${label} is a true, accurate and complete copy of the record as it was collected. This certification is made under ${r.electronic}.`);
    } else {
      paragraphs.push(`My name is ${name}. I am over 18 years of age and competent to make this declaration. I have personal knowledge of the facts stated here.`);
      paragraphs.push(`${what} is a [photograph / screenshot / message] that I [took / received] on [DATE] at [PLACE OR DEVICE].`);
      paragraphs.push(`It fairly and accurately shows [WHAT IT SHOWS] as it [appeared / was received] at that time. It has not been edited or altered${hashLines.length ? `, and the file's SHA-256 hash value, recorded when it was added to my case file, is ${hashLines.map(h => h.split("SHA-256 ")[1]).join(", ")}` : ""}.`);
      paragraphs.push(`This declaration is made under ${r.personal}.`);
    }
    return { kind, title: KINDS[kind].title, rule: r[kind], paragraphs, sworn: r.sworn, notary: r.notary };
  }

  return { originalsOf, events, recordCheck, reportHtml, KINDS, suggestedKind, declaration, rules };
});
