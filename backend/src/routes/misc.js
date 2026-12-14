/** Notifications, role dashboards and hospital reports. */
const router = require('express').Router();
const { query } = require('../config/db');
const { auth } = require('../middleware/auth');
const { ah, notFound, forbidden } = require('../utils/http');
const { fmtDate } = require('../utils/helpers');

const ANY = auth(['SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT']);

router.get('/notifications', ANY, ah(async (req, res) => {
  const rows = await query('SELECT * FROM tbl_notifications WHERE user_role=? AND user_id=? ORDER BY notification_id DESC LIMIT 50', [req.user.role, req.user.id]);
  const [{ unread }] = await query('SELECT COUNT(*) unread FROM tbl_notifications WHERE user_role=? AND user_id=? AND is_read=0', [req.user.role, req.user.id]);
  res.json({ success: true, data: { items: rows, unread } });
}));
router.patch('/notifications/read-all', ANY, ah(async (req, res) => {
  await query('UPDATE tbl_notifications SET is_read=1 WHERE user_role=? AND user_id=?', [req.user.role, req.user.id]);
  res.json({ success: true });
}));
router.patch('/notifications/:id/read', ANY, ah(async (req, res) => {
  await query('UPDATE tbl_notifications SET is_read=1 WHERE notification_id=? AND user_role=? AND user_id=?', [req.params.id, req.user.role, req.user.id]);
  res.json({ success: true });
}));

/** Role-aware dashboard summary */
router.get('/dashboard', auth(['ADMIN', 'DOCTOR', 'STAFF', 'PATIENT']), ah(async (req, res) => {
  const u = req.user;
  const today = fmtDate();
  if (u.role === 'PATIENT') {
    const [s] = await query(`SELECT SUM(appointment_date>=? AND appointment_status IN ('PENDING','CONFIRMED','IN_WAITING')) upcoming,
      SUM(appointment_status='COMPLETED') completed, COUNT(*) total FROM tbl_appointments WHERE patient_id=?`, [today, u.id]);
    return res.json({ success: true, data: s });
  }
  const scope = u.role === 'DOCTOR' ? 'doctor_id=?' : 'hospital_id=?';
  const sid = u.role === 'DOCTOR' ? u.id : u.hospitalId;
  const [s] = await query(`SELECT
      SUM(appointment_date=?) today_total,
      SUM(appointment_date=? AND appointment_status='PENDING') today_pending,
      SUM(appointment_date=? AND appointment_status IN ('CONFIRMED','IN_WAITING','IN_PROGRESS')) today_active,
      SUM(appointment_date=? AND appointment_status='IN_WAITING') today_waiting,
      SUM(appointment_date=? AND appointment_status='COMPLETED') today_completed,
      SUM(appointment_date>? AND appointment_status IN ('PENDING','CONFIRMED')) upcoming,
      SUM(appointment_status='PENDING') pending_total,
      COUNT(DISTINCT patient_id) patients
    FROM tbl_appointments WHERE ${scope}`, [today, today, today, today, today, today, sid]);
  const extra = {};
  if (u.role !== 'DOCTOR') {
    const [x] = await query(`SELECT
      (SELECT COUNT(*) FROM tbl_doctors WHERE hospital_id=? AND status_flag=1) doctors,
      (SELECT COUNT(*) FROM tbl_staffs WHERE hospital_id=? AND status_flag=1) staff,
      (SELECT COUNT(*) FROM tbl_departments WHERE hospital_id=? AND status_flag=1) departments,
      (SELECT COUNT(*) FROM tbl_admissions WHERE hospital_id=? AND admission_status='ADMITTED') admitted,
      (SELECT COUNT(*) FROM tbl_beds WHERE hospital_id=? AND status_flag=1) beds,
      (SELECT COUNT(*) FROM tbl_beds WHERE hospital_id=? AND status_flag=1 AND bed_status='AVAILABLE') beds_available,
      (SELECT COUNT(*) FROM tbl_consultation_bills WHERE hospital_id=? AND payment_status='PENDING') pending_cash_bills,
      (SELECT COUNT(*) FROM tbl_lab_tests WHERE hospital_id=? AND test_status IN ('PENDING','SAMPLE_COLLECTED')) pending_lab_tests`,
    Array(8).fill(u.hospitalId));
    Object.assign(extra, x);
  } else {
    const [x] = await query("SELECT COUNT(*) admitted FROM tbl_admissions WHERE doctor_id=? AND admission_status='ADMITTED'", [u.id]);
    Object.assign(extra, x);
  }
  const week = await query(`SELECT appointment_date AS date, COUNT(*) AS count FROM tbl_appointments WHERE ${scope} AND appointment_date BETWEEN DATE_SUB(?, INTERVAL 6 DAY) AND ? GROUP BY appointment_date ORDER BY appointment_date`, [sid, today, today]);
  res.json({ success: true, data: { ...s, ...extra, week } });
}));

