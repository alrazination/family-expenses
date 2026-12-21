// Two backends with the same interface: the Google Apps Script web app, and a
// local demo that keeps everything in this browser (for trying the app out).
import { today, shiftMonth, thisMonth } from './util.js';

export class ApiError extends Error {
  constructor(message, kind) { super(message); this.kind = kind; } // kind: network | auth | rejected | config
}

export function makeBackend(config) {
  return config.mode === 'demo' ? demoBackend : remoteBackend(config);
}

function remoteBackend({ url, passcode }) {
  return {
    async call(action, payload = {}) {
      if (!url) throw new ApiError('No Google Sheet connected yet.', 'config');
      let res;
      try {
        // text/plain keeps this a "simple" request, so Apps Script needs no CORS preflight.
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action, passcode, payload }),
        });
      } catch {
        throw new ApiError('Could not reach the Google Sheet. You may be offline.', 'network');
      }
      if (!res.ok) throw new ApiError(`Google returned an error (${res.status}).`, 'network');
      let data;
      try { data = await res.json(); } catch {
        throw new ApiError('Unexpected reply. Check the Web App URL and that access is "Anyone".', 'config');
      }
      if (!data.ok) throw new ApiError(data.error || 'Request failed.', data.code === 'AUTH' ? 'auth' : 'rejected');
      return data.result;
    },
  };
}

/* ---------------- Demo backend (localStorage) ---------------- */

const DEMO_KEY = 'fe.demodb';
const TABLES = ['members', 'groups', 'categories', 'expenses', 'pools', 'transfers'];

function loadDemo() {
  try {
    const db = JSON.parse(localStorage.getItem(DEMO_KEY));
    if (db) {
      if (!db.pools || !db.transfers) Object.assign(db, seedMoney()); // demo data from an older version
      return db;
    }
  } catch { /* reseed */ }
  const db = seedDemo();
  localStorage.setItem(DEMO_KEY, JSON.stringify(db));
  return db;
}

export function resetDemo() { localStorage.removeItem(DEMO_KEY); }

const demoBackend = {
  async call(action, p = {}) {
    await new Promise((r) => setTimeout(r, 120));
    const db = loadDemo();
    const saveDb = () => localStorage.setItem(DEMO_KEY, JSON.stringify(db));
    const now = new Date().toISOString();
    switch (action) {
      case 'ping': return { ok: true };
      case 'getAll': {
        const out = { settings: { ...db.settings } };
        for (const t of TABLES) out[t] = db[t].filter((r) => !r.deleted);
        return out;
      }
      case 'save': case 'remove': {
        const list = db[p.table];
        if (!list) throw new ApiError('Unknown table', 'rejected');
        const id = action === 'save' ? p.record.id : p.id;
        const i = list.findIndex((r) => r.id === id);
        const rec = action === 'save' ? { ...p.record, deleted: false } : { deleted: true };
        const merged = { ...(i >= 0 ? list[i] : { id, created_at: now }), ...rec, updated_at: now };
        if (i >= 0) list[i] = merged; else list.push(merged);
        saveDb();
        return merged;
      }
      case 'saveSetting': db.settings[p.key] = p.value; saveDb(); return p;
      default: throw new ApiError('Unknown action', 'rejected');
    }
  },
};

