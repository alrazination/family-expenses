import { $, $$, esc, uid, today, thisMonth, shiftMonth, monthLabel, dateLabel, money, setCurrency, currencySymbol, PALETTE, toast } from './util.js';
import * as calc from './calc.js';
import { store } from './store.js';
import { resetDemo } from './api.js';
import * as M from './money.js';

const view = $('#view');
const S = () => store.state;
const LAST = 'fe.last'; // last used group/category on this device

/* ------------------------------------------------------------------ */
/* Small render helpers                                                */
/* ------------------------------------------------------------------ */

const memberById = (id) => S().members.find((m) => m.id === id);
const groupById = (id) => S().groups.find((g) => g.id === id);
const catById = (id) => S().categories.find((c) => c.id === id);
const activeGroups = () => S().groups.filter(calc.isActive).sort(groupOrder);
function groupOrder(a, b) { return (calc.isEvent(b) - calc.isEvent(a)) || a.name.localeCompare(b.name); }

function bar(budget, used, status) {
  const w = budget > 0 ? Math.min(100, (used / budget) * 100) : (used > 0 ? 100 : 0);
  return `<div class="bar ${status}" role="presentation"><span style="width:${w.toFixed(1)}%"></span></div>`;
}

function remainingText(r) {
  if (!(r.budget > 0)) return '<span class="muted">No budget set</span>';
  return r.remaining >= 0
    ? `<span class="${r.status === 'warn' ? 'warn-t' : 'ok-t'}">${money(r.remaining)} left</span>`
    : `<span class="over-t">${money(-r.remaining)} over</span>`;
}

const avatar = (m) => `<span class="avatar" style="--c:${esc(m?.color || '#8a8a8a')}" aria-hidden="true">${esc((m?.name || '?').trim().charAt(0).toUpperCase())}</span>`;
const typeBadge = (g) => `<span class="badge ${calc.isEvent(g) ? 'event' : 'monthly'}">${calc.isEvent(g) ? 'Event' : 'Monthly'}</span>`;

function expenseRow(e, { showGroup = true } = {}) {
  const c = catById(e.category_id); const g = groupById(e.group_id); const m = memberById(e.paid_by);
  const pool = e.pool_id ? S().pools.find((p) => p.id === e.pool_id) : null;
  const sub = [c?.name || 'Uncategorised', showGroup ? g?.name : null].filter(Boolean).join(' · ');
  return `<button class="row" data-action="edit-expense" data-id="${esc(e.id)}">
    ${pool ? `<span class="avatar pool" aria-hidden="true">${ICON.pool}</span>` : avatar(m)}
    <span class="row-main"><span class="row-title">${esc(e.description || c?.name || 'Expense')}</span>
      <span class="row-sub">${esc(sub)}</span></span>
    <span class="row-end"><span class="amt">${money(e.amount)}</span>
      ${e.status === 'pending' ? '<span class="badge pending">Pending</span>' : `<span class="row-sub">${esc(pool ? pool.name : (m?.name || ''))}</span>`}</span>
  </button>`;
}

