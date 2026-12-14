// Server-only (plain CommonJS, like phone-link.js): reads a plugged-in Android phone over USB with adb, for
// "Search a phone". It lists photos, screenshots, videos and downloads, and reads texts (SMS) when Android allows
// it. Read-only: it runs adb's list and read commands and changes nothing on the phone. Needs USB debugging on.
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

function adbCandidates(env = process.env, platform = process.platform, home = os.homedir()) {
  const exe = platform === 'win32' ? 'adb.exe' : 'adb';
  const list = [];
  if (env.OPENCASE_ADB) list.push(env.OPENCASE_ADB);
  for (const v of ['ANDROID_HOME', 'ANDROID_SDK_ROOT']) if (env[v]) list.push(path.join(env[v], 'platform-tools', exe));
  if (platform === 'win32') {
    if (env.LOCALAPPDATA) list.push(path.join(env.LOCALAPPDATA, 'Android', 'Sdk', 'platform-tools', exe));
    list.push('C:\\platform-tools\\adb.exe', path.join(home, 'platform-tools', exe), path.join(home, 'Downloads', 'platform-tools', exe));
  } else if (platform === 'darwin') {
    list.push(path.join(home, 'Library', 'Android', 'sdk', 'platform-tools', exe), '/opt/homebrew/bin/adb', '/usr/local/bin/adb');
  } else list.push(path.join(home, 'Android', 'Sdk', 'platform-tools', exe), '/usr/bin/adb');
  list.push(exe); // on PATH
  return [...new Set(list)];
}

const run = (adb, args, { timeout = 60000, maxBuffer = 64 * 1024 * 1024 } = {}) => new Promise((resolve, reject) =>
  execFile(adb, args, { timeout, maxBuffer, windowsHide: true }, (err, stdout, stderr) => (err ? reject(Object.assign(err, { stderr })) : resolve(String(stdout)))));

let found = null;
async function findAdb() {
  if (found) return found;
  for (const c of adbCandidates()) {
    if (path.isAbsolute(c) && !fs.existsSync(c)) continue;
    try { await run(c, ['version'], { timeout: 8000 }); found = c; return c; } catch { /* next */ }
  }
  return '';
}

/** `adb devices -l` lines → [{serial, state, model}] */
function parseDevices(text) {
  return String(text).split(/\r?\n/).slice(1).map(l => l.trim()).filter(Boolean).map(l => {
    const [serial, state, ...rest] = l.split(/\s+/);
    const kv = Object.fromEntries(rest.map(x => x.split(':')).filter(p => p.length === 2));
    return { serial, state, model: (kv.model || '').replace(/_/g, ' '), device: kv.device || '' };
  }).filter(d => d.serial && d.state);
}

async function listDevices() {
  const adb = await findAdb();
  if (!adb) return { adb: '', devices: [] };
  try { return { adb, devices: parseDevices(await run(adb, ['devices', '-l'], { timeout: 15000 })) }; }
  catch { return { adb, devices: [] }; }
}

const MEDIA_DIRS = ['/sdcard/DCIM', '/sdcard/Pictures', '/sdcard/Download', '/sdcard/Movies', '/sdcard/Documents', '/sdcard/Recordings', '/sdcard/WhatsApp/Media', '/sdcard/Android/media/com.whatsapp/WhatsApp/Media'];
const MEDIA_EXT = /\.(jpe?g|png|gif|heic|heif|webp|mp4|mov|3gp|m4a|amr|aac|mp3|opus|ogg|wav|pdf)$/i;

/** Lines "size|mtime|path" from stat → media entries */
function parseMediaList(text) {
  return String(text).split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    const m = l.match(/^(\d+)\|(\d+)\|(.+)$/);
    if (!m || !MEDIA_EXT.test(m[3])) return null;
    const d = new Date(Number(m[2]) * 1000);
    const at = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
    const name = m[3].split('/').pop();
    const source = /screenshot/i.test(m[3]) ? 'screenshots' : /whatsapp/i.test(m[3]) ? 'WhatsApp' : /\/Download\//.test(m[3]) ? 'downloads' : /\/DCIM\//.test(m[3]) ? 'camera' : 'pictures';
    return { name, size: Number(m[1]), at, path: m[3], source, type: require('./phone-backup').mimeOf(name) };
  }).filter(Boolean);
}

// content://sms rows: "Row: 0 _id=1, address=+15551234567, date=1700000000000, type=1, body=Hello, there" (body last)
function parseSmsRows(text, { me = 'Me', names = new Map() } = {}) {
  const rows = String(text).split(/\r?\n(?=Row: \d+ )/);
  const threads = new Map();
  for (const r of rows) {
    const m = r.match(/^Row: \d+ _id=(\d+), thread_id=([^,]*), address=([^,]*), date=(\d+), type=(\d+), body=([\s\S]*)$/);
    if (!m) continue;
    const [, , thread, address, date, type, body] = m;
    const d = new Date(Number(date));
    const at = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
    const key = thread || address;
    const who = names.get(require('./phone-backup').phoneKey(address)) || address || 'Unknown';
    if (!threads.has(key)) threads.set(key, { address, who, messages: [] });
    threads.get(key).messages.push({ at, sender: type === '2' ? me : who, text: body === 'NULL' ? '' : body.replace(/\s+$/, ''), attachments: [] });
  }
  return [...threads.values()].map((t, i) => ({
    id: `c${i + 1}`, title: `Texts: ${t.who}`, kind: 'android', participants: [me, t.who], handles: [t.address],
    messages: t.messages.sort((a, b) => a.at.localeCompare(b.at))
  }));
}

/** Everything "Search a phone" needs from an Android phone over adb */
async function readDevice(serial, { me = 'Me' } = {}) {
  const adb = await findAdb();
  if (!adb) throw new Error('adb was not found. Install Android "SDK Platform-Tools" and try again.');
  const sh = (cmd, opts) => run(adb, ['-s', serial, 'shell', cmd], opts);
  const dirs = MEDIA_DIRS.map(d => `'${d}'`).join(' ');
  const listing = await sh(`find ${dirs} -type f 2>/dev/null | while read f; do stat -c '%s|%Y|%n' "$f" 2>/dev/null; done`, { timeout: 180000 }).catch(() => '');
  const media = parseMediaList(listing).sort((a, b) => b.at.localeCompare(a.at)).map((m, i) => ({ id: `m${i + 1}`, ...m }));
  let conversations = [], smsNote = '';
  try {
    const out = await sh(`content query --uri content://sms --projection _id:thread_id:address:date:type:body`, { timeout: 120000 });
    conversations = parseSmsRows(out, { me });
    if (!conversations.length) smsNote = 'No texts could be read over USB. Export them with the free "SMS Backup & Restore" app and use Evidence → Import messages.';
  } catch {
    smsNote = 'Android did not let this computer read the texts. Export them with the free "SMS Backup & Restore" app and use Evidence → Import messages.';
  }
  return { conversations, media, note: smsNote };
}

/** A file's bytes from the phone, as a stream */
async function pullFile(serial, phonePath) {
  const adb = await findAdb();
  if (!adb) throw new Error('adb was not found');
  if (!/^\/sdcard\//.test(phonePath) || /\.\.|['"`$\\]/.test(phonePath)) throw new Error('Not a phone media path');
  return spawn(adb, ['-s', serial, 'exec-out', `cat '${phonePath}'`], { windowsHide: true }).stdout;
}

module.exports = { adbCandidates, findAdb, parseDevices, listDevices, parseMediaList, parseSmsRows, readDevice, pullFile, MEDIA_DIRS };
