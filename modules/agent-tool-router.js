// Tool routing for the chat agent, so a small self-hosted model can run it.
// The agent has over a hundred tools; their schemas alone are far bigger than a small model's context, and a small
// model picks badly from a long list. pick() chooses the few that fit the request (a small core, the tools the
// message or a skill names, and the best matches by words), and find_tools lets the model load any other by
// describing what it needs. Also the repairs a small model's replies need: a tool call written as text
// (textToolCalls), a misspelled tool name (repairName), a result too big to send back (clipResult) and the same
// call made twice (sameCall). Pure: shared with Node tests.
//
//   ToolRouter.pick({ text, recent, tools, skills, max }) -> { tools, names, hidden }
//   ToolRouter.search(query, tools, skills, limit) -> [{ name, about }]
//   ToolRouter.FIND_TOOL / CORE / guideFor(lines, names, allNames)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ToolRouter = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const FIND = "find_tools";
  // Always offered: enough to read the case and its documents, and to hand work out
  const CORE = ["get_case_overview", "read_case_items", "search_case", "get_exhibit", "get_discovery_item", "list_documents", "read_pages", "find_in_documents", "get_action_items", "ask_user", "run_subagents"];
  const DEFAULT_MAX = 16;
  const MAX_RESULT = 14000;   // characters of one tool result sent back to the model

  const STOP = new Set("a an and are as at be but by can do for from get has have how i if in into is it its me my of on or our out so that the their them then there these this to up us use was we what when which who will with you your all any each every please need want make made".split(" "));
  const stem = w => (w.length > 4 ? w.replace(/(ies)$/, "y").replace(/(ing|ed|es|s)$/, "") : w);
  const words = text => str(text).toLowerCase().replace(/[_\-/]+/g, " ").split(/[^a-z0-9]+/).filter(w => w.length > 1 && !STOP.has(w)).map(stem);

  const nameOf = t => str(t && t.function && t.function.name);
  const aboutOf = t => str(t && t.function && t.function.description);
  const firstSentence = text => { const s = str(text).replace(/\s+/g, " ").trim(); const m = s.match(/^.{20,220}?[.:;](?=\s|$)/); return (m ? m[0] : s.slice(0, 220)).trim(); };

  const FIND_TOOL = {
    type: "function",
    function: {
      name: FIND,
      description: "Finds more tools. You are shown only some of the tools; when none of them does what you need, describe it in a few words (\"black out social security numbers\", \"draft a motion\", \"deposition outline\") and the matching tools are added for you to call next.",
      parameters: { type: "object", properties: { need: { type: "string", description: "What you want to do, in a few words" } }, required: ["need"] }
    }
  };

  /** Each tool with the words that find it: its name (heaviest), its description, and the skills that use it */
  function index(tools, skills) {
    const bySkill = new Map();
    (Array.isArray(skills) ? skills : []).forEach(s => (s.tools || []).forEach(n => {
      bySkill.set(n, `${bySkill.get(n) || ""} ${str(s.label)} ${str(s.description)} ${str(s.group)}`);
    }));
    const docs = tools.map(t => {
      const name = nameOf(t);
      const bag = new Map();
      const add = (text, weight) => words(text).forEach(w => bag.set(w, Math.max(bag.get(w) || 0, weight)));
      add(aboutOf(t), 1);
      add(bySkill.get(name), 2);
      add(name, 4);
      return { name, tool: t, bag };
    });
    const df = new Map();
    docs.forEach(d => d.bag.forEach((_, w) => df.set(w, (df.get(w) || 0) + 1)));
    const idf = w => Math.log(1 + docs.length / (df.get(w) || 1));
    return { docs, idf };
  }

  function scoreAll(ix, queryWords) {
    const q = new Map();
    queryWords.forEach(([w, weight]) => q.set(w, Math.max(q.get(w) || 0, weight)));
    return ix.docs.map(d => {
      let s = 0;
      q.forEach((weight, w) => { const hit = d.bag.get(w); if (hit) s += hit * weight * ix.idf(w); });
      return { name: d.name, tool: d.tool, score: s };
    });
  }

  /**
   * The skills that best fit some words, best first: a skill's label counts most, its description less. A skill is a
   * set of tools picked to work together, so matching the request against skills keeps the right tools in view
   * even when many tools share the same words ("witnesses", "motion").
   */
  function skillMatches(text, skills, limit = 2) {
    const list = (Array.isArray(skills) ? skills : []).filter(s => s && Array.isArray(s.tools) && s.tools.length);
    if (!list.length) return [];
    const docs = list.map(s => {
      const bag = new Map();
      const add = (t, w) => words(t).forEach(x => bag.set(x, Math.max(bag.get(x) || 0, w)));
      add(s.description, 1);
      add(s.label, 3);
      return { s, bag };
    });
    const df = new Map();
    docs.forEach(d => d.bag.forEach((_, w) => df.set(w, (df.get(w) || 0) + 1)));
    const idf = w => Math.log(1 + docs.length / (df.get(w) || 1));
    const q = [...new Set(words(text))];
    const ranked = docs.map(d => ({ skill: d.s, score: q.reduce((n, w) => n + (d.bag.get(w) || 0) * idf(w), 0) }))
      .filter(x => x.score > 0).sort((a, b) => b.score - a.score);
    if (!ranked.length) return [];
    // The best, and the next ones only when they fit nearly as well
    return ranked.filter((x, i) => i === 0 || x.score >= ranked[0].score * 0.75).slice(0, limit);
  }

  /** Tools matching a few words, best first, for find_tools */
  function search(query, tools, skills, limit = 8) {
    const list = (Array.isArray(tools) ? tools : []).filter(t => nameOf(t) && nameOf(t) !== FIND);
    const exact = new Set(list.map(nameOf).filter(n => new RegExp(`\\b${n}\\b`).test(str(query))));
    const ix = index(list, skills);
    return scoreAll(ix, words(query).map(w => [w, 1]))
      .map(x => (exact.has(x.name) ? { ...x, score: x.score + 1000 } : x))
      .filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, limit)
      .map(x => ({ name: x.name, about: firstSentence(aboutOf(x.tool)), tool: x.tool }));
  }

  /**
   * The tools to offer for a request. max: how many (Infinity or 0: all of them, and no find_tools).
   * text: the user's message; recent: earlier messages, newest last (they count for less, so "continue" still works).
   */
  function pick({ text = "", recent = [], tools = [], skills = [], max = DEFAULT_MAX, core = CORE, must = [] } = {}) {
    const all = (Array.isArray(tools) ? tools : []).filter(t => nameOf(t) && nameOf(t) !== FIND);
    if (!(max > 0) || max === Infinity || all.length <= max) return { tools: all, names: all.map(nameOf), hidden: 0 };
    const byName = new Map(all.map(t => [nameOf(t), t]));
    const chosen = [];
    const take = n => { if (byName.has(n) && !chosen.includes(n) && chosen.length < max) chosen.push(n); };
    const said = [str(text), ...[...recent].reverse().slice(0, 3).map(str)];
    (Array.isArray(must) ? must : []).forEach(take);
    // 1. Tools named outright (a skill button's prompt names its tools), newest message first
    said.forEach(s => all.forEach(t => { if (new RegExp(`\\b${nameOf(t)}\\b`).test(s)) take(nameOf(t)); }));
    // 2. A skill whose own prompt this is
    (Array.isArray(skills) ? skills : []).forEach(s => { if (s.prompt && str(text).trim() === str(s.prompt).trim()) (s.tools || []).forEach(take); });
    // 3. The core, keeping room for six matches
    const coreRoom = Math.max(0, Math.min(core.length, max - chosen.length - Math.min(6, max - chosen.length)));
    core.slice(0, coreRoom).forEach(take);
    // 4. The tools of the skills the message fits best, then the best single tools by words
    skillMatches(text, skills).forEach(m => m.skill.tools.forEach(take));
    const ix = index(all, skills);
    const q = [];
    said.forEach((s, i) => words(s).forEach(w => q.push([w, i === 0 ? 1 : 0.4 / i])));
    const ranked = scoreAll(ix, q).filter(x => x.score > 0).sort((a, b) => b.score - a.score);
    ranked.forEach(x => take(x.name));
    core.forEach(take);
    all.forEach(t => { if (chosen.length < Math.min(max, core.length)) take(nameOf(t)); });
    // In the order the full list has them, so the request looks the same from turn to turn (and caches)
    const keep = new Set(chosen);
    const picked = all.filter(t => keep.has(nameOf(t)));
    return { tools: [...picked, FIND_TOOL], names: picked.map(nameOf), hidden: all.length - picked.length };
  }

  /**
   * The instruction lines worth sending: a line about tools is kept only when one of its tools is offered; a line
   * that names no tool always stays.
   */
  function guideFor(lines, names, allNames) {
    const offered = new Set(names);
    const known = (Array.isArray(allNames) ? allNames : []).filter(n => n && !offered.has(n));
    if (!known.length) return lines;
    const mentions = (line, list) => list.some(n => new RegExp(`\\b${n}\\b`).test(line));
    const offeredList = [...offered];
    return lines.filter(line => !mentions(line, known) || mentions(line, offeredList));
  }

  // --- Repairs -------------------------------------------------------------------------------------

  const squash = s => str(s).toLowerCase().replace(/[^a-z0-9]/g, "");
  function distance(a, b) {
    if (a === b) return 0;
    const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let last = prev[0];
      prev[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const keep = prev[j];
        prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1));
        last = keep;
      }
    }
    return prev[b.length];
  }

  /** The real tool a misspelled name means ("getExhibit", "functions.get_exhibit", "get_exhibits"), or null */
  function repairName(name, names) {
    const list = Array.isArray(names) ? names : [];
    const raw = str(name).trim();
    if (!raw) return null;
    if (list.includes(raw)) return raw;
    const bare = squash(raw.replace(/^(functions?|tools?|default_api)[.:/]/i, ""));
    if (!bare) return null;
    const same = list.filter(n => squash(n) === bare);
    if (same.length === 1) return same[0];
    let best = null, bestD = Infinity, tie = false;
    list.forEach(n => {
      const d = distance(bare, squash(n));
      if (d < bestD) { best = n; bestD = d; tie = false; } else if (d === bestD) tie = true;
    });
    return best && !tie && bestD <= Math.max(1, Math.floor(bare.length / 6)) ? best : null;
  }

  /** The names closest to a wrong one, for the error the model reads */
  function nearest(name, names, limit = 4) {
    const bare = squash(name);
    return (Array.isArray(names) ? names : []).map(n => [n, distance(bare, squash(n)) - (squash(n).includes(bare) || bare.includes(squash(n)) ? 6 : 0)])
      .sort((a, b) => a[1] - b[1]).slice(0, limit).map(x => x[0]);
  }

  function jsonObjects(text) {
    const out = [];
    const s = str(text);
    for (let i = 0; i < s.length; i++) {
      if (s[i] !== "{") continue;
      let depth = 0, inStr = false, esc = false;
      for (let j = i; j < s.length; j++) {
        const c = s[j];
        if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
        if (c === '"') inStr = true;
        else if (c === "{") depth++;
        else if (c === "}") { depth--; if (!depth) { try { out.push(JSON.parse(s.slice(i, j + 1))); i = j; } catch {} break; } }
      }
    }
    return out;
  }

  /**
   * Tool calls a model wrote as text instead of making them: <tool_call>{…}</tool_call>, ```json {…}```, or a bare
   * {"name": …, "arguments": {…}} (also "tool"/"function" and "args"/"parameters"). Only names in `names` (after
   * repair) count, so ordinary JSON in an answer isn't mistaken for a call.
   */
  function textToolCalls(content, names) {
    const text = str(content).replace(/<(think|thinking|reasoning)>[\s\S]*?<\/\1>/gi, "");
    if (!text.includes("{")) return [];
    const calls = [];
    jsonObjects(text).forEach(o => {
      const list = Array.isArray(o.tool_calls) ? o.tool_calls : [o];
      list.forEach(c => {
        if (!c || typeof c !== "object") return;
        const f = c.function && typeof c.function === "object" ? c.function : c;
        const rawName = typeof f.name === "string" ? f.name : typeof c.tool === "string" ? c.tool : typeof c.function === "string" ? c.function : typeof c.tool_name === "string" ? c.tool_name : "";
        const name = repairName(rawName, names);
        if (!name) return;
        let args = f.arguments ?? f.args ?? f.parameters ?? c.arguments ?? c.args ?? c.parameters ?? c.input ?? {};
        if (typeof args === "string") { try { args = JSON.parse(args); } catch { args = {}; } }
        calls.push({ id: `text_${calls.length + 1}`, type: "function", function: { name, arguments: JSON.stringify(args && typeof args === "object" ? args : {}) } });
      });
    });
    return calls;
  }

  const typesOf = p => (Array.isArray(p && p.type) ? p.type : p && p.type ? [p.type] : []);
  function coerce(value, prop, path, fixed) {
    const types = typesOf(prop);
    const note = what => fixed.push(`${path}: ${what}`);
    let v = value;
    if (typeof v === "string" && (types.includes("array") || types.includes("object")) && !types.includes("string") && /^\s*[\[{]/.test(v)) {
      try { v = JSON.parse(v); note("read from text"); } catch {}
    }
    if (types.includes("array") && !Array.isArray(v) && v != null && !types.includes(typeof v)) { v = typeof v === "string" && v.includes(",") && !(prop.items && typesOf(prop.items).includes("object")) ? v.split(",").map(x => x.trim()).filter(Boolean) : [v]; note("made a list"); }
    if ((types.includes("integer") || types.includes("number")) && typeof v === "string" && !types.includes("string")) {
      const n = Number(v.replace(/[, ]/g, "").replace(/^#|^no\.?\s*/i, ""));
      if (v.trim() && Number.isFinite(n)) { v = types.includes("integer") ? Math.round(n) : n; note("made a number"); }
    }
    if (types.includes("integer") && typeof v === "number" && !Number.isInteger(v)) { v = Math.round(v); note("rounded"); }
    if (types.includes("boolean") && typeof v === "string") {
      if (/^(true|yes|y|1)$/i.test(v.trim())) { v = true; note("made true"); } else if (/^(false|no|n|0)$/i.test(v.trim())) { v = false; note("made false"); }
    }
    if (types.length === 1 && types[0] === "string" && (typeof v === "number" || typeof v === "boolean")) { v = String(v); note("made text"); }
    if (Array.isArray(prop && prop.enum) && typeof v === "string" && !prop.enum.includes(v)) {
      const hit = prop.enum.filter(e => typeof e === "string" && squash(e) === squash(v));
      if (hit.length === 1) { v = hit[0]; note(`read as "${hit[0]}"`); }
    }
    if (Array.isArray(v) && prop && prop.items) v = v.map((x, i) => coerce(x, prop.items, `${path}[${i}]`, fixed));
    else if (v && typeof v === "object" && !Array.isArray(v) && prop && prop.properties) v = repairObject(prop, v, `${path}.`, fixed);
    return v;
  }
  function repairObject(schema, obj, prefix, fixed) {
    const props = schema.properties || {};
    const names = Object.keys(props);
    const out = {};
    Object.keys(obj).forEach(k => {
      let key = k;
      if (!(k in props) && names.length) {
        const same = names.filter(n => squash(n) === squash(k) && !(n in obj));
        const near = same.length === 1 ? same[0] : (() => { const r = repairName(k, names.filter(n => !(n in obj))); return r && r !== k ? r : null; })();
        if (near) { key = near; fixed.push(`${prefix}${k}: read as ${near}`); }
      }
      out[key] = key in props ? coerce(obj[k], props[key], `${prefix}${key}`, fixed) : obj[k];
    });
    return out;
  }

  /**
   * A tool call's arguments, mended against the tool's schema where the meaning is clear: a misnamed parameter
   * ("exhibitId" for exhibit_id), a number or true/false given as text, one value where a list is wanted, an
   * option in the wrong case. { args, fixed: [what was mended], missing: [required ones left out, with what each is] }
   */
  function repairArgs(schema, raw) {
    let args = raw;
    const fixed = [];
    if (typeof args === "string") { try { args = JSON.parse(args || "{}"); } catch { return { args: raw, fixed, missing: [] }; } }
    if (!args || typeof args !== "object" || Array.isArray(args)) args = {};
    const s = schema && typeof schema === "object" ? schema : {};
    const out = repairObject(s, args, "", fixed);
    const missing = (Array.isArray(s.required) ? s.required : []).filter(k => out[k] == null || out[k] === "")
      .map(k => `${k}${s.properties && s.properties[k] && s.properties[k].description ? ` (${str(s.properties[k].description).slice(0, 120)})` : ""}`);
    return { args: out, fixed, missing };
  }

  const sizeOf = v => { try { const t = JSON.stringify(v); return t == null ? 0 : t.length; } catch { return 0; } };

  /**
   * A result too big to send back, made to fit while staying a whole object: its longest lists are cut to their
   * first items and its longest texts to their start, and `cut` says what was left out of each and how to ask for
   * the rest. Cutting the JSON text anywhere left a model the first tenth of one list and none of the others.
   * Returns the result itself when it already fits, or when it isn't an object or list.
   */
  // A long list, a page at a time (#1331). A read tool that lists things takes these three arguments and hands its
  // rows to page(): the model gets the first page with how many there are and how to ask for the next one, and
  // can narrow the list by words instead of reading all of it.
  const PAGE_ARGS = {
    from: { type: "integer", description: "Start at this one (1 is the first). For the next page of a long list." },
    limit: { type: "integer", description: "How many to send at once" },
    query: { type: "string", description: "Only the ones with all of these words" }
  };
  function page(rows, args, { limit = 30, max = 100, text, tool = "", noun = "rows" } = {}) {
    const all = Array.isArray(rows) ? rows : [];
    const a = args || {};
    const raw = String(a.query || "").toLowerCase().split(/\s+/).filter(Boolean);
    const say = text || (r => (typeof r === "string" ? r : JSON.stringify(r)));
    const matches = raw.length ? all.filter(r => { const t = String(say(r) || "").toLowerCase(); return raw.every(w => t.includes(w)); }) : all;
    const start = Math.max(1, Math.floor(Number(a.from)) || 1);
    const asked = Math.floor(Number(a.limit));
    const size = Math.min(max, asked > 0 ? asked : limit);
    const shown = matches.slice(start - 1, start - 1 + size);
    const info = { total: all.length };
    if (raw.length) info.matched = matches.length;
    if (shown.length < matches.length) {
      info.from = start;
      info.shown = shown.length;
      const next = start + shown.length;
      if (next <= matches.length) info.more = `${matches.length - next + 1} more ${noun}: call ${tool || "this tool"} again with from: ${next}${raw.length ? " and the same query" : ""}${raw.length ? "" : ", or narrow the list with a query"}.`;
    }
    return { rows: shown, info };
  }

  function fitResult(result, max = MAX_RESULT) {
    if (!result || typeof result !== "object" || sizeOf(result) <= max) return result;
    let out;
    try { out = JSON.parse(JSON.stringify(result)); } catch { return result; }
    const root = Array.isArray(out) ? { items: out } : out;
    const wasList = Array.isArray(out);
    const notes = new Map();
    // Every list and long text within three levels, largest first
    const parts = () => {
      const found = [];
      const walk = (holder, depth, path) => {
        Object.keys(holder).forEach(k => {
          const v = holder[k];
          const at = path ? `${path}.${k}` : k;
          if (k === "cut" && holder === root) return;
          if (Array.isArray(v)) { if (v.length > 3) found.push({ holder, k, at, size: sizeOf(v), list: true }); }
          else if (typeof v === "string") { if (v.length > 400) found.push({ holder, k, at, size: v.length, list: false }); }
          else if (v && typeof v === "object" && depth < 3) walk(v, depth + 1, at);
        });
      };
      walk(root, 0, "");
      return found.sort((x, y) => y.size - x.size);
    };
    const HOW = "This result was too long to send whole. Ask for less at a time: from and limit or a query where the tool takes them, one item by its name or number, or read_case_items / find_in_documents for the case's own lists and pages.";
    // The notes on what was cut ride on top of the budget, as the old cut's note did
    const total = () => sizeOf(root);
    const done = new Set();
    let cutList = false;
    for (let guard = 0; guard < 60 && total() > max; guard++) {
      const next = parts().find(x => !done.has(x.at));
      if (!next) break;
      done.add(next.at);
      const over = total() - max;
      const allowed = Math.max(next.size - over, Math.min(next.size, Math.floor(max / 8)));
      if (next.list) {
        const list = next.holder[next.k];
        let used = 2, keep = 0;
        while (keep < list.length && used + sizeOf(list[keep]) + 1 <= allowed) { used += sizeOf(list[keep]) + 1; keep++; }
        keep = Math.max(keep, Math.min(list.length, 1));
        if (keep < list.length) {
          next.holder[next.k] = list.slice(0, keep);
          notes.set(next.at, `${next.at}: the first ${keep} of ${list.length} are shown.`);
          cutList = true;
        }
      } else {
        const text = next.holder[next.k];
        const keep = Math.max(200, allowed - 40);
        if (keep < text.length) {
          next.holder[next.k] = `${text.slice(0, keep)}… [cut: ${text.length - keep} more characters]`;
          notes.set(next.at, `${next.at}: the first ${keep} of ${text.length} characters are shown.`);
        }
      }
    }
    if (!notes.size) return result;
    // Only texts were cut: the short hint the old cut gave
    root.cut = [...notes.values(), cutList ? HOW : "Ask for less at a time (fewer pages, a narrower query, or from/limit)."];
    return wasList ? { items: root.items, cut: root.cut } : root;
  }

  /** A tool result as the text sent back, cut to a size a small model can take, saying so when cut */
  function clipResult(resultIn, max = MAX_RESULT) {
    const result = fitResult(resultIn, max);
    let text;
    try { text = JSON.stringify(result); } catch { text = str(result); }
    if (text == null) text = "null";
    if (text.length <= max + 1200) return text;
    return `${text.slice(0, max)}… [cut: ${text.length - max} more characters. Ask for less at a time (fewer pages, a narrower query, or from/limit).]`;
  }

  const callKey = call => `${str(call && call.function && call.function.name)}:${squash(str(call && call.function && call.function.arguments))}`;
  /** True when this exact call (same tool, same arguments) was already made `times` times in this run */
  function sameCall(seen, call, times = 2) {
    const k = callKey(call);
    const n = (seen.get(k) || 0) + 1;
    seen.set(k, n);
    return n > times;
  }

  return { FIND, FIND_TOOL, CORE, DEFAULT_MAX, MAX_RESULT, words, search, skillMatches, pick, guideFor, repairName, nearest, textToolCalls, repairArgs, PAGE_ARGS, page, fitResult, clipResult, sameCall };
});
