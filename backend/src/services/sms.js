/**
 * Patient SMS. Opt-in via the patient's "SMS notifications" switch (prefs.sms === true).
 * Provider: Twilio when TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM (or TWILIO_MESSAGING_SERVICE_SID) are set;
 * otherwise messages are stored with status OUTBOX and listed at http://localhost:5000/dev/sms.
 * Every attempt is logged in tbl_sms_logs (SENT / OUTBOX / FAILED / SKIPPED). Sending never blocks or fails an API request.
 */
const { query } = require('../config/db');

const twilioReady = () => !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && (process.env.TWILIO_FROM || process.env.TWILIO_MESSAGING_SERVICE_SID));

/** Indian 10-digit numbers get +91; anything already in +E.164 is kept. Returns null if unusable. */
function toE164(mobile) {
  if (!mobile) return null;
  const raw = String(mobile).trim();
  const digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+') && digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  if (digits.length === 10) return `+${process.env.SMS_DEFAULT_COUNTRY_CODE || '91'}${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return null;
}

const log = (row) => query('INSERT INTO tbl_sms_logs (hospital_id,patient_id,to_mobile,template,message,status,provider_ref,error) VALUES (?,?,?,?,?,?,?,?)',
  [row.hospitalId || null, row.patientId || null, row.to || '', row.template || null, row.text, row.status, row.ref || null, row.error ? String(row.error).slice(0, 900) : null]).catch((e) => console.error('SMS log failed:', e.message));

async function twilioSend(to, text) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const body = new URLSearchParams({ To: to, Body: text });
  if (process.env.TWILIO_MESSAGING_SERVICE_SID) body.set('MessagingServiceSid', process.env.TWILIO_MESSAGING_SERVICE_SID);
  else body.set('From', process.env.TWILIO_FROM);
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message || `Twilio HTTP ${res.status}`);
  return json.sid;
}

/** Send now (awaitable — used by tests). Looks the patient up by email to read mobile number + preferences. */
async function sendToPatient({ email, text, template, hospitalId = null }) {
  try {
    const p = email ? (await query('SELECT patient_id, mobile_number, notification_preferences FROM tbl_patients WHERE email=? LIMIT 1', [String(email).toLowerCase()]))[0] : null;
    if (!p) return;
    let prefs = p.notification_preferences || {};
    if (typeof prefs === 'string') { try { prefs = JSON.parse(prefs); } catch { prefs = {}; } }
    const base = { hospitalId, patientId: p.patient_id, to: p.mobile_number || '', template, text };
    if (prefs.sms !== true) return log({ ...base, status: 'SKIPPED', error: 'SMS notifications are off' });
    if (template === 'APPT_REMINDER' && prefs.appointment_reminders === false) return log({ ...base, status: 'SKIPPED', error: 'Appointment reminders are off' });
    const to = toE164(p.mobile_number);
    if (!to) return log({ ...base, status: 'SKIPPED', error: 'No valid mobile number on file' });
    if (!twilioReady()) return log({ ...base, to, status: 'OUTBOX' });
    try {
      const ref = await twilioSend(to, text);
      return log({ ...base, to, status: 'SENT', ref });
    } catch (e) {
      console.error('SMS failed:', e.message);
      return log({ ...base, to, status: 'FAILED', error: e.message });
    }
  } catch (e) {
    console.error('SMS error:', e.message);
  }
}

/** Fire-and-forget. */
const queueToPatient = (args) => { setImmediate(() => sendToPatient(args)); };

module.exports = { sendToPatient, queueToPatient, toE164, twilioReady };
