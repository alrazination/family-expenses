// Pools and loans. Every money movement is one "transfer":
//   contribution: member or outside source -> pool
//   loan:         pool or member -> member (the borrower)
//   repayment:    member -> the pool or member they borrowed from
//   withdrawal:   pool -> member or outside (taken out, not a loan)
import { sum } from './calc.js';

export const TYPES = {
  contribution: { label: 'Put into pool', short: 'Put in' },
  loan: { label: 'Borrow', short: 'Borrowed' },
  repayment: { label: 'Repay', short: 'Repaid' },
  withdrawal: { label: 'Take out', short: 'Taken out' },
};

const EPS = 0.005;

// People outside the family have no id; they are identified by name ("ext:<name in lowercase>").
export const extKey = (name) => `ext:${String(name || '').trim().toLowerCase()}`;
export const isExt = (key) => String(key || '').startsWith('ext:');
export const fromKey = (t) => t.from_id || (t.from_name ? extKey(t.from_name) : '');
export const toKey = (t) => t.to_id || (t.to_name ? extKey(t.to_name) : '');

export function nameOf(state, id, fallback) {
  return state.members.find((m) => m.id === id)?.name
    || state.pools.find((p) => p.id === id)?.name
    || fallback || 'Unknown';
}

/** Display names for outside people, as last typed. */
export function outsideNames(state) {
  const map = new Map();
  for (const t of [...state.transfers].sort((a, b) => a.date.localeCompare(b.date))) {
    if (t.from_name && !t.from_id) map.set(extKey(t.from_name), t.from_name.trim());
    if (t.to_name && !t.to_id) map.set(extKey(t.to_name), t.to_name.trim());
  }
  return map;
}

export function keyName(state, key, names = outsideNames(state)) {
  return isExt(key) ? (names.get(key) || key.slice(4)) : nameOf(state, key);
}

export const isPool = (state, id) => state.pools.some((p) => p.id === id);

/** Who owes whom, netted per pair. Returns [{ debtor, creditor, debtorName, creditorName, amount }].
 *  debtor / creditor are member or pool ids, or "ext:<name>" for people outside the family. */
export function debts(state) {
  const owe = new Map(); // "debtor|creditor" -> amount
  const add = (d, c, amt) => { if (!d || !c) return; const k = `${d}|${c}`; owe.set(k, (owe.get(k) || 0) + amt); };
  for (const t of state.transfers) {
    if (t.type === 'loan') add(toKey(t), fromKey(t), t.amount);
    if (t.type === 'repayment') add(fromKey(t), toKey(t), -t.amount);
  }
  const names = outsideNames(state);
  const seen = new Set(); const out = [];
  for (const k of owe.keys()) {
    const [a, b] = k.split('|');
    const pair = [a, b].sort().join('|');
    if (seen.has(pair)) continue;
    seen.add(pair);
    const net = (owe.get(`${a}|${b}`) || 0) - (owe.get(`${b}|${a}`) || 0);
    if (net > EPS) out.push({ debtor: a, creditor: b, amount: net });
    else if (net < -EPS) out.push({ debtor: b, creditor: a, amount: -net });
  }
  return out
    .map((d) => ({ ...d, debtorName: keyName(state, d.debtor, names), creditorName: keyName(state, d.creditor, names) }))
    .sort((x, y) => y.amount - x.amount);
}

/** Outstanding amount debtor owes creditor (0 if none). */
export function owed(state, debtor, creditor) {
  return debts(state).find((d) => d.debtor === debtor && d.creditor === creditor)?.amount || 0;
}

export function poolStats(state, pool) {
  const T = state.transfers;
  const contributions = T.filter((t) => t.type === 'contribution' && t.to_id === pool.id);
  const loans = T.filter((t) => t.type === 'loan' && t.from_id === pool.id);
  const repaid = T.filter((t) => t.type === 'repayment' && t.to_id === pool.id);
  const takenOut = T.filter((t) => t.type === 'withdrawal' && t.from_id === pool.id);
  const putIn = sum(contributions);
  const lent = sum(loans);
  const back = sum(repaid);
  const out = sum(takenOut);

  const byContributor = new Map();
  for (const t of contributions) {
    const key = t.from_id || `ext:${(t.from_name || 'Other').trim().toLowerCase()}`;
    const o = byContributor.get(key) || { key, id: t.from_id, name: nameOf(state, t.from_id, t.from_name || 'Other'), total: 0 };
    o.total += t.amount;
    byContributor.set(key, o);
  }
  const contributors = [...byContributor.values()]
    .map((c) => ({ ...c, member: state.members.find((m) => m.id === c.id), share: putIn ? c.total / putIn : 0 }))
    .sort((a, b) => b.total - a.total);

  const poolExpenses = state.expenses.filter((e) => e.pool_id === pool.id);
  const spent = sum(poolExpenses.filter((e) => e.status !== 'pending'));
  const upcoming = sum(poolExpenses.filter((e) => e.status === 'pending'));

  const borrowers = debts(state).filter((d) => d.creditor === pool.id);
  const activity = T.filter((t) => t.to_id === pool.id || t.from_id === pool.id);

  return {
    pool, putIn, lent, repaid: back, takenOut: out, spent, upcoming, expenses: poolExpenses,
    balance: putIn - lent + back - out - spent,
    outstanding: sum(borrowers, (d) => d.amount),
    contributors, borrowers, activity,
  };
}

/** Money that people outside the family owe us, and that we owe them. */
export function outside(state) {
  const all = debts(state);
  const owedToUs = all.filter((d) => isExt(d.debtor) && !isExt(d.creditor));
  const weOwe = all.filter((d) => !isExt(d.debtor) && isExt(d.creditor));
  return { owedToUs, weOwe, owedTotal: sum(owedToUs, (d) => d.amount), oweTotal: sum(weOwe, (d) => d.amount) };
}

/** What one member owes and is owed (pools and people). */
export function memberPosition(state, memberId) {
  const all = debts(state);
  const owes = all.filter((d) => d.debtor === memberId);
  const owedBy = all.filter((d) => d.creditor === memberId);
  return { owes, owedBy, owesTotal: sum(owes, (d) => d.amount), owedTotal: sum(owedBy, (d) => d.amount) };
}
