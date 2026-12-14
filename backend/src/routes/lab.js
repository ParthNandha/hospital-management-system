const router = require('express').Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const crypto = require('crypto');
const { query, one } = require('../config/db');
const { auth, isLabStaff, isReceptionist, staffDesignation } = require('../middleware/auth');
const { ah, bad, notFound, forbidden } = require('../utils/http');
const mail = require('../services/mailer');
const { notify } = require('../services/notify');

const DIR = path.join(__dirname, '..', '..', 'private', 'lab-reports');
fs.mkdirSync(DIR, { recursive: true });
const ALLOWED = { 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png' };
const upload = multer({
  storage: multer.diskStorage({ destination: DIR, filename: (_r, f, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ALLOWED[f.mimetype] || ''}`) }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_r, f, cb) => {
    const ext = path.extname(f.originalname).toLowerCase();
    if (ALLOWED[f.mimetype] && ['.pdf', '.jpg', '.jpeg', '.png'].includes(ext)) return cb(null, true);
    cb(bad('Report must be a PDF, JPG or PNG file (max 5 MB)'));
  },
}).single('report');

const LAB = [auth(['ADMIN', 'STAFF']), staffDesignation(isLabStaff, 'laboratory')];
const LAB_OR_RECEPTION = [auth(['ADMIN', 'STAFF']), staffDesignation((d) => isLabStaff(d) || isReceptionist(d), 'laboratory / reception')];

const SELECT = `SELECT lt.*, m.test_name, m.test_code, m.sample_type, p.full_name AS patient_name, p.email AS patient_email, p.mobile_number AS patient_mobile,
  d.doctor_name, h.hospital_name, a.appointment_no, ad.admission_no, lr.lab_report_id, lr.original_name, lr.mime_type, lr.file_size, lr.result_summary, lr.created_at AS reported_at
  FROM tbl_lab_tests lt JOIN tbl_hospital_lab_test hl ON hl.hospital_lab_test_id=lt.hospital_lab_test_id JOIN tbl_master_lab_test m ON m.master_lab_test_id=hl.master_lab_test_id
  JOIN tbl_patients p ON p.patient_id=lt.patient_id JOIN tbl_doctors d ON d.doctor_id=lt.doctor_id JOIN tbl_hospitals h ON h.hospital_id=lt.hospital_id
  LEFT JOIN tbl_appointments a ON a.appointment_id=lt.appointment_id LEFT JOIN tbl_admissions ad ON ad.admission_id=lt.admission_id
  LEFT JOIN tbl_lab_reports lr ON lr.lab_test_id=lt.lab_test_id`;

function canView(t, u) {
  if (u.role === 'PATIENT') return t.patient_id === u.id;
  if (u.role === 'DOCTOR') return t.hospital_id === u.hospitalId;
  return t.hospital_id === u.hospitalId;
}

router.get('/tests', auth(['ADMIN', 'STAFF', 'DOCTOR', 'PATIENT']), ah(async (req, res) => {
  const u = req.user;
  const p = [];
  let w = 'WHERE 1=1';
  if (u.role === 'PATIENT') { w += ' AND lt.patient_id=?'; p.push(u.id); }
  else {
    w += ' AND lt.hospital_id=?'; p.push(u.hospitalId);
    if (u.role === 'DOCTOR' && !req.query.patient_id) { w += ' AND lt.doctor_id=?'; p.push(u.id); }
    if (u.role === 'STAFF' && !isLabStaff(u.designation) && !isReceptionist(u.designation)) throw forbidden('Only laboratory staff can view lab tests');
  }
  if (req.query.patient_id && u.role !== 'PATIENT') { w += ' AND lt.patient_id=?'; p.push(req.query.patient_id); }
  if (req.query.status) { w += ' AND lt.test_status IN (?)'; p.push(String(req.query.status).split(',')); }
  if (req.query.payment_status) { w += ' AND lt.payment_status=?'; p.push(req.query.payment_status); }
  if (req.query.appointment_id) { w += ' AND lt.appointment_id=?'; p.push(req.query.appointment_id); }
  if (req.query.search) { w += ' AND (p.full_name LIKE ? OR m.test_name LIKE ? OR a.appointment_no LIKE ?)'; const s = `%${req.query.search}%`; p.push(s, s, s); }
  res.json({ success: true, data: await query(`${SELECT} ${w} ORDER BY lt.lab_test_id DESC LIMIT 1000`, p) });
}));

router.patch('/tests/:id/status', ...LAB, ah(async (req, res) => {
  const to = req.body.test_status;
  if (!['SAMPLE_COLLECTED', 'CANCELLED'].includes(to)) throw bad('Invalid status');
  const t = await one('SELECT * FROM tbl_lab_tests WHERE lab_test_id=? AND hospital_id=?', [req.params.id, req.user.hospitalId]);
  if (!t) throw notFound('Lab test not found');
  if (t.test_status === 'REPORTED') throw bad('Report already uploaded');
  if (to === 'CANCELLED' && t.payment_status === 'PAID') throw bad('Paid tests cannot be cancelled');
  await query('UPDATE tbl_lab_tests SET test_status=?, updated_by=?, updated_by_role=? WHERE lab_test_id=?', [to, req.user.id, req.user.role, t.lab_test_id]);
  res.json({ success: true });
}));

router.patch('/tests/:id/payment', ...LAB_OR_RECEPTION, ah(async (req, res) => {
  if (!['CASH', 'UPI', 'CARD'].includes(req.body.payment_mode)) throw bad('Payment mode must be CASH, UPI or CARD');
  const r = await query("UPDATE tbl_lab_tests SET payment_status='PAID', payment_mode=?, paid_at=NOW(), updated_by=?, updated_by_role=? WHERE lab_test_id=? AND hospital_id=? AND payment_status='UNPAID' AND test_status<>'CANCELLED'",
    [req.body.payment_mode, req.user.id, req.user.role, req.params.id, req.user.hospitalId]);
  if (!r.affectedRows) throw bad('Test is already paid, cancelled or not found');
  const t = await one(`${SELECT} WHERE lt.lab_test_id=?`, [req.params.id]);
  if (t) mail.labPaymentReceived(t);
  if (t) await notify('PATIENT', t.patient_id, t.hospital_id, 'Lab payment received', `Payment of ₹${Number(t.price).toFixed(2)} received for ${t.test_name} (${req.body.payment_mode}). Your report will be uploaded once ready.`, '/lab-reports');
  res.json({ success: true, message: 'Lab payment recorded' });
}));

router.post('/tests/:id/report', ...LAB, upload, ah(async (req, res) => {
  if (!req.file) throw bad('Please attach the report file');
  const t = await one(`${SELECT} WHERE lt.lab_test_id=? AND lt.hospital_id=?`, [req.params.id, req.user.hospitalId]);
  if (!t) { fs.unlink(req.file.path, () => {}); throw notFound('Lab test not found'); }
  if (t.test_status === 'CANCELLED') { fs.unlink(req.file.path, () => {}); throw bad('Cannot upload a report for a cancelled test'); }
  if (t.payment_status !== 'PAID') { fs.unlink(req.file.path, () => {}); throw bad('Lab test payment is pending. The report can be uploaded only after payment is received.'); }
  const existing = await one('SELECT * FROM tbl_lab_reports WHERE lab_test_id=?', [t.lab_test_id]);
  if (existing && req.query.replace !== '1') { fs.unlink(req.file.path, () => {}); throw bad('A report has already been uploaded for this test. Use "Replace report" to update it.'); }
  if (existing) {
    await query('UPDATE tbl_lab_reports SET file_path=?, original_name=?, mime_type=?, file_size=?, result_summary=?, uploaded_by=? WHERE lab_report_id=?',
      [req.file.filename, req.file.originalname, req.file.mimetype, req.file.size, req.body.result_summary || null, req.user.id, existing.lab_report_id]);
    fs.unlink(path.join(DIR, existing.file_path), () => {});
  } else {
    await query('INSERT INTO tbl_lab_reports (lab_test_id,hospital_id,file_path,original_name,mime_type,file_size,result_summary,uploaded_by) VALUES (?,?,?,?,?,?,?,?)',
      [t.lab_test_id, t.hospital_id, req.file.filename, req.file.originalname, req.file.mimetype, req.file.size, req.body.result_summary || null, req.user.id]);
  }
  await query("UPDATE tbl_lab_tests SET test_status='REPORTED', updated_by=?, updated_by_role=? WHERE lab_test_id=?", [req.user.id, req.user.role, t.lab_test_id]);
  mail.labReportReady(t);
  await notify('DOCTOR', t.doctor_id, t.hospital_id, 'Lab report uploaded', `${t.test_name} for ${t.patient_name}`, '/lab-reports');
  await notify('PATIENT', t.patient_id, t.hospital_id, 'Lab report available', `${t.test_name} report is ready`, '/lab-reports');
  res.status(201).json({ success: true, message: 'Report uploaded' });
}));

router.get('/reports/:testId/file', auth(['ADMIN', 'STAFF', 'DOCTOR', 'PATIENT']), ah(async (req, res) => {
  const t = await one('SELECT lt.patient_id, lt.hospital_id, lr.file_path, lr.original_name, lr.mime_type FROM tbl_lab_tests lt JOIN tbl_lab_reports lr ON lr.lab_test_id=lt.lab_test_id WHERE lt.lab_test_id=?', [req.params.testId]);
  if (!t || !canView(t, req.user)) throw notFound('Report not found');
  res.setHeader('Content-Type', t.mime_type);
  res.setHeader('Content-Disposition', `inline; filename="${String(t.original_name || 'report').replace(/"/g, '')}"`);
  res.sendFile(path.join(DIR, t.file_path));
}));

module.exports = router;
