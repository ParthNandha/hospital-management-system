const router = require('express').Router();
const { query, one, tx } = require('../config/db');
const { auth } = require('../middleware/auth');
const { ah, required, bad, notFound, conflict } = require('../utils/http');
const { docNo, fmtDateTime } = require('../utils/helpers');
const appt = require('../services/appointments');
const { MED_SELECT, medicineProblem } = require('../services/pharmacy');
const mail = require('../services/mailer');
const { notifyHospital } = require('../services/notify');

const DOCTOR = auth(['DOCTOR']);
const FREQ = /^([0-9](\.5)?-){2}[0-9](\.5)?$|^(OD|BD|TDS|QID|SOS|HS|STAT|WEEKLY)$/i;

function vitals(b) {
  required(b, ['blood_pressure', 'temperature', 'spo2', 'heart_rate', 'clinical_description']);
  if (!/^\d{2,3}\/\d{2,3}$/.test(String(b.blood_pressure).trim())) throw bad('Blood pressure must look like 120/80');
  const t = Number(b.temperature); if (!(t >= 90 && t <= 110) && !(t >= 32 && t <= 43)) throw bad('Temperature looks invalid (°F 90–110 or °C 32–43)');
  const s = Number(b.spo2); if (!(s >= 50 && s <= 100)) throw bad('SpO2 must be between 50 and 100');
  const hr = Number(b.heart_rate); if (!(hr >= 20 && hr <= 250)) throw bad('Heart rate must be between 20 and 250');
}

async function validateRx(items, hospitalId) {
  if (!items?.length) return [];
  const seen = new Set();
  const out = [];
  for (const it of items) {
    required(it, ['medicine_id', 'frequency', 'duration_days', 'meal_timing', 'quantity']);
    if (seen.has(Number(it.medicine_id))) throw bad('The same medicine is prescribed more than once');
    seen.add(Number(it.medicine_id));
    const m = await one(`${MED_SELECT} WHERE m.medicine_id=? AND m.hospital_id=?`, [it.medicine_id, hospitalId]);
    if (!m) throw bad('Selected medicine is not available in this hospital');
    const qty = Number(it.quantity), days = Number(it.duration_days);
    if (!Number.isInteger(qty) || qty <= 0) throw bad(`Quantity for ${m.medicine_name} must be greater than 0`);
    if (!Number.isInteger(days) || days <= 0 || days > 365) throw bad(`Duration for ${m.medicine_name} must be 1–365 days`);
    if (!FREQ.test(String(it.frequency).trim())) throw bad(`Invalid frequency for ${m.medicine_name} (use e.g. 1-0-1, OD, BD, TDS)`);
    if (!['BEFORE_MEAL', 'AFTER_MEAL'].includes(it.meal_timing)) throw bad('Meal timing must be Before Meal or After Meal');
    const problem = medicineProblem(m, qty);
    if (problem) throw bad(problem);
    out.push({ ...it, quantity: qty, duration_days: days, dosage: it.dosage || m.dosage, medicine_name: m.medicine_name });
  }
  return out;
}

async function validateLabs(ids, hospitalId) {
  if (!ids?.length) return [];
  const uniq = [...new Set(ids.map(Number))];
  const rows = await query(`SELECT hl.hospital_lab_test_id, hl.price FROM tbl_hospital_lab_test hl JOIN tbl_master_lab_test m ON m.master_lab_test_id=hl.master_lab_test_id
    WHERE hl.hospital_id=? AND hl.status_flag=1 AND m.status_flag=1 AND hl.price>0 AND hl.hospital_lab_test_id IN (?)`, [hospitalId, uniq]);
  if (rows.length !== uniq.length) throw bad('One or more selected lab tests are inactive or not available in this hospital');
  return rows;
}

