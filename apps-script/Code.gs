/**
 * Family Expenses – Google Sheets storage (Google Apps Script)
 *
 * This script is general-purpose storage: it doesn't know about expenses or loans.
 * When the app saves a new kind of record or a new field, the matching tab and
 * column are created here automatically. So new app features do NOT need
 * this script to be updated.
 *
 * IMPORTANT: paste this into the sheet's own script editor
 * (open the Google Sheet > Extensions > Apps Script), not script.google.com.
 *
 * 1. Change FAMILY_PASSCODE below to something only your family knows.
 * 2. Make sure `setup` is selected in the toolbar next to Run, press Run,
 *    and allow access. (The app also runs it automatically on first connect.)
 * 3. Deploy > New deployment > Web app
 *      Execute as: Me
 *      Who has access: Anyone
 *    Copy the Web app URL into the app's Settings.
 */

const FAMILY_PASSCODE = 'change-me';

const SCRIPT_VERSION = 3;
const SETTINGS_SHEET = 'Settings';
// Friendly tab names for the app's tables. Any other table gets a tab named after it.
const SHEET_NAMES = {
  members: 'Members', groups: 'Groups', categories: 'Categories', expenses: 'Expenses',
  pools: 'Pools', transfers: 'Money',
};
const TABLE_RE = /^[a-z][a-z0-9_]{0,30}$/;
const FIELD_RE = /^[a-z][a-z0-9_]{0,40}$/;
const MAX_FIELDS = 60;

/* ------------------------------------------------------------------ */
/* ▶ RUN THIS ONE: creates the starter tabs and data. Safe to re-run.  */
/* ------------------------------------------------------------------ */
function setup() {
  const ss = getSS();
  ensureSettingsSheet();

  // Starter data (placeholders – rename or delete them in the app).
  if (readTable('members').length === 0) {
    [['m_abdullah', 'Abdullah', '#1f6f50'], ['m_razin', 'Razin', '#2f6fb5'], ['m_razeen', 'Razeen', '#c27a12']]
      .forEach(m => upsert('members', { id: m[0], name: m[1], color: m[2] }));
  }
  if (readTable('groups').length === 0) {
    upsert('groups', { id: 'g_wedding', name: 'Wedding 2027', type: 'event', status: 'active', start_date: '', end_date: '', notes: '' });
    upsert('groups', { id: 'g_razin', name: 'Razin personal', type: 'ongoing', status: 'active', start_date: '', end_date: '', notes: '' });
    // Placeholder budgets in INR – change them in the app.
    [
      ['g_wedding', 'Catering', 600000], ['g_wedding', 'Auditorium', 300000], ['g_wedding', 'Decoration', 150000],
      ['g_wedding', 'Clothing & jewellery', 250000], ['g_wedding', 'Photography', 120000], ['g_wedding', 'Invitations', 30000],
      ['g_razin', 'Petrol', 6000], ['g_razin', 'Electricity', 3000], ['g_razin', 'Groceries', 8000],
      ['g_razin', 'Home items', 4000], ['g_razin', 'Phone & internet', 1500],
    ].forEach((c, i) => upsert('categories', { id: 'c_' + (i + 1), group_id: c[0], name: c[1], budget: c[2], sort: i }));
  }
  if (readTable('pools').length === 0) {
    upsert('pools', { id: 'p_family', name: 'Family pool', notes: '', status: 'active' });
  }
  const settings = readSettings();
  if (!settings.currency) saveSetting('currency', 'INR');

  const blank = ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);

  const msg = 'Family Expenses is set up in "' + ss.getName() + '": ' + tableSheets().map(s => s.getName()).join(', ');
  console.log(msg);
  try { ss.toast(msg, 'Family Expenses', 8); } catch (e) { /* no sheet window open */ }
  return msg;
}

/** Adds a "Family Expenses" menu to the sheet, so setup can also be run from there. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Family Expenses').addItem('Set up / repair sheet', 'setup').addToUi();
}

function getSS() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('This script is not attached to a Google Sheet. Open your sheet, go to Extensions > Apps Script, and paste the code there.');
  return ss;
}

/** Runs setup automatically the first time the app connects. */
function ensureSetup() {
  if (getSS().getSheetByName('Members')) return;
  withLock(() => { if (!getSS().getSheetByName('Members')) setup(); });
}

