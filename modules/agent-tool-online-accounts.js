// Agent tool: list_online_accounts reads the account searches saved on the people in the case (Online accounts in
// People). It doesn't search: a search reaches outside sites, so it runs only when the person presses Search.
AgentTools.register({
  name: "list_online_accounts",
  description: "List the online accounts (social media, usernames, profiles) found for people in the case, with the date each was checked and how. Searching itself is done by the person with the Accounts button in People.",
  parameters: { type: "object", properties: { person: { type: "string", description: "A name, to show one person" } } },
  edits: false,
  guide: "list_online_accounts: accounts found on public sites for people in the case (the person runs the search from People → Accounts).",
  run: async (args) => {
    const want = String(args.person || "").toLowerCase();
    const people = People.list(caseData).filter(p => !want || [p.name, ...(p.aliases || [])].some(n => String(n).toLowerCase().includes(want)));
    const result = people.filter(p => (p.onlineChecks || []).length).map(p => ({
      person: p.name,
      searched: p.onlineChecks.map(c => `${c.username} on ${String(c.at).slice(0, 10)}`),
      found: OnlineAccounts.hits(p).map(h => `${h.name}: ${h.url} (${h.username}, checked ${String(h.at).slice(0, 10)}; ${h.how})`)
    }));
    return { result: result.length ? result : "No account searches saved. The person can run one from People → Accounts.", step: `Online accounts for ${result.length} people` };
  }
});
