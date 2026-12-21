// App state, local cache and the write queue. Every change is applied on the
// device first, then sent to the sheet in order; if the phone is offline the
// queue waits and is retried when the connection comes back.
import { makeBackend, ApiError } from './api.js';

const K = { config: 'fe.config', cache: 'fe.cache', queue: 'fe.queue' };
const TABLES = ['members', 'groups', 'categories', 'expenses', 'pools', 'transfers'];

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const keep = (k, v) => localStorage.setItem(k, JSON.stringify(v));

function normalize(data = {}) {
  const s = { settings: { ...(data.settings || {}) } };
  for (const t of TABLES) {
    s[t] = (Array.isArray(data[t]) ? data[t] : []).filter((r) => r && r.id && !r.deleted).map((r) => ({ ...r }));
  }
  for (const e of s.expenses) { e.amount = Number(e.amount) || 0; e.date = String(e.date || '').slice(0, 10); }
  for (const c of s.categories) { c.budget = Number(c.budget) || 0; c.sort = Number(c.sort) || 0; }
  for (const t of s.transfers) { t.amount = Number(t.amount) || 0; t.date = String(t.date || '').slice(0, 10); }
  return s;
}

function applyOp(state, op) {
  if (op.op === 'setting') { state.settings[op.key] = op.value; return; }
  const list = state[op.table];
  const i = list.findIndex((r) => r.id === (op.op === 'save' ? op.record.id : op.id));
  if (op.op === 'remove') { if (i >= 0) list.splice(i, 1); return; }
  if (i >= 0) list[i] = { ...list[i], ...op.record }; else list.push({ ...op.record });
}

export const store = {
  config: load(K.config, {}),
  state: normalize(load(K.cache, {})),
  queue: load(K.queue, []),
  sync: { status: 'idle', message: '' }, // idle | syncing | ok | offline | error
  listeners: new Set(),
  flushing: false,

  on(fn) { this.listeners.add(fn); },
  emit() { this.listeners.forEach((fn) => fn()); },
  persist() { keep(K.cache, this.state); keep(K.queue, this.queue); },
  setSync(status, message = '') { this.sync = { status, message }; this.emit(); },

  setConfig(patch) {
    this.config = { ...this.config, ...patch };
    keep(K.config, this.config);
  },

  /** Switch to a different backend; local data from the old one is dropped. */
  connect(patch) {
    this.setConfig(patch);
    this.state = normalize({});
    this.queue = [];
    this.persist();
  },

  forgetDevice() {
    Object.values(K).forEach((k) => localStorage.removeItem(k));
    this.config = {}; this.state = normalize({}); this.queue = [];
  },

  async test(config) {
    return makeBackend(config).call('ping');
  },

  async refresh() {
    if (!this.config.mode) return;
    await this.flush();
    if (this.queue.length) return; // still offline; keep local data
    this.setSync('syncing');
    try {
      const data = await makeBackend(this.config).call('getAll');
      this.state = normalize(data);
      this.persist();
      this.setSync('ok');
    } catch (e) { this.fail(e); }
  },

  enqueue(op) {
    applyOp(this.state, op);
    this.queue.push(op);
    this.persist();
    this.emit();
    this.flush();
  },

  save(table, record) {
    record = { ...record, updated_at: new Date().toISOString() };
    this.enqueue({ op: 'save', table, record });
    return record;
  },
  remove(table, id) { this.enqueue({ op: 'remove', table, id }); },
  setSetting(key, value) { this.enqueue({ op: 'setting', key, value }); },

  async flush() {
    if (this.flushing || !this.queue.length || !this.config.mode) return;
    this.flushing = true;
    this.setSync('syncing');
    const backend = makeBackend(this.config);
    try {
      while (this.queue.length) {
        const op = this.queue[0];
        const action = op.op === 'setting' ? 'saveSetting' : op.op;
        try {
          await backend.call(action, op);
        } catch (e) {
          if (!(e instanceof ApiError) || e.kind !== 'rejected') throw e;
          // The sheet refused this change (e.g. bad data): drop it so the queue isn't stuck.
          this.queue.shift(); this.persist();
          this.onRejected?.(e.message);
          continue;
        }
        this.queue.shift();
        this.persist();
      }
      this.setSync('ok');
    } catch (e) {
      this.fail(e);
    } finally {
      this.flushing = false;
      this.emit();
    }
  },

  fail(e) {
    const kind = e instanceof ApiError ? e.kind : 'network';
    this.setSync(kind === 'network' ? 'offline' : 'error', e.message || String(e));
  },
};
