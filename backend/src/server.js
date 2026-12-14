require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const fs = require('fs');
const { errorHandler } = require('./utils/http');
const { OUTBOX } = require('./services/mailer');
const { query } = require('./config/db');

const app = express();
const origins = [process.env.PATIENT_URL, process.env.SUPERADMIN_URL, process.env.ADMIN_URL, process.env.DOCTOR_URL, process.env.STAFF_URL].filter(Boolean);
app.use(cors({ origin: (o, cb) => cb(null, !o || origins.includes(o)), credentials: true }));
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

app.get('/api/health', async (_req, res) => {
  await query('SELECT 1');
  res.json({ success: true, status: 'ok', time: new Date().toISOString() });
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/masters', require('./routes/masters'));
app.use('/api/hospitals', require('./routes/hospitals'));
app.use('/api/hospital', require('./routes/hospital'));
app.use('/api/hospital', require('./routes/people'));
app.use('/api/hospital', require('./routes/wards'));
app.use('/api/appointments', require('./routes/appointments'));
app.use('/api/consultations', require('./routes/consultations'));
app.use('/api/medicines', require('./routes/medicines'));
app.use('/api/pharmacy', require('./routes/pharmacy'));
app.use('/api/lab', require('./routes/lab'));
app.use('/api/billing', require('./routes/billing'));
app.use('/api/patients', require('./routes/patients'));
app.use('/api/public', require('./routes/public'));
app.use('/api', require('./routes/misc'));

// ---------- Dev email outbox viewer (only when SMTP is not configured) ----------
if (!process.env.SMTP_HOST) {
  app.get('/dev/outbox', (_req, res) => {
    const files = fs.readdirSync(OUTBOX).filter((f) => f.endsWith('.html')).sort().reverse().slice(0, 300);
    const rows = files.map((f) => {
      const head = fs.readFileSync(path.join(OUTBOX, f), 'utf8').split('\n')[0];
      const m = /to: (.*?) \| subject: (.*?) \| at: (.*?) -->/.exec(head) || [];
      return `<tr><td>${m[3] || ''}</td><td>${m[1] || ''}</td><td><a href="/dev/outbox/${encodeURIComponent(f)}" target="mail">${m[2] || f}</a></td></tr>`;
    }).join('');
    res.send(`<!doctype html><html><head><title>Email Outbox</title><style>body{font-family:Segoe UI,Arial;margin:0;display:flex;height:100vh}
      .l{width:48%;overflow:auto;border-right:1px solid #e2e8f0}.r{flex:1}iframe{width:100%;height:100%;border:0}table{border-collapse:collapse;width:100%;font-size:13px}
      td,th{padding:8px 10px;border-bottom:1px solid #eef2f7;text-align:left}th{background:#f8fafc;position:sticky;top:0}a{color:#2563eb;text-decoration:none}h2{margin:14px}</style></head>
      <body><div class="l"><h2>📬 Dev Email Outbox <small style="font-size:12px;color:#64748b">(${files.length} emails · newest first)</small></h2>
      <table><tr><th>Time</th><th>To</th><th>Subject</th></tr>${rows}</table></div><div class="r"><iframe name="mail"></iframe></div></body></html>`);
  });
  app.get('/dev/outbox/:file', (req, res) => {
    const f = path.basename(req.params.file);
    const p = path.join(OUTBOX, f);
    if (!fs.existsSync(p)) return res.status(404).send('Not found');
    res.sendFile(p);
  });
}

// ---------- Dev SMS outbox viewer (only when Twilio is not configured) ----------
if (!require('./services/sms').twilioReady()) {
  app.get('/dev/sms', async (_req, res, next) => {
    try {
      const { query } = require('./config/db');
      const rows = await query("SELECT created_at, to_mobile, template, status, message, error FROM tbl_sms_logs ORDER BY sms_log_id DESC LIMIT 300");
      const e = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const color = { OUTBOX: '#0e9f9a', SENT: '#047857', FAILED: '#b91c1c', SKIPPED: '#94a3b8' };
      res.send(`<!doctype html><html><head><title>SMS Outbox</title><style>body{font-family:Segoe UI,Arial;margin:16px;color:#0f172a}table{border-collapse:collapse;width:100%;font-size:13px}
        td,th{padding:8px 10px;border-bottom:1px solid #eef2f7;text-align:left;vertical-align:top}th{background:#f8fafc}.s{font-weight:600}</style></head>
        <body><h2>📱 Dev SMS Outbox <small style="font-size:12px;color:#64748b">(${rows.length} messages · newest first · OUTBOX = would be sent, SKIPPED = patient opted out / no number)</small></h2>
        <table><tr><th>Time</th><th>To</th><th>Type</th><th>Status</th><th>Message</th></tr>${rows.map((r) => `<tr><td class="nowrap">${e(r.created_at)}</td><td>${e(r.to_mobile)}</td><td>${e(r.template)}</td><td class="s" style="color:${color[r.status] || '#0f172a'}">${e(r.status)}${r.error ? `<div style="font-weight:400;color:#64748b;font-size:12px">${e(r.error)}</div>` : ''}</td><td>${e(r.message)}</td></tr>`).join('')}</table></body></html>`);
    } catch (err) { next(err); }
  });
}

app.use('/api', (_req, res) => res.status(404).json({ success: false, message: 'API route not found' }));
app.use(errorHandler);

const PORT = Number(process.env.PORT || 5000);
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`HMS API running on http://localhost:${PORT}`);
    if (!require('./services/sms').twilioReady()) console.log(`SMS messages are written to the dev SMS outbox: http://localhost:${PORT}/dev/sms`);
    if (!process.env.SMTP_HOST) console.log(`Emails are written to the dev outbox: http://localhost:${PORT}/dev/outbox`);
    if (process.env.DISABLE_JOBS !== '1') require('./jobs').start();
  });
}

module.exports = app;
