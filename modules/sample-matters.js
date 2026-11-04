// Fictional sample matters for demos and onboarding. Every person, business, address,
// phone number (555-01xx) and email (example.com) here is made up.

window.SAMPLE_MATTERS = {
  represented: {
    label: "Business dispute (represented by counsel)",
    data: {
      isSample: true,
      stage: "INTAKE",
      partyRole: "PLAINTIFF",
      caseInfo: {
        courtType: "State Court",
        county: "Cobb County",
        caseNumber: "26-A-05678",
        judge: "Hon. Sample Judge",
        plaintiff: "Harbor Line Landscaping, LLC",
        defendant: "Crestview Property Management, Inc.",
        filingParty: "REPRESENTED",
        counselName: "Morgan T. Reyes",
        counselBarNumber: "000000",
        counselFirm: "Sample Law Group, LLC",
        filerAddress: "100 Example Street, Suite 400\nAtlanta, GA 30303",
        filerPhone: "(404) 555-0100",
        filerEmail: "m.reyes@example.com",
        serveOnName: "Avery Brooks, Esq., Counsel for Defendant",
        serveOnAddress: "200 Sample Avenue\nMarietta, GA 30060"
      },
      timeline: [
        { date: "Mar 3, 2026", event: "Plaintiff and Defendant signed a Landscaping Services Agreement for the Crestview Commons property at $9,700 per month. #[Exhibit 1, Pg 1]", status: "Admitted", response: "Admitted in Defendant's Answer, para. 4." },
        { date: "Apr 30, 2026", event: "Plaintiff completed April services and issued Invoice #1042 for $9,700. #[Exhibit 2, Pg 1]", status: "Pending", response: "" },
        { date: "Jul 15, 2026", event: "Plaintiff sent a written demand for five unpaid invoices totaling $48,500. #[Exhibit 3, Pg 1]", status: "Pending", response: "" },
        { date: "Jul 22, 2026", event: "Defendant's property manager emailed disputing the quality of the work for the first time. #[Exhibit 4, Pg 1]", status: "Denied", response: "Defendant denies that it raised no complaints before July." },
        { date: "Aug 1, 2026", event: "Defendant terminated the Agreement effective immediately, without the 30 days' written notice required by Section 9. #[Exhibit 1, Pg 1]", status: "Pending", response: "" }
      ],
      counts: [
        {
          id: "cnt-sample-1",
          title: "Breach of Contract (Unpaid Invoices)",
          description: "Defendant failed to pay five invoices totaling $48,500 for services Plaintiff fully performed between April and August 2026. #[Exhibit 2, Pg 1]\nSection 2 of the Agreement required payment within 30 days of each invoice. #[Exhibit 1, Pg 1]",
          answer: "Defendant denies that the invoices are due and states that the work did not meet the standard required by the Agreement."
        },
        {
          id: "cnt-sample-2",
          title: "Breach of Contract (Termination Without Notice)",
          description: "Defendant terminated the Agreement effective immediately on August 1, 2026, without the 30 days' written notice required by Section 9. #[Exhibit 1, Pg 1]",
          answer: ""
        }
      ],
      relief: [
        "Damages of $48,500 for unpaid invoices",
        "Contractual late charges of 1.5% per month under Section 6 of the Agreement",
        "Pre-judgment and post-judgment interest as allowed by law",
        "Expenses of litigation, including attorney's fees, under O.C.G.A. § 13-6-11",
        "Such other and further relief as the Court deems just and proper"
      ],
      arguments: [],
      drafts: [],
      exhibits: [
        {
          id: "Exhibit 1",
          userDescription: "Signed Landscaping Services Agreement (excerpt: Sections 2, 6 and 9).",
          description: "Imported document: services-agreement.txt",
          relevance: "",
          pages: [{
            sourceFile: "services-agreement.txt",
            imageBase64: null,
            pageLabel: "Exhibit 1, Pg 1",
            rawText: "LANDSCAPING SERVICES AGREEMENT (SAMPLE)\n\nThis Agreement is made March 3, 2026 between Harbor Line Landscaping, LLC (\"Contractor\") and Crestview Property Management, Inc. (\"Owner\").\n\n2. Services and Fee. Contractor will provide weekly grounds maintenance at Crestview Commons for $9,700 per month, invoiced at month end and due within 30 days.\n\n6. Late Payment. Unpaid balances accrue a late charge of 1.5% per month.\n\n9. Termination. Either party may terminate this Agreement on 30 days' written notice.\n\nSigned: J. Harbor, Contractor    L. Crest, Owner"
          }]
        },
        {
          id: "Exhibit 2",
          userDescription: "Invoice #1042 for April services, the first unpaid invoice.",
          description: "Imported document: invoice-1042.txt",
          relevance: "",
          pages: [{
            sourceFile: "invoice-1042.txt",
            imageBase64: null,
            pageLabel: "Exhibit 2, Pg 1",
            rawText: "HARBOR LINE LANDSCAPING, LLC (SAMPLE)\nINVOICE #1042\nDate: April 30, 2026\nBill to: Crestview Property Management, Inc.\n\nGrounds maintenance, Crestview Commons, April 2026 ..... $9,700.00\nTOTAL DUE (Net 30) ..................................... $9,700.00"
          }]
        },
        {
          id: "Exhibit 3",
          userDescription: "Demand letter listing the five unpaid invoices.",
          description: "Imported document: demand-letter.txt",
          relevance: "",
          pages: [{
            sourceFile: "demand-letter.txt",
            imageBase64: null,
            pageLabel: "Exhibit 3, Pg 1",
            rawText: "July 15, 2026\n\nCrestview Property Management, Inc.\nRe: Unpaid invoices, Crestview Commons (SAMPLE)\n\nOur records show the following invoices remain unpaid: #1042, #1057, #1071, #1088 and #1096, totaling $48,500. Please remit payment within ten days.\n\nHarbor Line Landscaping, LLC"
          }]
        },
        {
          id: "Exhibit 4",
          userDescription: "Defendant's July 22 email, the first written complaint about quality.",
          description: "Imported document: crestview-email.txt",
          relevance: "",
          pages: [{
            sourceFile: "crestview-email.txt",
            imageBase64: null,
            pageLabel: "Exhibit 4, Pg 1",
            rawText: "From: property.manager@example.com\nSent: July 22, 2026\nSubject: RE: Unpaid invoices (SAMPLE)\n\nWe are not paying these invoices until the beds along the east entrance are replanted. The work this summer has not met our expectations."
          }]
        }
      ]
    }
  },

  selfRepresented: {
    label: "Car repair dispute (self-represented)",
    data: {
      isSample: true,
      stage: "INTAKE",
      partyRole: "PLAINTIFF",
      caseInfo: {
        courtType: "Magistrate Court",
        county: "DeKalb County",
        caseNumber: "26-MC-01234",
        judge: "",
        plaintiff: "Dana Whitfield",
        defendant: "Peachtree Auto Repair, LLC",
        filingParty: "SELF",
        counselName: "",
        counselBarNumber: "",
        counselFirm: "",
        filerAddress: "123 Sample Lane\nDecatur, GA 30030",
        filerPhone: "(404) 555-0123",
        filerEmail: "dana.whitfield@example.com",
        serveOnName: "Peachtree Auto Repair, LLC",
        serveOnAddress: "500 Example Road\nDecatur, GA 30033"
      },
      timeline: [
        { date: "Jun 2, 2026", event: "I brought my car to Peachtree Auto Repair for a transmission noise and got a written estimate of $1,450. #[Exhibit 1, Pg 1]", status: "Pending", response: "" },
        { date: "Jun 9, 2026", event: "The shop charged me $2,980 without calling to approve any extra work. #[Exhibit 2, Pg 1]", status: "Pending", response: "" },
        { date: "Jul 1, 2026", event: "Midtown Transmission found the original repair was not completed correctly and fixed it for $870. #[Exhibit 3, Pg 1]", status: "Pending", response: "" },
        { date: "Jul 10, 2026", event: "I mailed Peachtree Auto Repair a letter asking for a refund of $2,400. They did not respond. #[Exhibit 4, Pg 1]", status: "Pending", response: "" }
      ],
      counts: [
        {
          id: "cnt-sample-1",
          title: "Charges Above the Written Estimate",
          description: "Defendant charged me $2,980 against a written estimate of $1,450, which is $1,530 more, without my approval. #[Exhibit 1, Pg 1] #[Exhibit 2, Pg 1]",
          answer: ""
        },
        {
          id: "cnt-sample-2",
          title: "Repair Not Done Correctly",
          description: "Defendant did not complete the transmission repair correctly, so I had to pay Midtown Transmission $870 to fix it. #[Exhibit 3, Pg 1]",
          answer: ""
        }
      ],
      relief: [
        "$2,400 in damages ($1,530 overcharge and $870 to correct the repair)",
        "Court costs"
      ],
      arguments: [],
      drafts: [],
      exhibits: [
        {
          id: "Exhibit 1",
          userDescription: "Written estimate for $1,450.",
          description: "Imported document: estimate.txt",
          relevance: "",
          pages: [{
            sourceFile: "estimate.txt",
            imageBase64: null,
            pageLabel: "Exhibit 1, Pg 1",
            rawText: "PEACHTREE AUTO REPAIR, LLC (SAMPLE)\nESTIMATE #E-5521   June 2, 2026\nCustomer: Dana Whitfield\n\nDiagnose and repair transmission noise ..... $1,450.00\nAdditional work requires customer approval."
          }]
        },
        {
          id: "Exhibit 2",
          userDescription: "Final invoice for $2,980.",
          description: "Imported document: invoice.txt",
          relevance: "",
          pages: [{
            sourceFile: "invoice.txt",
            imageBase64: null,
            pageLabel: "Exhibit 2, Pg 1",
            rawText: "PEACHTREE AUTO REPAIR, LLC (SAMPLE)\nINVOICE #8830   June 9, 2026\nCustomer: Dana Whitfield\n\nTransmission repair, parts and labor ..... $2,980.00\nPAID IN FULL"
          }]
        },
        {
          id: "Exhibit 3",
          userDescription: "Midtown Transmission receipt and note about the incomplete repair.",
          description: "Imported document: midtown-receipt.txt",
          relevance: "",
          pages: [{
            sourceFile: "midtown-receipt.txt",
            imageBase64: null,
            pageLabel: "Exhibit 3, Pg 1",
            rawText: "MIDTOWN TRANSMISSION (SAMPLE)\nJuly 1, 2026\n\nFound torque converter bolts missing and incorrect fluid from prior repair. Replaced bolts, flushed and refilled fluid ..... $870.00"
          }]
        },
        {
          id: "Exhibit 4",
          userDescription: "My refund request letter.",
          description: "Imported document: refund-letter.txt",
          relevance: "",
          pages: [{
            sourceFile: "refund-letter.txt",
            imageBase64: null,
            pageLabel: "Exhibit 4, Pg 1",
            rawText: "July 10, 2026\n\nPeachtree Auto Repair, LLC\n\nYou charged me $1,530 more than your written estimate without my approval, and the repair was not done correctly. I paid Midtown Transmission $870 to fix it. Please refund $2,400 within 14 days.\n\nDana Whitfield (SAMPLE)"
          }]
        }
      ]
    }
  }
};
