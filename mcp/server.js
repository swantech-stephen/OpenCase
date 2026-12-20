#!/usr/bin/env node
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { z } = require('zod');
const CaseDocs = require('../modules/case-documents');

// Resolve paths relative to repo root
const REPO_ROOT = path.resolve(__dirname, '..');
const DB_PATH = process.env.OPENCASE_DB_PATH || path.join(REPO_ROOT, 'data', 'users.db');
const ORIGINALS_DIR = path.join(REPO_ROOT, 'data', 'originals');

const db = new sqlite3.Database(DB_PATH);

const dbGet = (sql, params = []) =>
  new Promise((resolve, reject) => db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row))));

const dbRun = (sql, params = []) =>
  new Promise((resolve, reject) => db.run(sql, params, function (err) { err ? reject(err) : resolve(this); }));

// Resolve target user (supports OPENCASE_USER_ID, OPENCASE_USER_EMAIL, or defaults to first approved user)
async function getTargetUser() {
  if (process.env.OPENCASE_USER_ID) {
    return dbGet(`SELECT id, email FROM users WHERE id = ?`, [Number(process.env.OPENCASE_USER_ID)]);
  }
  if (process.env.OPENCASE_USER_EMAIL) {
    return dbGet(`SELECT id, email FROM users WHERE email = ?`, [process.env.OPENCASE_USER_EMAIL]);
  }
  return dbGet(`SELECT id, email FROM users WHERE status = 'approved' ORDER BY id ASC LIMIT 1`);
}

// Load and parse case_data (handles both plain JSON and gzip/deflate base64 if compressed)
async function loadUserCase() {
  const user = await getTargetUser();
  if (!user) throw new Error('No approved user found in users.db');

  const row = await dbGet(`SELECT case_data, is_compressed, updated_at FROM cases WHERE user_id = ?`, [user.id]);
  if (!row || !row.case_data) {
    return { user, caseData: null, isCompressed: false, updatedAt: null };
  }

  let raw = row.case_data;
  if (row.is_compressed === 1 && typeof raw === 'string' && !raw.trim().startsWith('{')) {
    const buf = Buffer.from(raw, 'base64');
    try {
      raw = zlib.gunzipSync(buf).toString('utf8');
    } catch {
      raw = zlib.inflateSync(buf).toString('utf8');
    }
  }

  const caseData = typeof raw === 'string' ? JSON.parse(raw) : raw;
  return { user, caseData, isCompressed: row.is_compressed === 1, updatedAt: row.updated_at };
}

// Save updated caseData back to SQLite (stored uncompressed so SuperSuit frontend loads it cleanly)
async function saveUserCase(userId, caseData) {
  const jsonString = JSON.stringify(caseData);
  await dbRun(
    `INSERT INTO cases (user_id, case_data, is_compressed, updated_at)
     VALUES (?, ?, 0, CURRENT_TIMESTAMP)
     ON CONFLICT(user_id) DO UPDATE SET
       case_data = excluded.case_data,
       is_compressed = 0,
       updated_at = CURRENT_TIMESTAMP`,
    [userId, jsonString]
  );
}

// Strip heavy base64 page images so LLM context stays fast and clean. Cases keep their uploads in
// caseData.documents, tagged evidence / answer / discovery (older cases: exhibits, answer, discoveryFiles; see
// modules/case-documents.js); either way they are listed here as exhibits, answer and discoveryDocuments.
function sanitizeCaseForAI(caseData) {
  if (!caseData) return null;
  const clone = JSON.parse(JSON.stringify(caseData));
  CaseDocs.migrate(clone);
  const pagesText = (doc) => Array.isArray(doc.pages) && doc.pages.length
    ? doc.pages.map((p, idx) => ({ page: idx + 1, rawText: p.rawText || '' }))
    : [{ page: 1, rawText: doc.rawText || '' }];
  const light = (doc) => ({
    id: doc.id,
    sourceFile: doc.sourceFile,
    tags: CaseDocs.customTags(doc),
    description: doc.userDescription || doc.description || '',
    relevance: doc.relevance || '',
    pageCount: Array.isArray(doc.pages) ? doc.pages.length : 1,
    pagesText: pagesText(doc),
  });
  clone.exhibits = CaseDocs.exhibits(clone).map(light);
  const answer = CaseDocs.answer(clone);
  if (answer) clone.answer = { ...light(answer), pages: pagesText(answer) };
  clone.discoveryDocuments = CaseDocs.discovery(clone).map(light);
  delete clone.documents;
  return clone;
}

const server = new McpServer({
  name: 'opencase',
  version: '1.0.0',
});

// --- RESOURCES (Read-Only Context) ---

server.resource('case-overview', 'case://current', async (uri) => {
  const { user, caseData, updatedAt } = await loadUserCase();
  if (!caseData) {
    return { contents: [{ uri: uri.href, text: `No cloud case saved yet for ${user.email}. Click "Save to Cloud" in SuperSuit first.` }] };
  }
  return {
    contents: [{
      uri: uri.href,
      mimeType: 'application/json',
      text: JSON.stringify({ user: user.email, updatedAt, caseData: sanitizeCaseForAI(caseData) }, null, 2),
    }],
  };
});

server.resource('case-exhibits', 'case://exhibits', async (uri) => {
  const { caseData } = await loadUserCase();
  const light = sanitizeCaseForAI(caseData);
  return {
    contents: [{
      uri: uri.href,
      mimeType: 'application/json',
      text: JSON.stringify(light?.exhibits || [], null, 2),
    }],
  };
});

// --- TOOLS (Read & Write Actions) ---

