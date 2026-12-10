const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/message-import");
const ExhibitRef = require("../modules/exhibit-ref");

const WA = "12/30/23, 9:15 PM - Messages and calls are end-to-end encrypted.\n12/30/23, 9:15 PM - Landlord: I will fix the heater tomorrow\n12/31/23, 10:02 AM - Me: Still cold.\nSecond line\n12/31/23, 10:05 AM - Landlord: IMG-20231231-WA0001.jpg (file attached)\nHere it is";

test("WhatsApp (Android): multi-line messages, attachments and system lines", () => {
  const [c] = M.parse("WhatsApp Chat with Landlord.txt", WA);
  assert.strictEqual(c.title, "WhatsApp: Landlord");
  assert.deepStrictEqual(c.participants, ["Landlord", "Me"]);
  assert.strictEqual(c.messages[2].text, "Still cold.\nSecond line");
  assert.deepStrictEqual(c.messages[3], { at: "2023-12-31T10:05:00", sender: "Landlord", text: "Here it is", attachments: ["IMG-20231231-WA0001.jpg"] });
  assert.ok(c.messages[0].system);
});

test("WhatsApp (iPhone): bracketed times, day-first dates, <attached:>", () => {
  const ios = "[31/12/2023, 21:15:02] Bob: hi\n[31/12/2023, 21:16:00] Ann: ‎<attached: 00000012-PHOTO-2023-12-31-21-16-00.jpg>";
  const [c] = M.parse("_chat.txt", ios);
  assert.deepStrictEqual(c.messages.map(m => [m.at, m.sender, m.attachments]), [["2023-12-31T21:15:02", "Bob", []], ["2023-12-31T21:16:00", "Ann", ["00000012-PHOTO-2023-12-31-21-16-00.jpg"]]]);
});

test("Android SMS Backup & Restore: one conversation per number, sent and received, MMS pictures", () => {
  const xml = `<?xml version="1.0"?><smses count="3">
    <sms address="+15555550100" date="1704067200000" type="1" body="Rent is due &amp; late" contact_name="Landlord" />
    <sms address="5555550100" date="1704067260000" type="2" body="Paid" contact_name="Landlord" />
    <mms date="1704067320" address="+15555550100" msg_box="1" contact_name="Landlord"><parts><part ct="application/smil" text="x" /><part ct="text/plain" text="See photo" /><part ct="image/jpeg" name="leak.jpg" data="/9j/4AAQ" /></parts></mms>
    <sms address="+15555550199" date="1704067200000" type="1" body="Other" contact_name="(Unknown)" /></smses>`;
  const cs = M.parse("sms-20240101.xml", xml, { tzOffsetMin: 0 });
  assert.strictEqual(cs.length, 2);
  const c = cs.find(x => x.title.startsWith("Landlord"));
  assert.deepStrictEqual(c.messages.map(m => [m.at, m.sender, m.text]), [["2024-01-01T00:00:00", "Landlord", "Rent is due & late"], ["2024-01-01T00:01:00", "Me", "Paid"], ["2024-01-01T00:02:00", "Landlord", "See photo"]]);
  assert.deepStrictEqual(c.messages[2].attachments, ["leak.jpg"]);
  assert.strictEqual(c.messages[2].media[0].base64, "/9j/4AAQ");
});

test("Facebook / Instagram JSON, with their mangled UTF-8 fixed", () => {
  const json = JSON.stringify({ participants: [{ name: "JosÃ©" }, { name: "Me" }], title: "JosÃ©", messages: [
    { sender_name: "Me", timestamp_ms: 1704067260000, content: "ok" },
    { sender_name: "JosÃ©", timestamp_ms: 1704067200000, content: "cafÃ©?", photos: [{ uri: "messages/inbox/jose/photos/1.jpg" }] }] });
  const [c] = M.parse("message_1.json", json, { tzOffsetMin: 0 });
  assert.strictEqual(c.title, "Messenger: José");
  assert.deepStrictEqual(c.messages.map(m => [m.sender, m.text, m.attachments]), [["José", "café?", ["1.jpg"]], ["Me", "ok", []]]);
});

test("CSV (iMazing columns)", () => {
  const csv = 'Chat Session,Message Date,Service,Type,Sender Name,Text,Attachment\n"Landlord","2024-01-02 09:00:00",iMessage,Incoming,Landlord,"Heater fixed, ""really""",\n"Landlord","2024-01-02 09:05:00",iMessage,Outgoing,,"No it isn\'t",IMG_1.HEIC';
  const [c] = M.parse("Messages - Landlord.csv", csv);
  assert.deepStrictEqual(c.messages.map(m => [m.at, m.sender, m.text, m.attachments]), [["2024-01-02T09:00:00", "Landlord", 'Heater fixed, "really"', []], ["2024-01-02T09:05:00", "Me", "No it isn't", ["IMG_1.HEIC"]]]);
});

test("not an export", () => {
  assert.strictEqual(M.detect("notes.txt", "Meeting notes\nCall Bob"), "");
  assert.deepStrictEqual(M.parse("data.json", '{"a":1}'), []);
});

test("filter by date and person, pages per day, and #[Exhibit 1, msg N] finds the page", () => {
  const [c] = M.parse("WhatsApp Chat with Landlord.txt", WA);
  const f = M.filter(c, { from: "2023-12-31", people: ["Landlord"] });
  assert.deepStrictEqual(f.messages.map(m => m.text), ["Here it is"]);
  const pages = M.pages(c);
  assert.deepStrictEqual(pages.map(p => [p.day, p.first, p.last]), [["2023-12-30", 1, 2], ["2023-12-31", 3, 4]]);
  assert.match(pages[1].text, /#4 10:05 AM {2}Landlord: Here it is \[attachment: IMG-20231231-WA0001\.jpg\]/);
  assert.deepStrictEqual(pages[1].media, [{ msg: 4, name: "IMG-20231231-WA0001.jpg" }]);
  const caseData = { exhibits: [{ id: "Exhibit 1", pages: [{ messageRange: [1, 2] }, { messageRange: [3, 4] }, { messageRange: [4, 4] }] }] };
  assert.deepStrictEqual(ExhibitRef.resolve(caseData, "Exhibit 1, msg 3"), { kind: "exhibit", index: 0, page: 1 });
  assert.deepStrictEqual(ExhibitRef.resolve(caseData, "Exhibit 1, msg 99"), { kind: "exhibit", index: 0, page: null });
});
