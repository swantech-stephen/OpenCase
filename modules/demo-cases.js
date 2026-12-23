// Demo cases for trying out SuperSuit, based on public-domain fairy tales. Every person, business,
// address, county, phone number (555-01xx) and email (example.com) here is made up, and the pictures are
// simple drawings made in code, so nothing needs to be downloaded and the whole file stays small.
//
// Each case has the same shape as the matters in sample-matters.js. Pure data with no DOM code, so the same
// file is imported by the browser (modules/index.js sets window.DEMO_CASES) and require()d by the server and
// the tests. The "Demo cases" menu is filled by render-demo-cases-menu.js.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else { root.DemoCases = api; root.DEMO_CASES = api.DEMO_CASES; }
})(typeof self !== "undefined" ? self : this, function () {
  const FOOTER = "Fictional demo document. Not a real record.";

  /** A small drawing as a data URL, used where an exhibit would be a photo or sketch */
  function drawing(width, height, body) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`
      + `<rect width="${width}" height="${height}" fill="#fdfaf0"/>${body}`
      + `<text x="8" y="${height - 8}" font-family="sans-serif" font-size="11" fill="#555555">${FOOTER}</text></svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  /** One exhibit page of plain text */
  function textPage(exhibitNo, pageNo, sourceFile, rawText) {
    return { sourceFile, imageBase64: null, pageLabel: `Exhibit ${exhibitNo}, Pg ${pageNo}`, rawText };
  }

  /** One exhibit page that is a drawing; rawText says what it shows */
  function imagePage(exhibitNo, pageNo, sourceFile, imageBase64, rawText) {
    return { sourceFile, imageBase64, pageLabel: `Exhibit ${exhibitNo}, Pg ${pageNo}`, rawText };
  }

  // What the AI would write about each demo exhibit after reading it: [summary, why it matters], by its file
  const READ = {
    "straw-receipt.txt": ["A feed store receipt to Penelope Porcino for 40 straw bales and twine, $412 in all.", "Proves what the straw house cost to build: the amount claimed in Count 1."],
    "straw-house-after.svg": ["A picture of Lot 1 after the straw house came down: scattered straw, with the brick house on Lot 3 still standing.", "Shows the straw house was destroyed, and when. Defendant denies blowing it down."],
    "chimney-invoice.txt": ["A mason's invoice for replacing the flue cap and resetting six bricks on the Lot 3 chimney: $640.", "Proves the cost of the chimney damage in Count 3."],
    "demand-letter.txt": ["A letter from the Porcinos' lawyer asking Defendant to pay $2,232 within ten days, itemized by house.", "Shows Defendant was asked to pay before suit and adds up the three losses."],
    "statement-of-claim.txt": ["The Bruins' statement of claim: entry without permission, porridge eaten ($4), a small chair broken ($135).", "Says what they must prove and caps what they ask for at $139 and costs."],
    "front-door-and-chair.svg": ["A drawing of the front door standing open and the small chair with a crack in its seat.", "Supports two defenses: the door was open, and the chair was already cracked."],
    "chair-repair.txt": ["A furniture repair invoice to B. Bruin for a new chair seat and re-glued legs: $135.", "The only proof of the chair's repair cost. It doesn't say what the chair was like before."],
    "offer-letter.txt": ["My letter to Mr. Bruin apologizing and offering $139 for the porridge and the chair.", "Shows I tried to settle for the full amount claimed before the hearing."],
    "bill-of-sale.txt": ["A bill of sale: one milk cow traded to Mortimer Beane for five beans, with no warranty as to growth.", "Shows how Jack came by the beans, and that the trade was open and in writing."],
    "site-sketch.svg": ["A sketch map: the Hill cottage, the beanstalk beside it, and the Overhill castle at the top.", "Shows where the beanstalk stands and where it leads, for the trespass claim."],
    "hill-inventory-1998.txt": ["A 1998 inventory of the Hill household listing a hen that lays golden eggs, a small harp and two bags of coins.", "Supports the defense that the goose and the harp were the Hill family's to begin with."],
    "trail-map.svg": ["A map of the crumb trail from the Holzer home through Candlewick Woods to the candy cottage.", "Shows how the children reached the cottage and how far from home it is."],
    "cottage-flyer.txt": ["Defendant's flyer: come in and taste for free, all weary travelers welcome.", "Shows the children were invited in, and that the cottage was offered to eat: it answers the counterclaim for damage."],
    "clinic-note.txt": ["An urgent care note for Hansel and Gretel Holzer: mild dehydration and fatigue after days without enough food or water. Charge $240.", "Proves the injury and the medical cost."],
    "axeman-statement.txt": ["A signed statement from a woodcutter who saw the shed door fastened from the outside and heard children calling from inside.", "A witness with no stake in the case who supports the false imprisonment claim."]
  };
  Object.assign(READ, {
    "pest-control-agreement.txt": ["A one-page agreement signed by Bertram Burgess for the Association: clear the Market Hall of rats for a flat $1,000, due when the work is done.", "The contract in Count 1: the price, when it is due, and who signed for the Association."],
    "job-log.txt": ["My job log for June 3: start 5:10 a.m., 42 traps checked, last rat out at 11:40 a.m., hall swept and handed back at noon.", "Shows the work was done, and that it ended before the market opened at 1 p.m."],
    "invoice-0612.txt": ["Invoice 0612 to the Association for $1,000, dated June 4 and due on receipt.", "Proves the amount billed and the date interest runs from."],
    "burgess-texts.svg": ["A screenshot of texts with Mr. Burgess on June 18: he calls the hall \"quiet as a church\" and then offers $50.", "His own words admit the rats were gone, and that the Association chose not to pay the agreed price."],
    "inspection-report.txt": ["A county environmental health inspection of the Market Hall on June 20: no live rodents, droppings or gnaw marks found.", "An outside record that the job worked. Defendant objects that it is hearsay."],
    "piper-demand-letter.txt": ["My letter of July 6 asking the Association to pay $1,000 within ten days, with the invoice attached.", "Shows I asked for payment before suing."]
  });
  // The same file name in two cases: the giant's lawyer's letter, not the Porcinos'
  const READ_BY_DESCRIPTION = {
    "Plaintiff's demand letter.": ["A letter from Overhill Estates' lawyer demanding the return of a golden goose and a harp taken from the castle.", "States what Plaintiff says was taken and when. It names no value for either item."]
  };

  /** Exhibit with its pages; id and page labels follow its position, as they do after an upload */
  function exhibit(no, userDescription, pages, metadata) {
    const first = pages[0].sourceFile;
    const read = READ_BY_DESCRIPTION[userDescription] || READ[first];
    const out = {
      id: `Exhibit ${no}`,
      userDescription,
      description: read ? read[0] : `Imported document: ${first}`,
      relevance: read ? read[1] : "",
      pages
    };
    if (metadata) out.metadata = [metadata];
    return out;
  }

  /** The kind of record the app keeps when it reads an image upload; lets the demo show the metadata panel */
  function imageRecord(name, size, modified, fields) {
    return {
      originalId: "",
      kind: "image",
      file: { name, type: "image/svg+xml", size, lastModified: modified, sha256: "" },
      fields,
      error: "",
      extractedAt: "2026-06-01T12:00:00.000Z"
    };
  }

  const PLAINTIFF = "PLAINTIFF";
  const DEFENDANT = "DEFENDANT";

  /** An interrogatory or request for production; servedBy is the party that served it, status how it stands */
  const item = (id, text, servedBy, status = "Pending", response = "") => ({ id, text, response, servedBy, status });

  // --- 1. Three Little Pigs v. Wolfe: represented plaintiff, Superior Court ---------------------------------

  const pigsPhoto = drawing(480, 260, `
    <rect y="190" width="480" height="70" fill="#9bbf7a"/>
    <path d="M60 210 l30 -22 l28 20 l35 -24 l30 26 l40 -18 l30 22 l-8 8 h-170z" fill="#e0c060" stroke="#a68a2c"/>
    <path d="M80 214 l60 -10 M150 206 l70 6 M110 200 l50 -4" stroke="#a68a2c" stroke-width="2"/>
    <rect x="300" y="110" width="110" height="100" fill="#d98c6a" stroke="#8a4a2d"/>
    <path d="M290 112 l65 -50 l65 50z" fill="#8a4a2d"/>
    <rect x="345" y="150" width="22" height="60" fill="#5a3a22"/>
    <text x="20" y="40" font-family="sans-serif" font-size="16" fill="#333333">Lot 1, Meadow Lane, April 6, 2026</text>
    <text x="64" y="236" font-family="sans-serif" font-size="12" fill="#333333">Remains of straw house</text>
    <text x="310" y="236" font-family="sans-serif" font-size="12" fill="#333333">Brick house (Lot 3)</text>`);

  const pigs = {
    label: "Three Little Pigs v. Wolfe",
    description: "Property damage. Represented plaintiffs in Superior Court; the defendant's answer is on file.",
    data: {
      isSample: true,
      stage: "INTAKE",
      partyRole: "PLAINTIFF",
      caseInfo: {
        courtType: "Superior Court",
        county: "Hollowbrook County",
        caseNumber: "26-CV-00101",
        judge: "Hon. Sample Judge",
        plaintiff: "Penelope Porcino, Percival Porcino and Pip Porcino",
        defendant: "Ulric Wolfe",
        filingParty: "REPRESENTED",
        counselName: "Maribel Q. Counsel",
        counselBarNumber: "000000",
        counselFirm: "Tale & Moral, LLP",
        filerAddress: "100 Example Street, Suite 3\nHollowbrook, GA 30000",
        filerPhone: "(404) 555-0101",
        filerEmail: "m.counsel@example.com",
        serveOnName: "Ulric Wolfe, Defendant (unrepresented)",
        serveOnAddress: "1 Sample Hollow Road\nHollowbrook, GA 30000"
      },
      timeline: [
        { servedBy: PLAINTIFF, date: "Apr 4, 2026", event: "Penelope Porcino finished building a house of straw on Lot 1, Meadow Lane, using materials that cost $412. #[Exhibit 1, Pg 1]", status: "Admitted", response: "Admitted in Defendant's Answer, para. 3." },
        { servedBy: PLAINTIFF, date: "Apr 6, 2026", event: "Defendant came to the door of the straw house and asked to be let in. Penelope refused.", status: "Admitted", response: "Admitted in Defendant's Answer, para. 5." },
        { servedBy: PLAINTIFF, date: "Apr 6, 2026", event: "Defendant said he would \"huff and puff\" and blow the house in, then blew it down. #[Exhibit 2, Pg 1]", status: "Denied", response: "Defendant denies blowing the house down and says a strong gust and a sneeze caused it to fall." },
        { servedBy: PLAINTIFF, date: "Apr 20, 2026", event: "Percival Porcino's house of sticks on Lot 2, which cost $1,180 to build, was destroyed in the same way.", status: "Objection", response: "Defendant objects that this event is not connected to the first and calls for speculation about what Defendant said." },
        { servedBy: PLAINTIFF, date: "May 2, 2026", event: "Defendant climbed onto the roof of Pip Porcino's brick house on Lot 3 and tried to enter through the chimney, breaking the flue cap. Repairs cost $640. #[Exhibit 3, Pg 1]", status: "Pending", response: "" },
        { servedBy: PLAINTIFF, date: "May 14, 2026", event: "Plaintiffs sent Defendant a written demand for $2,232. He has not paid. #[Exhibit 4, Pg 1]", status: "Pending", response: "" },
        { servedBy: DEFENDANT, date: "Apr 5, 2026", event: "The straw house was built without a building permit.", status: "Denied", response: "Denied. No permit is required for a house of this size." },
        { servedBy: DEFENDANT, date: "Apr 6, 2026", event: "Penelope Porcino was inside the straw house when Defendant knocked.", status: "Pending", response: "" }
      ],
      counts: [
        {
          servedBy: PLAINTIFF,
          id: "cnt-pigs-1",
          title: "Trespass and Destruction of Property (Straw House)",
          description: "On April 6, 2026, Defendant destroyed the straw house on Lot 1 after being refused entry, causing $412 in loss. #[Exhibit 1, Pg 1] #[Exhibit 2, Pg 1]",
          answer: "Defendant denies that he destroyed the house. He states that wind and an unplanned sneeze brought down a structure that was not built to withstand ordinary weather."
        },
        {
          servedBy: PLAINTIFF,
          id: "cnt-pigs-2",
          title: "Trespass and Destruction of Property (Stick House)",
          description: "On April 20, 2026, Defendant destroyed the stick house on Lot 2 in the same way, causing $1,180 in loss.",
          answer: "Defendant denies the allegations of this count and demands strict proof."
        },
        {
          servedBy: PLAINTIFF,
          id: "cnt-pigs-3",
          title: "Damage to Property and Attempted Unlawful Entry (Brick House)",
          description: "On May 2, 2026, Defendant went onto the roof of the brick house on Lot 3 and broke the chimney flue cap while trying to enter, causing $640 in loss. #[Exhibit 3, Pg 1]",
          answer: ""
        },
        {
          servedBy: DEFENDANT,
          id: "cnt-pigs-4",
          title: "Counterclaim: Nuisance (Noise)",
          description: "Defendant says the Porcino family held a loud party on the night of April 7, 2026 that kept him awake and cost him a day's work.",
          answer: ""
        }
      ],
      relief: [
        "Damages of $2,232 for the three houses",
        "Pre-judgment and post-judgment interest as allowed by law",
        "Court costs",
        "Such other and further relief as the Court deems just and proper"
      ],
      arguments: [],
      drafts: [],
      interrogatories: [
        item("int-pigs-1", "State where you were on April 6, 2026, between 9:00 a.m. and noon, and identify anyone who saw you.", PLAINTIFF, "Answered", "Defendant says he was at home all morning."),
        item("int-pigs-2", "Describe the weather conditions you say caused the straw house to fall, and identify the source of that information.", PLAINTIFF),
        item("int-pigs-3", "State every reason you went onto the roof of the brick house on May 2, 2026.", PLAINTIFF),
        item("int-pigs-4", "Identify every person who has knowledge of the facts in the Complaint, and describe what each person knows.", PLAINTIFF),
        item("int-pigs-5", "Identify each person who helped build the straw house on Lot 1.", DEFENDANT, "Answered", "Penelope built it alone from straw bought at Hay & Sons."),
        item("int-pigs-6", "State what you did on April 6, 2026 after the straw house fell.", DEFENDANT)
      ],
      documentRequests: [
        item("rfp-pigs-1", "All photographs, videos or recordings of Lots 1, 2 or 3 taken between April 1 and May 31, 2026.", PLAINTIFF),
        item("rfp-pigs-2", "All messages you sent or received about the Porcino family or their houses.", PLAINTIFF, "Objection", "Objection: overbroad and unduly burdensome."),
        item("rfp-pigs-3", "Any weather records you rely on for your statement that wind caused the straw house to fall.", PLAINTIFF),
        item("rfp-pigs-4", "All receipts for the straw and other materials used to build the house on Lot 1.", DEFENDANT)
      ],
      answer: {
        id: "Answer",
        userDescription: "Defendant's Answer, filed June 2, 2026.",
        attorneyDescription: "",
        description: "Answer document: wolfe-answer.txt",
        pages: [{
          sourceFile: "wolfe-answer.txt",
          imageBase64: null,
          pageLabel: "Answer, Pg 1",
          rawText: "IN THE SUPERIOR COURT OF HOLLOWBROOK COUNTY\nDEFENDANT'S ANSWER (FICTIONAL DEMO)\n\n3. Defendant admits that Penelope Porcino built a house of straw on Lot 1.\n5. Defendant admits that he knocked at the door and asked to be let in.\n6. Defendant denies that he blew down the house and states that a strong gust and a sneeze caused it to fall.\n9. Defendant denies the remaining allegations of the Complaint.\n\nFIRST DEFENSE: The straw and stick structures were not built to withstand ordinary weather."
        }]
      },
      exhibits: [
        exhibit(1, "Receipt for the straw and building materials for the first house.", [
          textPage(1, 1, "straw-receipt.txt", "MEADOWLAND FEED & SUPPLY (FICTIONAL DEMO)\nReceipt #2231   March 28, 2026\nCustomer: Penelope Porcino\n\nStraw bales, 40 ........ $360.00\nTwine .................. $52.00\nTOTAL ................. $412.00")
        ]),
        exhibit(2, "Photograph of what was left of the straw house, taken April 6, 2026.", [
          imagePage(2, 1, "straw-house-after.svg", pigsPhoto, "Illustration: a scattered pile of straw on Lot 1, Meadow Lane, with the brick house on Lot 3 standing nearby.")
        ], imageRecord("straw-house-after.svg", 1480, "2026-04-06T10:42:00Z", {
          dateTaken: "2026-04-06T10:42:15",
          make: "Example Camera Co.",
          model: "Demo Cam 1",
          width: 480,
          height: 260,
          description: "Remains of the straw house on Lot 1"
        })),
        exhibit(3, "Estimate and invoice for the broken chimney flue cap.", [
          textPage(3, 1, "chimney-invoice.txt", "BRICKLAYER & DAUGHTERS MASONRY (FICTIONAL DEMO)\nInvoice #5518   May 5, 2026\nProperty: Lot 3, Meadow Lane\n\nReplace flue cap and reset 6 bricks ..... $640.00")
        ]),
        exhibit(4, "Demand letter to Defendant for $2,232.", [
          textPage(4, 1, "demand-letter.txt", "May 14, 2026\n\nUlric Wolfe\n1 Sample Hollow Road, Hollowbrook, GA 30000\n\nRe: Damage to Lots 1, 2 and 3, Meadow Lane\n\nPlease pay $2,232 within ten days for the loss of the straw house ($412), the stick house ($1,180) and the chimney repair ($640).\n\nTale & Moral, LLP (fictional demo)")
        ])
      ]
    }
  };

  // --- 2. Goldilocks: self-represented defendant, Magistrate Court -----------------------------------------

  const goldiePhoto = drawing(480, 260, `
    <rect y="200" width="480" height="60" fill="#c9a77a"/>
    <rect x="40" y="40" width="150" height="160" fill="#8a5a33" stroke="#4a2f19"/>
    <rect x="62" y="70" width="106" height="130" fill="#fdfaf0" opacity="0.15"/>
    <circle cx="160" cy="125" r="6" fill="#d4af37"/>
    <path d="M230 200 v-60 h60 v60 M225 140 h70" stroke="#6b4423" stroke-width="6" fill="none"/>
    <path d="M300 200 l40 -30 M340 170 l18 30" stroke="#6b4423" stroke-width="6" fill="none"/>
    <text x="20" y="24" font-family="sans-serif" font-size="14" fill="#333333">Front door, 7 Example Den Way, June 14, 2026</text>
    <text x="222" y="224" font-family="sans-serif" font-size="12" fill="#333333">Small chair, seat cracked</text>
    <text x="60" y="224" font-family="sans-serif" font-size="12" fill="#333333">Door standing open</text>`);

  const goldie = {
    label: "Bruin v. Locke (Goldilocks)",
    description: "Trespass and conversion. A self-represented defendant answers a Magistrate Court claim.",
    data: {
      isSample: true,
      stage: "INTAKE",
      partyRole: "DEFENDANT",
      caseInfo: {
        courtType: "Magistrate Court",
        county: "Thistlewood County",
        caseNumber: "26-MC-00202",
        judge: "",
        plaintiff: "Bartholomew Bruin, Beatrice Bruin and Barnaby Bruin",
        defendant: "Goldie Locke",
        filingParty: "SELF",
        counselName: "",
        counselBarNumber: "",
        counselFirm: "",
        filerAddress: "42 Sample Pines Road\nThistlewood, GA 30001",
        filerPhone: "(404) 555-0102",
        filerEmail: "goldie.locke@example.com",
        serveOnName: "Bartholomew Bruin, Plaintiff",
        serveOnAddress: "7 Example Den Way\nThistlewood, GA 30001"
      },
      timeline: [
        { servedBy: DEFENDANT, date: "Jun 14, 2026", event: "I was walking in the woods and came to a house with the front door standing open. I called out and nobody answered. #[Exhibit 2, Pg 1]", status: "Denied", response: "The Bruins say the door was closed and that I opened it." },
        { servedBy: DEFENDANT, date: "Jun 14, 2026", event: "I went inside and ate some of the porridge on the table. I did not finish the smallest bowl.", status: "Admitted", response: "The Bruins agree I ate from the smallest bowl." },
        { servedBy: DEFENDANT, date: "Jun 14, 2026", event: "I sat in the small chair and it broke. The seat was already cracked. #[Exhibit 2, Pg 1]", status: "Admitted", response: "The Bruins agree the chair broke." },
        { servedBy: DEFENDANT, date: "Jun 14, 2026", event: "I lay down on a small bed and fell asleep. I left when the family came home.", status: "Objection", response: "I object to the claim that I \"stayed overnight\"; I was there under an hour." },
        { servedBy: DEFENDANT, date: "Jul 2, 2026", event: "The Bruins had the chair repaired for $135. #[Exhibit 3, Pg 1]", status: "Pending", response: "" },
        { servedBy: DEFENDANT, date: "Jul 20, 2026", event: "I wrote to the Bruins offering $139 to cover the porridge and the chair. #[Exhibit 4, Pg 1]", status: "Pending", response: "" },
        { servedBy: PLAINTIFF, date: "Jun 14, 2026", event: "You were inside the house for more than one hour.", status: "Denied", response: "Denied. I was there under an hour." },
        { servedBy: PLAINTIFF, date: "Jun 14, 2026", event: "The small chair was repaired by a licensed carpenter.", status: "Pending", response: "" }
      ],
      counts: [
        {
          servedBy: PLAINTIFF,
          id: "cnt-goldie-1",
          title: "Trespass (Entering the Home)",
          description: "The Bruins say I entered their home without permission on June 14, 2026. #[Exhibit 1, Pg 1]",
          answer: "I admit that I went inside, but I deny that I meant to trespass. The front door was standing open, I called out first, and I thought the house might be empty or someone might need help. #[Exhibit 2, Pg 1]"
        },
        {
          servedBy: PLAINTIFF,
          id: "cnt-goldie-2",
          title: "Conversion (Porridge)",
          description: "The Bruins say I ate their porridge, worth $4. #[Exhibit 1, Pg 1]",
          answer: "I admit I ate part of one bowl. I do not dispute the $4 value and have offered to pay it. #[Exhibit 4, Pg 1]"
        },
        {
          servedBy: PLAINTIFF,
          id: "cnt-goldie-3",
          title: "Damage to Personal Property (Chair)",
          description: "The Bruins say I broke a small chair and they paid $135 to repair it. #[Exhibit 3, Pg 1]",
          answer: "I admit the chair broke while I sat in it, but it was already cracked and I weigh little. I dispute that the repair cost was reasonable and ask that the Court limit it to the cost of a basic repair."
        },
        {
          servedBy: DEFENDANT,
          id: "cnt-goldie-4",
          title: "Counterclaim: Unsafe Furniture",
          description: "The small chair was already cracked and I was bruised when it gave way. I ask for $50 in medical costs.",
          answer: ""
        }
      ],
      relief: [
        "Dismissal of the trespass count",
        "Damages limited to the value of the porridge and a reasonable chair repair",
        "Court costs"
      ],
      arguments: [],
      drafts: [],
      interrogatories: [
        item("int-goldie-1", "State whether the front door was open or closed when you left the house on the morning of June 14, 2026, and how you know.", DEFENDANT, "Answered", "The Bruins say the door was closed."),
        item("int-goldie-2", "Describe any damage to the small chair before June 14, 2026.", DEFENDANT),
        item("int-goldie-3", "Identify every person who repaired the chair, and the work done.", DEFENDANT),
        item("int-goldie-4", "State how long you stayed in the house on June 14, 2026.", PLAINTIFF),
        item("int-goldie-5", "Identify every person who knew you were in the house.", PLAINTIFF, "Answered", "Nobody. I was alone.")
      ],
      documentRequests: [
        item("rfp-goldie-1", "All receipts, estimates and invoices for repair or replacement of the small chair.", DEFENDANT),
        item("rfp-goldie-2", "All photographs of the chair taken before June 14, 2026.", DEFENDANT),
        item("rfp-goldie-3", "All photographs or messages you made or sent on June 14, 2026.", PLAINTIFF)
      ],
      exhibits: [
        exhibit(1, "The Bruins' statement of claim.", [
          textPage(1, 1, "statement-of-claim.txt", "MAGISTRATE COURT OF THISTLEWOOD COUNTY (FICTIONAL DEMO)\nStatement of Claim, Case 26-MC-00202\n\nOn June 14, 2026, Goldie Locke entered our home without permission, ate our porridge ($4), and broke a small chair (repair $135). We ask for $139 and court costs.\n\nBartholomew Bruin")
        ]),
        exhibit(2, "Drawing of the front door standing open and the cracked small chair, June 14, 2026.", [
          imagePage(2, 1, "front-door-and-chair.svg", goldiePhoto, "Illustration: a front door standing open and a small wooden chair with a cracked seat.")
        ], imageRecord("front-door-and-chair.svg", 1520, "2026-06-14T11:05:00Z", {
          dateTaken: "2026-06-14T11:05:30",
          make: "Example Camera Co.",
          model: "Demo Cam 1",
          width: 480,
          height: 260,
          description: "Front door and small chair"
        })),
        exhibit(3, "Repair invoice for the small chair.", [
          textPage(3, 1, "chair-repair.txt", "COBBLER & SONS FURNITURE REPAIR (FICTIONAL DEMO)\nInvoice #771   July 2, 2026\nCustomer: B. Bruin\n\nReplace chair seat and re-glue legs ..... $135.00")
        ]),
        exhibit(4, "My letter offering to pay for the porridge and the chair.", [
          textPage(4, 1, "offer-letter.txt", "July 20, 2026\n\nBartholomew Bruin\n7 Example Den Way, Thistlewood, GA 30001\n\nI am sorry for going into your house. I would like to pay $4 for the porridge and $135 for the chair, $139 in all.\n\nGoldie Locke (fictional demo)")
        ])
      ]
    }
  };

  // --- 3. Jack and the Beanstalk: represented defendant, State Court ---------------------------------------

  const beanstalkMap = drawing(480, 280, `
    <rect y="210" width="480" height="70" fill="#8fbf6a"/>
    <path d="M110 210 q-30 -40 10 -70 q40 -30 -10 -70 q-30 -30 20 -60" stroke="#2f7d32" stroke-width="10" fill="none"/>
    <path d="M115 140 q-34 -6 -44 -24 M122 80 q36 -4 46 -22" stroke="#2f7d32" stroke-width="6" fill="none"/>
    <rect x="30" y="170" width="60" height="40" fill="#d9b88f" stroke="#7a5a33"/>
    <path d="M22 172 l38 -28 l38 28z" fill="#a0522d"/>
    <rect x="300" y="40" width="140" height="80" fill="#cfcfd6" stroke="#6a6a74"/>
    <path d="M300 40 v-14 h20 v14 M340 40 v-14 h20 v14 M380 40 v-14 h20 v14 M420 40 v-14 h20 v14" stroke="#6a6a74" fill="#cfcfd6"/>
    <path d="M200 70 q50 0 100 12" stroke="#999999" stroke-dasharray="5 4" fill="none"/>
    <text x="22" y="236" font-family="sans-serif" font-size="12" fill="#333333">Hill cottage</text>
    <text x="318" y="140" font-family="sans-serif" font-size="12" fill="#333333">Overhill castle</text>
    <text x="150" y="30" font-family="sans-serif" font-size="12" fill="#333333">Beanstalk (not to scale)</text>`);

  const jack = {
    label: "Overhill Estates v. Hill (Jack and the Beanstalk)",
    description: "Conversion and trespass. A represented defendant in Superior Court claims the goose and harp were the family's.",
    data: {
      isSample: true,
      stage: "INTAKE",
      partyRole: "DEFENDANT",
      caseInfo: {
        courtType: "Superior Court",
        county: "Beanstalk County",
        caseNumber: "26-CV-00303",
        judge: "Hon. Sample Judge",
        plaintiff: "Overhill Estates, LLC",
        defendant: "Jack Hill",
        filingParty: "REPRESENTED",
        counselName: "Theo R. Attorney",
        counselBarNumber: "000000",
        counselFirm: "Hill & Dale Legal, PC",
        filerAddress: "250 Sample Avenue, Suite 12\nBeanstalk, GA 30002",
        filerPhone: "(404) 555-0103",
        filerEmail: "t.attorney@example.com",
        serveOnName: "Rory Sky, Esq., Counsel for Plaintiff",
        serveOnAddress: "900 Example Heights\nBeanstalk, GA 30002"
      },
      timeline: [
        { servedBy: DEFENDANT, date: "Mar 9, 1998", event: "Plaintiff's records show a golden goose and a harp were taken from the Hill household inventory during a dispute with Jack's late father. #[Exhibit 3, Pg 1]", status: "Denied", response: "Plaintiff denies that it ever took property from the Hill household." },
        { servedBy: DEFENDANT, date: "Apr 2, 2026", event: "Jack sold the family cow to Mortimer Beane for five beans. #[Exhibit 1, Pg 1]", status: "Admitted", response: "Admitted in Plaintiff's Complaint, para. 6." },
        { servedBy: DEFENDANT, date: "Apr 3, 2026", event: "A beanstalk grew overnight from the beans to the grounds of the Overhill castle. #[Exhibit 2, Pg 1]", status: "Admitted", response: "Admitted in Plaintiff's Complaint, para. 7." },
        { servedBy: DEFENDANT, date: "Apr 3, 2026", event: "Jack climbed the beanstalk and entered the castle through an open door.", status: "Objection", response: "Defendant objects to the word \"trespass\"; the door was open and Jack left when asked." },
        { servedBy: DEFENDANT, date: "Apr 5, 2026", event: "Jack left the castle with a golden goose. #[Exhibit 4, Pg 1]", status: "Admitted", response: "Jack admits he carried the goose out of the castle." },
        { servedBy: DEFENDANT, date: "Apr 9, 2026", event: "Jack left the castle with a harp and cut down the beanstalk. #[Exhibit 4, Pg 1]", status: "Pending", response: "" },
        { servedBy: DEFENDANT, date: "May 1, 2026", event: "Plaintiff sent a demand for return of the goose and the harp. #[Exhibit 4, Pg 1]", status: "Pending", response: "" },
        { servedBy: PLAINTIFF, date: "Apr 3, 2026", event: "Defendant climbed the beanstalk without an invitation.", status: "Denied", response: "Denied. The Overhill housekeeper invited Defendant in." },
        { servedBy: PLAINTIFF, date: "Apr 9, 2026", event: "The beanstalk was cut down after Defendant left the castle.", status: "Pending", response: "" }
      ],
      counts: [
        {
          servedBy: PLAINTIFF,
          id: "cnt-jack-1",
          title: "Conversion (Golden Goose)",
          description: "Plaintiff says Defendant took a golden goose from the castle on April 5, 2026. #[Exhibit 4, Pg 1]",
          answer: "Defendant admits he carried the goose out of the castle but denies the goose belonged to Plaintiff. It was part of the Hill household before it was taken in 1998, and Defendant inherited the right to it. #[Exhibit 3, Pg 1]"
        },
        {
          servedBy: PLAINTIFF,
          id: "cnt-jack-2",
          title: "Conversion (Harp)",
          description: "Plaintiff says Defendant took a harp from the castle on April 9, 2026. #[Exhibit 4, Pg 1]",
          answer: "Defendant denies the allegations of this count and asserts, as an affirmative defense, that the harp was Hill family property. #[Exhibit 3, Pg 1]"
        },
        {
          servedBy: PLAINTIFF,
          id: "cnt-jack-3",
          title: "Trespass (Entering the Castle)",
          description: "Plaintiff says Defendant came onto its land and into the castle without permission on April 3, 2026. #[Exhibit 2, Pg 1]",
          answer: ""
        },
        {
          servedBy: DEFENDANT,
          id: "cnt-jack-4",
          title: "Counterclaim: Return of Hill Household Property",
          description: "Defendant says the goose and the harp were taken from the Hill household in 1998 and asks the Court to order them returned to the Hill estate. #[Exhibit 3, Pg 1]",
          answer: ""
        }
      ],
      relief: [
        "Judgment for Defendant on all counts",
        "A declaration that the goose and the harp belong to the Hill estate",
        "Court costs",
        "Such other and further relief as the Court deems just and proper"
      ],
      arguments: [],
      drafts: [],
      interrogatories: [
        item("int-jack-1", "Identify every person who owned or possessed the golden goose and the harp between January 1, 1990 and April 1, 2026.", DEFENDANT),
        item("int-jack-2", "State how and when Plaintiff acquired the golden goose and the harp.", DEFENDANT, "Answered", "Plaintiff says it bought them in 1998 from the Hill household steward."),
        item("int-jack-3", "State the factual basis for the claim that Defendant entered the castle without permission.", DEFENDANT),
        item("int-jack-4", "Describe the damage, if any, Plaintiff claims from the beanstalk growing onto its grounds.", DEFENDANT),
        item("int-jack-5", "State the date and manner in which Defendant says he acquired the right to the goose.", PLAINTIFF),
        item("int-jack-6", "Identify every person who saw Defendant leave the castle on April 5, 2026.", PLAINTIFF, "Answered", "The castle gatekeeper, Grimble Stonebridge.")
      ],
      documentRequests: [
        item("rfp-jack-1", "All documents showing how Plaintiff acquired the golden goose and the harp.", DEFENDANT),
        item("rfp-jack-2", "All inventories of the castle or its contents made between 1998 and 2026.", DEFENDANT),
        item("rfp-jack-3", "All communications with Mortimer Beane about the beans.", DEFENDANT),
        item("rfp-jack-4", "All documents supporting the claim that the goose and the harp belonged to the Hill household.", PLAINTIFF)
      ],
      exhibits: [
        exhibit(1, "Bill of sale for the cow.", [
          textPage(1, 1, "bill-of-sale.txt", "BILL OF SALE (FICTIONAL DEMO)\nApril 2, 2026\n\nSeller: Jack Hill, of Sample Cottage Lane, Beanstalk, GA\nBuyer: Mortimer Beane, traveling trader\n\nOne milk cow ........ in exchange for five (5) beans described by Buyer as \"of unusual quality.\"\n\nNo warranty as to growth is given or implied.\n\nJ. Hill     M. Beane")
        ]),
        exhibit(2, "Sketch map of the Hill cottage, the beanstalk and the Overhill castle.", [
          imagePage(2, 1, "site-sketch.svg", beanstalkMap, "Illustration: a cottage on the left, a tall beanstalk climbing to a castle on the right.")
        ], imageRecord("site-sketch.svg", 1900, "2026-05-20T09:00:00Z", {
          dateTaken: "2026-05-20T09:00:00",
          make: "Example Camera Co.",
          model: "Demo Cam 1",
          width: 480,
          height: 280,
          description: "Sketch of the property"
        })),
        exhibit(3, "Inventory of the Hill household from 1998 listing the goose and the harp.", [
          textPage(3, 1, "hill-inventory-1998.txt", "INVENTORY OF THE HILL HOUSEHOLD (FICTIONAL DEMO)\nMarch 9, 1998\n\n1. One hen that lays golden eggs (the \"golden goose\")\n2. One small harp, gold-colored, that plays on request\n3. Two bags of coins\n\nHeld at the Hill cottage. Signed: Jonas Hill")
        ]),
        exhibit(4, "Plaintiff's demand letter.", [
          textPage(4, 1, "demand-letter.txt", "May 1, 2026\n\nJack Hill\nSample Cottage Lane, Beanstalk, GA\n\nOverhill Estates, LLC demands return of one golden goose and one harp taken from the castle on April 5 and April 9, 2026.\n\nRory Sky, Esq. (fictional demo)")
        ])
      ]
    }
  };

  // --- 4. Hansel and Gretel: self-represented plaintiffs, State Court --------------------------------------

  const trailMap = drawing(480, 260, `
    <rect y="0" width="480" height="260" fill="#e9f0dc"/>
    <path d="M30 220 q60 -90 130 -50 q60 30 110 -60 q40 -60 100 -20" stroke="#b08a55" stroke-width="12" fill="none" stroke-linecap="round"/>
    <g fill="#f4e6c8" stroke="#a68a2c">
      <circle cx="60" cy="190" r="5"/><circle cx="95" cy="165" r="5"/><circle cx="135" cy="160" r="5"/>
      <circle cx="175" cy="175" r="5"/><circle cx="215" cy="150" r="5"/><circle cx="250" cy="120" r="5"/>
    </g>
    <g fill="#2f6b2f"><circle cx="40" cy="60" r="22"/><circle cx="130" cy="90" r="18"/><circle cx="330" cy="200" r="22"/><circle cx="260" cy="40" r="18"/></g>
    <rect x="370" y="60" width="80" height="60" fill="#e8b88a" stroke="#8a5a33"/>
    <path d="M362 62 l48 -34 l48 34z" fill="#c76b8f"/>
    <circle cx="390" cy="85" r="5" fill="#ffffff"/><circle cx="415" cy="95" r="5" fill="#ffffff"/><circle cx="435" cy="80" r="5" fill="#ffffff"/>
    <text x="26" y="244" font-family="sans-serif" font-size="12" fill="#333333">Start: Holzer cottage</text>
    <text x="340" y="146" font-family="sans-serif" font-size="12" fill="#333333">Sweetmeats Cottage</text>
    <text x="150" y="30" font-family="sans-serif" font-size="14" fill="#333333">Path through Candlewick Woods (not to scale)</text>`);

  const hansel = {
    label: "Holzer v. Sweetmeats Cottage (Hansel and Gretel)",
    description: "False imprisonment and unpaid work. Self-represented plaintiffs in State Court.",
    data: {
      isSample: true,
      stage: "INTAKE",
      partyRole: "PLAINTIFF",
      caseInfo: {
        courtType: "State Court",
        county: "Candlewick County",
        caseNumber: "26-A-00404",
        judge: "Hon. Sample Judge",
        plaintiff: "Hansel Holzer and Gretel Holzer",
        defendant: "Sweetmeats Confectionery Cottage, LLC",
        filingParty: "SELF",
        counselName: "",
        counselBarNumber: "",
        counselFirm: "",
        filerAddress: "3 Sample Woodcutter Lane\nCandlewick, GA 30003",
        filerPhone: "(404) 555-0104",
        filerEmail: "hansel.holzer@example.com",
        serveOnName: "Sweetmeats Confectionery Cottage, LLC, c/o Agatha Crumb, Registered Agent",
        serveOnAddress: "1 Example Candy Court\nCandlewick, GA 30003"
      },
      timeline: [
        { servedBy: PLAINTIFF, date: "Aug 11, 2026", event: "We lost our way in Candlewick Woods while walking home and followed a trail of crumbs to Sweetmeats Cottage. #[Exhibit 1, Pg 1]", status: "Admitted", response: "Admitted in Defendant's Answer, para. 4." },
        { servedBy: PLAINTIFF, date: "Aug 11, 2026", event: "A sign and a flyer at the cottage invited visitors to \"come in and taste for free.\" #[Exhibit 2, Pg 1]", status: "Admitted", response: "Admitted in Defendant's Answer, para. 5." },
        { servedBy: PLAINTIFF, date: "Aug 11, 2026", event: "Defendant's owner, Agatha Crumb, put us in a locked shed and would not let us leave.", status: "Denied", response: "Defendant denies that anyone was locked in and says the shed was a \"guest pantry.\"" },
        { servedBy: PLAINTIFF, date: "Aug 12, 2026", event: "Gretel was made to clean the kitchen and Hansel to carry sacks of sugar. We were not paid.", status: "Denied", response: "Defendant denies that the work was required and says it was a \"helpful gesture.\"" },
        { servedBy: PLAINTIFF, date: "Aug 18, 2026", event: "We left the cottage when the oven door jammed and the shed lock broke. We went home and a clinic treated us for dehydration. #[Exhibit 3, Pg 1]", status: "Objection", response: "Defendant objects that the clinic note is hearsay." },
        { servedBy: PLAINTIFF, date: "Sep 1, 2026", event: "Neighbor Wilhelm Axeman gave a written statement that he saw the shed locked from outside. #[Exhibit 4, Pg 1]", status: "Pending", response: "" },
        { servedBy: DEFENDANT, date: "Aug 11, 2026", event: "Plaintiffs entered the cottage through an unlocked door.", status: "Denied", response: "Denied. The door was open because Defendant invited visitors in." },
        { servedBy: DEFENDANT, date: "Aug 12, 2026", event: "Plaintiffs ate part of the gingerbread wall before they were invited inside.", status: "Pending", response: "" }
      ],
      counts: [
        {
          servedBy: PLAINTIFF,
          id: "cnt-hansel-1",
          title: "False Imprisonment",
          description: "From August 11 to 18, 2026, Defendant kept us locked in a shed and would not let us leave. #[Exhibit 4, Pg 1]",
          answer: "Defendant denies that anyone was confined and states that Plaintiffs were free to leave."
        },
        {
          servedBy: PLAINTIFF,
          id: "cnt-hansel-2",
          title: "Unpaid Work (Unjust Enrichment)",
          description: "We cleaned the kitchen and carried sugar for seven days at Defendant's direction and were not paid. #[Exhibit 2, Pg 1]",
          answer: ""
        },
        {
          servedBy: PLAINTIFF,
          id: "cnt-hansel-3",
          title: "Negligence (Unsafe Premises)",
          description: "Defendant invited the public onto a property with a jamming oven and a lock that failed, and we were harmed. #[Exhibit 3, Pg 1]",
          answer: "Defendant denies that its premises were unsafe and says any harm was caused by Plaintiffs' own conduct."
        },
        {
          servedBy: DEFENDANT,
          id: "cnt-hansel-4",
          title: "Counterclaim: Damage to the Cottage",
          description: "Defendant says Plaintiffs ate part of the gingerbread wall and broke the shed lock when they left.",
          answer: ""
        }
      ],
      relief: [
        "Damages for false imprisonment, in an amount to be decided by the jury",
        "Back pay for seven days of work at the state minimum wage",
        "Medical bills of $240",
        "Court costs"
      ],
      arguments: [],
      drafts: [],
      interrogatories: [
        item("int-hansel-1", "State the purpose of the shed and who held the key to its lock between August 11 and August 18, 2026.", PLAINTIFF, "Answered", "Defendant says the shed held garden tools."),
        item("int-hansel-2", "Identify every person who worked at Sweetmeats Cottage in August 2026, and state whether each was paid.", PLAINTIFF),
        item("int-hansel-3", "Describe every inspection of the oven and the shed lock in the two years before August 11, 2026.", PLAINTIFF),
        item("int-hansel-4", "State every item of food you ate at the cottage and where you found it.", DEFENDANT),
        item("int-hansel-5", "Identify each person who knew where you were between August 11 and August 18, 2026.", DEFENDANT, "Answered", "Nobody. We were lost, and our father had no way to reach us.")
      ],
      documentRequests: [
        item("rfp-hansel-1", "All flyers, signs and advertisements inviting visitors to the cottage.", PLAINTIFF),
        item("rfp-hansel-2", "All payroll and work records for August 2026.", PLAINTIFF),
        item("rfp-hansel-3", "All inspection and repair records for the oven and the shed lock.", PLAINTIFF),
        item("rfp-hansel-4", "All medical records you rely on for the claim for medical bills.", DEFENDANT)
      ],
      exhibits: [
        exhibit(1, "Map of the path from our home through Candlewick Woods to the cottage.", [
          imagePage(1, 1, "trail-map.svg", trailMap, "Illustration: a winding path of crumbs through woods, ending at a cottage decorated with candy.")
        ], imageRecord("trail-map.svg", 2400, "2026-08-25T18:30:00Z", {
          dateTaken: "2026-08-25T18:30:00",
          make: "Example Camera Co.",
          model: "Demo Cam 1",
          width: 480,
          height: 260,
          description: "Hand-drawn map of the trail"
        })),
        exhibit(2, "Defendant's flyer inviting visitors to taste for free.", [
          textPage(2, 1, "cottage-flyer.txt", "SWEETMEATS CONFECTIONERY COTTAGE (FICTIONAL DEMO)\n\nCOME IN AND TASTE FOR FREE!\nGingerbread walls, candy windows, sugar roof.\nAll weary travelers welcome.\n\nOpen daily. 1 Example Candy Court, Candlewick, GA.")
        ]),
        exhibit(3, "Clinic note from August 19, 2026.", [
          textPage(3, 1, "clinic-note.txt", "CANDLEWICK URGENT CARE (FICTIONAL DEMO)\nAugust 19, 2026\n\nPatients: Hansel Holzer, Gretel Holzer\nDiagnosis: mild dehydration and fatigue after several days without enough food or water.\nCharge: $240.00")
        ]),
        exhibit(4, "Written statement from a neighbor.", [
          textPage(4, 1, "axeman-statement.txt", "STATEMENT OF WILHELM AXEMAN (FICTIONAL DEMO)\nSeptember 1, 2026\n\nI cut wood near Sweetmeats Cottage. On August 15 and 16 I saw that the shed door was fastened from the outside, and I heard children calling from inside.\n\nWilhelm Axeman")
        ])
      ]
    }
  };

  // --- 5. The Pied Piper: self-represented plaintiff, State Court. The lived-in one: besides the papers it has
  // the everyday records a case collects (people, damages, notes, a journal, payments, letters, service, offers,
  // time and costs), added through each feature's own module by DemoLivedIn.furnish (demo-lived-in.js) ---------

  const burgessTexts = drawing(360, 420, `
    <rect width="360" height="420" fill="#f1f3f6"/>
    <rect width="360" height="44" fill="#1f3a5f"/>
    <text x="16" y="28" font-family="sans-serif" font-size="15" fill="#ffffff">Bertram Burgess</text>
    <text x="180" y="66" font-family="sans-serif" font-size="11" fill="#666666" text-anchor="middle">Thursday, June 18, 2026</text>
    <rect x="96" y="80" width="248" height="56" rx="12" fill="#2f6fde"/>
    <text font-family="sans-serif" font-size="13" fill="#ffffff"><tspan x="108" y="102">Mr. Burgess, Invoice 0612 is two weeks</tspan><tspan x="108" y="120">past due. When can I expect payment?</tspan></text>
    <rect x="16" y="150" width="262" height="56" rx="12" fill="#ffffff" stroke="#d5d9e0"/>
    <text font-family="sans-serif" font-size="13" fill="#222222"><tspan x="28" y="172">The hall has been quiet as a church</tspan><tspan x="28" y="190">since you left, I will give you that.</tspan></text>
    <rect x="16" y="216" width="276" height="74" rx="12" fill="#ffffff" stroke="#d5d9e0"/>
    <text font-family="sans-serif" font-size="13" fill="#222222"><tspan x="28" y="238">But a thousand for one morning of</tspan><tspan x="28" y="256">piping? The board will pay $50, and</tspan><tspan x="28" y="274">that is generous.</tspan></text>
    <rect x="130" y="304" width="214" height="56" rx="12" fill="#2f6fde"/>
    <text font-family="sans-serif" font-size="13" fill="#ffffff"><tspan x="142" y="326">The agreement says $1,000 on</tspan><tspan x="142" y="344">completion. You signed it.</tspan></text>
    <text x="180" y="384" font-family="sans-serif" font-size="11" fill="#666666" text-anchor="middle">Delivered</text>`);

  const piper = {
    label: "Piper v. Hamelin Market Hall (The Pied Piper)",
    description: "An unpaid invoice. A self-represented small business in State Court, with its notes, payments and letters filled in.",
    data: {
      isSample: true,
      stage: "INTAKE",
      partyRole: "PLAINTIFF",
      caseInfo: {
        courtType: "State Court",
        county: "Weserbrook County",
        caseNumber: "26-A-00505",
        judge: "Hon. Sample Judge",
        plaintiff: "Pascal Piper d/b/a Piper Pest Control",
        defendant: "Hamelin Market Hall Association, Inc.",
        filingParty: "SELF",
        counselName: "",
        counselBarNumber: "",
        counselFirm: "",
        filerAddress: "5 Sample Flute Street\nHamelin, GA 30005",
        filerPhone: "(404) 555-0105",
        filerEmail: "pascal.piper@example.com",
        serveOnName: "Dorothea Vance, Esq., Vance & Example LLP, Attorney for Defendant",
        serveOnAddress: "20 Example Guildhall Row\nHamelin, GA 30005"
      },
      timeline: [
        { servedBy: PLAINTIFF, date: "Jun 1, 2026", event: "Defendant's manager, Bertram Burgess, signed a written agreement for me to clear the Market Hall of rats for a flat $1,000, due when the work was done. #[Exhibit 1, Pg 1]", status: "Admitted", response: "Admitted in Defendant's Answer, para. 3." },
        { servedBy: PLAINTIFF, date: "Jun 3, 2026", event: "I worked the hall from 5:10 a.m. The last rat was out at 11:40 a.m., and I handed the hall back at noon, before the market opened. #[Exhibit 2, Pg 1]", status: "Denied", response: "Defendant denies that all of the rats were removed." },
        { servedBy: PLAINTIFF, date: "Jun 4, 2026", event: "I sent Defendant Invoice 0612 for $1,000, due on receipt. #[Exhibit 3, Pg 1]", status: "Admitted", response: "Defendant admits that it received the invoice." },
        { servedBy: PLAINTIFF, date: "Jun 18, 2026", event: "Mr. Burgess texted that the hall had been \"quiet as a church\" since I left, and that the board would pay $50. #[Exhibit 4, Pg 1]", status: "Admitted", response: "Defendant admits that the messages were sent and says they speak for themselves." },
        { servedBy: PLAINTIFF, date: "Jun 20, 2026", event: "A county inspection of the Market Hall found no live rodents, droppings or gnaw marks. #[Exhibit 5, Pg 1]", status: "Objection", response: "Defendant objects that the inspection report is hearsay." },
        { servedBy: PLAINTIFF, date: "Jul 6, 2026", event: "I mailed Defendant a letter asking for payment within ten days. Nothing was paid. #[Exhibit 6, Pg 1]", status: "Pending", response: "" },
        { servedBy: DEFENDANT, date: "Jun 3, 2026", event: "Plaintiff played a pipe in the Market Hall during market hours, and customers left.", status: "Denied", response: "Denied. I finished at noon. The market opens at 1 p.m." },
        { servedBy: DEFENDANT, date: "Jun 25, 2026", event: "Rats were seen again in the grain stalls of the Market Hall.", status: "Pending", response: "" }
      ],
      counts: [
        {
          servedBy: PLAINTIFF,
          id: "cnt-piper-1",
          title: "Breach of Contract",
          description: "Defendant agreed in writing to pay $1,000 when the Market Hall was cleared of rats. I cleared it on June 3, 2026, and Defendant has not paid. #[Exhibit 1, Pg 1] #[Exhibit 3, Pg 1]",
          answer: "Defendant admits that it signed the agreement and denies that Plaintiff performed it."
        },
        {
          servedBy: PLAINTIFF,
          id: "cnt-piper-2",
          title: "Unjust Enrichment (in the alternative)",
          description: "Defendant has had a hall free of rats since June 3, 2026, knows what the work was worth, and has kept the benefit without paying for it. #[Exhibit 4, Pg 1]",
          answer: "Denied."
        },
        {
          servedBy: PLAINTIFF,
          id: "cnt-piper-3",
          title: "Interest on a Liquidated Amount",
          description: "The amount owed was fixed and due on June 4, 2026, the date of the invoice. #[Exhibit 3, Pg 1]",
          answer: ""
        },
        {
          servedBy: DEFENDANT,
          id: "cnt-piper-4",
          title: "Counterclaim: Nuisance and Lost Sales",
          description: "Defendant says Plaintiff's piping drove customers from the Market Hall on June 3, 2026, and cost its stallholders a day's sales.",
          answer: ""
        }
      ],
      relief: [
        "The contract price of $1,000",
        "Interest from June 4, 2026",
        "Court costs"
      ],
      arguments: [],
      drafts: [],
      interrogatories: [
        item("int-piper-1", "State every fact supporting your denial that the rats were removed from the Market Hall on June 3, 2026.", PLAINTIFF, "Answered", "Defendant says stallholders saw rats in the grain stalls on June 25, 2026."),
        item("int-piper-2", "Identify each person who saw a rat in the Market Hall between June 3 and June 30, 2026, and say when and where.", PLAINTIFF),
        item("int-piper-3", "State who decided that Defendant would pay $50 instead of $1,000, and when that was decided.", PLAINTIFF),
        item("int-piper-4", "State what time you stopped playing the pipe in the Market Hall on June 3, 2026.", DEFENDANT, "Answered", "11:40 a.m. My job log shows it."),
        item("int-piper-5", "Identify every other customer you have billed a flat fee of $1,000 or more.", DEFENDANT)
      ],
      documentRequests: [
        item("rfp-piper-1", "The minutes of every board meeting in June 2026 where my invoice or the rats were discussed.", PLAINTIFF),
        item("rfp-piper-2", "All complaints from stallholders or customers about rats in 2026.", PLAINTIFF, "Objection", "Defendant objects that the request is overbroad and seeks confidential member records."),
        item("rfp-piper-3", "The Market Hall's sales records for June 3, 2026 and the four Wednesdays before it.", PLAINTIFF),
        item("rfp-piper-4", "All job logs, photographs and notes from your work at the Market Hall.", DEFENDANT)
      ],
      exhibits: [
        exhibit(1, "Signed agreement for the Market Hall job.", [
          textPage(1, 1, "pest-control-agreement.txt", "PEST CONTROL AGREEMENT (FICTIONAL DEMO)\nJune 1, 2026\n\nPiper Pest Control (Pascal Piper) will clear the Hamelin Market Hall of rats.\n\nPrice: $1,000.00, flat. Due when the work is done.\nThe Association will keep the hall closed to the public until the work is done.\n\nSigned: Pascal Piper\nSigned: Bertram Burgess, Manager, for Hamelin Market Hall Association, Inc.")
        ]),
        exhibit(2, "My job log for June 3, 2026.", [
          textPage(2, 1, "job-log.txt", "PIPER PEST CONTROL - JOB LOG (FICTIONAL DEMO)\nJob: Hamelin Market Hall\nJune 3, 2026\n\n5:10 a.m.  Arrived. Hall locked and empty. Mr. Burgess let me in.\n5:30 a.m.  Set 42 traps along the grain stalls and the cellar steps.\n9:15 a.m.  Second pass. Cellar clear.\n11:40 a.m. Last rat out through the river door.\n12:00 p.m. Hall swept. Keys returned to Mr. Burgess.\n\nMarket opens 1:00 p.m.")
        ]),
        exhibit(3, "Invoice 0612.", [
          textPage(3, 1, "invoice-0612.txt", "PIPER PEST CONTROL (FICTIONAL DEMO)\nINVOICE 0612\nJune 4, 2026\n\nBill to: Hamelin Market Hall Association, Inc.\n\nRodent removal, Market Hall, June 3, 2026 (flat fee per agreement)   $1,000.00\n\nTotal due on receipt: $1,000.00")
        ]),
        exhibit(4, "Screenshot of my texts with Mr. Burgess.", [
          imagePage(4, 1, "burgess-texts.svg", burgessTexts, "Screenshot of text messages with Bertram Burgess, Thursday, June 18, 2026.\nMe: Mr. Burgess, Invoice 0612 is two weeks past due. When can I expect payment?\nBurgess: The hall has been quiet as a church since you left, I will give you that.\nBurgess: But a thousand for one morning of piping? The board will pay $50, and that is generous.\nMe: The agreement says $1,000 on completion. You signed it.")
        ], imageRecord("burgess-texts.svg", 3100, "2026-06-18T16:22:00Z", {
          dateTaken: "2026-06-18T16:22:05",
          make: "Example Phone Co.",
          model: "Demo Phone 2",
          width: 360,
          height: 420,
          description: "Screenshot"
        })),
        exhibit(5, "County inspection report for the Market Hall.", [
          textPage(5, 1, "inspection-report.txt", "WESERBROOK COUNTY ENVIRONMENTAL HEALTH (FICTIONAL DEMO)\nROUTINE INSPECTION\nJune 20, 2026\n\nPremises: Hamelin Market Hall\nInspector: Ines Kessler\n\nRodent activity: none found. No live rodents, droppings or gnaw marks in the stalls, the cellar or the loading dock.\nResult: PASS")
        ]),
        exhibit(6, "My demand letter.", [
          textPage(6, 1, "piper-demand-letter.txt", "PIPER PEST CONTROL (FICTIONAL DEMO)\nJuly 6, 2026\n\nHamelin Market Hall Association, Inc.\nAttn: Bertram Burgess\n\nInvoice 0612 for $1,000.00 has been due since June 4, 2026. Please pay it within ten days of this letter. A copy of the invoice is enclosed.\n\nPascal Piper")
        ])
      ],
      // The everyday records, as plain lists; DemoLivedIn.furnish adds each through its own module and drops this
      demoExtras: {
        people: [
          { name: "Bertram Burgess", role: "Witness", organization: "Hamelin Market Hall Association, Inc.", contact: "(404) 555-0151", notes: "The Association's manager. Signed the agreement, let me in on June 3 and sent the $50 texts." },
          { name: "Ines Kessler", role: "Witness", organization: "Weserbrook County Environmental Health", contact: "ines.kessler@example.com", notes: "Inspected the hall on June 20 and found no sign of rodents. Can say how the report was made." },
          { name: "Tobias Grainger", role: "Witness", organization: "Grainger's Grain (stall 14)", contact: "(404) 555-0152", notes: "Stallholder. Told me on June 10 he hadn't seen a rat since the job. Says the June 25 \"rat\" was a squirrel." },
          { name: "Dorothea Vance", role: "Counsel", organization: "Vance & Example LLP", contact: "dvance@example.com, (404) 555-0153", notes: "The Association's lawyer." }
        ],
        damages: [
          { category: "Other", description: "Contract price, Invoice 0612", amount: "1000.00", date: "2026-06-04", cite: "Exhibit 3, Pg 1" },
          { category: "Out-of-pocket", description: "Certified mail for the demand letter", amount: "8.40", date: "2026-07-06", cite: "Exhibit 6, Pg 1" }
        ],
        interest: { rate: 7, from: "2026-06-04" },
        notes: [
          { text: "Burgess shook my hand at noon and said \"not a whisker left.\" Nobody else was there. Ask Grainger if he heard it from Burgess later. #burgess #todo", createdAt: "2026-06-03T12:20:00Z", pinned: true },
          { text: "Grainger at the market today: no rats at stall 14 since the job, first time in two years. He'd say so in writing. #witness", createdAt: "2026-06-10T15:05:00Z" },
          { text: "Their answer says rats were seen June 25. Grainger says it was a squirrel in the rafters and half the hall laughed about it. #squirrel", createdAt: "2026-09-02T18:40:00Z" },
          { text: "Ms. Vance called. They'd pay $300 to end it. I said I'd think about it. She was polite. #settlement", createdAt: "2026-09-29T14:10:00Z" }
        ],
        journal: [
          { at: "2026-06-03T05:10", text: "Arrived at the Market Hall. Mr. Burgess unlocked the river door and said the board wanted it done before the one o'clock market.", where: "Hamelin Market Hall", who: ["Bertram Burgess"] },
          { at: "2026-06-03T12:00", text: "Handed the keys back. Hall swept and empty. Mr. Burgess walked the stalls with me and found nothing.", where: "Hamelin Market Hall", who: ["Bertram Burgess"] },
          { at: "2026-06-18T16:25", text: "Mr. Burgess texted that the board would pay $50. Took a screenshot straight away.", where: "", who: ["Bertram Burgess"] }
        ],
        payments: [
          { date: "2026-06-04", description: "Invoice 0612, Hamelin Market Hall Association", amount: 100000, kind: "invoice", cite: "Exhibit 3, Pg 1" },
          { date: "2026-06-02", description: "Traps and bait for the Market Hall job", amount: 6420, kind: "receipt" },
          { date: "2026-07-06", description: "Certified mail, demand letter", amount: 840, kind: "payment", cite: "Exhibit 6, Pg 1" },
          { date: "2026-08-03", description: "Filing fee and sheriff's service", amount: 13500, kind: "payment" }
        ],
        letters: [
          { date: "2026-07-06", type: "sent", method: "Letter", with: "Bertram Burgess", topic: "Demand for payment", summary: "Asked for $1,000 within ten days. Sent by certified mail with the invoice.", record: "Exhibit 6, Pg 1" },
          { date: "2026-09-29", type: "received", method: "Phone call", with: "Dorothea Vance", topic: "Settlement", summary: "She offered $300 to end the case. I said I would think about it and call back.", time: "14:00", minutes: 9 },
          { date: "2026-10-06", type: "conference", method: "Phone call", with: "Dorothea Vance", topic: "Their objection to my request for stallholder complaints", summary: "She will ask the board whether it will produce complaints with names blacked out. No answer yet.", time: "10:30", minutes: 14, requests: ["documentRequests:rfp-piper-2"] }
        ],
        service: [
          { kind: "complaint", paper: "Summons and complaint", party: "Hamelin Market Hall Association, Inc.", direction: "by-us", method: "personal", on: "2026-08-10", by: "Weserbrook County Sheriff's Office", where: "1 Example Market Square, Hamelin, GA", note: "Left with Bertram Burgess, manager." }
        ],
        offers: [
          { date: "2026-09-29", from: "them", amount: "300", terms: "Paid within 30 days; each side bears its own costs." },
          { date: "2026-10-02", from: "us", amount: "900", terms: "Paid within 14 days, and they drop the counterclaim." }
        ],
        timeCosts: [
          { kind: "cost", date: "2026-08-03", category: "Filing fees", description: "Complaint filing fee", amount: "85.00" },
          { kind: "cost", date: "2026-08-03", category: "Service of process", description: "Sheriff's service", amount: "50.00" },
          { kind: "time", date: "2026-07-28", hours: 3, description: "Wrote the complaint and put the exhibits in order" },
          { kind: "time", date: "2026-10-05", hours: 1.5, description: "Went through their discovery responses" }
        ],
        // A date ahead of today, counted from the day the demo is opened
        // The case board: what each count needs, and what proves it. Count 2's last element is left with no
        // proof and one link is left as a suggestion, so the proof chart and the Accept button have something to show.
        board: {
          elements: [
            { count: 1, text: "A contract between the parties" },
            { count: 1, text: "Plaintiff did what the contract required" },
            { count: 1, text: "Defendant did not pay" },
            { count: 1, text: "Amount owed: $1,000" },
            { count: 2, text: "Plaintiff gave Defendant something of value" },
            { count: 2, text: "Defendant knew of it and kept it" },
            { count: 2, text: "What the work was reasonably worth" }
          ],
          links: [
            { from: "Exhibit 1", to: "Count 1 element 1", type: "proves", pages: [1] },
            { from: "Fact 1", to: "Count 1 element 1", type: "proves" },
            { from: "Exhibit 2", to: "Count 1 element 2", type: "proves", pages: [1] },
            { from: "Exhibit 5", to: "Count 1 element 2", type: "proves", pages: [1] },
            { from: "Fact 8", to: "Count 1 element 2", type: "contradicts", note: "Their account: rats seen again three weeks later." },
            { from: "Exhibit 5", to: "Fact 8", type: "contradicts", note: "Inspected five days earlier: nothing found." },
            { from: "Fact 6", to: "Count 1 element 3", type: "proves" },
            { from: "Exhibit 6", to: "Fact 6", type: "supports", pages: [1] },
            { from: "Exhibit 3", to: "Count 1 element 4", type: "proves", pages: [1] },
            { from: "Fact 2", to: "Count 2 element 1", type: "proves" },
            { from: "Exhibit 4", to: "Count 2 element 2", type: "proves", pages: [1] },
            { from: "Fact 4", to: "Count 2 element 2", type: "proves" },
            { from: "Exhibit 3", to: "Count 3", type: "supports", pages: [1] },
            { from: "Fact 7", to: "Count 4", type: "supports" },
            { from: "Exhibit 2", to: "Fact 7", type: "contradicts", note: "The log has the work finished at 11:40 a.m.", suggested: true }
          ],
          notes: ["Ask Ines Kessler what time the market opened on June 3."]
        },
        hearing: { inDays: 20, time: "09:30", title: "Hearing on Plaintiff's motion to compel", location: "Courtroom 2B, Weserbrook County Courthouse", notes: "On their objection to Request for Production 2." }
      }
    }
  };

  // The other side served its requests on October 14, 2026, so the lists show when our responses are due
  [pigs, goldie, jack, hansel, piper].forEach(demo => {
    const theirSide = demo.data.partyRole === "DEFENDANT" ? PLAINTIFF : DEFENDANT;
    ["interrogatories", "documentRequests", "timeline"].forEach(key => {
      demo.data[key].forEach(entry => {
        if (entry.servedBy === theirSide) entry.servedOn = "2026-10-14";
      });
    });
  });

  // --- Old MacDonald's farm: not a lawsuit. A year of a small farm's records (matterType "farm"): receipts, a lease,
  // a policy, the equipment, fields and animals, the stand's prices. Dates still to come (a renewal, rent, a
  // service) are counted from today by DemoLivedIn.furnish, so they stay ahead however old this file is. ---------
  Object.assign(READ, {
    "feed-receipt.txt": ["A Brown's Feed & Seed receipt for layer pellets, cracked corn and mineral blocks: $186.40.", "A feed expense for the year's books."],
    "tractor-service.txt": ["A Valley Tractor invoice for the 250-hour service on the utility tractor: $412.75.", "The tractor's service record, and a repair expense."],
    "pasture-lease.txt": ["A one-page pasture lease: 12 acres from Farmer Brown at $900 a year, with 90 days' written notice to end it.", "The terms of the lease: the rent, when it is due and the notice date."],
    "farm-policy.txt": ["The declarations page of a farm policy with Example Mutual: buildings, equipment and liability, $1,460 a year.", "What is covered and for how much, and when the policy renews."],
    "market-permit.txt": ["A Weserbrook County farmers market stall permit for eggs, produce and honey, good for one year.", "The permit to sell at the market, with its number and the date it ends."],
    "hail-photo.svg": ["A picture of the north field after hail: flattened sweet corn, with the date written on the back.", "Shows the storm damage on the day it happened, for the insurer."]
  });
  const farm = {
    label: "MacDonald Family Farm (Old MacDonald)",
    description: "Not a lawsuit: a small farm's year of records. Receipts, a lease, a policy, equipment, fields and the stand.",
    data: {
      isSample: true,
      matterType: "farm",
      stage: "INTAKE",
      partyRole: "PLAINTIFF",
      caseInfo: {
        matterName: "MacDonald Family Farm",
        courtType: "", county: "Weserbrook County", caseNumber: "", judge: "", plaintiff: "", defendant: "",
        filingParty: "SELF", counselName: "", counselBarNumber: "", counselFirm: "",
        filerAddress: "1 Sample Farm Lane\nHamelin, GA 30005", filerPhone: "(404) 555-0170", filerEmail: "old.macdonald@example.com",
        serveOnName: "", serveOnAddress: ""
      },
      timeline: [
        { servedBy: PLAINTIFF, date: "Mar 1, 2026", event: "Signed the pasture lease with Farmer Brown for the 12 acres by the creek: $900 a year. #[Exhibit 3, Pg 1]", status: "", response: "" },
        { servedBy: PLAINTIFF, date: "Apr 6, 2026", event: "The county issued the farmers market stall permit for eggs, produce and honey. #[Exhibit 5, Pg 1]", status: "", response: "" },
        { servedBy: PLAINTIFF, date: "May 12, 2026", event: "Valley Tractor did the 250-hour service on the utility tractor. #[Exhibit 2, Pg 1]", status: "", response: "" },
        { servedBy: PLAINTIFF, date: "Jul 14, 2026", event: "Hail flattened about two acres of sweet corn in the north field. Took a picture the same afternoon. #[Exhibit 6, Pg 1]", status: "", response: "" },
        { servedBy: PLAINTIFF, date: "Jul 15, 2026", event: "Called the agent at Example Mutual about the hail. She said to keep the pictures and the planting records.", status: "", response: "" },
        { servedBy: PLAINTIFF, date: "Sep 21, 2026", event: "Bought the fall feed order at Brown's Feed & Seed. #[Exhibit 1, Pg 1]", status: "", response: "" }
      ],
      counts: [], relief: [], interrogatories: [], admissionRequests: [], documentRequests: [],
      exhibits: [
        exhibit(1, "The fall feed receipt.", [
          textPage(1, 1, "feed-receipt.txt", "BROWN'S FEED & SEED (FICTIONAL DEMO)\nSeptember 21, 2026\n\nSold to: MacDonald Family Farm\n\n6 bags layer pellets, 50 lb      $ 107.40\n3 bags cracked corn, 50 lb        $  43.50\n2 mineral blocks                  $  35.50\n\nTotal                             $ 186.40\nPaid by check 1184")
        ]),
        exhibit(2, "The tractor's service invoice.", [
          textPage(2, 1, "tractor-service.txt", "VALLEY TRACTOR SERVICE (FICTIONAL DEMO)\nInvoice 2291\nMay 12, 2026\n\nCustomer: MacDonald Family Farm\nUnit: utility tractor, 45 hp, serial SAMPLE-4512\nHours: 251\n\n250-hour service: engine oil and filter, hydraulic filter, fuel filter, grease all points\nParts   $ 187.75\nLabor   $ 225.00\nTotal   $ 412.75\n\nNext service at 500 hours or 12 months.")
        ]),
        exhibit(3, "The pasture lease with Farmer Brown.", [
          textPage(3, 1, "pasture-lease.txt", "PASTURE LEASE (FICTIONAL DEMO)\nMarch 1, 2026\n\nOwner: Francis Brown\nTenant: MacDonald Family Farm\n\n1. The Owner leases to the Tenant the 12 acres of fenced pasture by Mill Creek for grazing.\n2. Rent is $75.00 an acre, $900.00 a year, due each year on the date of this lease.\n3. The lease runs for one year from its date and renews each year unless either side gives written notice at least 90 days before the year ends.\n4. The Tenant keeps the fences and the water trough in repair.\n\nSigned: Francis Brown, Owner\nSigned: O. MacDonald, Tenant")
        ]),
        Object.assign(exhibit(4, "The farm policy's declarations page.", [
          textPage(4, 1, "farm-policy.txt", "EXAMPLE MUTUAL INSURANCE (FICTIONAL DEMO)\nFARM POLICY DECLARATIONS\nPolicy FP-0000-1234\n\nInsured: MacDonald Family Farm\nAgent: Clara Hen, (404) 555-0171\n\nBarn and outbuildings        $ 180,000\nFarm equipment               $  65,000\nFarm liability               $ 500,000\nDeductible                   $   1,000\n\nAnnual premium               $ 1,460.00\nCrop loss from hail is NOT covered by this policy.")
        ]), { uid: "demo-farm-policy" }),
        exhibit(5, "The farmers market stall permit.", [
          textPage(5, 1, "market-permit.txt", "WESERBROOK COUNTY (FICTIONAL DEMO)\nFARMERS MARKET STALL PERMIT\nPermit FM-2026-0417\nIssued April 6, 2026\n\nHolder: MacDonald Family Farm\nStall 9, Saturday market\nMay sell: eggs, fresh produce, honey\n\nThis permit is good for one year from the date issued. Display it at the stall.")
        ]),
        exhibit(6, "The north field after the hail.", [
          imagePage(6, 1, "hail-photo.svg", drawing(360, 230, `
    <rect x="0" y="0" width="360" height="110" fill="#b9c4cf"/>
    <rect x="0" y="110" width="360" height="100" fill="#7a9a4a"/>
    <g stroke="#3f5f22" stroke-width="3">
      <path d="M30 190 l22 -14 M70 196 l26 -10 M118 188 l20 -16 M160 198 l28 -8 M206 190 l22 -14 M250 196 l26 -10 M296 188 l22 -14"/>
      <path d="M44 160 l24 -8 M92 166 l22 -12 M140 158 l26 -8 M190 166 l22 -12 M238 158 l26 -8 M286 166 l24 -10"/>
    </g>
    <g fill="#ffffff"><circle cx="60" cy="150" r="3"/><circle cx="132" cy="176" r="3"/><circle cx="214" cy="148" r="3"/><circle cx="276" cy="180" r="3"/><circle cx="320" cy="152" r="3"/></g>
    <rect x="262" y="70" width="70" height="42" fill="#8a3b2a"/><path d="M256 70 l41 -24 l41 24 z" fill="#5d2a1f"/>
    <text x="12" y="22" font-family="sans-serif" font-size="13" fill="#222222">North field, sweet corn, after the hail</text>
    <text x="12" y="40" font-family="sans-serif" font-size="11" fill="#333333">July 14, 2026, about 4 p.m.</text>`),
            "A picture of the north field: rows of sweet corn knocked flat, hailstones on the ground, the barn behind. Written on it: North field, sweet corn, after the hail. July 14, 2026, about 4 p.m.")
        ])
      ],
      // Added through each feature's own module by DemoLivedIn.furnish. inDays counts from today.
      demoExtras: {
        people: [
          { name: "Francis Brown", role: "Other", organization: "Owner of the creek pasture", contact: "(404) 555-0172", notes: "Landlord for the 12 acres. Prefers a check in the mail." },
          { name: "Clara Hen", role: "Other", organization: "Example Mutual Insurance", contact: "(404) 555-0171", notes: "The agent on the farm policy." },
          { name: "Valley Tractor Service", role: "Other", organization: "", contact: "(404) 555-0173", notes: "Does the tractor's service. Ask for Gus." }
        ],
        notes: [
          { text: "Clara says the farm policy does not cover the corn. Ask about crop insurance before spring. #insurance #todo", createdAt: "2026-07-15T14:30:00Z", pinned: true },
          { text: "North fence by the creek is leaning at the third post. Fix before the cows go back. #fence", createdAt: "2026-08-03T09:10:00Z" },
          { text: "Egg sales at the Saturday market are running about 30 dozen. Raise to $5.50? #stand", createdAt: "2026-09-12T19:45:00Z" }
        ],
        payments: [
          { date: "2026-03-01", description: "Pasture rent to Francis Brown, check 1101", amount: 90000, kind: "payment", cite: "Exhibit 3, Pg 1" },
          { date: "2026-05-12", description: "Valley Tractor, 250-hour service, invoice 2291", amount: 41275, kind: "receipt", cite: "Exhibit 2, Pg 1" },
          { date: "2026-09-21", description: "Brown's Feed & Seed, fall feed order", amount: 18640, kind: "receipt", cite: "Exhibit 1, Pg 1" },
          { date: "2026-04-06", description: "County farmers market stall permit", amount: 7500, kind: "receipt", cite: "Exhibit 5, Pg 1" },
          // Two typed in with no document linked (#1405): the policy's page prints the premium, the hay was cash
          { date: "2026-02-10", description: "Example Mutual, farm policy premium for the year", amount: 146000, kind: "payment" },
          { date: "2026-08-08", description: "Cash to a neighbor for 40 bales of hay", amount: 30000, kind: "payment" }
        ],
        renewals: [
          { title: "Farmers market stall permit", kind: "permit", inDays: 24, who: "Weserbrook County", number: "FM-2026-0417", notes: "Renew at the county office or by mail." },
          { title: "Truck registration", kind: "registration", inDays: 58, who: "County tag office", number: "" },
          { title: "Egg candling certificate", kind: "certification", inDays: 131, who: "State department of agriculture", number: "EC-SAMPLE-88" }
        ],
        equipment: [
          { name: "Utility tractor", kind: "machinery", make: "Sample", model: "45 hp", serial: "SAMPLE-4512", bought: "2021-04-10", price: "24500", from: "Valley Tractor", serviceEvery: 12,
            log: [{ date: "2026-05-12", what: "service", text: "250-hour service: oil and filters, greased. Invoice 2291.", cost: "412.75", hours: "251" }] },
          { name: "Farm truck", kind: "vehicle", make: "Sample", model: "half-ton pickup", serial: "SAMPLEVIN00000001", bought: "2018-09-01", price: "17800", from: "", serviceEvery: 6,
            log: [{ date: "2026-06-20", what: "service", text: "Oil change and tire rotation.", cost: "84.00", hours: "" }] },
          { name: "Hay baler", kind: "machinery", make: "Sample", model: "small square", serial: "SAMPLE-0977", bought: "2019-06-15", price: "6200", from: "Farm auction", serviceEvery: 0,
            log: [{ date: "2026-06-02", what: "repair", text: "Replaced the knotter twine disc.", cost: "58.20", hours: "" }] }
        ],
        fields: [
          { name: "North field", acres: 6, notes: "Sweet corn this year.",
            log: [{ date: "2026-05-04", what: "planted", crop: "Sweet corn", notes: "Planted all six acres." }, { date: "2026-07-14", what: "damage", crop: "Sweet corn", notes: "Hail. About two acres flat. Picture taken." }] },
          { name: "Creek pasture (leased)", acres: 12, notes: "Leased from Francis Brown.", log: [{ date: "2026-04-18", what: "note", notes: "Turned the cows out." }] },
          { name: "Kitchen garden", acres: 0.5, notes: "Tomatoes, beans and squash for the stand.", log: [{ date: "2026-08-22", what: "harvested", crop: "Tomatoes", yieldText: "14 flats" }] }
        ],
        animals: [
          { tag: "Bessie", species: "Cow", breed: "Jersey", sex: "F", born: "2020-03-14" },
          { tag: "Clover", species: "Cow", breed: "Jersey", sex: "F", born: "2022-04-02", dam: "Bessie" },
          { tag: "Flock A", species: "Chickens", breed: "Mixed layers", sex: "F", notes: "About 60 hens." }
        ],
        policy: { kind: "farm", carrier: "Example Mutual Insurance", number: "FP-0000-1234", agent: "Clara Hen", agentContact: "(404) 555-0171", insured: "MacDonald Family Farm",
          covers: "Barn and outbuildings, farm equipment, farm liability. Not crop loss.", limits: "$180,000 buildings; $65,000 equipment; $500,000 liability", premium: "1460", deductible: "1000", decUid: "demo-farm-policy", renewsInDays: 41 },
        lease: { role: "tenant", other: "Francis Brown", otherContact: "(404) 555-0172", acres: 12, kind: "pasture", rent: "75", written: true, noticeDays: 90, noticeHow: "In writing",
          duties: "Keep the fences in repair; Keep the water trough in repair", notes: "Renews each year unless either side gives notice.", rentPaidOn: "2026-03-01" },
        sales: [
          { on: "2026-09-26", item: "Eggs", qty: 31, price: "5.00", unit: "dozen", paid: "cash" },
          { on: "2026-09-26", item: "Tomatoes", qty: 18, price: "3.00", unit: "lb", paid: "card" },
          { on: "2026-09-26", item: "Honey", qty: 6, price: "9.00", unit: "jar", paid: "cash" },
          { on: "2026-09-19", item: "Eggs", qty: 28, price: "5.00", unit: "dozen", paid: "cash" },
          { on: "2026-09-19", item: "Sweet corn", qty: 40, price: "0.75", unit: "ear", paid: "cash" }
        ],
        stand: {
          name: "MacDonald Family Farm", tagline: "Eggs, produce and honey from just up the lane",
          prices: [{ item: "Eggs", price: "5.00", unit: "dozen" }, { item: "Tomatoes", price: "3.00", unit: "lb" }, { item: "Honey", price: "9.00", unit: "jar" }, { item: "Sweet corn", price: "0.75", unit: "ear", soldOut: true, note: "Back next summer" }],
          hours: [[6, "08:00", "13:00"], [3, "15:00", "18:00"]],
          posts: [{ kind: "announcement", title: "Pumpkins are in", text: "Pie pumpkins and carving pumpkins at the stand, while they last." }, { kind: "special", title: "Two dozen eggs for $9", text: "Saturdays this month." }]
        }
      }
    }
  };

  const DEMO_CASES = { pigs, goldilocks: goldie, jack, hansel, piper, farm };
  // The case the demo opens on, and the first one listed: the one with its everyday records filled in
  const FEATURED = "piper";

  /** Key, name and one-line description of each case, for menus and the list endpoint */
  function list() {
    return Object.entries(DEMO_CASES).sort(([a], [b]) => (b === FEATURED) - (a === FEATURED)).map(([key, demo]) => ({
      key,
      label: demo.label,
      description: demo.description,
      courtType: demo.data.caseInfo.courtType,
      partyRole: demo.data.partyRole,
      filingParty: demo.data.caseInfo.filingParty
    }));
  }

  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const DAY = 86400000;
  // The latest date in a fresh demo case falls this many days before today, so its deadlines are a few weeks ahead
  const FRESH_DAYS_AGO = 9;
  const LONG_DATE = new RegExp(`\\b(${MONTHS.map(m => `${m}|${m.slice(0, 3)}`).join("|")})(\\.?) (\\d{1,2}), (20\\d\\d)\\b`, "g");
  const ISO_DATE = /(?<![\d-])(20\d\d)-(\d\d)-(\d\d)(?!\d)/g;
  // "April 1" in "between April 1 and May 31, 2026": a month and day with no year of its own
  const BARE_DATE = new RegExp(`\\b(${MONTHS.join("|")}) (\\d{1,2})(?!\\d|,? 20\\d\\d)\\b`, "g");

  /**
   * The demo case with every date moved forward by whole weeks (so weekdays hold), far enough that its latest date
   * is about a week and a half before `now`. A demo written months ago otherwise opens on a screen of overdue
   * deadlines. Dates in sentences, on the receipts and in the drawings move together. A case already that recent
   * comes back unchanged. Returns a new object; the case in DEMO_CASES is never changed.
   */
  function fresh(data, now = Date.now()) {
    const copy = JSON.parse(JSON.stringify(data));
    // Every piece of text in the case, wherever it is
    const strings = [];
    const walk = (holder) => {
      for (const key of Object.keys(holder)) {
        const v = holder[key];
        if (typeof v === "string") strings.push([holder, key]);
        else if (v && typeof v === "object") walk(v);
      }
    };
    walk(copy);
    const stamps = [];
    for (const [holder, key] of strings) {
      for (const m of holder[key].matchAll(ISO_DATE)) stamps.push(Date.UTC(+m[1], +m[2] - 1, +m[3]));
      for (const m of holder[key].matchAll(LONG_DATE)) stamps.push(Date.UTC(+m[4], MONTHS.findIndex(x => x.startsWith(m[1].slice(0, 3))), +m[3]));
    }
    const real = stamps.filter(t => Number.isFinite(t));
    if (!real.length) return copy;
    const latest = Math.max(...real);
    const weeks = Math.floor((new Date(now).getTime() - FRESH_DAYS_AGO * DAY - latest) / (7 * DAY));
    if (!(weeks > 0)) return copy;
    const baseYear = new Date(latest).getUTCFullYear();
    const moved = (y, m, d) => new Date(Date.UTC(y, m, d) + weeks * 7 * DAY);
    const two = n => String(n).padStart(2, "0");
    const SVG = "data:image/svg+xml;charset=utf-8,";
    const move = (text) => text
        .replace(ISO_DATE, (all, y, m, d) => {
          const t = moved(+y, +m - 1, +d);
          return Number.isFinite(t.getTime()) ? `${t.getUTCFullYear()}-${two(t.getUTCMonth() + 1)}-${two(t.getUTCDate())}` : all;
        })
        .replace(LONG_DATE, (all, month, dot, d, y) => {
          const t = moved(+y, MONTHS.findIndex(x => x.startsWith(month.slice(0, 3))), +d);
          const name = MONTHS[t.getUTCMonth()];
          // Written short ("Apr 6, 2026") stays short. "May" reads either way: short when the date is a whole
          // field of its own (the chronology's dates), long inside a sentence
          const short = month !== "May" ? month.length === 3 : (!!dot || text === all);
          return `${short ? name.slice(0, 3) : name}${short && name.length > 3 ? dot : ""} ${t.getUTCDate()}, ${t.getUTCFullYear()}`;
        })
        .replace(BARE_DATE, (all, month, d) => {
          const t = moved(baseYear, MONTHS.indexOf(month), +d);
          return `${MONTHS[t.getUTCMonth()]} ${t.getUTCDate()}`;
        });
    for (const [holder, key] of strings) {
      const text = holder[key];
      // A drawing carries its caption inside the picture
      if (text.startsWith(SVG)) { try { holder[key] = SVG + encodeURIComponent(move(decodeURIComponent(text.slice(SVG.length)))); } catch { /* left as drawn */ } }
      else holder[key] = move(text);
    }
    return copy;
  }

  return { DEMO_CASES, FEATURED, list, fresh, FRESH_DAYS_AGO };
});
