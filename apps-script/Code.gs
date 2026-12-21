/**
 * Family Expenses – Google Sheets backend (Google Apps Script)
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

const TABLES = {
  members:    { sheet: 'Members',    cols: ['id', 'name', 'color', 'deleted'] },
  groups:     { sheet: 'Groups',     cols: ['id', 'name', 'type', 'start_date', 'end_date', 'status', 'notes', 'deleted'] },
  categories: { sheet: 'Categories', cols: ['id', 'group_id', 'name', 'budget', 'sort', 'deleted'] },
  expenses:   { sheet: 'Expenses',   cols: ['id', 'date', 'amount', 'description', 'group_id', 'category_id', 'paid_by',
                                            'status', 'payment_method', 'notes', 'created_by', 'created_at', 'updated_at', 'deleted'] },
  pools:      { sheet: 'Pools',      cols: ['id', 'name', 'notes', 'status', 'deleted'] },
  // Money in/out of pools and loans between people.
  transfers:  { sheet: 'Money',      cols: ['id', 'date', 'type', 'amount', 'from_id', 'from_name', 'to_id', 'to_name',
                                            'notes', 'created_by', 'created_at', 'updated_at', 'deleted'] },
};
const TRANSFER_TYPES = ['contribution', 'loan', 'repayment', 'withdrawal'];
const SETTINGS_SHEET = 'Settings';
const NUMBER_COLS = ['amount', 'budget', 'sort'];
const DATE_COLS = ['date', 'start_date', 'end_date'];
// Kept as plain text so Sheets doesn't turn ids/dates into numbers or dates.
const TEXT_COLS = ['id', 'date', 'start_date', 'end_date', 'group_id', 'category_id', 'paid_by', 'created_by',
                   'created_at', 'updated_at', 'color', 'type', 'status', 'from_id', 'to_id'];

/* ------------------------------------------------------------------ */
/* ▶ RUN THIS ONE: creates the tabs and starter data. Safe to re-run.  */
/* ------------------------------------------------------------------ */
function setup() {
  const ss = getSS();
  Object.keys(TABLES).forEach(k => ensureSheet(ss, TABLES[k]));
  ensureSettingsSheet();

  // Starter data (placeholders – rename or delete them in the app).
  if (readTable(TABLES.members).length === 0) {
    [['m_abdullah', 'Abdullah', '#1f6f50'], ['m_razin', 'Razin', '#2f6fb5'], ['m_razeen', 'Razeen', '#c27a12']]
      .forEach(m => upsert('members', { id: m[0], name: m[1], color: m[2] }));
  }
  if (readTable(TABLES.groups).length === 0) {
    upsert('groups', { id: 'g_wedding', name: 'Wedding 2027', type: 'event', status: 'active' });
    upsert('groups', { id: 'g_razin', name: 'Razin personal', type: 'ongoing', status: 'active' });
    // Placeholder budgets in INR – change them in the app.
    [
      ['g_wedding', 'Catering', 600000], ['g_wedding', 'Auditorium', 300000], ['g_wedding', 'Decoration', 150000],
      ['g_wedding', 'Clothing & jewellery', 250000], ['g_wedding', 'Photography', 120000], ['g_wedding', 'Invitations', 30000],
      ['g_razin', 'Petrol', 6000], ['g_razin', 'Electricity', 3000], ['g_razin', 'Groceries', 8000],
      ['g_razin', 'Home items', 4000], ['g_razin', 'Phone & internet', 1500],
    ].forEach((c, i) => upsert('categories', { id: 'c_' + (i + 1), group_id: c[0], name: c[1], budget: c[2], sort: i }));
  }
  ensureSheet(ss, TABLES.pools);
  ensureSheet(ss, TABLES.transfers);
  if (readTable(TABLES.pools).length === 0) {
    upsert('pools', { id: 'p_family', name: 'Family pool', notes: '', status: 'active' });
  }
  const settings = readSettings();
  if (!settings.currency) saveSetting('currency', 'INR');

  const blank = ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);

  const msg = 'Family Expenses is set up in "' + ss.getName() + '": ' +
    ['Members', 'Groups', 'Categories', 'Expenses', 'Pools', 'Money', 'Settings'].filter(n => ss.getSheetByName(n)).join(', ');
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
  const ss = getSS();
  if (ss.getSheetByName('Members') && ss.getSheetByName('Money')) return;
  withLock(() => { if (!getSS().getSheetByName('Members') || !getSS().getSheetByName('Money')) setup(); });
}

