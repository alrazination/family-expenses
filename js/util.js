export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export function uid(prefix = '') {
  const raw = globalThis.crypto?.randomUUID
    ? crypto.randomUUID().replace(/-/g, '')
    : Date.now().toString(36) + Math.random().toString(36).slice(2);
  return prefix + raw.slice(0, 12);
}

const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd(new Date());
export const thisMonth = () => today().slice(0, 7);

export function shiftMonth(month, n) {
  let [y, m] = month.split('-').map(Number);
  m += n;
  while (m > 12) { m -= 12; y++; }
  while (m < 1) { m += 12; y--; }
  return `${y}-${pad(m)}`;
}

export function monthLabel(month, short = false) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: short ? 'short' : 'long', year: 'numeric' });
}

export function dateLabel(d) {
  if (!d) return '';
  const t = today();
  const yest = ymd(new Date(Date.now() - 864e5));
  if (d === t) return 'Today';
  if (d === yest) return 'Yesterday';
  const [y, m, day] = d.split('-').map(Number);
  const date = new Date(y, m - 1, day);
  const sameYear = y === new Date().getFullYear();
  return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

let moneyFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
let currencyCode = '';
export function setCurrency(code) {
  code = String(code || '').trim().toUpperCase();
  currencyCode = code;
  try {
    moneyFmt = code
      ? new Intl.NumberFormat(undefined, { style: 'currency', currency: code, minimumFractionDigits: 0, maximumFractionDigits: 2 })
      : new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  } catch {
    // Not an ISO code (e.g. "Rs"): show it as a prefix instead.
    const plain = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
    moneyFmt = { format: (n) => `${code} ${plain.format(n)}` };
  }
}
export const money = (n) => moneyFmt.format(Number(n) || 0);
export function currencySymbol() {
  if (!currencyCode) return '';
  try {
    const part = new Intl.NumberFormat(undefined, { style: 'currency', currency: currencyCode })
      .formatToParts(0).find((p) => p.type === 'currency');
    return part ? part.value : currencyCode;
  } catch { return currencyCode; }
}

export const PALETTE = ['#1f6f50', '#b5487a', '#2f6fb5', '#c27a12', '#7a4fb5', '#c2412d', '#0f7c8a', '#5b6b2f'];

let toastTimer;
export function toast(msg, kind = '') {
  const el = $('#toast');
  el.textContent = msg;
  el.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 3200);
}