/* ------------------------------------------------------------------ */
/* HTTP entry points                                                   */
/* ------------------------------------------------------------------ */

/** Open the Web App URL in a browser to check the connection. */
function doGet() {
  try {
    const ss = getSS();
    return json({
      ok: true,
      result: 'Family Expenses API is running. Use the app to connect.',
      version: SCRIPT_VERSION,
      sheet: ss.getName(),
      tabs_found: tableSheets().map(s => s.getName()),
      setup_done: !!ss.getSheetByName('Members'),
      passcode_set: FAMILY_PASSCODE !== 'change-me',
    });
  } catch (err) {
    return json({ ok: false, error: String((err && err.message) || err) });
  }
}

function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (FAMILY_PASSCODE === 'change-me') {
      return json({ ok: false, code: 'AUTH', error: 'Set FAMILY_PASSCODE in Code.gs, then deploy a new version.' });
    }
    if (String(req.passcode || '') !== String(FAMILY_PASSCODE)) {
      return json({ ok: false, code: 'AUTH', error: 'Wrong passcode.' });
    }
    ensureSetup();
    const p = req.payload || {};
    switch (req.action) {
      case 'ping':        return json({ ok: true, result: { ok: true, version: SCRIPT_VERSION } });
      case 'getAll':      return json({ ok: true, result: getAll() });
      case 'save':        return json({ ok: true, result: withLock(() => upsert(p.table, p.record)) });
      case 'remove':      return json({ ok: true, result: withLock(() => upsert(p.table, { id: p.id, deleted: true }, true)) });
      case 'saveSetting': return json({ ok: true, result: withLock(() => saveSetting(p.key, p.value)) });
      default:            return json({ ok: false, error: 'Unknown action: ' + req.action });
    }
  } catch (err) {
    return json({ ok: false, error: String((err && err.message) || err) });
  }
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ------------------------------------------------------------------ */
/* Tables: one tab per table, first row = field names, column A = id   */
/* ------------------------------------------------------------------ */

function sheetNameFor(table) {
  if (!TABLE_RE.test(String(table || ''))) throw new Error('Bad table name: ' + table);
  return SHEET_NAMES[table] || (table.charAt(0).toUpperCase() + table.slice(1));
}

function tableFor(sheetName) {
  for (const k in SHEET_NAMES) if (SHEET_NAMES[k] === sheetName) return k;
  const t = sheetName.charAt(0).toLowerCase() + sheetName.slice(1);
  return TABLE_RE.test(t) ? t : null;
}

/** Tabs that hold app tables: their first header cell is "id". */
function tableSheets() {
  return getSS().getSheets().filter(sh => {
    if (sh.getName() === SETTINGS_SHEET || sh.getLastColumn() < 1) return false;
    return String(sh.getRange(1, 1).getValue()) === 'id' && tableFor(sh.getName());
  });
}

function getAll() {
  const out = {};
  tableSheets().forEach(sh => {
    out[tableFor(sh.getName())] = readSheet(sh).filter(r => !r.deleted);
  });
  out.settings = readSettings();
  out.settings.sheet_url = getSS().getUrl();
  out.settings.script_version = SCRIPT_VERSION;
  return out;
}

function readTable(table) {
  const sh = getSS().getSheetByName(sheetNameFor(table));
  return sh ? readSheet(sh) : [];
}

function readSheet(sh) {
  const values = sh.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0].map(String);
  return values.slice(1).filter(row => row[0] !== '').map(row => rowToObj(headers, row));
}

function rowToObj(headers, row) {
  const tz = Session.getScriptTimeZone();
  const o = {};
  headers.forEach((h, i) => {
    if (!h) return;
    let v = row[i];
    if (v instanceof Date) v = /date$/.test(h) ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : v.toISOString();
    if (h === 'deleted') v = v === true || String(v).toUpperCase() === 'TRUE';
    o[h] = v;
  });
  return o;
}