function expenseList(list, opts) {
  if (!list.length) return `<p class="empty">No expenses yet.</p>`;
  const sorted = [...list].sort((a, b) => b.date.localeCompare(a.date) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  let out = ''; let last = null;
  for (const e of sorted) {
    if (e.date !== last) { out += `${last === null ? '' : '</div>'}<h4 class="day">${esc(dateLabel(e.date))}</h4><div class="list">`; last = e.date; }
    out += expenseRow(e, opts);
  }
  return out + '</div>';
}

function personRows(rows) {
  if (!rows.length) return `<p class="empty">Nothing paid yet.</p>`;
  return `<div class="list">${rows.map((p) => `
    <a class="row" href="${p.pool ? `#/pool/${encodeURIComponent(p.id)}` : `#/expenses?person=${encodeURIComponent(p.id)}`}">
      ${p.pool ? `<span class="avatar pool" aria-hidden="true">${ICON.pool}</span>` : avatar(p.member)}
      <span class="row-main"><span class="row-title">${esc(p.name)}</span>
        <span class="share"><span style="width:${(p.share * 100).toFixed(1)}%;background:${esc(p.member?.color || (p.pool ? 'var(--accent)' : '#888'))}"></span></span></span>
      <span class="row-end"><span class="amt">${money(p.total)}</span>
        <span class="row-sub">${Math.round(p.share * 100)}%</span>${p.pending ? `<span class="row-sub">${money(p.pending)} pending</span>` : ''}</span>
    </a>`).join('')}</div>`;
}

function monthSwitch(month, base) {
  const next = shiftMonth(month, 1);
  return `<div class="month-switch">
    <a class="icon-btn" href="${base}month=${shiftMonth(month, -1)}" aria-label="Previous month">‹</a>
    <strong>${esc(monthLabel(month))}</strong>
    <a class="icon-btn ${next > thisMonth() ? 'disabled' : ''}" href="${base}month=${next}" aria-label="Next month">›</a>
  </div>`;
}

function statBlock(s, label = 'Budget') {
  return `<div class="stats">
    <div><span class="k">${label}</span><span class="v">${s.budget > 0 ? money(s.budget) : '—'}</span></div>
    <div><span class="k">Spent</span><span class="v">${money(s.used - s.pending)}</span></div>
    <div><span class="k">Pending</span><span class="v">${money(s.pending)}</span></div>
  </div>`;
}

function heroRemaining(s) {
  if (!(s.budget > 0)) return `<div class="hero-num">${money(s.used)}</div><div class="hero-sub">spent · no budget set</div>`;
  const over = s.remaining < 0;
  return `<div class="hero-num ${over ? 'over-t' : ''}">${money(Math.abs(s.remaining))}</div>
    <div class="hero-sub">${over ? 'over budget' : 'left to spend'} · ${Math.round((s.used / s.budget) * 100)}% used</div>
    ${bar(s.budget, s.used, s.status)}`;
}

/* ------------------------------------------------------------------ */
/* Views                                                               */
/* ------------------------------------------------------------------ */

function homeView() {
  const month = thisMonth();
  const mo = calc.monthOverview(S(), month);
  const events = S().groups.filter((g) => calc.isEvent(g) && calc.isActive(g)).map((g) => calc.groupSummary(S(), g));
  const al = calc.alerts(S(), month).slice(0, 5);
  const me = memberById(store.config.me);
  const recent = [...S().expenses].sort((a, b) => b.date.localeCompare(a.date) || String(b.created_at || '').localeCompare(String(a.created_at || ''))).slice(0, 5);

  return `
  <p class="hello">${me ? `Hi ${esc(me.name)}` : 'Welcome'} · ${esc(monthLabel(month))}</p>

  <section class="card hero">
    <div class="card-head"><h2>Monthly budget</h2><a href="#/groups" class="link">Budgets</a></div>
    ${heroRemaining(mo)}
    ${statBlock(mo)}
    ${mo.groups.length ? `<div class="mini-groups">${mo.groups.map((g) => `
      <a href="#/group/${esc(g.group.id)}" class="mini">
        <span>${esc(g.group.name)}</span><span class="muted">${money(g.used)}${g.budget > 0 ? ` / ${money(g.budget)}` : ''}</span>
        ${bar(g.budget, g.used, g.status)}</a>`).join('')}</div>` : ''}
  </section>

  ${al.length ? `<section class="card">
    <div class="card-head"><h2>Needs attention</h2></div>
    <div class="list">${al.map((a) => `
      <a class="row" href="#/group/${esc(a.group.id)}">
        <span class="dot ${a.status}"></span>
        <span class="row-main"><span class="row-title">${esc(a.cat.name)}</span><span class="row-sub">${esc(a.group.name)}</span></span>
        <span class="row-end">${remainingText(a)}<span class="row-sub">${Math.round(a.ratio * 100)}% used</span></span>
      </a>`).join('')}</div>
  </section>` : ''}

  ${events.length ? `<section>
    <div class="section-head"><h2>Events</h2></div>
    <div class="cards">${events.map((s) => {
      const top = s.byPerson[0];
      return `<a class="card event-card" href="#/group/${esc(s.group.id)}">
        <div class="card-head"><h3>${esc(s.group.name)}</h3>${s.status === 'over' ? '<span class="badge over">Over</span>' : ''}</div>
        <div class="ev-nums"><span class="big">${money(s.used)}</span><span class="muted">of ${s.budget > 0 ? money(s.budget) : 'no budget'}</span></div>
        ${bar(s.budget, s.used, s.status)}
        <div class="ev-foot"><span>${remainingText(s)}</span>${top ? `<span class="muted">Most paid: ${esc(top.name)}</span>` : ''}</div>
      </a>`;
    }).join('')}</div>
  </section>` : ''}

  ${homeMoneyCard()}

  <section class="card">
    <div class="card-head"><h2>Who paid this month</h2><span class="muted">${money(mo.allTotal)}</span></div>
    ${personRows(mo.byPerson)}
  </section>

  <section class="card">
    <div class="card-head"><h2>Recent</h2><a class="link" href="#/expenses">See all</a></div>
    ${recent.length ? `<div class="list">${recent.map((e) => expenseRow(e)).join('')}</div>` : `<p class="empty">Tap <b>+</b> to add your first expense.</p>`}
  </section>`;
}

function homeMoneyCard() {
  const pools = S().pools.filter((p) => p.status !== 'closed');
  const me = store.config.me;
  const pos = M.memberPosition(S(), me);
  if (!pools.length && !pos.owes.length && !pos.owedBy.length) return '';
  const line = (d, mine) => `<div><span>${mine ? `You owe ${esc(d.creditorName)}` : `${esc(d.debtorName)} owes you`}</span><span class="${mine ? 'over-t' : 'ok-t'}">${money(d.amount)}</span></div>`;
  return `<section class="card">
    <div class="card-head"><h2>Money</h2><a class="link" href="#/money">Open</a></div>
    ${pools.length ? `<div class="kv">${pools.map((p) => `<a href="#/pool/${esc(p.id)}"><span>${esc(p.name)}</span><strong>${money(M.poolStats(S(), p).balance)}</strong></a>`).join('')}</div>` : ''}
    ${pos.owes.length || pos.owedBy.length ? `<div class="kv divided">${pos.owes.map((d) => line(d, true)).join('')}${pos.owedBy.map((d) => line(d, false)).join('')}</div>` : ''}
  </section>`;
}

const filters = { q: '', person: '', group: '', month: '' };

function expensesView(r) {
  if (r.query.has('person')) filters.person = r.query.get('person');
  if (r.query.has('group')) filters.group = r.query.get('group');
  const months = [...new Set(S().expenses.map((e) => e.date.slice(0, 7)))].sort().reverse();
  const opt = (v, label, sel) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(label)}</option>`;
  return `
  <div class="filters">
    <input id="f-q" class="input" type="search" placeholder="Search expenses" value="${esc(filters.q)}" autocomplete="off">
    <div class="filter-row">
      <select id="f-person" class="input">${opt('', 'Everyone', filters.person)}${S().members.map((m) => opt(m.id, m.name, filters.person)).join('')}${S().pools.map((p) => opt(p.id, `${p.name} (pool)`, filters.person)).join('')}</select>
      <select id="f-group" class="input">${opt('', 'All groups', filters.group)}${[...S().groups].sort(groupOrder).map((g) => opt(g.id, g.name, filters.group)).join('')}</select>
      <select id="f-month" class="input">${opt('', 'All time', filters.month)}${months.map((m) => opt(m, monthLabel(m, true), filters.month)).join('')}</select>
    </div>
  </div>
  <div id="exp-results">${expenseResults()}</div>`;
}

function expenseResults() {
  const q = filters.q.trim().toLowerCase();
  const list = S().expenses.filter((e) => {
    if (filters.person && (e.pool_id || e.paid_by) !== filters.person) return false;
    if (filters.group && e.group_id !== filters.group) return false;
    if (filters.month && !e.date.startsWith(filters.month)) return false;
    if (q) {
      const hay = [e.description, e.notes, catById(e.category_id)?.name, groupById(e.group_id)?.name, memberById(e.paid_by)?.name].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  return `<div class="total-line"><span>${list.length} expense${list.length === 1 ? '' : 's'}</span><strong>${money(calc.sum(list))}</strong></div>
    ${expenseList(list)}`;
}

function groupsView() {
  const all = [...S().groups].sort(groupOrder);
  const card = (g) => {
    const s = calc.groupSummary(S(), g);
    return `<a class="card group-card" href="#/group/${esc(g.id)}">
      <div class="card-head"><h3>${esc(g.name)}</h3>${typeBadge(g)}</div>
      <div class="ev-nums"><span class="big">${money(s.used)}</span><span class="muted">of ${s.budget > 0 ? money(s.budget) : 'no budget'}${calc.isEvent(g) ? '' : ' this month'}</span></div>
      ${bar(s.budget, s.used, s.status)}
      <div class="ev-foot"><span>${remainingText(s)}</span><span class="muted">${s.rows.length} categor${s.rows.length === 1 ? 'y' : 'ies'}</span></div>
    </a>`;
  };
  const active = all.filter(calc.isActive); const closed = all.filter((g) => !calc.isActive(g));
  return `
  <p class="lead">Events have one total budget. Ongoing groups (like Household or Vehicle) have a budget that resets every month.</p>
  <button class="btn primary block" data-action="new-group">+ New event or group</button>
  <div class="cards">${active.map(card).join('') || '<p class="empty">No groups yet.</p>'}</div>
  ${closed.length ? `<div class="section-head"><h2>Closed</h2></div><div class="cards">${closed.map(card).join('')}</div>` : ''}`;
}

function groupView(r) {
  const g = groupById(r.id);
  if (!g) return `<p class="empty">This group no longer exists. <a href="#/groups">Back to budgets</a></p>`;
  const month = r.query.get('month') || thisMonth();
  const s = calc.groupSummary(S(), g, month);
  return `
  <section class="card hero">
    <div class="card-head"><div class="title-line"><h2>${esc(g.name)}</h2>${typeBadge(g)}${calc.isActive(g) ? '' : '<span class="badge">Closed</span>'}</div>
      <button class="icon-btn" data-action="edit-group" data-id="${esc(g.id)}" aria-label="Edit group">${ICON.edit}</button></div>
    ${calc.isEvent(g) ? (g.start_date || g.end_date ? `<p class="muted small">${esc([g.start_date, g.end_date].filter(Boolean).join(' → '))}</p>` : '') : monthSwitch(month, `#/group/${encodeURIComponent(g.id)}?`)}
    ${heroRemaining(s)}
    ${statBlock(s, calc.isEvent(g) ? 'Total budget' : 'Monthly budget')}
  </section>

  <section class="card">
    <div class="card-head"><h2>By category</h2><button class="link" data-action="new-category" data-group="${esc(g.id)}">+ Add</button></div>
    ${s.rows.length ? `<div class="list">${s.rows.map((row) => `
      <button class="row cat-row" ${row.cat.id ? `data-action="edit-category" data-id="${esc(row.cat.id)}"` : 'disabled'}>
        <span class="row-main"><span class="row-title">${esc(row.cat.name)}</span>
          ${bar(row.budget, row.used, row.status)}
          <span class="row-sub">${money(row.used)}${row.budget > 0 ? ` of ${money(row.budget)}` : ''}${row.pending ? ` · ${money(row.pending)} pending` : ''}</span></span>
        <span class="row-end">${remainingText(row)}</span>
      </button>`).join('')}</div>` : `<p class="empty">Add categories (e.g. Catering, Venue) and give each a budget.</p>`}
  </section>

  <section class="card">
    <div class="card-head"><h2>Who paid</h2><span class="muted">${money(s.used)}</span></div>
    ${personRows(s.byPerson)}
  </section>

  <section>
    <div class="section-head"><h2>Expenses</h2><button class="link" data-action="new-expense" data-group="${esc(g.id)}">+ Add here</button></div>
    ${expenseList(s.expenses, { showGroup: false })}
  </section>`;
}

function peopleView(r) {
  const month = r.query.get('month') || thisMonth();
  const mo = calc.monthOverview(S(), month);
  return `
  ${monthSwitch(month, '#/people?')}
  <div class="cards">${S().members.map((m) => {
    const mine = mo.all.filter((e) => e.paid_by === m.id && !e.pool_id);
    const allTime = calc.sum(S().expenses.filter((e) => e.paid_by === m.id && !e.pool_id));
    const byGroup = new Map();
    for (const e of mine) byGroup.set(e.group_id, (byGroup.get(e.group_id) || 0) + e.amount);
    const groupsList = [...byGroup.entries()].sort((a, b) => b[1] - a[1]);
    return `<section class="card">
      <div class="card-head"><div class="title-line">${avatar(m)}<h3>${esc(m.name)}${m.id === store.config.me ? ' <span class="muted small">(you)</span>' : ''}</h3></div>
        <a class="link" href="#/expenses?person=${encodeURIComponent(m.id)}">Expenses</a></div>
      <div class="ev-nums"><span class="big">${money(calc.sum(mine))}</span><span class="muted">paid in ${esc(monthLabel(month, true))}</span></div>
      ${groupsList.length ? `<div class="kv">${groupsList.map(([gid, amt]) => `<div><span>${esc(groupById(gid)?.name || 'Other')}</span><span>${money(amt)}</span></div>`).join('')}</div>` : '<p class="empty small">Nothing this month.</p>'}
      <p class="muted small">All time: ${money(allTime)}</p>
      ${(() => {
        const pos = M.memberPosition(S(), m.id);
        if (!pos.owes.length && !pos.owedBy.length) return '';
        return `<div class="kv divided">${pos.owes.map((d) => `<div><span>Owes ${esc(d.creditorName)}</span><span class="over-t">${money(d.amount)}</span></div>`).join('')}${pos.owedBy.map((d) => `<div><span>${esc(d.debtorName)} owes</span><span class="ok-t">${money(d.amount)}</span></div>`).join('')}</div>`;
      })()}
    </section>`;
  }).join('') || '<p class="empty">Add family members in Settings.</p>'}</div>`;
}

function settingsView() {
  const c = store.config;
  const st = S().settings;
  return `
  <section class="card">
    <div class="card-head"><h2>You are</h2></div>
    <p class="muted small">Used as the default "Paid by" on this device.</p>
    <div class="chips">${S().members.map((m) => `<button class="chip-btn ${m.id === c.me ? 'on' : ''}" style="--c:${esc(m.color)}" data-action="set-me" data-id="${esc(m.id)}">${esc(m.name)}</button>`).join('')}</div>
  </section>

  <section class="card">
    <div class="card-head"><h2>Family members</h2><button class="link" data-action="new-member">+ Add</button></div>
    <div class="list">${S().members.map((m) => `<button class="row" data-action="edit-member" data-id="${esc(m.id)}">${avatar(m)}<span class="row-main"><span class="row-title">${esc(m.name)}</span></span><span class="row-end muted">Edit</span></button>`).join('')}</div>
  </section>

  <section class="card">
    <div class="card-head"><h2>Currency</h2></div>
    <form class="inline-form" data-form="currency">
      <input class="input" name="currency" value="${esc(st.currency || '')}" placeholder="e.g. LKR, INR, AED, USD" maxlength="8" autocapitalize="characters">
      <button class="btn" type="submit">Save</button>
    </form>
    <p class="muted small">Use a 3-letter currency code. Shared with the whole family.</p>
  </section>

  <section class="card">
    <div class="card-head"><h2>Connection</h2><span class="badge">${c.mode === 'demo' ? 'Demo data' : 'Google Sheet'}</span></div>
    ${c.mode === 'demo'
      ? `<p class="muted small">You're using demo data stored only in this browser.</p>`
      : `<p class="muted small break">${esc(c.url || '')}</p>
         ${st.sheet_url ? `<a class="btn block" href="${esc(st.sheet_url)}" target="_blank" rel="noopener">Open the Google Sheet</a>` : ''}`}
    <p class="muted small">Status: ${esc(syncText())}</p>
    ${c.mode === 'remote' && st.sheet_url && !(Number(st.script_version) >= 3) ? `<p class="warn-box">Your Google script is an older version. Update it once more (see README, "Updating"). After that, new app features won't need script updates.</p>` : ''}
    <div class="btn-row">
      <button class="btn" data-action="sync">Sync now</button>
      <button class="btn" data-action="change-connection">${c.mode === 'demo' ? 'Connect Google Sheet' : 'Change connection'}</button>
      ${c.mode === 'demo' ? '<button class="btn ghost danger" data-action="reset-demo">Reset demo data</button>' : ''}
    </div>
  </section>

  <section class="card">
    <div class="card-head"><h2>App</h2></div>
    ${installPrompt ? '<button class="btn primary block" data-action="install">Install on this device</button>' : `<p class="muted small">To install: on iPhone tap Share → <b>Add to Home Screen</b>. On Android open the browser menu → <b>Install app</b>.</p>`}
    <button class="btn ghost danger block" data-action="forget">Remove data from this device</button>
  </section>`;
}

/* ------------------------------------------------------------------ */
/* Money: pools and loans                                              */
/* ------------------------------------------------------------------ */

const poolById = (id) => S().pools.find((p) => p.id === id);
const activePools = () => S().pools.filter((p) => p.status !== 'closed');
const partyName = (id, name) => M.nameOf(S(), id, name);
const partyAvatar = (id, name) => {
  const m = memberById(id);
  if (m) return avatar(m);
  if (poolById(id)) return `<span class="avatar pool" aria-hidden="true">${ICON.pool}</span>`;
  return avatar({ name: name || '?', color: '#8a8a8a' });
};

function transferText(t) {
  const from = esc(partyName(t.from_id, t.from_name));
  const to = esc(partyName(t.to_id, t.to_name));
  switch (t.type) {
    case 'contribution': return { who: t.from_id || t.from_name, whoId: t.from_id, title: `${from} put in`, sub: `into ${to}` };
    case 'loan': return { who: t.to_name, whoId: t.to_id, title: `${to} borrowed`, sub: `from ${from}` };
    case 'repayment': return { who: t.from_name, whoId: t.from_id, title: `${from} paid back`, sub: `to ${to}` };
    default: return { who: t.to_name, whoId: t.to_id, title: `Taken out of ${from}`, sub: `to ${to}` };
  }
}

function transferRow(t) {
  const x = transferText(t);
  const sign = t.type === 'contribution' || t.type === 'repayment' ? 'in' : 'out';
  return `<button class="row" data-action="edit-money" data-id="${esc(t.id)}">
    ${partyAvatar(x.whoId, x.who)}
    <span class="row-main"><span class="row-title">${x.title}</span>
      <span class="row-sub">${x.sub}${t.notes ? ` · ${esc(t.notes)}` : ''}</span></span>
    <span class="row-end"><span class="amt ${sign}">${money(t.amount)}</span><span class="badge t-${t.type}">${M.TYPES[t.type]?.short || ''}</span></span>
  </button>`;
}

function transferList(list) {
  if (!list.length) return '<p class="empty">Nothing recorded yet.</p>';
  const sorted = [...list].sort((a, b) => b.date.localeCompare(a.date) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  let out = ''; let last = null;
  for (const t of sorted) {
    if (t.date !== last) { out += `${last === null ? '' : '</div>'}<h4 class="day">${esc(dateLabel(t.date))}</h4><div class="list">`; last = t.date; }
    out += transferRow(t);
  }
  return out + '</div>';
}

function repayAttrs(d) {
  const side = (key, name, dir) => (M.isExt(key)
    ? `data-${dir}="${OTHER}" data-${dir}-name="${esc(name)}"`
    : `data-${dir}="${esc(key)}"`);
  return `${side(d.debtor, d.debtorName, 'from')} ${side(d.creditor, d.creditorName, 'to')} data-amount="${d.amount}"`;
}

function debtRows(list, { empty = 'Nobody owes anything. 🎉' } = {}) {
  if (!list.length) return `<p class="empty">${empty}</p>`;
  return `<div class="list">${list.map((d) => `
    <div class="row static">
      ${partyAvatar(d.debtor, d.debtorName)}
      <span class="row-main"><span class="row-title">${esc(d.debtorName)} owes ${esc(d.creditorName)}</span>
        ${poolById(d.debtor) ? '' : `<button class="link small-link" data-action="repay" ${repayAttrs(d)}>Record repayment</button>`}</span>
      <span class="row-end"><span class="amt">${money(d.amount)}</span></span>
    </div>`).join('')}</div>`;
}

function moneyView() {
  const pools = [...S().pools].sort((a, b) => (a.status === 'closed') - (b.status === 'closed') || a.name.localeCompare(b.name));
  const all = M.debts(S());
  const between = all.filter((d) => memberById(d.debtor) && memberById(d.creditor));
  const out = M.outside(S());
  const recent = [...S().transfers].sort((a, b) => b.date.localeCompare(a.date) || String(b.created_at || '').localeCompare(String(a.created_at || ''))).slice(0, 8);
  return `
  <p class="lead">Pools are shared money that people put into and can borrow from. Loans between family members, and with people outside the family, are tracked here too.</p>
  <div class="btn-row two-btns">
    <button class="btn primary" data-action="new-money">+ Record money</button>
    <button class="btn" data-action="new-pool">+ New pool</button>
  </div>

  <div class="cards">${pools.map((p) => {
    const s = M.poolStats(S(), p);
    return `<a class="card pool-card" href="#/pool/${esc(p.id)}">
      <div class="card-head"><div class="title-line"><span class="avatar pool" aria-hidden="true">${ICON.pool}</span><h3>${esc(p.name)}</h3></div>${p.status === 'closed' ? '<span class="badge">Closed</span>' : ''}</div>
      <div class="ev-nums"><span class="big ${s.balance < 0 ? 'over-t' : ''}">${money(s.balance)}</span><span class="muted">in the pool</span></div>
      <div class="kv">
        <div><span>Put in</span><span>${money(s.putIn)}</span></div>
        ${s.spent ? `<div><span>Spent on expenses</span><span>${money(s.spent)}</span></div>` : ''}
        <div><span>Lent out, not yet repaid</span><span>${money(s.outstanding)}</span></div>
        ${s.takenOut ? `<div><span>Taken out</span><span>${money(s.takenOut)}</span></div>` : ''}
      </div>
      ${s.contributors.length ? `<div class="stack-bar">${s.contributors.map((c) => `<span style="width:${(c.share * 100).toFixed(1)}%;background:${esc(c.member?.color || '#9a9a9a')}" title="${esc(c.name)}"></span>`).join('')}</div>
        <p class="muted small">${s.contributors.slice(0, 4).map((c) => `${esc(c.name)} ${Math.round(c.share * 100)}%`).join(' · ')}</p>` : ''}
    </a>`;
  }).join('') || '<p class="empty">No pools yet. Create one to start collecting money together.</p>'}</div>

  <section class="card">
    <div class="card-head"><h2>Between family members</h2></div>
    ${debtRows(between)}
  </section>

  <section class="card">
    <div class="card-head"><h2>Others owe us</h2><span class="ok-t">${money(out.owedTotal)}</span></div>
    ${debtRows(out.owedToUs, { empty: 'Nobody outside the family owes us anything.' })}
    <button class="btn block" data-action="new-money" data-type="loan" data-to="${OTHER}">+ We lent money to someone</button>
  </section>

  ${out.weOwe.length ? `<section class="card">
    <div class="card-head"><h2>We owe others</h2><span class="over-t">${money(out.oweTotal)}</span></div>
    ${debtRows(out.weOwe)}
  </section>` : ''}

  <section>
    <div class="section-head"><h2>Recent</h2></div>
    ${transferList(recent)}
  </section>`;
}

function poolView(r) {
  const p = poolById(r.id);
  if (!p) return '<p class="empty">This pool no longer exists. <a href="#/money">Back to Money</a></p>';
  const s = M.poolStats(S(), p);
  return `
  <section class="card hero">
    <div class="card-head"><div class="title-line"><h2>${esc(p.name)}</h2>${p.status === 'closed' ? '<span class="badge">Closed</span>' : ''}</div>
      <button class="icon-btn" data-action="edit-pool" data-id="${esc(p.id)}" aria-label="Edit pool">${ICON.edit}</button></div>
    ${p.notes ? `<p class="muted small">${esc(p.notes)}</p>` : ''}
    <div class="hero-num ${s.balance < 0 ? 'over-t' : ''}">${money(s.balance)}</div>
    <div class="hero-sub">in the pool now</div>
    <div class="stats">
      <div><span class="k">Put in</span><span class="v">${money(s.putIn)}</span></div>
      <div><span class="k">Spent</span><span class="v">${money(s.spent)}</span></div>
      <div><span class="k">Owed back</span><span class="v">${money(s.outstanding)}</span></div>
    </div>
    ${s.takenOut || s.upcoming ? `<div class="kv">${s.takenOut ? `<div><span>Taken out (not loans)</span><span>${money(s.takenOut)}</span></div>` : ''}${s.upcoming ? `<div><span>Pending expenses, not yet deducted</span><span class="warn-t">${money(s.upcoming)}</span></div>` : ''}</div>` : ''}
    <div class="btn-row pool-actions">
      <button class="btn" data-action="new-money" data-type="contribution" data-to="${esc(p.id)}">Put in</button>
      <button class="btn" data-action="new-money" data-type="loan" data-from="${esc(p.id)}">Borrow</button>
      <button class="btn" data-action="new-money" data-type="withdrawal" data-from="${esc(p.id)}">Take out</button>
    </div>
    <button class="btn block" data-action="new-expense" data-pool="${esc(p.id)}">+ Pay an expense from this pool</button>
  </section>

  <section class="card">
    <div class="card-head"><h2>Who put money in</h2><span class="muted">${money(s.putIn)}</span></div>
    ${s.contributors.length ? `<div class="list">${s.contributors.map((c) => `
      <div class="row static">${partyAvatar(c.id, c.name)}
        <span class="row-main"><span class="row-title">${esc(c.name)}</span>
          <span class="share"><span style="width:${(c.share * 100).toFixed(1)}%;background:${esc(c.member?.color || '#9a9a9a')}"></span></span></span>
        <span class="row-end"><span class="amt">${money(c.total)}</span><span class="row-sub">${Math.round(c.share * 100)}%</span></span>
      </div>`).join('')}</div>` : '<p class="empty">Nobody has put money in yet.</p>'}
  </section>

  <section class="card">
    <div class="card-head"><h2>Owes the pool</h2><span class="muted">${money(s.outstanding)}</span></div>
    ${debtRows(s.borrowers)}
  </section>

  <section>
    <div class="section-head"><h2>Expenses paid from this pool</h2><span class="muted">${money(s.spent + s.upcoming)}</span></div>
    ${s.expenses.length ? expenseList(s.expenses) : '<p class="empty">None yet. Choose this pool under "Paid from" when adding an expense.</p>'}
  </section>

  <section>
    <div class="section-head"><h2>Money in and out</h2></div>
    ${transferList(s.activity)}
  </section>`;
}

/* --------------- Money entry form --------------- */

const OTHER = '__other';

function partyChips(name, ids, selected, { other = false, otherName = '' } = {}) {
  const chips = ids.map((id) => radio(name, id, partyName(id), id === selected, memberById(id)?.color)).join('');
  const otherChip = other ? radio(name, OTHER, 'Someone else', selected === OTHER) : '';
  const otherInput = other
    ? `<input class="input other-name" name="${name === 'from_id' ? 'from_name' : 'to_name'}" list="outside-names" placeholder="Name (e.g. Ali, Relatives)" maxlength="80" autocomplete="off" value="${esc(otherName)}" ${selected === OTHER ? '' : 'hidden'}>`
    : '';
  return `<div class="chips">${chips}${otherChip}</div>${otherInput}`;
}

function moneyFields(type, v) {
  const members = S().members.map((m) => m.id);
  const pools = activePools().map((p) => p.id);
  const field = (label, html) => `<fieldset class="field"><legend>${label}</legend>${html}</fieldset>`;
  if (!pools.length && type !== 'loan' && type !== 'repayment') {
    return `<p class="muted">Create a pool first.</p><button type="button" class="btn" data-action="new-pool">+ New pool</button>`;
  }
  switch (type) {
    case 'contribution':
      return field('Into pool', partyChips('to_id', pools, v.to_id))
        + field('Who put it in', partyChips('from_id', members, v.from_id, { other: true, otherName: v.from_name }));
    case 'loan': {
      // Someone outside the family can borrow from us, or lend to one of us (not to each other).
      const outsider = v.to_id === OTHER;
      const lenders = [...pools, ...members.filter((id) => id !== v.to_id)];
      const from = lenders.includes(v.from_id) || (!outsider && v.from_id === OTHER) ? v.from_id : lenders[0];
      return field('Who is borrowing', partyChips('to_id', members, v.to_id, { other: true, otherName: v.to_name }))
        + field('Borrowing from', partyChips('from_id', lenders, from, { other: !outsider, otherName: v.from_name }));
    }
    case 'repayment': {
      const outsider = v.from_id === OTHER;
      const payer = outsider ? M.extKey(v.from_name) : v.from_id;
      const lenders = [...pools, ...members.filter((id) => id !== v.from_id)];
      const owedTo = M.debts(S()).find((d) => d.debtor === payer)?.creditor;
      let pick = v.to_id;
      let toName = v.to_name;
      if (!(lenders.includes(pick) || (!outsider && pick === OTHER))) {
        if (owedTo && M.isExt(owedTo) && !outsider) { pick = OTHER; toName = M.keyName(S(), owedTo); }
        else pick = lenders.includes(owedTo) ? owedTo : lenders[0];
      }
      return field('Who is paying back', partyChips('from_id', members, v.from_id, { other: true, otherName: v.from_name }))
        + field('Paying back to', partyChips('to_id', lenders, pick, { other: !outsider, otherName: toName }));
    }
    default:
      return field('From pool', partyChips('from_id', pools, v.from_id))
        + field('Given to', partyChips('to_id', members, v.to_id, { other: true, otherName: v.to_name }));
  }
}

function defaults(type, preset = {}) {
  const me = store.config.me || S().members[0]?.id || '';
  const pool = activePools()[0]?.id || '';
  const myDebt = M.debts(S()).find((d) => d.debtor === me);
  const base = {
    contribution: { from_id: me, to_id: pool },
    loan: { from_id: pool, to_id: me },
    repayment: myDebt && M.isExt(myDebt.creditor)
      ? { from_id: me, to_id: OTHER, to_name: myDebt.creditorName }
      : { from_id: me, to_id: myDebt?.creditor || pool },
    withdrawal: { from_id: pool, to_id: me },
  }[type];
  return { from_name: '', to_name: '', ...base, ...preset };
}

const keyOf = (id, name) => (id === OTHER ? (String(name || '').trim() ? M.extKey(name) : '') : id);
const labelOf = (id, name) => (id === OTHER ? (String(name || '').trim() || 'Someone') : partyName(id));

function moneyHint(form) {
  const d = Object.fromEntries(new FormData(form).entries());
  const fromK = keyOf(d.from_id, d.from_name); const toK = keyOf(d.to_id, d.to_name);
  const pool = poolById(d.from_id);
  if ((d.type === 'loan' || d.type === 'withdrawal') && pool) {
    return `${esc(pool.name)} has ${money(M.poolStats(S(), pool).balance)} available.`;
  }
  if (d.type === 'repayment' && fromK && toK) {
    const o = M.owed(S(), fromK, toK);
    return o > 0
      ? `${esc(labelOf(d.from_id, d.from_name))} owes ${esc(labelOf(d.to_id, d.to_name))} ${money(o)}. <button type="button" class="link" data-action="fill-amount" data-amount="${o}">Repay all</button>`
      : `${esc(labelOf(d.from_id, d.from_name))} doesn't owe ${esc(labelOf(d.to_id, d.to_name))} anything.`;
  }
  if (d.type === 'loan' && fromK && toK) {
    const o = M.owed(S(), toK, fromK);
    return o > 0 ? `${esc(labelOf(d.to_id, d.to_name))} already owes ${esc(labelOf(d.from_id, d.from_name))} ${money(o)}.` : '';
  }
  return '';
}

