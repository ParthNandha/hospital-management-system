const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const { query } = require('../config/db');
const { to12h, prettyDate, toDate, addMinutes, fmtDateTime } = require('../utils/helpers');
const sms = require('./sms');

const OUTBOX = path.join(__dirname, '..', '..', 'outbox');
let transporter = null;
if (process.env.SMTP_HOST) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE) === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Standard layout used by every email: header, greeting, body, optional details box, note, button, footer. */
function layout({ title, preheader = '', greeting, paragraphs = [], rows = null, rowsTitle = null, note = null, noteTone = 'info', button = null, brand = 'CareConnect HMS' }) {
  const tones = { info: ['#eef6ff', '#1d4ed8', '#bfdbfe'], warn: ['#fff8eb', '#b45309', '#fde68a'], danger: ['#fef2f2', '#b91c1c', '#fecaca'], ok: ['#ecfdf5', '#047857', '#a7f3d0'] };
  const [bg, fg, bd] = tones[noteTone] || tones.info;
  const table = rows
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-radius:10px;border-collapse:separate;overflow:hidden;margin:18px 0">
        ${rowsTitle ? `<tr><td colspan="2" style="background:#f1f5f9;padding:12px 16px;font-weight:700;color:#0f172a;font-size:14px;border-bottom:1px solid #e2e8f0">${esc(rowsTitle)}</td></tr>` : ''}
        ${rows.map(([k, v], i) => `<tr>
          <td class="k" style="padding:11px 16px;color:#64748b;font-size:14px;width:42%;${i < rows.length - 1 ? 'border-bottom:1px solid #eef2f7;' : ''}">${esc(k)}</td>
          <td class="v" style="padding:11px 16px;color:#0f172a;font-size:14px;font-weight:600;${i < rows.length - 1 ? 'border-bottom:1px solid #eef2f7;' : ''}">${v && v.__html ? v.__html : esc(v)}</td></tr>`).join('')}
      </table>` : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>@media only screen and (max-width:620px){.container{width:100%!important;border-radius:0!important}.pad{padding:22px 18px!important}.k,.v{display:block!important;width:auto!important;border:0!important;padding:6px 16px!important}.v{padding-bottom:12px!important;border-bottom:1px solid #eef2f7!important}}</style>
</head><body style="margin:0;padding:0;background:#f4f7fb;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<span style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f7fb;padding:24px 0"><tr><td align="center">
<table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 4px 18px rgba(15,23,42,.06)">
<tr><td style="background:#0ea5a4;background:linear-gradient(135deg,#0ea5a4,#2563eb);padding:22px 28px;color:#fff">
  <div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;opacity:.9">${esc(brand)}</div>
  <div style="font-size:21px;font-weight:700;margin-top:4px">${esc(title)}</div>
</td></tr>
<tr><td class="pad" style="padding:28px">
  <p style="margin:0 0 14px;font-size:15px;color:#0f172a">${esc(greeting)}</p>
  ${paragraphs.map((p) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#334155">${p}</p>`).join('')}
  ${table}
  ${note ? `<div style="background:${bg};color:${fg};border:1px solid ${bd};border-radius:10px;padding:14px 16px;font-size:14px;line-height:1.55;margin:16px 0">${note}</div>` : ''}
  ${button ? `<div style="margin:22px 0 6px"><a href="${esc(button.url)}" style="background:#2563eb;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600;font-size:14px;display:inline-block">${esc(button.label)}</a></div>` : ''}
  <p style="margin:22px 0 0;font-size:14px;color:#334155">Regards,<br><strong>${esc(brand)} Team</strong></p>
</td></tr>
<tr><td style="background:#f8fafc;padding:16px 28px;font-size:12px;color:#94a3b8;line-height:1.5;border-top:1px solid #eef2f7">
  This is an automated message from ${esc(brand)}. Please do not reply to this email.<br>If you did not expect this email, please contact the hospital.