/** Insert or update one record by id. New tabs and columns are added as needed. */
function upsert(table, rec, allowDelete) {
  if (!rec || typeof rec !== 'object' || !rec.id) throw new Error('Record is missing an id.');
  const clean = sanitize(rec);
  if (!allowDelete) clean.deleted = false;
  const now = new Date().toISOString();
  clean.updated_at = now;

  const ss = getSS();
  const name = sheetNameFor(table);
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, 1).setValues([['id']]);
    sh.setFrozenRows(1);
  }

  // Add any new fields as new columns at the end.
  let headers = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
  const wanted = ['created_at'].concat(Object.keys(clean));
  const missing = wanted.filter((k, i) => headers.indexOf(k) < 0 && wanted.indexOf(k) === i);
  if (headers.length + missing.length > MAX_FIELDS) throw new Error('Too many fields.');
  if (missing.length) {
    sh.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]);
    missing.forEach((k, i) => {
      const v = clean[k];
      // ids, dates and words stay plain text so Sheets doesn't turn them into numbers or dates
      if (k === 'created_at' || typeof v === 'string') sh.getRange(1, headers.length + i + 1, sh.getMaxRows(), 1).setNumberFormat('@');
    });
    headers = headers.concat(missing);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }

  const ids = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => String(r[0])) : [];
  const idx = ids.indexOf(String(clean.id));
  const current = idx >= 0 ? rowToObj(headers, sh.getRange(idx + 2, 1, 1, headers.length).getValues()[0]) : {};
  const merged = Object.assign({}, current, clean);
  if (!current.created_at) merged.created_at = clean.created_at || now;

  const row = headers.map(h => (merged[h] === undefined || merged[h] === null) ? '' : merged[h]);
  if (idx >= 0) sh.getRange(idx + 2, 1, 1, headers.length).setValues([row]);
  else sh.appendRow(row);
  return merged;
}

/** Keep only simple values with safe names, and never let text become a formula. */
function sanitize(rec) {
  const out = {};
  Object.keys(rec).forEach(k => {
    if (!FIELD_RE.test(k)) return;
    let v = rec[k];
    if (typeof v === 'number') { out[k] = isFinite(v) ? v : 0; return; }
    if (typeof v === 'boolean') { out[k] = v; return; }
    if (v === null || v === undefined) { out[k] = ''; return; }
    if (typeof v === 'object') v = JSON.stringify(v);
    v = String(v).trim().slice(0, 2000);
    if (/^[=+@]/.test(v)) v = "'" + v;
    out[k] = v;
  });
  out.id = String(rec.id).slice(0, 64);
  return out;
}

/* ------------------------------------------------------------------ */
/* Settings: a simple key / value tab                                  */
/* ------------------------------------------------------------------ */

function readSettings() {
  const sh = getSS().getSheetByName(SETTINGS_SHEET);
  const out = {};
  if (!sh) return out;
  sh.getDataRange().getValues().slice(1).forEach(r => { if (r[0] !== '') out[String(r[0])] = r[1]; });
  return out;
}

function saveSetting(key, value) {
  if (!key || !FIELD_RE.test(String(key))) throw new Error('Bad setting name.');
  const sh = getSS().getSheetByName(SETTINGS_SHEET) || ensureSettingsSheet();
  const values = sh.getDataRange().getValues();
  let v = String(value == null ? '' : value).slice(0, 500);
  if (/^[=+@]/.test(v)) v = "'" + v;
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][0]) === key) { sh.getRange(i + 1, 2).setValue(v); return { key: key, value: v }; }
  }
  sh.appendRow([key, v]);
  return { key: key, value: v };
}

function ensureSettingsSheet() {
  const ss = getSS();
  let sh = ss.getSheetByName(SETTINGS_SHEET);
  if (!sh) {
    sh = ss.insertSheet(SETTINGS_SHEET);
    sh.getRange(1, 1, 1, 2).setValues([['key', 'value']]).setFontWeight('bold');
    sh.getRange('B:B').setNumberFormat('@');
    sh.setFrozenRows(1);
  }
  return sh;
}