/** Hospital Admin reports for a date range */
router.get('/reports', auth(['ADMIN']), ah(async (req, res) => {
  const h = req.user.hospitalId;
  const from = req.query.from || fmtDate(new Date(Date.now() - 29 * 86400000));
  const to = req.query.to || fmtDate();
  const byStatus = await query('SELECT appointment_status AS status, COUNT(*) count FROM tbl_appointments WHERE hospital_id=? AND appointment_date BETWEEN ? AND ? GROUP BY appointment_status', [h, from, to]);
  const byDoctor = await query(`SELECT d.doctor_name, COUNT(a.appointment_id) total, SUM(a.appointment_status='COMPLETED') completed, SUM(a.appointment_status IN ('CANCELLED','REJECTED')) cancelled
    FROM tbl_doctors d LEFT JOIN tbl_appointments a ON a.doctor_id=d.doctor_id AND a.appointment_date BETWEEN ? AND ? WHERE d.hospital_id=? GROUP BY d.doctor_id ORDER BY total DESC`, [from, to, h]);
  const byDepartment = await query(`SELECT dm.department_name, COUNT(a.appointment_id) total FROM tbl_departments dep JOIN tbl_department_master dm ON dm.department_master_id=dep.department_master_id
    LEFT JOIN tbl_appointments a ON a.department_id=dep.department_id AND a.appointment_date BETWEEN ? AND ? WHERE dep.hospital_id=? GROUP BY dep.department_id ORDER BY total DESC`, [from, to, h]);
  const [revenue] = await query(`SELECT
    (SELECT IFNULL(SUM(consultation_fee),0) FROM tbl_consultation_bills WHERE hospital_id=? AND payment_status='COMPLETED' AND DATE(paid_at) BETWEEN ? AND ?) consultation,
    (SELECT IFNULL(SUM(total_amount),0) FROM tbl_pharmacy_bills WHERE hospital_id=? AND payment_status='COMPLETED' AND DATE(paid_at) BETWEEN ? AND ?) pharmacy,
    (SELECT IFNULL(SUM(gst_amount),0) FROM tbl_pharmacy_bills WHERE hospital_id=? AND payment_status='COMPLETED' AND DATE(paid_at) BETWEEN ? AND ?) pharmacy_gst,
    (SELECT IFNULL(SUM(price),0) FROM tbl_lab_tests WHERE hospital_id=? AND payment_status='PAID' AND DATE(paid_at) BETWEEN ? AND ?) lab,
    (SELECT COUNT(*) FROM tbl_admissions WHERE hospital_id=? AND DATE(admission_datetime) BETWEEN ? AND ?) admissions`,
  [h, from, to, h, from, to, h, from, to, h, from, to, h, from, to]);
  const daily = await query(`SELECT appointment_date AS date, COUNT(*) total, SUM(appointment_status='COMPLETED') completed FROM tbl_appointments
    WHERE hospital_id=? AND appointment_date BETWEEN ? AND ? GROUP BY appointment_date ORDER BY appointment_date`, [h, from, to]);
  res.json({ success: true, data: { from, to, byStatus, byDoctor, byDepartment, revenue, daily } });
}));


/**
 * GET /api/sms-logs — SMS sent to patients for this hospital's events (Hospital Admin only).
 * Query: status, template, search (patient name / mobile / message), from, to (YYYY-MM-DD), page, pageSize.
 */
router.get('/sms-logs', auth(['ADMIN']), ah(async (req, res) => {
  const h = req.user.hospitalId;
  let w = 'WHERE sl.hospital_id=?';
  const p = [h];
  if (req.query.status) { w += ' AND sl.status IN (?)'; p.push(String(req.query.status).split(',')); }
  if (req.query.template) { w += ' AND sl.template=?'; p.push(req.query.template); }
  if (req.query.from) { w += ' AND sl.created_at >= ?'; p.push(`${req.query.from} 00:00:00`); }
  if (req.query.to) { w += ' AND sl.created_at <= ?'; p.push(`${req.query.to} 23:59:59`); }
  if (req.query.search) {
    const q = `%${String(req.query.search).trim()}%`;
    w += ' AND (pt.full_name LIKE ? OR sl.to_mobile LIKE ? OR pt.mobile_number LIKE ? OR sl.message LIKE ?)'; p.push(q, q, q, q);
  }
  const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 20, 1), 100);
  const page = Math.max(Number(req.query.page) || 1, 1);
  const from = 'FROM tbl_sms_logs sl LEFT JOIN tbl_patients pt ON pt.patient_id=sl.patient_id';
  const [{ total }] = await query(`SELECT COUNT(*) total ${from} ${w}`, p);
  const items = await query(`SELECT sl.sms_log_id, sl.created_at, sl.to_mobile, sl.template, sl.message, sl.status, sl.provider_ref, sl.error,
      sl.patient_id, pt.full_name AS patient_name, pt.mobile_number AS patient_mobile
    ${from} ${w} ORDER BY sl.sms_log_id DESC LIMIT ? OFFSET ?`, [...p, pageSize, (page - 1) * pageSize]);
  const counts = await query('SELECT status, COUNT(*) count FROM tbl_sms_logs WHERE hospital_id=? GROUP BY status', [h]);
  const summary = { SENT: 0, OUTBOX: 0, FAILED: 0, SKIPPED: 0 };
  for (const c of counts) summary[c.status] = Number(c.count);
  res.json({ success: true, data: { items, total: Number(total), page, pageSize, summary, mode: require('../services/sms').twilioReady() ? 'TWILIO' : 'DEV_OUTBOX' } });
}));


