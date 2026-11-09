# OpenCase go-to-market strategy

Issue #57. This is a working proposal, not settled policy. Items marked **Decision needed** are for Stephen to settle before they appear on the sales page as commitments. The sales page (`sales.html`) already follows the parts that need no decision.

## 1. What we are selling

OpenCase is a case workspace for civil litigation in Georgia courts (Magistrate, State and Superior Court). It takes a case from the first filing to the trial binder:

- **Evidence**: PDFs, photos, Word files, text, and audio/video recordings become numbered exhibits. Originals are kept unchanged with a SHA-256 hash and their embedded metadata, and pages can be Bates-numbered.
- **Chronology**: dated events that cite exhibit pages (`#[Exhibit 2, Pg 1]`).
- **Pleadings**: complaint counts, answers and relief, drafted on pleading paper with the right caption for the court and filer (represented or self-represented).
- **Discovery**: interrogatories, requests for production and requests for admission, sent and received, with response drafting and deadlines under O.C.G.A. § 9-11-33, -34 and -36.
- **Court calendar**: dates read from uploaded clerk filings (scheduling orders, hearing notices) become action items.
- **Binder export**: one printable binder with the pleading, exhibits, slip sheets for recordings, and metadata.
- **AI assistance (optional)**: case chat, exhibit summaries and drafts, using either a local model (LM Studio, nothing leaves the machine) or the user's own cloud key (OpenAI, Anthropic, Gemini or a custom endpoint).

**Positioning statement.** For people preparing a Georgia civil case without a litigation-support budget, OpenCase organizes the evidence, deadlines and filings in one place that they host or control, so the case is ready for court without paying for enterprise e-discovery software.

**What we do not claim.** OpenCase is not a law firm and does not give legal advice. Its drafts are starting points that a lawyer, or the self-represented party, must check. Every page that markets the product says so.

## 2. Who it is for

| Segment | Who | What they need | Why OpenCase |
| --- | --- | --- | --- |
| **A. Self-represented litigants** (beachhead) | Individuals in Magistrate Court (claims up to $15,000) and in State/Superior Court civil cases: landlord-tenant, consumer, contractor and small-business disputes | Know what to file and when; keep evidence organized; avoid missed deadlines (deemed admissions) | Self-represented captions and signature blocks, plain-language action items, deadline tracking, guided four-step start |
| **B. Solo and small firms** (revenue) | 1–10 lawyer Georgia civil litigation practices | Exhibit control, Bates numbering, discovery tracking and binders without per-matter e-discovery fees | Represented-party captions, Bates, discovery sets and responses, binder export, self-hosted data |
| **C. Legal aid and law school clinics** (reach and credibility) | Legal services programs, court self-help centers, clinics | One tool for staff, students and clients; confidentiality; no per-seat cost | Self-hosting, admin approval of accounts, read-only share links for supervising attorneys, local AI |

Segment A is the beachhead because the product already has the self-represented flow, demand is large and underserved, and these users find tools by search. Segment B pays. Segment C supplies referrals, trust and feedback, and reaches Segment A at scale.

## 3. Message by segment

- **Headline (all):** "Prepare your Georgia civil case in one place."
- **A:** "Representing yourself? Keep every exhibit, deadline and filing in order, in plain language." Proof: the self-represented demo case, the action-items list, deadline warnings.
- **B:** "Exhibits, Bates numbers, discovery and the trial binder, without e-discovery pricing." Proof: the represented demo case, a sample binder PDF.
- **C:** "Host it yourselves. Give clients, students and supervisors one workspace." Proof: Docker install, admin approval, share links.
- **Privacy (all):** "Self-hosted. Your files stay on your server, and AI can run on your own computer." Avoid "100% local": the hosted option keeps files on our server, and a cloud AI provider receives what the user sends it.

## 4. Channels

1. **The sales page with the no-account demo** (`/demo`). The demo is the main conversion step: every call to action leads to it or to account creation. Each demo case maps to a segment (self-represented, represented, defendant).
2. **Search content for Segment A**: short guides on Georgia Magistrate Court claims, answering a lawsuit in Georgia, the 30-day discovery response window, and preparing exhibits. Each guide ends in the matching demo case.
3. **Open source distribution for Segments B and C**: a public repository, a Docker quick start in the README, and listings in legal-tech and self-hosting directories.
4. **Partnerships for Segment C**: offer free hosted or supported installs to one or two legal aid programs or clinics in exchange for feedback and a case study.
5. **Bar and practice-management communities for Segment B**: CLE-style webinars on exhibit and discovery management, and posts in solo/small firm groups.

## 5. Pricing and packaging

**Decision needed** on the hosted prices and on whether hosted accounts are offered at all before the early-access period ends. Proposal:

| Plan | For | Price (proposal) | Includes |
| --- | --- | --- | --- |
| **Self-hosted** | Anyone with a computer or server | Free, open source | Everything; bring your own AI (local or cloud key) |
| **Personal (hosted)** | Segment A | $15/month, or $49 per case for 6 months | One case, hosted storage, local or own-key AI |
| **Practice (hosted)** | Segment B | $49 per user per month | Unlimited cases, more storage, priority support |
| **Organizations** | Segment C | Free for qualifying nonprofits and clinics; otherwise quoted | Install support, onboarding, admin training |

Until prices are decided, the sales page shows **Self-hosted: free** and **Hosted: early access**, where "Request access" creates an account that an admin approves. That approval queue already exists (`/admin`), so it doubles as the early-access waitlist.

## 6. Launch plan

| Phase | Weeks | Goals |
| --- | --- | --- |
| **0. Ready** | 1–2 | Sales page and demo live; legal-advice disclaimer on every page; README quick start; analytics that do not track case content (page views and demo starts only). |
| **1. Early access** | 3–8 | 25 approved hosted accounts across Segments A and B; 1 clinic or legal aid pilot; weekly feedback calls; first 3 search guides. |
| **2. Paid** | 9–16 | Prices set; Personal and Practice plans; case study from the pilot; 3 more guides; first webinar. |

## 7. Measures

- **Activation**: demo started → account requested → first exhibit added → first document or binder exported.
- **Conversion**: visitors to demo starts (target 10%+), demo starts to account requests (target 15%+).
- **Retention**: hosted accounts active 30 days after approval.
- **Quality**: support questions per active case; deadline items marked done before their due date.

## 8. Risks

- **Unauthorized practice of law**: keep the product a drafting and organizing tool, show the disclaimer, and never present a draft as advice.
- **Data responsibility for hosted accounts**: before charging, write the privacy policy and terms, set a backup and deletion policy, and confirm encryption of stored originals and keys.
- **AI accuracy**: label AI output as a draft, keep citations to exhibit pages, and default to the local model.
- **Georgia-only scope**: say so clearly on the sales page; add other states only once their captions, rules and deadlines are built in.
