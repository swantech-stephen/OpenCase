// Shared module: ModelJSON
// Reads the JSON in an AI model's reply. Small local models often wrap it in thinking, prose or a code fence,
// leave a trailing comma, put a real line break inside a string, use curly quotes, add // comments, or run out
// of room and stop mid-reply. parse() finds the JSON and repairs those, keeping string text exactly as written
// (a line break inside a string stays a line break). A reply cut off mid-list keeps the items that finished.
// Dual-format, no DOM code: require()d by tests, imported in the browser (sets window.ModelJSON);
// parse-model-json.js is the window.parseModelJSON the app calls.

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ModelJSON = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /** The reply without reasoning-model thinking (<think>…</think>, or everything up to a lone closing tag) */
  function withoutThinking(text) {
    return String(text == null ? "" : text)
      .replace(/<(think|thinking|reasoning)>[\s\S]*?<\/\1>/gi, "")
      .replace(/^[\s\S]*<\/(?:think|thinking|reasoning)>/i, "");
  }

  /** The inside of the first ``` fence when there is one, else the text */
  function unfenced(text) {
    const m = /```[a-zA-Z]*[ \t]*\r?\n?([\s\S]*?)(?:```|$)/.exec(text);
    return m && /[{[]/.test(m[1]) ? m[1] : text;
  }

  const OPEN = { "{": "}", "[": "]" };

  /**
   * One pass over the text from its first { or [: returns the JSON text with repairs, and where it ended.
   * { json, complete } — complete is false when the reply stopped before the JSON closed; then json is cut back
   * to the last finished item and closed, or is null when nothing finished.
   */
  function scan(text) {
    const start = text.search(/[{[]/);
    if (start < 0) return { json: null, complete: false };
    let out = "";
    const stack = [];
    let inString = false, closer = "", escaped = false;
    // After the last item that finished inside an array: a reply cut off later keeps whole items only, never half an object
    let safe = null;   // { at: out.length, closers }
    const markSafe = () => { safe = { at: out.length, closers: stack.slice().reverse().join("") }; };
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) { out += ch; escaped = false; continue; }
        if (ch === "\\") { out += ch; escaped = true; continue; }
        if (ch === closer) { out += '"'; inString = false; continue; }
        if (ch === '"') { out += '\\"'; continue; }              // a straight quote inside a curly-quoted string
        if (ch === "\n") { out += "\\n"; continue; }
        if (ch === "\r") { out += "\\r"; continue; }
        if (ch === "\t") { out += "\\t"; continue; }
        if (ch < " ") continue;
        out += ch;
        continue;
      }
      if (ch === '"' || ch === "“" || ch === "”") { inString = true; closer = ch === '"' ? '"' : "”"; out += '"'; continue; }
      if (ch === "/" && text[i + 1] === "/") { while (i < text.length && text[i] !== "\n") i++; continue; }
      if (ch === "/" && text[i + 1] === "*") { const end = text.indexOf("*/", i + 2); i = end < 0 ? text.length : end + 1; continue; }
      if (OPEN[ch]) { stack.push(OPEN[ch]); out += ch; continue; }
      if (ch === "}" || ch === "]") {
        out = out.replace(/,\s*$/, "");                           // trailing comma
        if (stack[stack.length - 1] !== ch) break;                // stray closer: stop here
        stack.pop();
        out += ch;
        if (!stack.length) return { json: out, complete: true };
        if (stack[stack.length - 1] === "]") markSafe();
        continue;
      }
      if (ch === ",") {
        // a finished string, number or literal before this comma is a finished item of the array
        if (stack[stack.length - 1] === "]") markSafe();
        out += ch;
        continue;
      }
      out += ch;
    }
    if (!safe) return { json: null, complete: false };
    const cut = out.slice(0, safe.at).replace(/,\s*$/, "").replace(/,?\s*"[^"]*"\s*:\s*$/, "");
    return { json: cut + safe.closers, complete: false };
  }

  /** The first JSON object or array in the text, repaired, or null; { value, complete } */
  function read(text) {
    const plain = withoutThinking(text).trim();
    const bodies = [...new Set([plain, unfenced(plain).trim()])];   // as sent first: a string may itself hold ```
    for (const body of bodies) { try { return { value: JSON.parse(body), complete: true }; } catch { /* next */ } }
    for (const body of bodies.reverse()) {
      const s = scan(body);
      if (s.json == null) continue;
      try { return { value: JSON.parse(s.json), complete: s.complete }; } catch { /* next */ }
    }
    return null;
  }

  /** The reply's JSON value; throws a SyntaxError when there is none */
  function parse(text) {
    const r = read(text);
    if (r) return r.value;
    const body = unfenced(withoutThinking(text)).trim();
    JSON.parse(body);   // throws the parser's own message
    throw new SyntaxError("No JSON found in the reply");
  }

  /** The first {…} or […] in the text, as text (repaired), or the text itself when there is none */
  function firstJSON(text) {
    const s = scan(String(text == null ? "" : text));
    return s.json == null ? String(text == null ? "" : text) : s.json;
  }

  // --- Checking a reply against the feature's schema (#556) ------------------------------------------
  // Small models often send JSON that is nearly right: "admitted" for "Admitted", "3" for 3, one object where
  // a list belongs, "Status" for "status", a missing list. check() fixes what can be fixed without guessing
  // at meaning and names what can't, so the model can be asked again with exactly what was wrong.

  /** The JSON schema inside a request's response_format, or null */
  function schemaOf(responseFormat) {
    const rf = responseFormat && typeof responseFormat === "object" ? responseFormat : null;
    if (!rf) return null;
    const s = (rf.json_schema && rf.json_schema.schema) || rf.schema || null;
    return s && typeof s === "object" ? s : null;
  }

  const typesOf = schema => {
    if (!schema || typeof schema !== "object") return [];
    if (Array.isArray(schema.type)) return schema.type;
    if (schema.type) return [schema.type];
    if (schema.properties) return ["object"];
    if (schema.items) return ["array"];
    if (Array.isArray(schema.enum)) return [];
    return [];
  };
  const kindOf = v => v === null ? "null" : Array.isArray(v) ? "array" : typeof v;
  const fits = (v, t) => t === "integer" ? Number.isInteger(v) : t === "number" ? typeof v === "number" && isFinite(v) : kindOf(v) === t;
  const loose = s => String(s).trim().toLowerCase().replace(/[\s_-]+/g, " ");
  const show = v => { const t = JSON.stringify(v); return t === undefined ? String(v) : t.length > 60 ? t.slice(0, 57) + "…" : t; };
  const at = (path, key) => typeof key === "number" ? `${path || "reply"}[${key}]` : path ? `${path}.${key}` : key;

  /** Tries to turn `v` into type `t` safely; returns { ok, value, note } */
  function coerce(v, t) {
    if (fits(v, t)) return { ok: true, value: v };
    if ((t === "number" || t === "integer") && typeof v === "string" && /^\s*-?\d+(\.\d+)?\s*$/.test(v)) {
      const n = Number(v);
      if (t === "number" || Number.isInteger(n)) return { ok: true, value: n, note: "a number written as text" };
    }
    if (t === "integer" && typeof v === "number" && Number.isInteger(Math.round(v)) && Math.abs(v - Math.round(v)) < 1e-9) return { ok: true, value: Math.round(v) };
    if (t === "boolean" && typeof v === "string") {
      const w = v.trim().toLowerCase();
      if (w === "true" || w === "yes") return { ok: true, value: true, note: "yes/no written as text" };
      if (w === "false" || w === "no") return { ok: true, value: false, note: "yes/no written as text" };
    }
    if (t === "string" && (typeof v === "number" || typeof v === "boolean")) return { ok: true, value: String(v), note: "text written as a number" };
    if (t === "null" && typeof v === "string" && /^\s*(null|none|n\/a)?\s*$/i.test(v)) return { ok: true, value: null, note: "an empty value" };
    return { ok: false };
  }

  function walk(v, schema, path, out) {
    if (!schema || typeof schema !== "object" || schema === true) return v;
    const branches = schema.anyOf || schema.oneOf;
    if (Array.isArray(branches) && branches.length) {
      let first = null;
      for (const b of branches) {
        const trial = { repairs: [], problems: [] };
        const value = walk(v, b, path, trial);
        if (!trial.problems.length) { out.repairs.push(...trial.repairs); return value; }
        if (!first) first = trial;
      }
      out.problems.push(...first.problems);
      return v;
    }
    let types = typesOf(schema);
    if (types.length && !types.some(t => fits(v, t))) {
      let fixed = null;
      for (const t of types) { const c = coerce(v, t); if (c.ok) { fixed = c; break; } }
      if (!fixed && types.includes("array") && v != null && kindOf(v) !== "array") {
        const item = { repairs: [], problems: [] };
        const one = walk(v, schema.items, at(path, 0), item);
        if (!item.problems.length) { fixed = { ok: true, value: [one], note: "one item where a list belongs" }; out.repairs.push(...item.repairs); }
      }
      if (!fixed && types.includes("array") && v == null) fixed = { ok: true, value: [], note: "an empty list left out" };
      if (!fixed) { out.problems.push(`${path || "the reply"} must be ${types.join(" or ")} (got ${show(v)})`); return v; }
      if (fixed.note) out.repairs.push(`${path || "reply"}: ${fixed.note}`);
      v = fixed.value;
    }
    if (Array.isArray(schema.enum) && schema.enum.length && !schema.enum.some(e => e === v)) {
      const match = typeof v === "string" ? schema.enum.find(e => typeof e === "string" && loose(e) === loose(v)) : undefined;
      if (match !== undefined) { out.repairs.push(`${path || "reply"}: "${v}" read as "${match}"`); v = match; }
      else { out.problems.push(`${path || "the reply"} must be one of ${schema.enum.map(show).join(", ")} (got ${show(v)})`); return v; }
    }
    if (Array.isArray(v)) {
      if (schema.items) v = v.map((x, i) => walk(x, schema.items, at(path, i), out));
      if (Number(schema.minItems) > v.length) out.problems.push(`${path || "the reply"} needs at least ${schema.minItems} item(s) (got ${v.length})`);
      return v;
    }
    if (v && typeof v === "object" && schema.properties) {
      const props = schema.properties;
      const o = { ...v };
      // A key in the wrong case or with spaces ("Status", "page number") is the field the schema means
      for (const k of Object.keys(o)) {
        if (k in props) continue;
        const want = Object.keys(props).find(p => !(p in o) && loose(p) === loose(k));
        if (want) { o[want] = o[k]; delete o[k]; out.repairs.push(`${at(path, k)} read as ${want}`); }
      }
      for (const k of Object.keys(props)) {
        if (k in o) { o[k] = walk(o[k], props[k], at(path, k), out); continue; }
        const req = Array.isArray(schema.required) && schema.required.includes(k);
        if (!req) continue;
        const p = props[k] || {};
        const pt = typesOf(p);
        if ("default" in p) { o[k] = p.default; out.repairs.push(`${at(path, k)}: left out, filled with its default`); }
        else if (pt.includes("array")) { o[k] = []; out.repairs.push(`${at(path, k)}: left out, read as an empty list`); }
        else if (pt.includes("null")) { o[k] = null; out.repairs.push(`${at(path, k)}: left out, read as empty`); }
        else out.problems.push(`${at(path, k)} is missing`);
      }
      return o;
    }
    if (typeof v === "string" && v !== v.trim() && !/\n/.test(v) && types.includes("string") && v.trim()) {
      return v.trim();   // stray spaces round a short value; text with line breaks is left exactly as written
    }
    return v;
  }

  /**
   * Checks `value` against `schema` and repairs what is safe. Returns { value, repairs, problems }: `value`
   * is a repaired copy (the input is not changed), `repairs` says what was fixed, `problems` what wasn't.
   */
  function check(value, schema) {
    const out = { repairs: [], problems: [] };
    if (!schema || typeof schema !== "object") return { value, ...out };
    const copy = value === undefined ? value : JSON.parse(JSON.stringify(value));
    const fixed = walk(copy, schema, "", out);
    return { value: fixed, repairs: out.repairs, problems: [...new Set(out.problems)].slice(0, 12) };
  }

  /** The note to send the model when its reply didn't fit: what was wrong, field by field */
  function schemaNote(problems) {
    const list = (problems || []).slice(0, 12).map(p => `- ${p}`).join("\n");
    return `That JSON didn't match what was asked for:\n${list}\nReply again with only the corrected JSON object: same content, every field the instructions ask for, values exactly as listed.`;
  }

  return { parse, read, firstJSON, withoutThinking, schemaOf, check, schemaNote };
});
