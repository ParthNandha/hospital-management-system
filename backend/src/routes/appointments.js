const router = require('express').Router();
const { query, one } = require('../config/db');
const { auth, isReceptionist } = require('../middleware/auth');
const { ah, required, bad, forbidden } = require('../utils/http');
const { fmtDate } = require('../utils/helpers');
const svc = require('../services/appointments');

const ANY = auth(['ADMIN', 'DOCTOR', 'STAFF', 'PATIENT']);

router.get('/', ANY, ah(async (req, res) => {
  const u = req.user;
  const p = [];
  let w = 'WHERE 1=1';
  if (u.role === 'PATIENT') { w += ' AND a.patient_id=?'; p.push(u.id); }
  else if (u.role === 'DOCTOR') { w += ' AND a.doctor_id=?'; p.push(u.id); }
  else { w += ' AND a.hospital_id=?'; p.push(u.hospitalId); }
  const f = req.query;
  if (f.status) { const st = String(f.status).split(','); w += ' AND a.appointment_status IN (?)'; p.push(st); }
  if (f.date) { w += ' AND a.appointment_date=?'; p.push(f.date); }
  if (f.from) { w += ' AND a.appointment_date>=?'; p.push(f.from); }
  if (f.to) { w += ' AND a.appointment_date<=?'; p.push(f.to); }
  if (f.doctor_id && u.role !== 'DOCTOR') { w += ' AND a.doctor_id=?'; p.push(f.doctor_id); }
  if (f.patient_id && u.role !== 'PATIENT') { w += ' AND a.patient_id=?'; p.push(f.patient_id); }
  if (f.department_id) { w += ' AND a.department_id=?'; p.push(f.department_id); }
  if (f.scope === 'today') { w += ' AND a.appointment_date=?'; p.push(fmtDate()); }
  if (f.scope === 'upcoming') { w += " AND a.appointment_date>? AND a.appointment_status NOT IN ('CANCELLED','REJECTED','COMPLETED')"; p.push(fmtDate()); }
  if (f.scope === 'past') { w += " AND (a.appointment_date<? OR a.appointment_status IN ('COMPLETED','CANCELLED','REJECTED','ADMITTED'))"; p.push(fmtDate()); }
  if (f.search) { w += ' AND (a.appointment_no LIKE ? OR p.full_name LIKE ? OR p.mobile_number LIKE ? OR d.doctor_name LIKE ?)'; const s = `%${f.search}%`; p.push(s, s, s, s); }
  const order = f.scope === 'past' ? 'DESC' : 'ASC';
  const rows = await query(`${svc.DETAIL_SELECT} ${w} ORDER BY a.appointment_date ${order}, a.appointment_time ${order} LIMIT 1000`, p);
  
  res.json({ success: true, data: rows.map((a) => {
    const d = svc.decorate(a, u);
    if (u.role === 'PATIENT' && d.consultation_payment_status === 'PENDING') d.consultation_bill_no = null;
    return d;
  }) });
}));

router.get('/slots', ANY, ah(async (req, res) => {
  required(req.query, ['doctor_id', 'date']);
  res.json({ success: true, data: await svc.availableSlots(req.query.doctor_id, req.query.date, { excludeAppointmentId: req.query.exclude || null }) });
}));

router.get('/:id', ANY, ah(async (req, res) => {
  const a = await svc.getDetail(req.params.id);
  svc.assertAccess(a, req.user);
  const out = svc.decorate(a, req.user);
  out.history = await query('SELECT * FROM tbl_appointment_status_history WHERE appointment_id=? ORDER BY history_id', [a.appointment_id]);
  out.consultation = await one('SELECT * FROM tbl_consultations WHERE appointment_id=?', [a.appointment_id]);
  out.prescriptions = await query(`SELECT pr.*, pi.prescription_item_id, pi.medicine_id, pi.dosage, pi.frequency, pi.duration_days, pi.meal_timing, pi.quantity, pi.dispensed_quantity, pi.instructions, m.medicine_name, m.generic_name
    FROM tbl_prescriptions pr JOIN tbl_prescription_items pi ON pi.prescription_id=pr.prescription_id JOIN tbl_medicines m ON m.medicine_id=pi.medicine_id WHERE pr.appointment_id=?`, [a.appointment_id]);
  out.lab_tests = await query(`SELECT lt.*, m.test_name, lr.lab_report_id, lr.file_path, lr.result_summary FROM tbl_lab_tests lt
    JOIN tbl_hospital_lab_test hl ON hl.hospital_lab_test_id=lt.hospital_lab_test_id JOIN tbl_master_lab_test m ON m.master_lab_test_id=hl.master_lab_test_id
    LEFT JOIN tbl_lab_reports lr ON lr.lab_test_id=lt.lab_test_id WHERE lt.appointment_id=?`, [a.appointment_id]);
  out.follow_up = await one(`SELECT f.*, a2.appointment_no AS follow_up_appointment_no, a2.appointment_status AS follow_up_status FROM tbl_follow_ups f
    JOIN tbl_appointments a2 ON a2.appointment_id=f.follow_up_appointment_id WHERE f.parent_appointment_id=?`, [a.appointment_id]);
  if (req.user.role === 'PATIENT' && out.consultation_payment_status === 'PENDING') out.consultation_bill_no = null;
  res.json({ success: true, data: out });
}));

router.post('/', ANY, ah(async (req, res) => {
  const u = req.user;
  const b = { ...req.body };
  required(b, ['doctor_id', 'appointment_type', 'appointment_date', 'appointment_time', 'payment_mode']);
  if (u.role === 'DOCTOR') throw forbidden('Doctors create follow-ups from the consultation screen');
  if (u.role === 'STAFF' && !isReceptionist(u.designation)) throw forbidden('Only receptionist / front desk staff can book appointments');
  if (u.role === 'PATIENT') b.patient_id = u.id;
  else required(b, ['patient_id']);
  const a = await svc.book(b, u);
  res.status(201).json({ success: true, message: 'Appointment booked successfully. It is pending doctor confirmation.', data: svc.decorate(a, u) });
}));

router.patch('/:id/status', ANY, ah(async (req, res) => {
  required(req.body, ['status']);
  const data = await svc.changeStatus(req.params.id, String(req.body.status).toUpperCase(), req.user, { reason: req.body.reason || null });
  res.json({ success: true, message: `Appointment ${data.appointment_status.replace('_', ' ').toLowerCase()}`, data });
}));

router.patch('/:id/reschedule', ANY, ah(async (req, res) => {
  required(req.body, ['appointment_date', 'appointment_time']);
  const data = await svc.reschedule(req.params.id, req.body, req.user);
  res.json({ success: true, message: 'Appointment rescheduled. The patient has been notified by email.', data });
}));

module.exports = router;