function moneyForm(existing, preset = {}) {
  if (!S().members.length) { toast('Add family members first (Settings).'); return; }
  const type0 = existing?.type || preset.type || (activePools().length ? 'contribution' : 'loan');
  const v0 = existing
    ? { ...existing, from_id: existing.from_id || (existing.from_name ? OTHER : ''), to_id: existing.to_id || (existing.to_name ? OTHER : '') }
    : defaults(type0, preset);
  const sym = currencySymbol();

  openSheet(existing ? 'Edit money entry' : 'Record money', `
    <fieldset class="field"><legend>What happened?</legend><div class="seg seg-4">
      ${Object.entries(M.TYPES).map(([k, t]) => radio('type', k, t.label, k === type0)).join('')}</div></fieldset>
    <label class="amount-field">${sym ? `<span class="cur">${esc(sym)}</span>` : ''}
      <input name="amount" inputmode="decimal" placeholder="0" value="${existing ? esc(existing.amount) : esc(preset.amount || '')}" autocomplete="off" autofocus aria-label="Amount"></label>
    <div id="money-fields" class="stack">${moneyFields(type0, v0)}</div>
    <datalist id="outside-names">${[...M.outsideNames(S()).values()].map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
    <p id="money-hint" class="hint"></p>
    <div class="two">
      <label class="field"><span>Date</span><input class="input" type="date" name="date" value="${esc(existing?.date || today())}"></label>
      <label class="field"><span>Note</span><input class="input" name="notes" maxlength="200" placeholder="Optional" value="${esc(existing?.notes || '')}"></label>
    </div>
    <div class="sheet-actions">
      ${existing ? `<button type="button" class="btn ghost danger" data-action="delete-money" data-id="${esc(existing.id)}">Delete</button>` : ''}
      <button class="btn primary grow" type="submit">${existing ? 'Save changes' : 'Save'}</button>
    </div>`, {
    change(ev) {
      const form = ev.target.form;
      const type = form.querySelector('input[name=type]:checked')?.value;
      if (ev.target.name === 'type') $('#money-fields').innerHTML = moneyFields(type, defaults(type));
      else if ((type === 'loan' && ev.target.name === 'to_id') || (type === 'repayment' && (ev.target.name === 'from_id' || ev.target.name === 'from_name'))) {
        // the person can't borrow from / repay themselves: rebuild the other list without them
        const d = Object.fromEntries(new FormData(form).entries());
        $('#money-fields').innerHTML = moneyFields(type, d);
      }
      $$('.other-name', form).forEach((inp) => {
        const sel = form.querySelector(`input[name=${inp.name === 'from_name' ? 'from_id' : 'to_id'}]:checked`);
        inp.hidden = sel?.value !== OTHER;
      });
      $('#money-hint').innerHTML = moneyHint(form);
    },
    submit(d) {
      const amount = Number(String(d.amount).replace(/,/g, ''));
      if (!(amount > 0)) { toast('Enter an amount more than 0.', 'bad'); return false; }
      const rec = {
        ...(existing || {}), id: existing?.id || uid('t_'), type: d.type, amount: Math.round(amount * 100) / 100,
        date: d.date || today(), notes: (d.notes || '').trim(),
        from_id: d.from_id === OTHER ? '' : (d.from_id || ''), from_name: d.from_id === OTHER ? (d.from_name || '').trim() : '',
        to_id: d.to_id === OTHER ? '' : (d.to_id || ''), to_name: d.to_id === OTHER ? (d.to_name || '').trim() : '',
        created_by: existing?.created_by || store.config.me || '',
      };
      if (d.from_id === OTHER && !rec.from_name) { toast('Type the name of the other person.', 'bad'); return false; }
      if (d.to_id === OTHER && !rec.to_name) { toast('Type the name of the other person.', 'bad'); return false; }
      if (!rec.from_id && !rec.from_name) { toast('Choose where the money came from.', 'bad'); return false; }
      if (!rec.to_id && !rec.to_name) { toast('Choose where the money went.', 'bad'); return false; }
      if (rec.from_id && rec.from_id === rec.to_id) { toast('From and to must be different.', 'bad'); return false; }

      // Warnings use the numbers without this entry, so editing doesn't count it twice.
      const others = { ...S(), transfers: S().transfers.filter((t) => t.id !== rec.id) };
      const pool = poolById(rec.from_id);
      if ((rec.type === 'loan' || rec.type === 'withdrawal') && pool) {
        const bal = M.poolStats(others, pool).balance;
        if (rec.amount > bal + 0.005 && !confirm(`${pool.name} only has ${money(bal)}. Save anyway?`)) return false;
      }
      if (rec.type === 'repayment') {
        const o = M.owed(others, M.fromKey(rec), M.toKey(rec));
        if (rec.amount > o + 0.005 && !confirm(`${labelOf(d.from_id, d.from_name)} only owes ${labelOf(d.to_id, d.to_name)} ${money(o)}. Save anyway?`)) return false;
      }
      if (!existing) rec.created_at = new Date().toISOString();
      store.save('transfers', rec);
      toast(existing ? 'Saved' : `${M.TYPES[rec.type].short} ${money(rec.amount)}`);
    },
  });
  $('#money-hint').innerHTML = moneyHint($('#sheet-form'));
}