server.tool(
  'get_case_summary',
  'Fetch the current SuperSuit details, parties, timeline, claim summary, relief, discovery, and exhibit index.',
  {},
  async () => {
    const { user, caseData, updatedAt } = await loadUserCase();
    if (!caseData) {
      return { content: [{ type: 'text', text: `No saved cloud case found for ${user.email}.` }] };
    }
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({ user: user.email, updatedAt, ...sanitizeCaseForAI(caseData) }, null, 2),
      }],
    };
  }
);

server.tool(
  'update_case_info',
  'Update court and party metadata in SuperSuit (plaintiff, defendant, county, caseNumber, judge, courtType, partyRole).',
  {
    partyRole: z.enum(['PLAINTIFF', 'DEFENDANT']).optional(),
    plaintiff: z.string().optional(),
    defendant: z.string().optional(),
    county: z.string().optional(),
    caseNumber: z.string().optional(),
    judge: z.string().optional(),
    courtType: z.enum(['Magistrate Court', 'State Court', 'Superior Court']).optional(),
  },
  async (updates) => {
    const { user, caseData } = await loadUserCase();
    if (!caseData) throw new Error('No saved cloud case found. Save your case to cloud in SuperSuit first.');

    if (updates.partyRole) {
      caseData.partyRole = updates.partyRole;
      delete updates.partyRole;
    }
    caseData.caseInfo = { ...(caseData.caseInfo || {}), ...updates };

    await saveUserCase(user.id, caseData);
    return { content: [{ type: 'text', text: `Updated case info for ${user.email}.` }] };
  }
);

server.tool(
  'save_claim_and_relief',
  'Update the Statement of Claim / Defense Summary and/or Prayer for Relief in SuperSuit.',
  {
    claimSummary: z.string().optional().describe('Full text for the Statement of Claim or Defense Summary'),
    relief: z.string().optional().describe('Full text for the Relief Requested'),
  },
  async ({ claimSummary, relief }) => {
    const { user, caseData } = await loadUserCase();
    if (!caseData) throw new Error('No saved cloud case found.');

    if (typeof claimSummary === 'string') caseData.claimSummary = claimSummary;
    if (typeof relief === 'string') caseData.relief = relief;

    await saveUserCase(user.id, caseData);
    return { content: [{ type: 'text', text: 'Saved claim summary and/or relief to SuperSuit.' }] };
  }
);

server.tool(
  'add_timeline_event',
  'Append a chronological fact or event to the SuperSuit timeline.',
  {
    date: z.string().describe('Date of event (e.g. YYYY-MM-DD or blank string if undated)'),
    event: z.string().describe('Description of the factual event'),
    exhibitRef: z.string().optional().describe('Optional exhibit ID reference (e.g. Exhibit A)'),
    status: z.enum(['Pending', 'Admitted', 'Denied', 'Objection']).default('Pending'),
  },
  async ({ date, event, exhibitRef, status }) => {
    const { user, caseData } = await loadUserCase();
    if (!caseData) throw new Error('No saved cloud case found.');

    if (!Array.isArray(caseData.timeline)) caseData.timeline = [];
    caseData.timeline.push({
      date: date || '',
      event,
      exhibit: exhibitRef || '',
      status,
    });

    await saveUserCase(user.id, caseData);
    return { content: [{ type: 'text', text: `Added timeline event: "${event}"` }] };
  }
);

server.tool(
  'add_discovery_item',
  'Add an Interrogatory or Request for Production of Documents to SuperSuit.',
  {
    type: z.enum(['interrogatory', 'document_request']),
    text: z.string().describe('The discovery question or document request text'),
  },
  async ({ type, text }) => {
    const { user, caseData } = await loadUserCase();
    if (!caseData) throw new Error('No saved cloud case found.');

    const key = type === 'interrogatory' ? 'interrogatories' : 'documentRequests';
    if (!Array.isArray(caseData[key])) caseData[key] = [];

    caseData[key].push({
      id: Date.now().toString(),
      text,
      response: '',
    });

    await saveUserCase(user.id, caseData);
    return { content: [{ type: 'text', text: `Added ${type} to SuperSuit.` }] };
  }
);

server.tool(
  'save_pleading_draft',
  'Save a newly drafted legal pleading, motion, or brief into SuperSuit drafts.',
  {
    title: z.string().describe('Title of the pleading or motion (e.g. Motion to Compel Discovery)'),
    content: z.string().describe('Full body text of the pleading'),
  },
  async ({ title, content }) => {
    const { user, caseData } = await loadUserCase();
    if (!caseData) throw new Error('No saved cloud case found.');

    if (!Array.isArray(caseData.drafts)) caseData.drafts = [];
    caseData.drafts.push({
      id: `draft_${Date.now()}`,
      title,
      content,
      updatedAt: new Date().toISOString(),
    });

    await saveUserCase(user.id, caseData);
    return { content: [{ type: 'text', text: `Saved draft "${title}" to SuperSuit.` }] };
  }
);

server.tool(
  'list_original_files',
  'List uploaded original exhibit files stored on disk for the current SuperSuit user.',
  {},
  async () => {
    const user = await getTargetUser();
    if (!user) throw new Error('No approved user found.');

    const userDir = path.join(ORIGINALS_DIR, String(user.id));
    if (!fs.existsSync(userDir)) {
      return { content: [{ type: 'text', text: 'No original files uploaded yet.' }] };
    }

    const files = fs.readdirSync(userDir).filter((f) => f.endsWith('.json'));
    const metas = files.map((f) => JSON.parse(fs.readFileSync(path.join(userDir, f), 'utf8')));
    return { content: [{ type: 'text', text: JSON.stringify(metas, null, 2) }] };
  }
);

// Start stdio transport
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('SuperSuit MCP fatal error:', err);
  process.exit(1);
});