</td></tr></table></td></tr></table></body></html>`;
}

/**
 * Patient email preferences (Settings → Notifications):
 *  - appointment_reminders=false → no 24h reminder emails
 *  - email=false                 → no booking/status/bill/lab emails
 * Account & security emails (OTP, password, credentials) are never suppressed.
 * In-app notifications are unaffected.
 */
const REMINDER_TEMPLATES = ['APPT_REMINDER'];
const OPTIONAL_TEMPLATES = ['CONSULTATION_BILL', 'PHARMACY_INVOICE', 'PHARMACY_REFUND', 'LAB_REPORT', 'LAB_PAYMENT'];
async function blockedByPreference(to, template) {
  const isReminder = REMINDER_TEMPLATES.includes(template);
  const isOptional = !isReminder && (OPTIONAL_TEMPLATES.includes(template) || String(template || '').startsWith('APPT_'));
  if (!isReminder && !isOptional) return false;
  const rows = await query('SELECT notification_preferences FROM tbl_patients WHERE email=? LIMIT 1', [String(to).toLowerCase()]);
  if (!rows.length) return false;
  let prefs = rows[0].notification_preferences || {};
  if (typeof prefs === 'string') { try { prefs = JSON.parse(prefs); } catch { prefs = {}; } }
  return isReminder ? prefs.appointment_reminders === false : prefs.email === false;
}

async function send(to, subject, html, template, hospitalId = null) {
  try {
    if (await blockedByPreference(to, template)) {
      await query('INSERT INTO tbl_email_logs (hospital_id,to_email,subject,template,status,error) VALUES (?,?,?,?,?,?)', [hospitalId, to, subject, template, 'SKIPPED', 'Patient turned off this email type']);
      return 'SKIPPED';
    }
    if (transporter) {
      await transporter.sendMail({ from: process.env.MAIL_FROM, to, subject, html });
      await query('INSERT INTO tbl_email_logs (hospital_id,to_email,subject,template,status) VALUES (?,?,?,?,?)', [hospitalId, to, subject, template, 'SENT']);
      return 'SENT';
    } else {
      const file = `${Date.now()}-${(template || 'mail').toLowerCase()}-${String(to).replace(/[^a-z0-9]/gi, '_')}.html`;
      const meta = `<!-- to: ${esc(to)} | subject: ${esc(subject)} | at: ${fmtDateTime()} -->\n`;
      fs.writeFileSync(path.join(OUTBOX, file), meta + html);
      await query('INSERT INTO tbl_email_logs (hospital_id,to_email,subject,template,status,file_name) VALUES (?,?,?,?,?,?)', [hospitalId, to, subject, template, 'OUTBOX', file]);
      return 'OUTBOX';
    }
  } catch (e) {
    console.error('Email failed:', e.message);
    await query('INSERT INTO tbl_email_logs (hospital_id,to_email,subject,template,status,error) VALUES (?,?,?,?,?,?)', [hospitalId, to, subject, template, 'FAILED', String(e.message).slice(0, 900)]).catch(() => {});
    return 'FAILED';
  }
}

/** Fire-and-forget so emails never block or fail the API request. */
const queue = (to, subject, html, template, hospitalId = null) => { setImmediate(() => send(to, subject, html, template, hospitalId)); };

// ---------------- account emails ----------------
function credentials({ to, name, roleLabel, loginUrl, password, hospitalName, hospitalId = null }) {
  const html = layout({
    title: `Your ${roleLabel} account is ready`,
    preheader: `Login credentials for ${hospitalName || 'CareConnect HMS'}`,
    greeting: `Dear ${name},`,
    paragraphs: [
      `Your <strong>${esc(roleLabel)}</strong> account${hospitalName ? ` for <strong>${esc(hospitalName)}</strong>` : ''} has been created successfully. Please use the credentials below to sign in for the first time.`,
    ],
    rowsTitle: 'Login Credentials',
    rows: [['Login URL', { __html: `<a href="${esc(loginUrl)}" style="color:#2563eb">${esc(loginUrl)}</a>` }], ['Email ID', to], ['Temporary Password', { __html: `<code style="background:#f1f5f9;padding:3px 8px;border-radius:6px;font-size:15px">${esc(password)}</code>` }]],
    note: '<strong>Password reset instructions:</strong> For your security, you will be asked to change this temporary password on your first login. The temporary password expires once it has been changed (or after 7 days). Choose a password with at least 8 characters including upper case, lower case, a number and a symbol. If you forget your password later, use <em>Forgot Password</em> on the login page to receive an OTP.',
    noteTone: 'warn',
    button: { url: loginUrl, label: 'Sign in now' },
    brand: hospitalName || 'CareConnect HMS',
  });
  queue(to, `${hospitalName ? hospitalName + ' – ' : ''}Your ${roleLabel} login credentials`, html, 'CREDENTIALS', hospitalId);
}

function hospitalCreated({ to, name, hospitalName, hospitalId = null }) {
  const html = layout({
    title: 'Hospital onboarded successfully',
    greeting: `Dear ${name},`,
    paragraphs: [`<strong>${esc(hospitalName)}</strong> has been registered on the CareConnect HMS platform, and you have been assigned as its Hospital Administrator. Your login credentials are sent in a separate email.`],
  });
  queue(to, `${hospitalName} has been onboarded`, html, 'HOSPITAL_CREATED', hospitalId);
}

function otpMail({ to, name, code, purpose }) {
  const html = layout({
    title: purpose === 'RESET' ? 'Password reset OTP' : 'Verify your email',
    greeting: `Dear ${name || 'User'},`,
    paragraphs: [purpose === 'RESET' ? 'Use the One-Time Password below to reset your password.' : 'Use the One-Time Password below to verify your email address and complete your registration.'],
    rows: [['One-Time Password', { __html: `<span style="font-size:24px;letter-spacing:6px;color:#2563eb">${esc(code)}</span>` }], ['Valid for', '10 minutes']],
    note: 'Never share this OTP with anyone. Hospital staff will never ask for it.',
    noteTone: 'warn',
  });
  // Sent immediately (not queued) so the caller can tell the user if delivery failed
  return send(to, purpose === 'RESET' ? 'Password reset OTP' : 'Email verification OTP', html, purpose === 'RESET' ? 'PASSWORD_RESET' : 'OTP');
}

function passwordChanged({ to, name, hospitalId = null }) {
  const html = layout({ title: 'Password updated', greeting: `Dear ${name},`, paragraphs: ['Your password was changed successfully. If you did not do this, please reset your password immediately and contact support.'], noteTone: 'ok' });
  queue(to, 'Your password was changed', html, 'PASSWORD_CHANGED', hospitalId);
}

// ---------------- appointment emails ----------------
const APPT_TEXT = {
  BOOKED: { s: 'Appointment request received', t: 'Appointment booked', p: (a) => `Your appointment request has been received and is <strong>pending confirmation</strong> by ${esc(a.doctor_name)}. You will receive another email once the doctor confirms it.`, tone: 'info' },
  CONFIRMED: { s: 'Appointment confirmed', t: 'Appointment confirmed', p: (a) => `Your appointment <strong>${esc(a.appointment_no)}</strong> with <strong>${esc(a.doctor_name)}</strong> (${esc(a.department_name)}) at <strong>${esc(a.hospital_name)}</strong> is confirmed for <strong>${prettyDate(a.appointment_date)}</strong> at <strong>${to12h(a.appointment_time)}</strong>. Please arrive at least 30 minutes before your scheduled time, by <strong>${arriveBy(a)}</strong>, to complete registration and check-in.`, tone: 'ok' },
  REJECTED: { s: 'Appointment request declined', t: 'Appointment declined', p: (a) => `Unfortunately, ${esc(a.doctor_name)} is unable to accept your appointment request${a.cancel_reason ? `: <em>${esc(a.cancel_reason)}</em>` : '.'} Please book another slot at your convenience.`, tone: 'danger' },
  CANCELLED: { s: 'Appointment cancelled', t: 'Appointment cancelled', p: (a) => `Your appointment has been cancelled${a.cancelled_by_role === 'PATIENT' ? ' as requested' : ''}.${a.cancel_reason ? ` Reason: <em>${esc(a.cancel_reason)}</em>` : ''}`, tone: 'danger' },
  AUTO_CANCELLED: { s: 'Appointment automatically cancelled', t: 'Appointment cancelled', p: () => `Your appointment request was automatically cancelled because it was not confirmed by the doctor within the ${process.env.CONFIRM_WINDOW_HOURS || 4}-hour confirmation window. We apologise for the inconvenience. Please book another available slot.`, tone: 'danger' },
  RESCHEDULED: { s: 'Appointment rescheduled', t: 'Appointment rescheduled', p: (a) => `Your appointment has been rescheduled. The updated date and time are shown below.${a.old_slot ? ` Previous schedule: <s>${esc(a.old_slot)}</s>.` : ''}`, tone: 'info' },
  REMINDER: { s: 'Reminder: your appointment is in 24 hours', t: 'Appointment reminder', p: (a) => `This is a reminder that your <strong>confirmed</strong> appointment with <strong>${esc(a.doctor_name)}</strong> is scheduled in 24 hours, on <strong>${prettyDate(a.appointment_date)}</strong> at <strong>${to12h(a.appointment_time)}</strong>.`, tone: 'info' },
  COMPLETED: { s: 'Appointment completed', t: 'Thank you for visiting', p: (a) => `Your consultation with <strong>${esc(a.doctor_name)}</strong> has been completed. Your prescriptions, lab tests and visit summary are available in your patient portal. We wish you good health!`, tone: 'ok' },
  FOLLOW_UP: { s: 'Follow-up appointment scheduled', t: 'Follow-up scheduled', p: (a) => `Following your consultation, <strong>${esc(a.doctor_name)}</strong> has scheduled a <strong>follow-up appointment</strong> for you. It is already confirmed. You can reschedule or cancel it from your patient portal if required.`, tone: 'ok' },
};

function arriveBy(a) { return to12h(fmtDateTime(addMinutes(toDate(a.appointment_date, a.appointment_time), -30)).slice(11)); }

function appointmentMail(kind, a) {
  const c = APPT_TEXT[kind];
  if (!c || !a?.patient_email) return;
  const showArrive = ['CONFIRMED', 'RESCHEDULED', 'REMINDER', 'FOLLOW_UP', 'BOOKED'].includes(kind);
  const statusLabel = String(a.appointment_status || '').replace('_', ' ');
  const html = layout({
    title: c.t,
    preheader: `${c.s} – ${a.appointment_no}`,
    greeting: `Dear ${a.patient_name},`,
    paragraphs: [c.p(a)],
    rowsTitle: 'Appointment Details',
    rows: [
      ['Appointment ID', a.appointment_no],
      ['Appointment Date', prettyDate(a.appointment_date)],
      ['Appointment Time', to12h(a.appointment_time)],
      ['Doctor Name', a.doctor_name],
      ['Hospital Name', a.hospital_name],
      ['Department Name', a.department_name],
      ['Appointment Type', String(a.appointment_type || '').replace(/_/g, ' ')],
      ['Status', statusLabel],
    ],
    note: showArrive
      ? `<strong>Please arrive 30 minutes early.</strong> Your appointment is at <strong>${to12h(a.appointment_time)}</strong>, so please reach the hospital by <strong>${arriveBy(a)}</strong> to complete registration and check-in.`
      : null,
    noteTone: 'warn',
    button: { url: `${process.env.PATIENT_URL}/appointments`, label: 'View my appointments' },
    brand: a.hospital_name,
  });
  queue(a.patient_email, `${c.s} – ${a.appointment_no}`, html, `APPT_${kind}`, a.hospital_id);
  const when = `${prettyDate(a.appointment_date)} ${to12h(a.appointment_time)}`;
  const smsText = {
    BOOKED: `Appointment ${a.appointment_no} with ${a.doctor_name} on ${when} is booked and awaiting doctor confirmation.`,
    CONFIRMED: `Appointment ${a.appointment_no} with ${a.doctor_name} on ${when} is CONFIRMED. Please arrive by ${arriveBy(a)}.`,
    REJECTED: `Sorry, appointment ${a.appointment_no} with ${a.doctor_name} on ${when} was not accepted. Please book another slot.`,
    CANCELLED: `Appointment ${a.appointment_no} with ${a.doctor_name} on ${when} has been cancelled.`,
    AUTO_CANCELLED: `Appointment ${a.appointment_no} on ${when} was cancelled as the doctor could not confirm it in time. Please book again.`,
    RESCHEDULED: `Appointment ${a.appointment_no} with ${a.doctor_name} is rescheduled to ${when}.`,
    REMINDER: `Reminder: appointment ${a.appointment_no} with ${a.doctor_name} on ${when}. Please arrive by ${arriveBy(a)}.`,
    COMPLETED: `Your consultation with ${a.doctor_name} (${a.appointment_no}) is complete. View details in your patient portal.`,
    FOLLOW_UP: `Follow-up with ${a.doctor_name} confirmed for ${when} (${a.appointment_no}).`,
  }[kind];
  if (smsText) sms.queueToPatient({ email: a.patient_email, hospitalId: a.hospital_id, text: `${a.hospital_name}: ${smsText}`, template: `APPT_${kind}` });
}

function consultationBillPaid(b) {
  const html = layout({
    title: 'Consultation bill paid',
    greeting: `Dear ${b.patient_name},`,
    paragraphs: ['We have received your consultation payment. Your bill is now available in the <strong>Bills & Payments</strong> section of your patient portal.'],
    rowsTitle: 'Consultation Bill',
    rows: [['Bill No.', b.bill_no], ['Appointment ID', b.appointment_no], ['Doctor', b.doctor_name], ['Hospital', b.hospital_name], ['Consultation Fee', `₹${Number(b.consultation_fee).toFixed(2)}`], ['Payment Method', b.payment_method], ['Payment Status', b.payment_status], ['Bill Date', String(b.paid_at || b.created_at).slice(0, 16)]],
    noteTone: 'ok',
    brand: b.hospital_name,
  });
  queue(b.patient_email, `Consultation bill ${b.bill_no} – payment received`, html, 'CONSULTATION_BILL', b.hospital_id);
  sms.queueToPatient({ email: b.patient_email, hospitalId: b.hospital_id, text: `${b.hospital_name}: Payment of Rs.${Number(b.consultation_fee).toFixed(2)} received for consultation ${b.appointment_no}. Bill ${b.bill_no}.`, template: 'CONSULTATION_BILL' });
}

function pharmacyInvoice(bill, items) {
  const itemRows = items.map((i) => `<tr><td style="padding:8px 10px;border-bottom:1px solid #eef2f7">${esc(i.medicine_name)}</td><td style="padding:8px 10px;border-bottom:1px solid #eef2f7;text-align:center">${i.quantity}</td><td style="padding:8px 10px;border-bottom:1px solid #eef2f7;text-align:right">₹${Number(i.unit_price).toFixed(2)}</td><td style="padding:8px 10px;border-bottom:1px solid #eef2f7;text-align:right">₹${Number(i.line_total).toFixed(2)}</td></tr>`).join('');
  const html = layout({
    title: 'Medicine purchase invoice',
    greeting: `Dear ${bill.patient_name},`,
    paragraphs: [
      `Thank you for purchasing medicines from the <strong>${esc(bill.hospital_name)}</strong> Medicine Corner. Your invoice details are below.`,
      `<table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-radius:10px;border-collapse:separate;font-size:14px;color:#0f172a"><tr style="background:#f1f5f9;font-weight:700"><td style="padding:9px 10px">Medicine</td><td style="padding:9px 10px;text-align:center">Qty</td><td style="padding:9px 10px;text-align:right">Unit Price</td><td style="padding:9px 10px;text-align:right">Amount</td></tr>${itemRows}</table>`,
    ],
    rowsTitle: 'Invoice Summary',
    rows: [['Bill No.', bill.bill_no], ['Prescription No.', bill.prescription_no], ['Medicine Subtotal', `₹${Number(bill.subtotal).toFixed(2)}`], [`GST (${Number(bill.gst_rate)}%)`, `₹${Number(bill.gst_amount).toFixed(2)}`], ['Total Paid', { __html: `<span style="font-size:16px">₹${Number(bill.total_amount).toFixed(2)}</span>` }], ['Payment Mode', bill.payment_mode], ['Payment Status', bill.payment_status], ['Date', String(bill.paid_at || bill.created_at).slice(0, 16)]],
    brand: bill.hospital_name,
  });
  queue(bill.patient_email, `Medicine invoice ${bill.bill_no}`, html, 'PHARMACY_INVOICE', bill.hospital_id);
  sms.queueToPatient({ email: bill.patient_email, hospitalId: bill.hospital_id, text: `${bill.hospital_name}: Medicine bill ${bill.bill_no} of Rs.${Number(bill.total_amount).toFixed(2)} paid. Invoice sent to your account.`, template: 'PHARMACY_INVOICE' });
}

