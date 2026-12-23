// What a person sees when a form is missing something. The shared modules check what they are given and answer in
// words written for the agent, which sends fields by name: "askedOn should be YYYY-MM-DD.", "note is required."
// A person pressing Add with an empty date picker saw the same sentence. forPerson() rewrites those few shapes
// ("Enter the date: asked on.") and leaves every other message alone. notify() runs each message through it;
// what the agent's tools return is not changed.
// Pure: shared with Node (tests).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PlainErrors = factory();
})(typeof self !== "undefined" ? self : this, function () {
  /** "preneed.paidOn" → "paid on"; "Payment date" → "payment date"; "on (the date)" → "on" */
  function words(field) {
    const last = String(field || "").trim().split(".").pop();
    return last.replace(/\s*\((the )?(date|month)\)\s*/gi, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim().toLowerCase().replace(/^the /, "");
  }

  /** "Enter the date." / "Enter the payment date." / "Enter the date: asked on (the first day…)." */
  function ask(noun, field, rest) {
    const label = words(field);
    const extra = String(rest || "").trim().replace(/\.$/, "");   // "(the first day of the week billed)"
    const tail = extra ? ` ${extra}` : "";
    const plain = [noun, `${noun}s`, "on", "", "date", "dates", "month", "period"];
    if (plain.includes(label)) return `Enter the ${noun}${tail}.`;
    if (label.endsWith(` ${noun}`)) return `Enter the ${label}${tail}.`;
    return `Enter the ${noun}: ${label}${tail}.`;
  }

  /** The message as a person should read it. Anything it doesn't recognize comes back unchanged. */
  function forPerson(message) {
    if (typeof message !== "string" || !message) return message;
    let m = /^(.*?)\s*should be YYYY-MM-DDTHH:MM\b(.*)$/.exec(message);
    if (m) return ask("date and time", m[1].replace(/At$/, ""), m[2]).replace("Enter the date and time: notice.", "Enter the date and time of the notice.");
    m = /^(.*?)\s*should be YYYY-MM-DD\b(.*)$/.exec(message);
    if (m) return ask("date", m[1], m[2]);
    m = /^(.*?)\s*should be YYYY-MM\b(.*)$/.exec(message);
    if (m) return ask("month", m[1], m[2]);
    m = /^([a-z][A-Za-z0-9.]*) is required\.$/.exec(message);
    if (m) return `Fill in: ${words(m[1])}.`;
    // "Give the payment date as YYYY-MM-DD."
    m = /^(?:Enter|Give) (.+?) as YYYY-MM(?:-DD)?\.$/.exec(message);
    if (m) return `Enter ${m[1]}.`;
    // A field named as the code names it: "termDays is the number of days…" → "Term days: the number of days…"
    m = /^([a-z]+(?:[A-Z][a-z0-9]*)+) is (?:an? |the )?(.+)$/.exec(message);
    if (m) { const w = words(m[1]); return `${w[0].toUpperCase()}${w.slice(1)}: ${m[2].replace(/,? MM-DD\b/, "")}`; }
    if (message === "state is a two-letter code, like GA.") return "Enter the state as two letters, like GA.";
    if (/^from and to are two different people\b/.test(message)) return "Pick two different people.";
    // A question or label that ends by naming the format: the date pickers don't need it
    return message.replace(/\s*\(YYYY-MM(-DD)?\)/g, "").replace(/\s*Use YYYY-MM(-DD)?\.?$/, "");
  }

  return { forPerson, words };
});
