const crypto = require('crypto');

/** Temporary password: 10 chars with upper, lower, digit and symbol. */
function tempPassword() {
  const U = 'ABCDEFGHJKLMNPQRSTUVWXYZ', L = 'abcdefghijkmnpqrstuvwxyz', D = '23456789', S = '@#$%&*!';
  const all = U + L + D + S;
  const pickc = (set) => set[crypto.randomInt(set.length)];
  const chars = [pickc(U), pickc(L), pickc(D), pickc(S)];
  while (chars.length < 10) chars.push(pickc(all));
  for (let i = chars.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join('');
}

const otp = () => String(crypto.randomInt(100000, 1000000));

/** Strong password policy: min 8, upper, lower, digit, symbol */
function validatePassword(p) {
  if (!p || p.length < 8 || !/[A-Z]/.test(p) || !/[a-z]/.test(p) || !/[0-9]/.test(p) || !/[^A-Za-z0-9]/.test(p)) {
    return 'Password must be at least 8 characters and include upper case, lower case, a number and a symbol.';
  }
  return null;
}

const pad = (n, w = 2) => String(n).padStart(w, '0');

/** Local "YYYY-MM-DD HH:mm:ss" */
function fmtDateTime(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
const fmtDate = (d = new Date()) => fmtDateTime(d).slice(0, 10);

/** Build a Date from 'YYYY-MM-DD' + 'HH:mm[:ss]' in local time */
function toDate(date, time = '00:00:00') {
  const [y, m, d] = String(date).slice(0, 10).split('-').map(Number);
  const [hh, mm, ss] = String(time).split(':').map(Number);
  return new Date(y, m - 1, d, hh || 0, mm || 0, ss || 0);
}

const addHours = (d, h) => new Date(d.getTime() + h * 3600 * 1000);
const addMinutes = (d, m) => new Date(d.getTime() + m * 60 * 1000);
function addMonths(d, n) { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; }

function to12h(time) {
  const [h, m] = String(time).split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  return `${pad(((h + 11) % 12) + 1)}:${pad(m)} ${ap}`;
}
function prettyDate(date) {
  return toDate(date).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
}

/** Unique human-readable number, e.g. APT-20261206-4821 */
function docNo(prefix) {
  const d = new Date();
  return `${prefix}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${crypto.randomInt(100000, 999999)}`;
}

const money = (n) => Math.round(Number(n) * 100) / 100;

const parseJSON = (v, fallback = null) => {
  if (v === null || v === undefined || v === '') return fallback;
  if (typeof v === 'object') return v;
  try { return JSON.parse(v); } catch { return fallback; }
};

module.exports = { tempPassword, otp, validatePassword, fmtDateTime, fmtDate, toDate, addHours, addMinutes, addMonths, to12h, prettyDate, docNo, money, parseJSON, pad };
