// Agent tool: watch_web_page. What Evidence → Watch web pages does (open-page-watch.js): list the watched pages and
// their kept versions, add a page to watch, check one now, show what changed between versions, add a version as
// an exhibit, or stop watching (when the user says so).
(function () {
  const find = (args) => PageWatch.watchesOf(caseData).find(w => w.id === args.id || (args.url && (w.url === args.url || w.url === String(args.url).trim())));
  AgentTools.register({
    name: "watch_web_page",
    description: "Watch public web pages (posts, profiles) for changes. action 'list' shows the watched pages, their versions and whether any changed or were taken down; " +
      "'add' starts watching url (every_hours: 1, 6, 24 or 168; label optional); 'check' checks one now; 'changes' shows what changed between versions (version numbers from 'list'; default the last two); " +
      "'add_exhibit' adds a version as an exhibit; 'remove' stops watching (only when the user says so).",
    parameters: { type: "object", properties: {
      action: { type: "string", enum: ["list", "add", "check", "changes", "add_exhibit", "remove"] },
      url: { type: "string" }, id: { type: "string" }, label: { type: "string" },
      every_hours: { type: "integer", enum: [1, 6, 24, 168] },
      version: { type: "integer", description: "1-based version number" }, from_version: { type: "integer" }
    }, required: ["action"] },
    edits: true,
    subagents: true,
    guide: "To keep an eye on a post or profile that may be edited or deleted, watch_web_page with action 'add'; 'list' and 'changes' report what changed.",
    run: async (args, ctx) => {
      if (args.action === "list") {
        const list = PageWatch.watchesOf(caseData).map(w => ({
          id: w.id, url: w.url, label: w.label || undefined, checked: PageWatch.everyText(w.every), last_checked: w.lastChecked || "never",
          gone: w.gone ? `HTTP ${w.gone.status} since ${w.gone.at}` : undefined, last_error: w.error || undefined,
          versions: w.versions.map((v, i) => ({ version: i + 1, first_seen: v.at, last_seen: v.seen, sha256: v.sha256, exhibit: v.exhibit || undefined }))
        }));
        return { result: { watches: list }, step: { text: `Read ${list.length} watched page${list.length === 1 ? "" : "s"}` } };
      }
      if (args.action === "add") {
        if (!args.url) return ctx.fail("Give the url to watch.");
        const blocked = ctx.claimEdit(); if (blocked && (blocked.error || typeof blocked === "string")) return ctx.fail(blocked.error || blocked);
        const w = await addPageWatch(args.url, args.every_hours || PageWatch.DEFAULT_EVERY, args.label || "");
        if (!w) return ctx.fail("That address can't be watched (it must be a public http or https page).");
        return { result: { id: w.id, url: w.url, checked: PageWatch.everyText(w.every), versions: w.versions.length, last_error: w.error || undefined }, step: { text: `Watching ${w.url}` } };
      }
      const w = find(args);
      if (!w) return ctx.fail("No watched page with that id or url. Use action 'list'.");
      if (args.action === "check") {
        const out = await checkPageWatch(w.id, { quiet: true });
        return { result: { ...out, versions: w.versions.length, gone: w.gone || undefined, error: w.error || undefined }, step: { text: `Checked ${w.url}` } };
      }
      if (args.action === "changes") {
        const to = (args.version || w.versions.length) - 1;
        const from = args.from_version ? args.from_version - 1 : to - 1;
        const result = PageWatch.changes(w, from, to);
        if (!result) return ctx.fail("There need to be two versions to compare.");
        return { result: DocCompare.summary(result, `version ${from + 1}`, `version ${to + 1}`), step: { text: `Compared versions of ${w.url}` } };
      }
      if (args.action === "add_exhibit") {
        const i = (args.version || w.versions.length) - 1;
        if (!w.versions[i]) return ctx.fail("No such version.");
        const blocked = ctx.claimEdit(); if (blocked && (blocked.error || typeof blocked === "string")) return ctx.fail(blocked.error || blocked);
        const ex = await addPageWatchVersion(w.id, i);
        return ex ? { result: { exhibit: ex.id }, step: { text: `Added version ${i + 1} of ${w.url} as ${ex.id}` } } : ctx.fail("Couldn't add it.");
      }
      if (args.action === "remove") {
        const blocked = ctx.claimEdit(); if (blocked && (blocked.error || typeof blocked === "string")) return ctx.fail(blocked.error || blocked);
        PageWatch.remove(caseData, w.id); saveCaseState();
        return { result: { removed: w.url }, step: { text: `Stopped watching ${w.url}` } };
      }
      return ctx.fail("Unknown action.");
    }
  });
})();
