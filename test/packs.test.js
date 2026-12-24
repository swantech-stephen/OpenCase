// Packs: which tools are off until a matter turns them on, and that the written map matches the menus
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const Packs = require("../modules/packs");
const MatterType = require("../modules/matter-type");
const PackMap = require("../modules/pack-map");
const Gen = require("../dev tools/pack-map");

test("the written pack map matches the menus (run `npm run packs` after changing them)", () => {
  assert.deepEqual(PackMap, Gen.build());
  assert.equal(fs.readFileSync(path.join(__dirname, "..", "modules", "pack-map.js"), "utf8"), Gen.fileText(Gen.build()));
  for (const p of Packs.PACKS) assert.ok(PackMap[p.id].opens.length > 0, `${p.id} has windows`);
  assert.ok(PackMap.disputes.opens.length > 100);
  assert.ok(PackMap.disputes.tools.includes("security_deposit"));
  // The core's own buttons are in no pack, even when one sits under a pack's heading
  for (const fn of ["openPacks", "openPlugins", "openMatterType", "openCaseChannel", "openTestify"]) assert.deepEqual(Packs.packsOfOpen(fn), [], fn);
});

test("a pack is on when the matter chose it or already uses it", () => {
  const lawsuit = { matterType: "lawsuit", caseInfo: {} };
  assert.equal(Packs.isOn(lawsuit, "disputes"), false);
  assert.equal(Packs.isOn(lawsuit, "trial"), true);
  assert.equal(Packs.isOn(lawsuit, "judgment"), true);
  assert.equal(Packs.isOn(lawsuit, "farm"), false);
  assert.equal(Packs.isOn({ ...lawsuit, securityDeposit: { amount: 1200 } }, "disputes"), true);
  assert.equal(Packs.isOn({ ...lawsuit, caseInfo: { caseKind: "deposit" } }, "disputes"), true);
  assert.equal(Packs.isOn({}, "nothing-by-that-name"), true);

  const c = { matterType: "lawsuit", caseInfo: {} };
  assert.deepEqual(Packs.set(c, "disputes", true), { ok: true, id: "disputes", on: true });
  assert.equal(Packs.isOn(c, "disputes"), true);
  Packs.set(c, "trial", false);
  assert.equal(Packs.isOn(c, "trial"), false);
  assert.match(Packs.set(c, "nope", true).error, /no pack/);
  const row = Packs.list(c).find(p => p.id === "trial");
  assert.equal(row.on, false);
  assert.equal(row.chosen, true);
  assert.ok(row.windows > 10 && row.tools > 10);
});

test("an off pack's agent tools aren't offered; a tool in two packs is off only when both are", () => {
  const c = { matterType: "lawsuit", caseInfo: {} };
  const tool = name => ({ type: "function", function: { name } });
  const names = list => Packs.filterTools(c, list.map(tool)).map(t => t.function.name);
  assert.deepEqual(names(["search_case", "security_deposit", "trial_notebook", "read_order"]), ["search_case", "trial_notebook", "read_order"]);
  assert.deepEqual(Packs.packsOfTool("read_order").sort(), ["disputes", "judgment"]);
  Packs.set(c, "judgment", false);
  assert.deepEqual(names(["read_order", "bill_of_costs"]), []);
  Packs.set(c, "disputes", true);
  assert.deepEqual(names(["read_order", "security_deposit", "bill_of_costs"]), ["read_order", "security_deposit"]);
  assert.equal(Packs.offPackOfOpen(c, "openBillOfCosts"), "judgment");
  assert.equal(Packs.offPackOfOpen(c, "openOrderReader"), "");
  assert.equal(Packs.offPackOfOpen(c, "openTestify"), "");
});

test("discovery, court procedure and motions are packs a lawsuit has on; letters, records requests and the court's rules stay core", () => {
  const lawsuit = { caseInfo: {} };
  const personal = { caseInfo: { matterType: "personal" } };
  for (const id of ["discovery", "procedure", "motions"]) {
    assert.equal(Packs.isOn(lawsuit, id), true, id);
    assert.equal(Packs.isOn(personal, id), MatterType.isCourt(personal), id);
  }
  assert.equal(Packs.offPackOfOpen(personal, "openSubpoenas"), MatterType.isCourt(personal) ? "" : "discovery");
  for (const fn of Packs.CORE_OPENS) assert.deepEqual(Packs.packsOfOpen(fn), [], fn);
});