function pharmacyRefund(bill) {
  const html = layout({ title: 'Medicine bill refunded', greeting: `Dear ${bill.patient_name},`, paragraphs: [`Your medicine bill <strong>${esc(bill.bill_no)}</strong> for ₹${Number(bill.total_amount).toFixed(2)} has been refunded.${bill.refund_reason ? ` Reason: ${esc(bill.refund_reason)}` : ''}`], brand: bill.hospital_name });
  queue(bill.patient_email, `Refund processed – ${bill.bill_no}`, html, 'PHARMACY_REFUND', bill.hospital_id);
  sms.queueToPatient({ email: bill.patient_email, hospitalId: bill.hospital_id, text: `${bill.hospital_name}: Refund of Rs.${Number(bill.total_amount).toFixed(2)} processed for medicine bill ${bill.bill_no}.`, template: 'PHARMACY_REFUND' });
}

function labReportReady(t) {
  const html = layout({ title: 'Lab report available', greeting: `Dear ${t.patient_name},`, paragraphs: [`Your <strong>${esc(t.test_name)}</strong> report is now available in your patient portal under <em>Lab Reports</em>.`], button: { url: `${process.env.PATIENT_URL}/lab-reports`, label: 'View report' }, brand: t.hospital_name });
  queue(t.patient_email, `Your ${t.test_name} report is ready`, html, 'LAB_REPORT', t.hospital_id);
  sms.queueToPatient({ email: t.patient_email, hospitalId: t.hospital_id, text: `${t.hospital_name}: Your ${t.test_name} report is ready. View it in your patient portal under Lab Reports.`, template: 'LAB_REPORT' });
}