/**
 * GET /api/email-logs — emails sent for this hospital (patients, doctors, staff, admin). Hospital Admin only.
 * Query: status, template, search (recipient / subject), from, to, page, pageSize.
 */
const SECRET_TEMPLATES = ['CREDENTIALS', 'OTP', 'PASSWORD_RESET']; // contain passwords / codes: never previewable
router.get('/email-logs', auth(['ADMIN']), ah(async (req, res) => {
  const h = req.user.hospitalId;
  let w = 'WHERE el.hospital_id=?';
  const p = [h];
  if (req.query.status) { w += ' AND el.status IN (?)'; p.push(String(req.query.status).split(',')); }
  if (req.query.template) { w += ' AND el.template=?'; p.push(req.query.template); }
  if (req.query.from) { w += ' AND el.created_at >= ?'; p.push(`${req.query.from} 00:00:00`); }
  if (req.query.to) { w += ' AND el.created_at <= ?'; p.push(`${req.query.to} 23:59:59`); }
  if (req.query.search) { const q = `%${String(req.query.search).trim()}%`; w += ' AND (el.to_email LIKE ? OR el.subject LIKE ?)'; p.push(q, q); }
  const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 20, 1), 100);
  const page = Math.max(Number(req.query.page) || 1, 1);
  const [{ total }] = await query(`SELECT COUNT(*) total FROM tbl_email_logs el ${w}`, p);
  const rows = await query(`SELECT el.email_log_id, el.created_at, el.to_email, el.subject, el.template, el.status, el.error, el.file_name,
      COALESCE(pt.full_name, d.doctor_name, s.full_name, ad.full_name) AS recipient_name,
      CASE WHEN pt.patient_id IS NOT NULL THEN 'Patient' WHEN d.doctor_id IS NOT NULL THEN 'Doctor' WHEN s.staff_id IS NOT NULL THEN 'Staff' WHEN ad.admin_id IS NOT NULL THEN 'Admin' END AS recipient_type
    FROM tbl_email_logs el
    LEFT JOIN tbl_patients pt ON pt.email=el.to_email
    LEFT JOIN tbl_doctors d ON d.email=el.to_email AND d.hospital_id=el.hospital_id
    LEFT JOIN tbl_staffs s ON s.email=el.to_email AND s.hospital_id=el.hospital_id
    LEFT JOIN tbl_admin ad ON ad.email=el.to_email
    ${w} ORDER BY el.email_log_id DESC LIMIT ? OFFSET ?`, [...p, pageSize, (page - 1) * pageSize]);
  const items = rows.map(({ file_name: f, ...r }) => ({ ...r, can_preview: !!f && !SECRET_TEMPLATES.includes(r.template) }));
  const counts = await query('SELECT status, COUNT(*) count FROM tbl_email_logs WHERE hospital_id=? GROUP BY status', [h]);
  const summary = { SENT: 0, OUTBOX: 0, FAILED: 0, SKIPPED: 0 };
  for (const c of counts) summary[c.status] = Number(c.count);
  res.json({ success: true, data: { items, total: Number(total), page, pageSize, summary, mode: process.env.SMTP_HOST ? 'SMTP' : 'DEV_OUTBOX' } });
}));

/** GET /api/email-logs/:id/preview — HTML of a stored (dev outbox) email of this hospital. Credential/OTP emails are never shown. */
router.get('/email-logs/:id/preview', auth(['ADMIN']), ah(async (req, res) => {
  const fs = require('fs');
  const path = require('path');
  const [row] = await query('SELECT template, file_name FROM tbl_email_logs WHERE email_log_id=? AND hospital_id=?', [req.params.id, req.user.hospitalId]);
  if (!row) throw notFound('Email not found');
  if (SECRET_TEMPLATES.includes(row.template)) throw forbidden('This email contains login credentials or a one-time code and cannot be viewed');
  const file = row.file_name && path.join(require('../services/mailer').OUTBOX, path.basename(row.file_name));
  if (!file || !fs.existsSync(file)) throw notFound('The content of this email is not stored (only delivery details are logged)');
  const raw = fs.readFileSync(file, 'utf8');
  const html = raw.startsWith('<!--') ? raw.slice(raw.indexOf('-->') + 3).trimStart() : raw; // drop dev-outbox meta comment
  res.json({ success: true, data: { html } });
}));

module.exports = router;
