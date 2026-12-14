const router = require('express').Router();
const { query, one } = require('../config/db');
const { auth, isReceptionist } = require('../middleware/auth');
const { ah, bad, notFound, forbidden } = require('../utils/http');
const mail = require('../services/mailer');
const appt = require('../services/appointments');

const SELECT = `SELECT cb.*, a.appointment_no, a.appointment_date, a.appointment_time, a.appointment_type, a.appointment_status,
  p.full_name AS patient_name, p.email AS patient_email, p.mobile_number AS patient_mobile,
  d.doctor_name, dm.department_name, h.hospital_name, h.hospital_address, h.contact_number AS hospital_contact
  FROM tbl_consultation_bills cb JOIN tbl_appointments a ON a.appointment_id=cb.appointment_id JOIN tbl_patients p ON p.patient_id=cb.patient_id
  JOIN tbl_doctors d ON d.doctor_id=cb.doctor_id JOIN tbl_hospitals h ON h.hospital_id=cb.hospital_id
  JOIN tbl_departments dep ON dep.department_id=a.department_id JOIN tbl_department_master dm ON dm.department_master_id=dep.department_master_id`;

router.get('/consultation', auth(['ADMIN', 'DOCTOR', 'STAFF', 'PATIENT']), ah(async (req, res) => {
  const u = req.user;
  const p = [];
  let w = 'WHERE 1=1';
  if (u.role === 'PATIENT') { w += " AND cb.patient_id=? AND cb.payment_status='COMPLETED'"; p.push(u.id); }
  else {
    if (u.role === 'STAFF' && !isReceptionist(u.designation)) throw forbidden('Only receptionist staff can view consultation bills');
    w += ' AND cb.hospital_id=?'; p.push(u.hospitalId);
    if (u.role === 'DOCTOR') { w += ' AND cb.doctor_id=?'; p.push(u.id); }
    if (req.query.payment_status) { w += ' AND cb.payment_status=?'; p.push(req.query.payment_status); }
    if (req.query.payment_method) { w += ' AND cb.payment_method=?'; p.push(req.query.payment_method); }
  }
  if (req.query.from) { w += ' AND DATE(cb.created_at)>=?'; p.push(req.query.from); }
  if (req.query.to) { w += ' AND DATE(cb.created_at)<=?'; p.push(req.query.to); }
  if (req.query.search) { w += ' AND (cb.bill_no LIKE ? OR a.appointment_no LIKE ? OR p.full_name LIKE ?)'; const s = `%${req.query.search}%`; p.push(s, s, s); }
  res.json({ success: true, data: await query(`${SELECT} ${w} ORDER BY cb.consultation_bill_id DESC LIMIT 1000`, p) });
}));

router.get('/consultation/:id', auth(['ADMIN', 'DOCTOR', 'STAFF', 'PATIENT']), ah(async (req, res) => {
  const b = await one(`${SELECT} WHERE cb.consultation_bill_id=?`, [req.params.id]);
  const u = req.user;
  if (!b) throw notFound('Bill not found');
  if (u.role === 'PATIENT' && (b.patient_id !== u.id || b.payment_status !== 'COMPLETED')) throw notFound('Bill not found');
  if (u.role !== 'PATIENT' && b.hospital_id !== u.hospitalId) throw notFound('Bill not found');
  if (u.role === 'DOCTOR' && b.doctor_id !== u.id) throw notFound('Bill not found');
  res.json({ success: true, data: b });
}));

router.patch('/consultation/:id/pay', auth(['ADMIN', 'STAFF']), ah(async (req, res) => {
  const u = req.user;
  if (u.role === 'STAFF' && !isReceptionist(u.designation)) throw forbidden('Only receptionist staff can record consultation payments');
  const b = await one('SELECT cb.*, a.appointment_status FROM tbl_consultation_bills cb JOIN tbl_appointments a ON a.appointment_id=cb.appointment_id WHERE cb.consultation_bill_id=? AND cb.hospital_id=?', [req.params.id, u.hospitalId]);
  if (!b) throw notFound('Bill not found');
  if (b.payment_status !== 'PENDING') throw bad(`Bill is already ${b.payment_status.toLowerCase()}`);
  if (['CANCELLED', 'REJECTED', 'PENDING'].includes(b.appointment_status)) throw bad(`Payment cannot be collected while the appointment is ${b.appointment_status.toLowerCase()}`);
  const r = await query("UPDATE tbl_consultation_bills SET payment_status='COMPLETED', paid_at=NOW(), received_by=?, received_by_role=?, payment_reference=? WHERE consultation_bill_id=? AND payment_status='PENDING'",
    [u.id, u.role, req.body.payment_reference || null, b.consultation_bill_id]);
  if (!r.affectedRows) throw bad('Bill was already updated');
  const full = await appt.billDetail(b.appointment_id);
  mail.consultationBillPaid(full);
  res.json({ success: true, message: 'Cash payment recorded. The bill is now visible to the patient.' });
}));

module.exports = router;