/* ------------------------------------------------------------------ */
/* HTTP entry points                                                   */
/* ------------------------------------------------------------------ */

/** Open the Web App URL in a browser to check the connection. */
function doGet() {
  try {
    const ss = getSS();
    const all = ['Members', 'Groups', 'Categories', 'Expenses', 'Pools', 'Money', 'Settings'];
    const tabs = all.filter(n => ss.getSheetByName(n));
    return json({
      ok: true,
      result: 'Family Expenses API is running. Use the app to connect.',
      sheet: ss.getName(),
      tabs_found: tabs,
      setup_done: tabs.length === all.length,
      version: 2,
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
      case 'ping':        return json({ ok: true, result: { ok: true } });
      case 'getAll':      return json({ ok: true, result: getAll() });
      case 'save':        return json({ ok: true, result: withLock(() => upsert(p.table, p.record)) });
      case 'remove':      return json({ ok: true, result: withLock(() => softDelete(p.table, p.id)) });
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
/* Reads                                                               */
/* ------------------------------------------------------------------ */

function getAll() {
  const out = {};
  Object.keys(TABLES).forEach(key => {
    out[key] = readTable(TABLES[key]).filter(r => !r.deleted);
  });
  out.settings = readSettings();
  out.settings.sheet_url = getSS().getUrl();
  return out;
}

function readTable(t) {
  const sh = sheetFor(t);
  const values = sh.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0].map(String);
  return values.slice(1)
    .filter(row => row[headers.indexOf('id')] !== '')
    .map(row => rowToObj(headers, row));
}

function rowToObj(headers, row) {
  const tz = Session.getScriptTimeZone();
  const o = {};
  headers.forEach((h, i) => {
    if (!h) return;
    let v = row[i];
    if (v instanceof Date) {
      v = DATE_COLS.indexOf(h) >= 0 ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : v.toISOString();
    }
    if (NUMBER_COLS.indexOf(h) >= 0) v = v === '' ? 0 : Number(v) || 0;
    if (h === 'deleted') v = v === true || String(v).toUpperCase() === 'TRUE';
    o[h] = v;
  });
  return o;
}

function readSettings() {
  const sh = getSS().getSheetByName(SETTINGS_SHEET);
  const out = {};
  if (!sh) return out;
  sh.getDataRange().getValues().slice(1).forEach(r => { if (r[0] !== '') out[String(r[0])] = r[1]; });
  return out;
}

/* ------------------------------------------------------------------ */
/* Writes                                                              */
/* ------------------------------------------------------------------ */

function upsert(key, rec, allowDelete) {
  const t = TABLES[key];
  if (!t) throw new Error('Unknown table: ' + key);
  if (!rec || !rec.id) throw new Error('Record is missing an id.');

  const sh = sheetFor(t);
  const values = sh.getDataRange().getValues();
  const headers = values[0].map(String);
  const idCol = headers.indexOf('id');
  let rowIdx = -1;
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][idCol]) === String(rec.id)) { rowIdx = i; break; }
  }

  const current = rowIdx > 0 ? rowToObj(headers, values[rowIdx]) : {};
  const clean = sanitize(key, rec, t.cols);
  if (!allowDelete) clean.deleted = false;
  const merged = Object.assign({}, current, clean);
  const now = new Date().toISOString();
  if (headers.indexOf('updated_at') >= 0) merged.updated_at = now;
  if (headers.indexOf('created_at') >= 0 && !current.created_at) merged.created_at = clean.created_at || now;

  if (key === 'expenses' && !merged.deleted) validateExpense(merged);
  if (key === 'transfers' && !merged.deleted) validateTransfer(merged);

  const row = headers.map(h => (merged[h] === undefined || merged[h] === null) ? '' : merged[h]);
  if (rowIdx > 0) sh.getRange(rowIdx + 1, 1, 1, headers.length).setValues([row]);
  else sh.appendRow(row);
  return merged;
}