function labPaymentReceived(t) {
  const html = layout({
    title: 'Lab test payment received',
    greeting: `Dear ${t.patient_name},`,
    paragraphs: [`We have received your payment for the <strong>${esc(t.test_name)}</strong> test. Your report will be uploaded once it is ready, and we will email you when it is available.`],
    rowsTitle: 'Lab Payment Receipt',
    rows: [['Lab Test', t.test_name], ['Reference', t.appointment_no || t.admission_no || `LAB-${t.lab_test_id}`], ['Doctor', t.doctor_name], ['Hospital', t.hospital_name], ['Amount Paid', `₹${Number(t.price).toFixed(2)}`], ['Payment Method', t.payment_mode], ['Payment Status', 'PAID'], ['Paid On', String(t.paid_at || '').slice(0, 16)]],
    note: 'You can track the status of your test and download the report from the Lab Reports section of your patient portal.',
    noteTone: 'ok',
    button: { url: `${process.env.PATIENT_URL}/lab-reports`, label: 'View lab tests' },
    brand: t.hospital_name,
  });
  queue(t.patient_email, `${t.test_name} – lab payment received`, html, 'LAB_PAYMENT', t.hospital_id);
  sms.queueToPatient({ email: t.patient_email, hospitalId: t.hospital_id, text: `${t.hospital_name}: Payment of Rs.${Number(t.price).toFixed(2)} received for ${t.test_name} (${t.payment_mode}). We will notify you when the report is ready.`, template: 'LAB_PAYMENT' });
}

module.exports = { layout, send, queue, credentials, hospitalCreated, otpMail, passwordChanged, appointmentMail, consultationBillPaid, pharmacyInvoice, pharmacyRefund, labReportReady, labPaymentReceived, OUTBOX };