function poolForm(p) {
  const isNew = !p;
  p = p || { id: '', name: '', notes: '', status: 'active' };
  const used = !isNew && S().transfers.some((t) => t.from_id === p.id || t.to_id === p.id);
  openSheet(isNew ? 'New pool' : 'Edit pool', `
    <label class="field"><span>Name</span><input class="input" name="name" required maxlength="80" value="${esc(p.name)}" placeholder="e.g. Family pool, Wedding fund" autofocus></label>
    <label class="field"><span>What is it for?</span><textarea class="input" name="notes" rows="2" maxlength="300">${esc(p.notes)}</textarea></label>
    ${isNew ? '' : `<fieldset class="field"><legend>Status</legend><div class="seg">${radio('status', 'active', 'Active', p.status !== 'closed')}${radio('status', 'closed', 'Closed', p.status === 'closed')}</div></fieldset>`}
    <div class="sheet-actions">
      ${isNew ? '' : `<button type="button" class="btn ghost danger" data-action="delete-pool" data-id="${esc(p.id)}" ${used ? 'data-blocked="1"' : ''}>Delete</button>`}
      <button class="btn primary grow" type="submit">${isNew ? 'Create pool' : 'Save'}</button>
    </div>`, {
    submit(d) {
      if (!d.name.trim()) return false;
      const rec = { ...p, id: p.id || uid('p_'), name: d.name.trim(), notes: (d.notes || '').trim(), status: d.status || p.status || 'active' };
      store.save('pools', rec);
      if (isNew) location.hash = `#/pool/${rec.id}`;
      toast(isNew ? 'Pool created' : 'Saved');
    },
  });
}