function softDelete(key, id) {
  return upsert(key, { id: id, deleted: true }, true);
}

function sanitize(key, rec, cols) {
  const out = {};
  cols.forEach(c => {
    if (!(c in rec)) return;
    let v = rec[c];
    if (NUMBER_COLS.indexOf(c) >= 0) v = Number(v) || 0;
    else if (c === 'deleted') v = v === true;
    else {
      v = String(v == null ? '' : v).trim().slice(0, 1000);
      if (/^[=+@]/.test(v)) v = "'" + v; // never let user text become a formula
    }
    out[c] = v;
  });
  return out;
}

function validateExpense(e) {
  if (!(Number(e.amount) > 0)) throw new Error('Amount must be more than 0.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(e.date))) throw new Error('Date must be YYYY-MM-DD.');
  if (!e.group_id) throw new Error('Expense needs a group.');
  if (!e.paid_by) throw new Error('Expense needs a payer.');
}

function validateTransfer(t) {
  if (TRANSFER_TYPES.indexOf(t.type) < 0) throw new Error('Unknown money entry type.');
  if (!(Number(t.amount) > 0)) throw new Error('Amount must be more than 0.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(t.date))) throw new Error('Date must be YYYY-MM-DD.');
  if (!t.from_id && !t.from_name) throw new Error('Say who the money came from.');
  if (!t.to_id && !t.to_name) throw new Error('Say who the money went to.');
  if (t.from_id && t.from_id === t.to_id) throw new Error('From and to must be different.');
}

function saveSetting(key, value) {
  if (!key) throw new Error('Missing setting key.');
  const sh = getSS().getSheetByName(SETTINGS_SHEET) || ensureSettingsSheet();
  const values = sh.getDataRange().getValues();
  const v = String(value == null ? '' : value).slice(0, 200);
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][0]) === key) { sh.getRange(i + 1, 2).setValue(v); return { key: key, value: v }; }
  }
  sh.appendRow([key, v]);
  return { key: key, value: v };
}

/* ------------------------------------------------------------------ */
/* Setup                                                               */
/* ------------------------------------------------------------------ */

function sheetFor(t) {
  const ss = getSS();
  return ss.getSheetByName(t.sheet) || ensureSheet(ss, t);
}

function ensureSheet(ss, t) {
  const sh = ss.getSheetByName(t.sheet) || ss.insertSheet(t.sheet);
  const lastCol = sh.getLastColumn();
  const existing = lastCol ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
  const headers = existing.filter(String).length ? existing : [];
  t.cols.forEach(c => { if (headers.indexOf(c) < 0) headers.push(c); });
  sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  sh.setFrozenRows(1);
  headers.forEach((h, i) => {
    if (TEXT_COLS.indexOf(h) >= 0) sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@');
  });
  return sh;
}

function ensureSettingsSheet() {
  const ss = getSS();
  let sh = ss.getSheetByName(SETTINGS_SHEET);
  if (!sh) {
    sh = ss.insertSheet(SETTINGS_SHEET);
    sh.getRange(1, 1, 1, 2).setValues([['key', 'value']]).setFontWeight('bold');
    sh.appendRow(['currency', 'INR']);
    sh.setFrozenRows(1);
  }
  return sh;
}
