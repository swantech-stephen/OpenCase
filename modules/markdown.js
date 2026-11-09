// Markdown to HTML for AI replies in the case chat (issue #54).
// Covers what chat models actually write: paragraphs, headings, bold / italic / strikethrough, inline code,
// fenced code blocks, bulleted and numbered lists (nested by indentation), block quotes, rules, tables and links.
//
// Safe by construction: the text is HTML-escaped before any markup is added, so a reply can never inject tags
// or attributes. Links are kept only for http(s) and mailto addresses and open in a new tab.
//
// Pure logic with no DOM code, so the tests can require() it; the browser gets window.Markdown.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Markdown = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ESCAPES[c]);

  // Placeholders hold finished HTML (code spans, links) while the rest of a line is formatted.
  // \u0000 is stripped from the input first, so a reply can't forge one.
  const HOLD = "\u0000";

  function safeHref(raw) {
    const url = raw.replace(/&amp;/g, "&").trim();
    if (!/^(https?:\/\/|mailto:)/i.test(url)) return null;
    return escapeHtml(url);
  }

  /** Formats one line (or table cell) of already-unescaped text */
  function inline(text) {
    const held = [];
    const hold = (html) => `${HOLD}${held.push(html) - 1}${HOLD}`;

    // Code spans first, so nothing inside them is formatted
    let out = text.replace(/(`+)([^`\n]|[^`\n][\s\S]*?[^`\n])\1(?!`)/g, (_, _ticks, code) => hold(`<code>${escapeHtml(code.trim() || code)}</code>`));
    out = escapeHtml(out);

    // [label](https://…)
    out = out.replace(/\[([^\]\n]+)\]\(((?:[^()\s]|\([^()\s]*\))+)(?:\s+&quot;[^&]*&quot;)?\)/g, (whole, label, href) => {
      const url = safeHref(href);
      return url ? hold(`<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`) : label;
    });
    // Bare web addresses
    out = out.replace(/(^|[\s(])(https?:\/\/(?:(?!&(?:quot|#39|lt|gt);)[^\s<])*(?:(?!&(?:quot|#39|lt|gt);)[^\s<.,;:!?)]))/g, (whole, lead, href) => {
      const url = safeHref(href);
      return url ? `${lead}${hold(`<a href="${url}" target="_blank" rel="noopener noreferrer">${href}</a>`)}` : whole;
    });

    out = out
      .replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, "<strong><em>$1</em></strong>")
      .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, "$1<strong>$2</strong>")
      .replace(/(^|[^*\w])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![*\w])/g, "$1<em>$2</em>")
      .replace(/(^|[^\w])_(?=[^\s_])([^_\n]*?[^\s_])_(?!\w)/g, "$1<em>$2</em>")
      .replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<del>$1</del>");

    return out.replace(new RegExp(`${HOLD}(\\d+)${HOLD}`, "g"), (_, i) => held[Number(i)]);
  }

  const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
  const HEADING = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
  const FENCE = /^ {0,3}(```|~~~)\s*([\w+-]*)\s*$/;
  const LIST_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
  const QUOTE = /^ {0,3}>\s?(.*)$/;
  const TABLE_SEPARATOR = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;

  const indentOf = (s) => s.replace(/\t/g, "    ").length;

  function splitRow(line) {
    let row = line.trim();
    if (row.startsWith("|")) row = row.slice(1);
    if (row.endsWith("|") && !row.endsWith("\\|")) row = row.slice(0, -1);
    return row.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, "|"));
  }

  function alignOf(cell) {
    const c = cell.trim();
    if (c.startsWith(":") && c.endsWith(":")) return "center";
    if (c.endsWith(":")) return "right";
    if (c.startsWith(":")) return "left";
    return "";
  }

  /** Bulleted / numbered list starting at lines[start]; nests deeper-indented items. Returns { html, next } */
  function list(lines, start) {
    const first = lines[start].match(LIST_ITEM);
    const baseIndent = indentOf(first[1]);
    const ordered = /\d/.test(first[2]);
    const startNo = ordered ? parseInt(first[2], 10) : 1;
    const items = [];
    let i = start;

    while (i < lines.length) {
      const m = lines[i].match(LIST_ITEM);
      if (!m || indentOf(m[1]) !== baseIndent || /\d/.test(m[2]) !== ordered) break;
      const body = [m[3]];
      let children = "";
      i++;
      while (i < lines.length) {
        const line = lines[i];
        if (!line.trim()) {
          // A blank line ends the item unless the list carries on below it
          const nextLine = lines[i + 1];
          const nm = nextLine && nextLine.match(LIST_ITEM);
          if (nm && indentOf(nm[1]) >= baseIndent) { i++; continue; }
          break;
        }
        const sub = line.match(LIST_ITEM);
        if (sub && indentOf(sub[1]) > baseIndent) {
          const nested = list(lines, i);
          children += nested.html;
          i = nested.next;
          continue;
        }
        if (sub) break; // a sibling or a shallower item
        if (indentOf(line.match(/^\s*/)[0]) > baseIndent) { body.push(line.trim()); i++; continue; }
        break;
      }
      items.push(`<li>${body.map(inline).join("<br>")}${children}</li>`);
    }

    const tag = ordered ? "ol" : "ul";
    const startAttr = ordered && startNo !== 1 ? ` start="${startNo}"` : "";
    return { html: `<${tag}${startAttr}>${items.join("")}</${tag}>`, next: i };
  }

  function blocks(lines) {
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }

      const fence = line.match(FENCE);
      if (fence) {
        const code = [];
        i++;
        while (i < lines.length && !new RegExp(`^ {0,3}${fence[1]}\\s*$`).test(lines[i])) code.push(lines[i++]);
        i++; // closing fence (or end of text)
        const lang = fence[2] ? ` class="language-${escapeHtml(fence[2])}"` : "";
        out.push(`<pre><code${lang}>${escapeHtml(code.join("\n"))}</code></pre>`);
        continue;
      }

      const heading = line.match(HEADING);
      if (heading) {
        // Chat bubbles are small, so # and ## both become the largest heading used there
        const level = Math.min(6, Math.max(3, heading[1].length + 1));
        out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
        i++;
        continue;
      }

      if (RULE.test(line)) { out.push("<hr>"); i++; continue; }

      if (QUOTE.test(line)) {
        const quoted = [];
        while (i < lines.length && QUOTE.test(lines[i])) quoted.push(lines[i++].match(QUOTE)[1]);
        out.push(`<blockquote>${blocks(quoted)}</blockquote>`);
        continue;
      }

      if (line.includes("|") && i + 1 < lines.length && TABLE_SEPARATOR.test(lines[i + 1]) && lines[i + 1].includes("-")) {
        const head = splitRow(line);
        const aligns = splitRow(lines[i + 1]).map(alignOf);
        const cell = (tag, text, col) => `<${tag}${aligns[col] ? ` style="text-align:${aligns[col]}"` : ""}>${inline(text)}</${tag}>`;
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
          const cells = splitRow(lines[i++]);
          rows.push(`<tr>${head.map((_, c) => cell("td", cells[c] || "", c)).join("")}</tr>`);
        }
        out.push(`<div class="md-table"><table><thead><tr>${head.map((h, c) => cell("th", h, c)).join("")}</tr></thead>`
          + `<tbody>${rows.join("")}</tbody></table></div>`);
        continue;
      }

      if (LIST_ITEM.test(line)) {
        const result = list(lines, i);
        out.push(result.html);
        i = result.next;
        continue;
      }

      // Paragraph: runs until a blank line or the start of another block
      const para = [];
      while (i < lines.length && lines[i].trim()
        && !FENCE.test(lines[i]) && !HEADING.test(lines[i]) && !QUOTE.test(lines[i])
        && !(para.length && (LIST_ITEM.test(lines[i]) || RULE.test(lines[i])))) {
        para.push(lines[i++].trim());
      }
      if (!para.length) { para.push(line.trim()); i++; }
      out.push(`<p>${para.map(inline).join("<br>")}</p>`);
    }
    return out.join("");
  }

  /** HTML for a Markdown string. Anything that isn't Markdown comes out as escaped paragraphs. */
  function toHtml(text) {
    const source = String(text ?? "").replace(/\u0000/g, "").replace(/\r\n?/g, "\n");
    return blocks(source.split("\n"));
  }

  return { toHtml, escapeHtml };
});