/* --------------- First run --------------- */

function welcomeView() {
  return `
  <div class="welcome">
    <div class="logo"><img src="icons/icon.svg" alt="" width="72" height="72"></div>
    <h1>Family Expenses</h1>
    <p class="lead">Track who paid for what, see the total for every event, and stay within budget.</p>
    <section class="card">
      <h2>Connect your Google Sheet</h2>
      <form data-form="connect" class="stack">
        <label class="field"><span>Web App URL</span>
          <input class="input" name="url" type="url" required placeholder="https://script.google.com/macros/s/…/exec" value="${esc(store.config.url || '')}"></label>
        <label class="field"><span>Family passcode</span>
          <input class="input" name="passcode" type="password" required autocomplete="current-password"></label>
        <button class="btn primary block" type="submit">Connect</button>
      </form>
      <p class="muted small">Setup takes about 10 minutes. The steps are in the README.</p>
    </section>
    <button class="btn ghost block" data-action="demo">Try it with demo data</button>
  </div>`;
}

function whoView() {
  return `<div class="welcome">
    <h1>Who are you?</h1>
    <p class="lead">This sets the default "Paid by" on this device. You can change it later.</p>
    <div class="who-grid">${S().members.map((m) => `<button class="who-btn" data-action="set-me" data-id="${esc(m.id)}">${avatar(m)}<span>${esc(m.name)}</span></button>`).join('')}</div>
    ${S().members.length ? '' : `<p class="empty">${store.sync.status === 'syncing' ? 'Loading…' : 'No family members found in the sheet.'}</p>`}
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Router                                                              */
/* ------------------------------------------------------------------ */

const ROUTES = {
  '': { title: 'Family Expenses', tab: 'home', render: homeView },
  expenses: { title: 'Expenses', tab: 'expenses', render: expensesView },
  groups: { title: 'Budgets', tab: 'groups', render: groupsView },
  group: { title: 'Budget', tab: 'groups', render: groupView, back: '#/groups' },
  people: { title: 'People', tab: 'people', render: peopleView },
  money: { title: 'Money', tab: 'money', render: moneyView },
  pool: { title: 'Pool', tab: 'money', render: poolView, back: '#/money' },
  settings: { title: 'Settings', tab: 'settings', render: settingsView },
};

function parseHash() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const [path, qs] = h.split('?');
  const [name, id] = path.split('/');
  return { name: name || '', id, query: new URLSearchParams(qs || '') };
}

let lastRoute = '';
function render() {
  setCurrency(S().settings.currency);
  renderSync();
  const app = $('#app');
  const r = parseHash();
  let route = ROUTES[r.name] || ROUTES[''];
  let html;
  const setup = !store.config.mode || !store.config.me;
  app.classList.toggle('setup', setup);
  if (!store.config.mode) { html = welcomeView(); route = { title: '' }; }
  else if (!store.config.me) { html = whoView(); route = { title: '' }; }
  else html = route.render(r);

  // keep focus/caret if a re-render happens while typing
  const active = document.activeElement;
  const focusId = active && view.contains(active) ? active.id : null;
  const caret = focusId && 'selectionStart' in active ? active.selectionStart : null;

  view.innerHTML = html;
  $('#title').textContent = route.title || 'Family Expenses';
  const back = $('#back');
  back.hidden = !route.back; if (route.back) back.href = route.back;
  $$('.tabbar a[data-tab]').forEach((a) => a.classList.toggle('on', a.dataset.tab === route.tab));
  const fab = $('#fab'); const moneyMode = route.tab === 'money';
  fab.dataset.mode = moneyMode ? 'money' : 'expense';
  fab.setAttribute('aria-label', moneyMode ? 'Record money' : 'Add expense');
  $('span', fab).textContent = moneyMode ? 'Record money' : 'Add expense';

  if (focusId) { const el = document.getElementById(focusId); if (el) { el.focus(); if (caret != null) try { el.setSelectionRange(caret, caret); } catch { /* not text */ } } }
  const key = location.hash;
  if (key !== lastRoute) { window.scrollTo(0, 0); lastRoute = key; }
}

function syncText() {
  const { status, message } = store.sync;
  const q = store.queue.length;
  if (status === 'syncing') return 'Syncing…';
  if (status === 'offline') return `Offline${q ? ` · ${q} change${q > 1 ? 's' : ''} waiting` : ''}`;
  if (status === 'error') return message || 'Sync problem';
  if (q) return `${q} change${q > 1 ? 's' : ''} waiting`;
  return status === 'ok' ? 'All saved' : 'Not synced yet';
}

function renderSync() {
  const el = $('#sync');
  const { status } = store.sync;
  el.dataset.status = store.queue.length && status === 'ok' ? 'offline' : status;
  el.title = syncText();
  $('.sync-label', el).textContent = status === 'syncing' ? 'Syncing' : status === 'offline' || store.queue.length ? (store.queue.length ? `${store.queue.length} waiting` : 'Offline') : status === 'error' ? 'Error' : 'Saved';
}

/* ------------------------------------------------------------------ */
/* Bottom sheet (dialog) forms                                         */
/* ------------------------------------------------------------------ */

const dlg = $('#sheet');
let onSubmit = null; let onChange = null;

function openSheet(title, body, { submit, change } = {}) {
  $('#sheet-title').textContent = title;
  $('#sheet-body').innerHTML = body;
  onSubmit = submit; onChange = change || null;
  dlg.showModal();
  const first = $('[autofocus]', dlg);
  if (first && matchMedia('(pointer:fine)').matches) first.focus();
}
function closeSheet() { dlg.close(); onSubmit = null; onChange = null; }

$('#sheet-form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (!onSubmit) return;
  const data = Object.fromEntries(new FormData(ev.target).entries());
  const ok = onSubmit(data);
  if (ok !== false) closeSheet();
});
$('#sheet-form').addEventListener('change', (ev) => onChange && onChange(ev));
dlg.addEventListener('click', (ev) => { if (ev.target === dlg) closeSheet(); }); // tap backdrop

const radio = (name, value, label, checked, color) => `<label class="chip"${color ? ` style="--c:${esc(color)}"` : ''}>
  <input type="radio" name="${name}" value="${esc(value)}" ${checked ? 'checked' : ''}><span>${esc(label)}</span></label>`;

function categoryChips(groupId, selected) {
  const cats = calc.categoriesOf(S(), groupId);
  if (!cats.length) return `<p class="muted small">No categories in this group yet. You can add them on the group's page.</p>`;
  const sel = cats.some((c) => c.id === selected) ? selected : (cats.length === 1 ? cats[0].id : '');
  return cats.map((c) => radio('category_id', c.id, c.name, c.id === sel)).join('');
}