async function insertRx(q, items, ctx) {
  if (!items.length) return null;
  const r = await q(`INSERT INTO tbl_prescriptions (prescription_no,hospital_id,patient_id,doctor_id,appointment_id,admission_id,consultation_id,prescription_status,pharmacy_status,notes,created_by)
    VALUES (?,?,?,?,?,?,?,'ACTIVE','NOT_ARRIVED',?,?)`, [docNo('RX'), ctx.hospital_id, ctx.patient_id, ctx.doctor_id, ctx.appointment_id || null, ctx.admission_id || null, ctx.consultation_id, ctx.notes || null, ctx.doctor_id]);
  for (const it of items) {
    await q('INSERT INTO tbl_prescription_items (prescription_id,medicine_id,dosage,frequency,duration_days,meal_timing,quantity,instructions) VALUES (?,?,?,?,?,?,?,?)',
      [r.insertId, it.medicine_id, it.dosage, String(it.frequency).toUpperCase(), it.duration_days, it.meal_timing, it.quantity, it.instructions || null]);
  }
  return r.insertId;
}

router.post('/appointment/:id', DOCTOR, ah(async (req, res) => {
  const a = await appt.getDetail(req.params.id);
  appt.assertAccess(a, req.user);
  if (a.appointment_status !== 'IN_PROGRESS') throw bad('Consultation can only be completed for an appointment that is In Progress');
  const b = req.body;
  vitals(b);
  required(b, ['diagnosis']);
  const rx = await validateRx(b.prescriptions, a.hospital_id);
  const labs = await validateLabs(b.lab_test_ids, a.hospital_id);
  let fu = null;
  if (b.follow_up?.date) {
    required(b.follow_up, ['date', 'time']);
    fu = { ...b.follow_up, time: await appt.validateSlot(a.doctor_id, b.follow_up.date, b.follow_up.time) };
  }

  const result = await tx(async ({ q }) => {
    const c = await q(`INSERT INTO tbl_consultations (hospital_id,patient_id,doctor_id,appointment_id,consultation_type,visit_datetime,blood_pressure,temperature,spo2,heart_rate,
        chief_complaint,diagnosis,clinical_description,patient_condition,advice,follow_up_required,created_by) VALUES (?,?,?,?,'OPD',?,?,?,?,?,?,?,?,?,?,?,?)`,
    [a.hospital_id, a.patient_id, a.doctor_id, a.appointment_id, fmtDateTime(), b.blood_pressure, b.temperature, b.spo2, b.heart_rate,
      b.chief_complaint || a.appointment_reason, b.diagnosis, b.clinical_description, b.patient_condition || null, b.advice || null, fu ? 1 : 0, req.user.id]);
    const ctx = { hospital_id: a.hospital_id, patient_id: a.patient_id, doctor_id: a.doctor_id, appointment_id: a.appointment_id, consultation_id: c.insertId, notes: b.prescription_notes };
    const rxId = await insertRx(q, rx, ctx);
    for (const l of labs) {
      await q('INSERT INTO tbl_lab_tests (hospital_id,hospital_lab_test_id,appointment_id,consultation_id,patient_id,doctor_id,price,created_by) VALUES (?,?,?,?,?,?,?,?)',
        [a.hospital_id, l.hospital_lab_test_id, a.appointment_id, c.insertId, a.patient_id, a.doctor_id, l.price, req.user.id]);
    }
    let fuApptId = null;
    if (fu) {

      const doc = await one('SELECT consultation_charges FROM tbl_doctors WHERE doctor_id=?', [a.doctor_id]);
      const r = await q(`INSERT INTO tbl_appointments (appointment_no,parent_appointment_id,patient_id,doctor_id,hospital_id,department_id,appointment_type,appointment_date,appointment_time,
          appointment_reason,payment_mode,appointment_status,is_follow_up,confirmed_at,created_by,created_by_role) VALUES (?,?,?,?,?,?,?,?,?,?, 'CASH','CONFIRMED',1,NOW(),?,'DOCTOR')`,
      [docNo('APT'), a.appointment_id, a.patient_id, a.doctor_id, a.hospital_id, a.department_id, fu.appointment_type || a.appointment_type, fu.date, fu.time, fu.notes || `Follow-up for ${a.appointment_no}`, req.user.id]);
      fuApptId = r.insertId;
      await appt.history(q, fuApptId, null, 'CONFIRMED', 'FOLLOW_UP_CREATED', req.user, `Follow-up of ${a.appointment_no}`);
      await q(`INSERT INTO tbl_consultation_bills (bill_no,hospital_id,appointment_id,patient_id,doctor_id,consultation_fee,payment_method,payment_status) VALUES (?,?,?,?,?,?,'CASH','PENDING')`,
        [docNo('CB'), a.hospital_id, fuApptId, a.patient_id, a.doctor_id, appt.feeFor(doc, fu.appointment_type || a.appointment_type)]);
      await q(`INSERT INTO tbl_follow_ups (hospital_id,patient_id,doctor_id,parent_appointment_id,follow_up_appointment_id,consultation_id,follow_up_date,follow_up_time,notes,created_by)
        VALUES (?,?,?,?,?,?,?,?,?,?)`, [a.hospital_id, a.patient_id, a.doctor_id, a.appointment_id, fuApptId, c.insertId, fu.date, fu.time, fu.notes || null, req.user.id]);
    }
    const u = await q(`UPDATE tbl_appointments SET appointment_status='COMPLETED', thank_you_sent=1, follow_up_sent=?, updated_by=?, updated_by_role='DOCTOR' WHERE appointment_id=? AND appointment_status='IN_PROGRESS'`,
      [fu ? 1 : 0, req.user.id, a.appointment_id]);
    if (!u.affectedRows) throw conflict('Appointment status changed. Please refresh.');
    await appt.history(q, a.appointment_id, 'IN_PROGRESS', 'COMPLETED', 'CONSULTATION_SUBMITTED', req.user);
    await q('UPDATE tbl_patients SET last_visit=NOW(), blood_pressure=?, temperature=?, oxygen_saturation=?, heart_rate=? WHERE patient_id=?', [b.blood_pressure, b.temperature, b.spo2, b.heart_rate, a.patient_id]);
    return { consultation_id: c.insertId, prescription_id: rxId, follow_up_appointment_id: fuApptId };
  });

  mail.appointmentMail('COMPLETED', await appt.getDetail(a.appointment_id));
  if (result.follow_up_appointment_id) mail.appointmentMail('FOLLOW_UP', await appt.getDetail(result.follow_up_appointment_id));
  if (labs.length) await notifyHospital(a.hospital_id, 'New lab tests ordered', `${labs.length} test(s) for ${a.patient_name} (${a.appointment_no})`, '/lab');
  if (rx.length) await notifyHospital(a.hospital_id, 'New prescription', `Prescription for ${a.patient_name} from ${a.doctor_name}`, '/pharmacy/prescriptions');
  res.status(201).json({ success: true, message: 'Consultation saved and appointment completed', data: result });
}));