function seedDemo() {
  const m = thisMonth();
  const prev = shiftMonth(m, -1);
  const day = (month, d) => `${month}-${String(Math.min(d, Number(today().slice(8)) || d)).padStart(2, '0')}`;
  const members = [
    { id: 'm_abdullah', name: 'Abdullah', color: '#1f6f50' },
    { id: 'm_razin', name: 'Razin', color: '#2f6fb5' },
    { id: 'm_razeen', name: 'Razeen', color: '#c27a12' },
  ];
  const groups = [
    { id: 'g_wedding', name: 'Wedding 2027', type: 'event', status: 'active', start_date: '', end_date: '', notes: '' },
    { id: 'g_razin', name: 'Razin personal', type: 'ongoing', status: 'active' },
  ];
  const cats = [
    ['c_cater', 'g_wedding', 'Catering', 600000], ['c_audi', 'g_wedding', 'Auditorium', 300000],
    ['c_decor', 'g_wedding', 'Decoration', 150000], ['c_cloth', 'g_wedding', 'Clothing & jewellery', 250000],
    ['c_photo', 'g_wedding', 'Photography', 120000], ['c_invite', 'g_wedding', 'Invitations', 30000],
    ['c_petrol', 'g_razin', 'Petrol', 6000], ['c_elec', 'g_razin', 'Electricity', 3000],
    ['c_groc', 'g_razin', 'Groceries', 8000], ['c_items', 'g_razin', 'Home items', 4000],
    ['c_phone', 'g_razin', 'Phone & internet', 1500],
  ].map(([id, group_id, name, budget], sort) => ({ id, group_id, name, budget, sort }));
  let n = 0;
  const e = (date, amount, description, group_id, category_id, paid_by, status = 'paid') =>
    ({ id: `e_demo${++n}`, date, amount, description, group_id, category_id, paid_by, status, payment_method: '', notes: '', created_by: paid_by });
  const expenses = [
    e(day(prev, 12), 350000, 'Catering advance', 'g_wedding', 'c_cater', 'm_abdullah'),
    e(day(m, 5), 300000, 'Catering balance', 'g_wedding', 'c_cater', 'm_abdullah', 'pending'),
    e(day(prev, 20), 300000, 'Auditorium booking', 'g_wedding', 'c_audi', 'm_abdullah'),
    e(day(m, 2), 85000, 'Stage flowers', 'g_wedding', 'c_decor', 'm_razin'),
    e(day(m, 3), 140000, 'Sherwani & saree', 'g_wedding', 'c_cloth', 'm_razeen'),
    e(day(m, 4), 60000, 'Photographer advance', 'g_wedding', 'c_photo', 'm_razin'),
    e(day(m, 6), 18000, 'Invitation cards', 'g_wedding', 'c_invite', 'm_razeen'),
    e(day(m, 1), 1800, 'Petrol', 'g_razin', 'c_petrol', 'm_razin'),
    e(day(m, 8), 2100, 'Petrol', 'g_razin', 'c_petrol', 'm_razin'),
    e(day(m, 12), 2400, 'Petrol', 'g_razin', 'c_petrol', 'm_razin'),
    e(day(m, 6), 2650, 'Electricity bill', 'g_razin', 'c_elec', 'm_razin'),
    e(day(m, 7), 3200, 'Groceries', 'g_razin', 'c_groc', 'm_razin'),
    e(day(m, 9), 1299, 'Bedsheet', 'g_razin', 'c_items', 'm_razin'),
    e(day(prev, 15), 5600, 'Petrol (month)', 'g_razin', 'c_petrol', 'm_razin'),
  ];
  // One wedding expense paid out of the family pool
  expenses.find((x) => x.description === 'Stage flowers').pool_id = 'p_family';
  return { members, groups, categories: cats, expenses, ...seedMoney(), settings: { currency: 'INR' } };
}

function seedMoney() {
  const m = thisMonth();
  const prev = shiftMonth(m, -1);
  const day = (month, d) => `${month}-${String(Math.min(d, Number(today().slice(8)) || d)).padStart(2, '0')}`;
  let n = 0;
  const t = (date, type, amount, from_id, to_id, notes = '', from_name = '', to_name = '') =>
    ({ id: `t_demo${++n}`, date, type, amount, from_id, from_name, to_id, to_name, notes, created_by: '' });
  return {
    pools: [{ id: 'p_family', name: 'Family pool', notes: 'Shared money for the wedding and emergencies', status: 'active' }],
    transfers: [
      t(day(prev, 2), 'contribution', 100000, 'm_abdullah', 'p_family'),
      t(day(prev, 3), 'contribution', 50000, 'm_razin', 'p_family'),
      t(day(prev, 5), 'contribution', 30000, 'm_razeen', 'p_family'),
      t(day(m, 1), 'contribution', 25000, '', 'p_family', 'Gift at engagement', 'Relatives'),
      t(day(prev, 20), 'loan', 20000, 'p_family', 'm_razeen', 'Bike repair'),
      t(day(m, 6), 'repayment', 5000, 'm_razeen', 'p_family'),
      t(day(m, 4), 'loan', 10000, 'm_abdullah', 'm_razin', 'Laptop'),
      t(day(m, 9), 'repayment', 3000, 'm_razin', 'm_abdullah'),
      t(day(prev, 25), 'loan', 15000, 'm_razin', '', 'Friend, for his shop', '', 'Ali'),
      t(day(m, 7), 'repayment', 5000, '', 'm_razin', '', 'Ali', ''),
      t(day(prev, 10), 'loan', 40000, 'm_abdullah', '', 'Cousin', '', 'Shameer'),
    ],
  };
}