function expenseForm(existing, preset = {}) {
  const last = JSON.parse(localStorage.getItem(LAST) || '{}');
  const groups = activeGroups();
  const e = existing || {
    id: '', amount: '', description: '', date: today(), status: 'paid', payment_method: '', notes: '',
    paid_by: store.config.me || S().members[0]?.id, pool_id: preset.pool || '',
    group_id: preset.group || (groupById(last.group) && calc.isActive(groupById(last.group)) ? last.group : groups[0]?.id),
    category_id: preset.group ? '' : last.category,
  };
  if (!groups.length) { toast('Create a group first (Budgets → New).'); location.hash = '#/groups'; return; }
  const groupChoices = existing && !groups.some((g) => g.id === e.group_id) && groupById(e.group_id) ? [...groups, groupById(e.group_id)] : groups;
  const poolChoices = S().pools.filter((p) => p.status !== 'closed' || p.id === e.pool_id);
  const sym = currencySymbol();
  // Pool balance without this expense, so editing doesn't count it twice
  const poolLeft = (poolId) => {
    const p = S().pools.find((x) => x.id === poolId);
    return p ? M.poolStats({ ...S(), expenses: S().expenses.filter((x) => x.id !== e.id) }, p).balance : 0;
  };
  const poolHint = (form) => {
    const pid = form.querySelector('input[name=pool_id]:checked')?.value;
    const el = $('#pool-hint'); if (!el) return;
    if (!pid) { el.innerHTML = ''; return; }
    const left = poolLeft(pid);
    const amt = Number(String(form.querySelector('input[name=amount]').value).replace(/,/g, '')) || 0;
    el.innerHTML = `${esc(S().pools.find((x) => x.id === pid)?.name)} has ${money(left)}${amt ? `; ${money(left - amt)} left after this` : ''}.`;
    el.classList.toggle('over-t', amt > left);
  };

  openSheet(existing ? 'Edit expense' : 'Add expense', `
    <label class="amount-field">${sym ? `<span class="cur">${esc(sym)}</span>` : ''}
      <input name="amount" inputmode="decimal" placeholder="0" value="${e.amount === '' ? '' : esc(e.amount)}" autocomplete="off" autofocus aria-label="Amount" required></label>
    <input class="input" name="description" placeholder="What was it for?" value="${esc(e.description)}" maxlength="200">
    <fieldset class="field"><legend>Paid by</legend><div class="chips">${S().members.map((m) => radio('paid_by', m.id, m.name, m.id === e.paid_by, m.color)).join('')}</div></fieldset>
    ${poolChoices.length ? `<fieldset class="field"><legend>Paid from</legend><div class="chips">
      ${radio('pool_id', '', 'Own money', !e.pool_id)}${poolChoices.map((p) => radio('pool_id', p.id, p.name, p.id === e.pool_id)).join('')}</div>
      <p id="pool-hint" class="hint"></p></fieldset>` : ''}
    <fieldset class="field"><legend>Event / group</legend><div class="chips">${groupChoices.map((g) => radio('group_id', g.id, g.name, g.id === e.group_id)).join('')}</div></fieldset>
    <fieldset class="field"><legend>Category</legend><div class="chips" id="cat-chips">${categoryChips(e.group_id, e.category_id)}</div></fieldset>
    <div class="two">
      <label class="field"><span>Date</span><input class="input" type="date" name="date" value="${esc(e.date)}" required></label>
      <fieldset class="field"><legend>Status</legend><div class="seg">
        ${radio('status', 'paid', 'Paid', e.status !== 'pending')}${radio('status', 'pending', 'Pending', e.status === 'pending')}</div></fieldset>
    </div>
    <details class="more" ${e.notes || e.payment_method ? 'open' : ''}><summary>More details</summary>
      <label class="field"><span>Payment method</span><select class="input" name="payment_method">
        ${['', 'Cash', 'Card', 'Bank transfer', 'Other'].map((p) => `<option value="${p}" ${p === e.payment_method ? 'selected' : ''}>${p || '—'}</option>`).join('')}</select></label>
      <label class="field"><span>Notes</span><textarea class="input" name="notes" rows="2" maxlength="500">${esc(e.notes)}</textarea></label>
    </details>
    <div class="sheet-actions">
      ${existing ? `<button type="button" class="btn ghost danger" data-action="delete-expense" data-id="${esc(e.id)}">Delete</button>` : ''}
      <button class="btn primary grow" type="submit">${existing ? 'Save changes' : 'Add expense'}</button>
    </div>`, {
    change(ev) {
      if (ev.target.name === 'group_id') $('#cat-chips').innerHTML = categoryChips(ev.target.value, '');
      poolHint(ev.target.form);
    },
    submit(d) {
      const amount = Number(String(d.amount).replace(/,/g, ''));
      if (!(amount > 0)) { toast('Enter an amount more than 0.', 'bad'); return false; }
      if (!d.paid_by) { toast('Choose who paid.', 'bad'); return false; }
      if (d.pool_id && (d.status || 'paid') === 'paid') {
        const left = poolLeft(d.pool_id);
        const name = S().pools.find((x) => x.id === d.pool_id)?.name;
        if (amount > left + 0.005 && !confirm(`${name} only has ${money(left)}. Save anyway? The pool will go below zero.`)) return false;
      }
      if (!d.group_id) { toast('Choose an event or group.', 'bad'); return false; }
      if (!d.category_id && calc.categoriesOf(S(), d.group_id).length) { toast('Choose a category.', 'bad'); return false; }
      const rec = {
        ...(existing || {}), id: existing?.id || uid('e_'), amount: Math.round(amount * 100) / 100,
        description: d.description.trim(), paid_by: d.paid_by, pool_id: d.pool_id || '', group_id: d.group_id, category_id: d.category_id || '',
        date: d.date || today(), status: d.status || 'paid', payment_method: d.payment_method || '', notes: (d.notes || '').trim(),
        created_by: existing?.created_by || store.config.me || '',
      };
      if (!existing) rec.created_at = new Date().toISOString();
      store.save('expenses', rec);
      localStorage.setItem(LAST, JSON.stringify({ group: rec.group_id, category: rec.category_id }));
      const pool = S().pools.find((x) => x.id === rec.pool_id);
      toast(existing ? 'Expense updated' : `Added ${money(rec.amount)}${pool ? ` from ${pool.name}` : ''}`);
    },
  });
  $('#sheet-form input[name=amount]').addEventListener('input', (ev) => poolHint(ev.target.form));
  poolHint($('#sheet-form'));
}

