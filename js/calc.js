// Pure budget maths. Events have one-time budgets; ongoing groups have monthly budgets.
import { thisMonth } from './util.js';

export const isEvent = (g) => g.type === 'event';
export const isActive = (g) => g.status !== 'closed';
export const sum = (arr, f = (e) => e.amount) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);

export function statusOf(budget, used) {
  if (!(budget > 0)) return used > 0 ? 'nobudget' : 'empty';
  const r = used / budget;
  return r > 1 ? 'over' : r >= 0.8 ? 'warn' : 'ok';
}

export function categoriesOf(state, groupId) {
  return state.categories
    .filter((c) => c.group_id === groupId)
    .sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name));
}

export function scopeExpenses(state, group, month) {
  return state.expenses.filter((e) => e.group_id === group.id && (isEvent(group) || (e.date || '').startsWith(month)));
}

function catRow(cat, exps) {
  const paid = sum(exps.filter((e) => e.status !== 'pending'));
  const pending = sum(exps.filter((e) => e.status === 'pending'));
  const budget = Number(cat.budget) || 0;
  const used = paid + pending;
  return { cat, budget, paid, pending, used, remaining: budget - used, status: statusOf(budget, used), count: exps.length };
}

export function byPerson(state, exps) {
  const total = sum(exps);
  const map = new Map();
  for (const e of exps) {
    const k = e.pool_id || e.paid_by || ''; // paid from a pool: the pool paid, not the person
    const o = map.get(k) || { id: k, paid: 0, pending: 0 };
    if (e.status === 'pending') o.pending += Number(e.amount) || 0;
    else o.paid += Number(e.amount) || 0;
    map.set(k, o);
  }
  return [...map.values()]
    .map((o) => {
      const member = state.members.find((m) => m.id === o.id);
      const pool = (state.pools || []).find((p) => p.id === o.id);
      return { ...o, member, pool, name: member?.name || pool?.name || 'Unknown', total: o.paid + o.pending, share: total ? (o.paid + o.pending) / total : 0 };
    })
    .sort((a, b) => b.total - a.total);
}

export function groupSummary(state, group, month = thisMonth()) {
  const cats = categoriesOf(state, group.id);
  const exps = scopeExpenses(state, group, month);
  const rows = cats.map((c) => catRow(c, exps.filter((e) => e.category_id === c.id)));
  const ids = new Set(cats.map((c) => c.id));
  const other = exps.filter((e) => !ids.has(e.category_id));
  if (other.length) rows.push(catRow({ id: '', name: 'Uncategorised', budget: 0 }, other));
  const budget = sum(rows, (r) => r.budget);
  const paid = sum(rows, (r) => r.paid);
  const pending = sum(rows, (r) => r.pending);
  const used = paid + pending;
  return {
    group, month, rows, expenses: exps, budget, paid, pending, used,
    remaining: budget - used, status: statusOf(budget, used), byPerson: byPerson(state, exps),
  };
}

/** Everything for one calendar month: monthly budgets plus every expense dated that month. */
export function monthOverview(state, month = thisMonth()) {
  const ongoing = state.groups.filter((g) => !isEvent(g) && isActive(g));
  const groups = ongoing.map((g) => groupSummary(state, g, month));
  const budget = sum(groups, (s) => s.budget);
  const used = sum(groups, (s) => s.used);
  const pending = sum(groups, (s) => s.pending);
  const all = state.expenses.filter((e) => (e.date || '').startsWith(month));
  return {
    month, groups, budget, used, pending, remaining: budget - used, status: statusOf(budget, used),
    all, allTotal: sum(all), byPerson: byPerson(state, all),
  };
}

/** Categories at 80%+ of budget in active groups (this month for ongoing groups). */
export function alerts(state, month = thisMonth()) {
  const out = [];
  for (const g of state.groups.filter(isActive)) {
    for (const r of groupSummary(state, g, month).rows) {
      if (r.budget > 0 && (r.status === 'over' || r.status === 'warn')) out.push({ group: g, ...r, ratio: r.used / r.budget });
    }
  }
  return out.sort((a, b) => b.ratio - a.ratio);
}
