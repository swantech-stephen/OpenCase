// Run with: npm test
// Markdown in chat replies (issue #54): the common constructs render, and nothing in a reply can inject HTML.
const test = require("node:test");
const assert = require("node:assert/strict");
const { toHtml } = require("../modules/markdown");

test("plain text becomes an escaped paragraph, with single line breaks kept", () => {
  assert.equal(toHtml("Hello there.\nSecond line."), "<p>Hello there.<br>Second line.</p>");
  assert.equal(toHtml("One.\n\nTwo."), "<p>One.</p><p>Two.</p>");
  assert.equal(toHtml(""), "");
  assert.equal(toHtml(null), "");
});

test("bold, italic, strikethrough and inline code", () => {
  assert.equal(toHtml("**bold** and *italic* and _also_ and ~~gone~~"),
    "<p><strong>bold</strong> and <em>italic</em> and <em>also</em> and <del>gone</del></p>");
  assert.equal(toHtml("Use `O.C.G.A. § 9-11-12` here"), "<p>Use <code>O.C.G.A. § 9-11-12</code> here</p>");
  assert.equal(toHtml("`**not bold**`"), "<p><code>**not bold**</code></p>");
  assert.equal(toHtml("snake_case_name stays"), "<p>snake_case_name stays</p>");
  assert.equal(toHtml("2 * 3 * 4"), "<p>2 * 3 * 4</p>");
});

test("headings are scaled for a chat bubble", () => {
  assert.equal(toHtml("# Title"), "<h3>Title</h3>");
  assert.equal(toHtml("## Title"), "<h3>Title</h3>");
  assert.equal(toHtml("### Sub **x**"), "<h4>Sub <strong>x</strong></h4>");
});

test("bulleted, numbered and nested lists", () => {
  assert.equal(toHtml("- one\n- two"), "<ul><li>one</li><li>two</li></ul>");
  assert.equal(toHtml("1. first\n2. second"), "<ol><li>first</li><li>second</li></ol>");
  assert.equal(toHtml("3. third\n4. fourth"), '<ol start="3"><li>third</li><li>fourth</li></ol>');
  assert.equal(toHtml("- parent\n  - child\n- next"), "<ul><li>parent<ul><li>child</li></ul></li><li>next</li></ul>");
  assert.equal(toHtml("Intro:\n- a\n- b\n\nAfter."), "<p>Intro:</p><ul><li>a</li><li>b</li></ul><p>After.</p>");
  // A loose list (blank lines between items) is still one list
  assert.equal(toHtml("1. a\n\n2. b"), "<ol><li>a</li><li>b</li></ol>");
});

test("code blocks keep their text exactly and are not formatted", () => {
  assert.equal(toHtml("```js\nconst a = '<b>';\n**x**\n```"),
    '<pre><code class="language-js">const a = &#39;&lt;b&gt;&#39;;\n**x**</code></pre>');
  assert.equal(toHtml("```\nunclosed"), "<pre><code>unclosed</code></pre>");
});

test("block quotes, rules and tables", () => {
  assert.equal(toHtml("> quoted\n> more"), "<blockquote><p>quoted<br>more</p></blockquote>");
  assert.equal(toHtml("a\n\n---\n\nb"), "<p>a</p><hr><p>b</p>");
  assert.equal(toHtml("| Claim | Exhibit |\n|---|:---:|\n| Trespass | Ex. 1 |"),
    '<div class="md-table"><table><thead><tr><th>Claim</th><th style="text-align:center">Exhibit</th></tr></thead>'
    + '<tbody><tr><td>Trespass</td><td style="text-align:center">Ex. 1</td></tr></tbody></table></div>');
});

test("links: only web and mail addresses, opening in a new tab", () => {
  assert.equal(toHtml("[rules](https://example.com/a?b=1&c=2)"),
    '<p><a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">rules</a></p>');
  assert.equal(toHtml("See https://example.com."),
    '<p>See <a href="https://example.com" target="_blank" rel="noopener noreferrer">https://example.com</a>.</p>');
  assert.equal(toHtml("[x](javascript:alert(1))"), "<p>x</p>");
  assert.equal(toHtml("[x](data:text/html,hi)"), "<p>x</p>");
});

test("HTML in a reply is shown as text, never as markup", () => {
  assert.equal(toHtml("<img src=x onerror=alert(1)>"), "<p>&lt;img src=x onerror=alert(1)&gt;</p>");
  const quoted = toHtml('[a](https://x.com" onclick="alert(1))');
  assert.ok(!/onclick="/.test(quoted) && quoted.includes('href="https://x.com"'), quoted);
  assert.equal(toHtml("**<script>**"), "<p><strong>&lt;script&gt;</strong></p>");
  assert.ok(!toHtml("\u00000\u0000 text").includes("undefined"));
});

test("exhibit citations are left as written", () => {
  assert.equal(toHtml("See #[Exhibit 1, Pg 1]."), "<p>See #[Exhibit 1, Pg 1].</p>");
});