function groupForm(g) {
  const isNew = !g;
  g = g || { id: '', name: '', type: 'event', status: 'active', start_date: '', end_date: '', notes: '' };
  const hasExp = !isNew && S().expenses.some((e) => e.group_id === g.id);
  openSheet(isNew ? 'New event or group' : 'Edit group', `
    <label class="field"><span>Name</span><input class="input" name="name" required maxlength="80" value="${esc(g.name)}" placeholder="e.g. Wedding, Household, Vehicle" autofocus></label>
    <fieldset class="field"><legend>Type</legend><div class="seg">
      ${radio('type', 'event', 'Event (one total budget)', g.type === 'event')}${radio('type', 'ongoing', 'Ongoing (monthly budget)', g.type !== 'event')}</div></fieldset>
    <div class="two">
      <label class="field"><span>Start date</span><input class="input" type="date" name="start_date" value="${esc(g.start_date)}"></label>
      <label class="field"><span>End date</span><input class="input" type="date" name="end_date" value="${esc(g.end_date)}"></label>
    </div>
    ${isNew ? '' : `<fieldset class="field"><legend>Status</legend><div class="seg">${radio('status', 'active', 'Active', g.status !== 'closed')}${radio('status', 'closed', 'Closed', g.status === 'closed')}</div></fieldset>`}
    <label class="field"><span>Notes</span><textarea class="input" name="notes" rows="2" maxlength="500">${esc(g.notes)}</textarea></label>
    <div class="sheet-actions">
      ${isNew ? '' : `<button type="button" class="btn ghost danger" data-action="delete-group" data-id="${esc(g.id)}" ${hasExp ? 'data-blocked="1"' : ''}>Delete</button>`}
      <button class="btn primary grow" type="submit">${isNew ? 'Create' : 'Save'}</button>
    </div>`, {
    submit(d) {
      if (!d.name.trim()) return false;
      const rec = { ...g, id: g.id || uid('g_'), name: d.name.trim(), type: d.type, start_date: d.start_date, end_date: d.end_date, status: d.status || g.status || 'active', notes: d.notes.trim() };
      store.save('groups', rec);
      if (isNew) location.hash = `#/group/${rec.id}`;
      toast(isNew ? 'Created. Now add categories and budgets.' : 'Saved');
    },
  });
}

function categoryForm(c, groupId) {
  const isNew = !c;
  const g = groupById(c?.group_id || groupId);
  c = c || { id: '', group_id: g.id, name: '', budget: '', sort: calc.categoriesOf(S(), g.id).length };
  const hasExp = !isNew && S().expenses.some((e) => e.category_id === c.id);
  openSheet(isNew ? `New category · ${g.name}` : 'Edit category', `
    <label class="field"><span>Name</span><input class="input" name="name" required maxlength="80" value="${esc(c.name)}" placeholder="e.g. Catering, Petrol" autofocus></label>
    <label class="field"><span>${calc.isEvent(g) ? 'Budget for this event' : 'Monthly budget'}</span>
      <input class="input" name="budget" inputmode="decimal" value="${esc(c.budget)}" placeholder="0"></label>
    <div class="sheet-actions">
      ${isNew ? '' : `<button type="button" class="btn ghost danger" data-action="delete-category" data-id="${esc(c.id)}" ${hasExp ? 'data-blocked="1"' : ''}>Delete</button>`}
      <button class="btn primary grow" type="submit">${isNew ? 'Add category' : 'Save'}</button>
    </div>`, {
    submit(d) {
      const budget = Number(String(d.budget || '0').replace(/,/g, ''));
      if (!d.name.trim()) return false;
      if (!(budget >= 0)) { toast('Budget must be a number.', 'bad'); return false; }
      store.save('categories', { ...c, id: c.id || uid('c_'), name: d.name.trim(), budget });
      toast('Saved');
    },
  });
}