router.post('/admission/:id', DOCTOR, ah(async (req, res) => {
  const ad = await one('SELECT * FROM tbl_admissions WHERE admission_id=? AND hospital_id=?', [req.params.id, req.user.hospitalId]);
  if (!ad) throw notFound('Admission not found');
  if (ad.admission_status !== 'ADMITTED') throw bad('Patient is not currently admitted');
  const b = req.body;
  vitals(b);
  required(b, ['consultation_type', 'patient_condition']);
  const types = ['MORNING_ROUND', 'EVENING_VISIT', 'EMERGENCY_REVIEW', 'SPECIALIST_REVIEW', 'OTHER'];
  if (!types.includes(b.consultation_type)) throw bad('Invalid consultation type');
  if (!['STABLE', 'CRITICAL', 'IMPROVING', 'READY_FOR_DISCHARGE'].includes(b.patient_condition)) throw bad('Invalid patient condition');
  const visit = b.visit_datetime ? String(b.visit_datetime).replace('T', ' ').slice(0, 19) : fmtDateTime();
  if (new Date(visit.replace(' ', 'T')) > new Date(Date.now() + 5 * 60000)) throw bad('Visit date/time cannot be in the future');
  const rx = await validateRx(b.prescriptions, ad.hospital_id);
  const labs = await validateLabs(b.lab_test_ids, ad.hospital_id);
  const out = await tx(async ({ q }) => {
    const c = await q(`INSERT INTO tbl_consultations (hospital_id,patient_id,doctor_id,admission_id,consultation_type,visit_datetime,blood_pressure,temperature,spo2,heart_rate,
        clinical_description,diagnosis,patient_condition,advice,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [ad.hospital_id, ad.patient_id, req.user.id, ad.admission_id, b.consultation_type, visit, b.blood_pressure, b.temperature, b.spo2, b.heart_rate, b.clinical_description, b.diagnosis || null, b.patient_condition, b.advice || null, req.user.id]);
    const rxId = await insertRx(q, rx, { hospital_id: ad.hospital_id, patient_id: ad.patient_id, doctor_id: req.user.id, admission_id: ad.admission_id, consultation_id: c.insertId, notes: b.prescription_notes });
    for (const l of labs) {
      await q('INSERT INTO tbl_lab_tests (hospital_id,hospital_lab_test_id,admission_id,consultation_id,patient_id,doctor_id,price,created_by) VALUES (?,?,?,?,?,?,?,?)',
        [ad.hospital_id, l.hospital_lab_test_id, ad.admission_id, c.insertId, ad.patient_id, req.user.id, l.price, req.user.id]);
    }
    return { consultation_id: c.insertId, prescription_id: rxId };
  });
  if (rx.length) await notifyHospital(ad.hospital_id, 'New in-patient prescription', `Admission ${ad.admission_no}`, '/pharmacy/prescriptions');
  res.status(201).json({ success: true, message: 'Daily consultation recorded', data: out });
}));

router.get('/', auth(['DOCTOR', 'ADMIN', 'STAFF', 'PATIENT']), ah(async (req, res) => {
  const u = req.user;
  const p = [];
  let w = 'WHERE 1=1';
  if (u.role === 'PATIENT') { w += ' AND c.patient_id=?'; p.push(u.id); }
  else {
    w += ' AND c.hospital_id=?'; p.push(u.hospitalId);
    if (req.query.patient_id) { w += ' AND c.patient_id=?'; p.push(req.query.patient_id); }
    if (req.query.admission_id) { w += ' AND c.admission_id=?'; p.push(req.query.admission_id); }
    if (!req.query.patient_id && !req.query.admission_id && u.role === 'DOCTOR') { w += ' AND c.doctor_id=?'; p.push(u.id); }
  }
  const rows = await query(`SELECT c.*, d.doctor_name, h.hospital_name, a.appointment_no, ad.admission_no FROM tbl_consultations c
    JOIN tbl_doctors d ON d.doctor_id=c.doctor_id JOIN tbl_hospitals h ON h.hospital_id=c.hospital_id
    LEFT JOIN tbl_appointments a ON a.appointment_id=c.appointment_id LEFT JOIN tbl_admissions ad ON ad.admission_id=c.admission_id
    ${w} ORDER BY c.visit_datetime DESC LIMIT 500`, p);
  const ids = rows.map((r) => r.consultation_id);
  const items = ids.length ? await query(`SELECT pr.consultation_id, pr.prescription_no, pr.prescription_status, pi.*, m.medicine_name FROM tbl_prescriptions pr
    JOIN tbl_prescription_items pi ON pi.prescription_id=pr.prescription_id JOIN tbl_medicines m ON m.medicine_id=pi.medicine_id WHERE pr.consultation_id IN (?)`, [ids]) : [];
  const labs = ids.length ? await query(`SELECT lt.consultation_id, lt.lab_test_id, lt.test_status, m.test_name FROM tbl_lab_tests lt JOIN tbl_hospital_lab_test hl ON hl.hospital_lab_test_id=lt.hospital_lab_test_id
    JOIN tbl_master_lab_test m ON m.master_lab_test_id=hl.master_lab_test_id WHERE lt.consultation_id IN (?)`, [ids]) : [];
  res.json({ success: true, data: rows.map((r) => ({ ...r, medicines: items.filter((i) => i.consultation_id === r.consultation_id), lab_tests: labs.filter((l) => l.consultation_id === r.consultation_id) })) });
}));

module.exports = router;