function memberForm(m) {
  const isNew = !m;
  m = m || { id: '', name: '', color: PALETTE[S().members.length % PALETTE.length] };
  const hasExp = !isNew && S().expenses.some((e) => e.paid_by === m.id);
  openSheet(isNew ? 'Add family member' : 'Edit member', `
    <label class="field"><span>Name</span><input class="input" name="name" required maxlength="40" value="${esc(m.name)}" autofocus></label>
    <fieldset class="field"><legend>Colour</legend><div class="swatches">${PALETTE.map((c) => `<label class="swatch" style="--c:${c}"><input type="radio" name="color" value="${c}" ${c === m.color ? 'checked' : ''}><span></span></label>`).join('')}</div></fieldset>
    <div class="sheet-actions">
      ${isNew ? '' : `<button type="button" class="btn ghost danger" data-action="delete-member" data-id="${esc(m.id)}" ${hasExp ? 'data-blocked="1"' : ''}>Remove</button>`}
      <button class="btn primary grow" type="submit">${isNew ? 'Add' : 'Save'}</button>
    </div>`, {
    submit(d) {
      if (!d.name.trim()) return false;
      store.save('members', { ...m, id: m.id || uid('m_'), name: d.name.trim(), color: d.color || m.color });
      toast('Saved');
    },
  });
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

const ACTIONS = {
  'new-expense': (el) => expenseForm(null, { group: el.dataset.group, pool: el.dataset.pool }),
  'edit-expense': (el) => { const e = S().expenses.find((x) => x.id === el.dataset.id); if (e) expenseForm(e); },
  'delete-expense': (el) => {
    if (!confirm('Delete this expense?')) return;
    store.remove('expenses', el.dataset.id); closeSheet(); toast('Expense deleted');
  },
  'new-group': () => groupForm(null),
  'edit-group': (el) => groupForm(groupById(el.dataset.id)),
  'delete-group': (el) => {
    if (el.dataset.blocked) { alert('This group has expenses. Set its status to "Closed" instead, or delete its expenses first.'); return; }
    const cats = calc.categoriesOf(S(), el.dataset.id);
    if (!confirm('Delete this group and its categories?')) return;
    cats.forEach((c) => store.remove('categories', c.id));
    store.remove('groups', el.dataset.id); closeSheet(); location.hash = '#/groups';
  },
  'new-category': (el) => categoryForm(null, el.dataset.group),
  'edit-category': (el) => categoryForm(catById(el.dataset.id)),
  'delete-category': (el) => {
    if (el.dataset.blocked) { alert('This category has expenses. Move or delete them first.'); return; }
    if (!confirm('Delete this category?')) return;
    store.remove('categories', el.dataset.id); closeSheet();
  },
  'new-member': () => memberForm(null),
  'edit-member': (el) => memberForm(memberById(el.dataset.id)),
  'delete-member': (el) => {
    if (el.dataset.blocked) { alert('This person has expenses recorded, so they can\'t be removed.'); return; }
    if (!confirm('Remove this family member?')) return;
    store.remove('members', el.dataset.id); closeSheet();
  },
  'new-money': (el) => {
    const preset = {};
    if (el.dataset.type) preset.type = el.dataset.type;
    if (el.dataset.from) preset.from_id = el.dataset.from;
    if (el.dataset.to) preset.to_id = el.dataset.to;
    if (preset.type === 'loan' && preset.to_id === OTHER) preset.from_id = store.config.me;
    moneyForm(null, preset);
  },
  'edit-money': (el) => { const t = S().transfers.find((x) => x.id === el.dataset.id); if (t) moneyForm(t); },
  'delete-money': (el) => {
    if (!confirm('Delete this money entry?')) return;
    store.remove('transfers', el.dataset.id); closeSheet(); toast('Deleted');
  },
  repay: (el) => moneyForm(null, {
    type: 'repayment', from_id: el.dataset.from, from_name: el.dataset.fromName || '', to_id: el.dataset.to, to_name: el.dataset.toName || '',
    amount: Math.round(Number(el.dataset.amount) * 100) / 100,
  }),
  'fill-amount': (el) => { $('#sheet-form input[name=amount]').value = Math.round(Number(el.dataset.amount) * 100) / 100; },
  'new-pool': () => poolForm(null),
  'edit-pool': (el) => poolForm(poolById(el.dataset.id)),
  'delete-pool': (el) => {
    if (el.dataset.blocked) { alert('This pool has money entries. Set its status to "Closed" instead.'); return; }
    if (!confirm('Delete this pool?')) return;
    store.remove('pools', el.dataset.id); closeSheet(); location.hash = '#/money';
  },
  'set-me': (el) => { store.setConfig({ me: el.dataset.id }); render(); },
  'close-sheet': () => closeSheet(),
  sync: () => store.refresh(),
  demo: () => { store.connect({ mode: 'demo', url: '', passcode: '', me: '' }); render(); store.refresh(); },
  'reset-demo': () => { if (confirm('Reset all demo data?')) { resetDemo(); store.connect({ me: store.config.me }); store.refresh(); } },
  'change-connection': () => { if (store.queue.length && !confirm(`${store.queue.length} change(s) haven't reached the sheet yet and will be lost. Continue?`)) return; store.setConfig({ mode: '' }); location.hash = '#/'; render(); },
  forget: () => { if (confirm('Remove all app data and settings from this device? Your Google Sheet is not affected.')) { store.forgetDevice(); location.hash = '#/'; render(); } },
  install: async () => { if (!installPrompt) return; installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; render(); },
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const fn = ACTIONS[el.dataset.action];
  if (fn) { ev.preventDefault(); fn(el); }
});

document.addEventListener('submit', async (ev) => {
  const form = ev.target.closest('[data-form]');
  if (!form) return;
  ev.preventDefault();
  const d = Object.fromEntries(new FormData(form).entries());
  if (form.dataset.form === 'currency') {
    const code = d.currency.trim().toUpperCase();
    store.setSetting('currency', code); toast('Currency saved');
  }
  if (form.dataset.form === 'connect') {
    const btn = $('button[type=submit]', form);
    btn.disabled = true; btn.textContent = 'Connecting…';
    const cfg = { mode: 'remote', url: d.url.trim(), passcode: d.passcode };
    try {
      await store.test(cfg);
      store.connect({ ...cfg, me: '' });
      render();
      await store.refresh();
    } catch (e) {
      toast(e.kind === 'network' ? 'Could not connect. Check the URL, your internet, and that access is "Anyone".' : e.message, 'bad');
      btn.disabled = false; btn.textContent = 'Connect';
    }
  }
});

document.addEventListener('input', (ev) => {
  const map = { 'f-q': 'q', 'f-person': 'person', 'f-group': 'group', 'f-month': 'month' };
  const key = map[ev.target.id];
  if (!key) return;
  filters[key] = ev.target.value;
  if (key !== 'q') { // keep the URL in step with dropdowns
    const qs = new URLSearchParams(); if (filters.person) qs.set('person', filters.person); if (filters.group) qs.set('group', filters.group);
    history.replaceState(null, '', `#/expenses${qs.toString() ? `?${qs}` : ''}`); lastRoute = location.hash;
  }
  $('#exp-results').innerHTML = expenseResults();
});

$('#fab').addEventListener('click', (ev) => {
  ev.preventDefault();
  if (!store.config.mode || !store.config.me) return;
  const r = parseHash();
  if (ev.currentTarget.dataset.mode === 'money') moneyForm(null, r.name === 'pool' ? { type: 'contribution', to_id: r.id } : {});
  else expenseForm(null);
});

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

const ICON = {
  pool: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3v3a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V5"/></svg>',
  edit: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
};

let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; if (parseHash().name === 'settings') render(); });

store.onRejected = (msg) => {
  const old = /Unknown table/i.test(msg);
  toast(old ? 'Not saved: update the Google Apps Script code to the latest version (see README).' : `Not saved: ${msg}`, 'bad');
  setTimeout(() => store.refresh(), 500);
};
store.on(render);
window.addEventListener('hashchange', render);
window.addEventListener('online', () => store.refresh());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') store.refresh(); });

render();
store.refresh();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload(); });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
