/** Patients: hospital-side management (walk-in registration, records) + patient self-service (/patients/me/...). */
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { query, one } = require('../config/db');
const { auth, isReceptionist } = require('../middleware/auth');
const { ah, required, bad, notFound, forbidden, isEmail, isMobile } = require('../utils/http');
const { tempPassword, fmtDateTime, addHours, fmtDate } = require('../utils/helpers');
const mail = require('../services/mailer');

const HOSPITAL = auth(['ADMIN', 'STAFF', 'DOCTOR']);
const PATIENT = auth(['PATIENT']);
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

const PROFILE_FIELDS = ['full_name', 'mobile_number', 'date_of_birth', 'gender', 'blood_group', 'address_line1', 'address_line2', 'pincode', 'city_id', 'state_id', 'country_id',
  'emergency_contact_name', 'emergency_contact_number', 'allergies', 'chronic_conditions', 'current_medicines', 'medical_conditions'];
const MEDICAL_FIELDS = ['allergies', 'chronic_conditions', 'current_medicines', 'heart_rate', 'oxygen_saturation', 'blood_pressure', 'temperature', 'medical_conditions',
  'treatment_period', 'therapists', 'treatment_center', 'ptd', 'therapy_notes'];
const PROFILE_REQUIRED = ['full_name', 'mobile_number', 'date_of_birth', 'gender', 'address_line1', 'pincode', 'city_id', 'state_id', 'country_id'];

function validateProfile(b) {
  if (b.mobile_number && !isMobile(b.mobile_number)) throw bad('Invalid mobile number');
  if (b.emergency_contact_number && !isMobile(b.emergency_contact_number)) throw bad('Invalid emergency contact number');
  if (b.gender && !['Male', 'Female', 'Other'].includes(b.gender)) throw bad('Invalid gender');
  if (b.blood_group && !BLOOD.includes(b.blood_group)) throw bad('Invalid blood group');
  if (b.pincode && !/^[0-9]{4,10}$/.test(b.pincode)) throw bad('Invalid pincode');
  if (b.date_of_birth && (b.date_of_birth > fmtDate() || b.date_of_birth < '1900-01-01')) throw bad('Invalid date of birth');
}
const isComplete = (p) => PROFILE_REQUIRED.every((f) => p[f] !== null && p[f] !== undefined && String(p[f]).trim() !== '');

const PUBLIC_COLS = `p.patient_id, p.full_name, p.email, p.mobile_number, p.date_of_birth, p.gender, p.blood_group, p.address_line1, p.address_line2, p.pincode,
  p.city_id, p.state_id, p.country_id, p.emergency_contact_name, p.emergency_contact_number, p.profile_completed, p.status_flag, p.login_type, p.created_at, p.last_visit,
  p.created_by_role, p.notification_preferences`;
const MEDICAL_COLS = MEDICAL_FIELDS.map((f) => `p.${f}`).join(', ');

// =================== Patient self-service ===================
router.get('/me/profile', auth(['PATIENT'], { allowTemp: true }), ah(async (req, res) => {
  res.json({ success: true, data: await one(`SELECT ${PUBLIC_COLS}, ${MEDICAL_COLS}, c.city_name, s.state_name, co.country_name FROM tbl_patients p
    LEFT JOIN tbl_cities c ON c.city_id=p.city_id LEFT JOIN tbl_states s ON s.state_id=p.state_id LEFT JOIN tbl_countries co ON co.country_id=p.country_id WHERE p.patient_id=?`, [req.user.id]) });
}));

router.put('/me/profile', PATIENT, ah(async (req, res) => {
  const b = req.body;
  validateProfile(b);
  const cur = await one('SELECT * FROM tbl_patients WHERE patient_id=?', [req.user.id]);
  if (b.mobile_number && b.mobile_number !== cur.mobile_number && await one('SELECT patient_id FROM tbl_patients WHERE mobile_number=? AND patient_id<>?', [b.mobile_number, req.user.id])) throw bad('Mobile number is already registered');
  const next = { ...cur };
  for (const f of PROFILE_FIELDS) if (b[f] !== undefined) next[f] = b[f] === '' ? null : b[f];
  const complete = isComplete(next) ? 1 : 0;
  await query(`UPDATE tbl_patients SET ${PROFILE_FIELDS.map((f) => `${f}=?`).join(',')}, profile_completed=?, updated_by_id=?, updated_by_role='PATIENT' WHERE patient_id=?`,
    [...PROFILE_FIELDS.map((f) => next[f]), complete, req.user.id, req.user.id]);
  res.json({ success: true, message: complete ? 'Profile saved' : 'Profile saved. Please fill all required fields to book appointments.', data: { profile_completed: complete } });
}));

router.put('/me/notification-preferences', PATIENT, ah(async (req, res) => {
  const prefs = { email: req.body.email !== false, appointment_reminders: req.body.appointment_reminders !== false, sms: !!req.body.sms };
  await query('UPDATE tbl_patients SET notification_preferences=? WHERE patient_id=?', [JSON.stringify(prefs), req.user.id]);
  res.json({ success: true, data: prefs });
}));

/** Bills & Payments: completed consultation bills + own pharmacy bills */
router.get('/me/bills', PATIENT, ah(async (req, res) => {
  const consultation = await query(`SELECT cb.*, a.appointment_no, a.appointment_date, d.doctor_name, h.hospital_name FROM tbl_consultation_bills cb
    JOIN tbl_appointments a ON a.appointment_id=cb.appointment_id JOIN tbl_doctors d ON d.doctor_id=cb.doctor_id JOIN tbl_hospitals h ON h.hospital_id=cb.hospital_id
    WHERE cb.patient_id=? AND cb.payment_status='COMPLETED' ORDER BY cb.paid_at DESC`, [req.user.id]);
  const pharmacy = await query(`SELECT b.*, pr.prescription_no, h.hospital_name FROM tbl_pharmacy_bills b JOIN tbl_prescriptions pr ON pr.prescription_id=b.prescription_id
    JOIN tbl_hospitals h ON h.hospital_id=b.hospital_id WHERE b.patient_id=? AND b.payment_status IN ('COMPLETED','REFUNDED') ORDER BY b.bill_id DESC`, [req.user.id]);
  const ids = pharmacy.map((b) => b.bill_id);
  const items = ids.length ? await query(`SELECT bi.*, m.medicine_name FROM tbl_pharmacy_bill_items bi JOIN tbl_medicines m ON m.medicine_id=bi.medicine_id WHERE bi.bill_id IN (?)`, [ids]) : [];
  // All non-cancelled lab tests: unpaid ones first (amount due), then paid ones newest first
  const lab = await query(`SELECT lt.lab_test_id, lt.price, lt.payment_status, lt.payment_mode, lt.paid_at, lt.test_status, lt.created_at, m.test_name, h.hospital_name FROM tbl_lab_tests lt
    JOIN tbl_hospital_lab_test hl ON hl.hospital_lab_test_id=lt.hospital_lab_test_id JOIN tbl_master_lab_test m ON m.master_lab_test_id=hl.master_lab_test_id
    JOIN tbl_hospitals h ON h.hospital_id=lt.hospital_id WHERE lt.patient_id=? AND lt.test_status<>'CANCELLED'
    ORDER BY lt.payment_status='PAID', COALESCE(lt.paid_at, lt.created_at) DESC`, [req.user.id]);
  res.json({ success: true, data: { consultation, pharmacy: pharmacy.map((b) => ({ ...b, items: items.filter((i) => i.bill_id === b.bill_id) })), lab } });
}));

/** Medicine records: prescriptions with prescribed/dispensed quantities, purchase & refund status (own only) */
router.get('/me/prescriptions', PATIENT, ah(async (req, res) => {
  const rx = await query(`SELECT pr.*, d.doctor_name, h.hospital_name, a.appointment_no, ad.admission_no FROM tbl_prescriptions pr
    JOIN tbl_doctors d ON d.doctor_id=pr.doctor_id JOIN tbl_hospitals h ON h.hospital_id=pr.hospital_id
    LEFT JOIN tbl_appointments a ON a.appointment_id=pr.appointment_id LEFT JOIN tbl_admissions ad ON ad.admission_id=pr.admission_id
    WHERE pr.patient_id=? AND pr.prescription_status<>'DRAFT' ORDER BY pr.prescription_id DESC`, [req.user.id]);
  const ids = rx.map((r) => r.prescription_id);
  const items = ids.length ? await query(`SELECT pi.*, m.medicine_name, m.generic_name FROM tbl_prescription_items pi JOIN tbl_medicines m ON m.medicine_id=pi.medicine_id WHERE pi.prescription_id IN (?)`, [ids]) : [];
  const bills = ids.length ? await query("SELECT bill_id, bill_no, prescription_id, total_amount, payment_status, dispense_status, paid_at, refunded_at FROM tbl_pharmacy_bills WHERE prescription_id IN (?) AND payment_status IN ('COMPLETED','REFUNDED')", [ids]) : [];
  res.json({ success: true, data: rx.map((r) => ({ ...r, items: items.filter((i) => i.prescription_id === r.prescription_id), bills: bills.filter((b) => b.prescription_id === r.prescription_id) })) });
}));

router.get('/me/admissions', PATIENT, ah(async (req, res) => {
  res.json({ success: true, data: await query(`SELECT ad.*, d.doctor_name, h.hospital_name, dm.department_name FROM tbl_admissions ad JOIN tbl_doctors d ON d.doctor_id=ad.doctor_id
    JOIN tbl_hospitals h ON h.hospital_id=ad.hospital_id JOIN tbl_departments dep ON dep.department_id=ad.department_id JOIN tbl_department_master dm ON dm.department_master_id=dep.department_master_id
    WHERE ad.patient_id=? ORDER BY ad.admission_datetime DESC`, [req.user.id]) });
}));

// =================== Hospital side ===================
/** Patients related to this hospital (registered here, or with appointments/admissions here). Global search by email/mobile for booking. */
router.get('/', HOSPITAL, ah(async (req, res) => {
  const h = req.user.hospitalId;
  const p = [h, h, h];
  let w = `WHERE (p.registered_hospital_id=? OR EXISTS (SELECT 1 FROM tbl_appointments a WHERE a.patient_id=p.patient_id AND a.hospital_id=?)
    OR EXISTS (SELECT 1 FROM tbl_admissions ad WHERE ad.patient_id=p.patient_id AND ad.hospital_id=?))`;
  if (req.user.role === 'DOCTOR') { w = 'WHERE (EXISTS (SELECT 1 FROM tbl_appointments a WHERE a.patient_id=p.patient_id AND a.doctor_id=?) OR EXISTS (SELECT 1 FROM tbl_admissions ad WHERE ad.patient_id=p.patient_id AND ad.doctor_id=?))'; p.length = 0; p.push(req.user.id, req.user.id); }
  if (req.query.search) {
    const s = `%${req.query.search}%`;
    // exact email/mobile lookup lets reception find an already-registered patient from another hospital
    if (req.query.lookup === '1' && req.user.role !== 'DOCTOR') { w = 'WHERE (p.email=? OR p.mobile_number=?)'; p.length = 0; p.push(String(req.query.search).trim().toLowerCase(), String(req.query.search).trim()); }
    else { w += ' AND (p.full_name LIKE ? OR p.email LIKE ? OR p.mobile_number LIKE ? OR p.patient_id=?)'; p.push(s, s, s, Number(req.query.search) || 0); }
  }
  res.json({ success: true, data: await query(`SELECT ${PUBLIC_COLS},
      (SELECT COUNT(*) FROM tbl_appointments a WHERE a.patient_id=p.patient_id AND a.hospital_id=${Number(h)}) AS appointment_count
    FROM tbl_patients p ${w} ORDER BY p.full_name LIMIT 500`, p) });
}));

/** Walk-in registration by receptionist/admin: creates login access and emails credentials */
router.post('/', auth(['ADMIN', 'STAFF']), ah(async (req, res) => {
  if (req.user.role === 'STAFF' && !isReceptionist(req.user.designation)) throw forbidden('Only receptionist / front desk staff can register patients');
  const b = req.body;
  required(b, ['full_name', 'email', 'mobile_number', 'gender', 'date_of_birth']);
  if (!isEmail(b.email)) throw bad('Invalid email address');
  validateProfile(b);
  const email = b.email.trim().toLowerCase();
  if (await one('SELECT patient_id FROM tbl_patients WHERE email=?', [email])) throw bad('A patient with this email is already registered. Search for them instead.');
  if (await one('SELECT patient_id FROM tbl_patients WHERE mobile_number=?', [b.mobile_number])) throw bad('A patient with this mobile number is already registered.');
  const password = tempPassword();
  const vals = {}; for (const f of PROFILE_FIELDS) vals[f] = b[f] === '' || b[f] === undefined ? null : b[f];
  vals.full_name = b.full_name.trim();
  const r = await query(`INSERT INTO tbl_patients (${PROFILE_FIELDS.join(',')}, email, password_hash, is_temporary_password, is_email_verified, password_expires_at, role_id,
      created_by_id, created_by_role, registered_hospital_id, profile_completed, login_type, notification_preferences)
    VALUES (${PROFILE_FIELDS.map(() => '?').join(',')}, ?, ?, 1, 1, ?, 5, ?, ?, ?, ?, 'LOCAL', ?)`,
  [...PROFILE_FIELDS.map((f) => vals[f]), email, await bcrypt.hash(password, 10), fmtDateTime(addHours(new Date(), 24 * 7)), req.user.id, req.user.role, req.user.hospitalId,
    isComplete(vals) ? 1 : 0, JSON.stringify({ email: true, appointment_reminders: true, sms: false })]);
  mail.credentials({ to: email, name: vals.full_name, roleLabel: 'Patient', loginUrl: `${process.env.PATIENT_URL}/login`, password, hospitalName: req.user.hospital_name, hospitalId: req.user.hospitalId });
  res.status(201).json({ success: true, message: 'Patient registered. Login credentials have been emailed to the patient.', data: { patient_id: r.insertId } });
}));

async function assertHospitalPatient(req, id) {
  const u = req.user;
  const ok = u.role === 'DOCTOR'
    ? await one('SELECT 1 x FROM tbl_patients p WHERE p.patient_id=? AND (EXISTS (SELECT 1 FROM tbl_appointments a WHERE a.patient_id=p.patient_id AND a.doctor_id=?) OR EXISTS (SELECT 1 FROM tbl_admissions ad WHERE ad.patient_id=p.patient_id AND ad.hospital_id=?))', [id, u.id, u.hospitalId])
    : await one(`SELECT 1 x FROM tbl_patients p WHERE p.patient_id=? AND (p.registered_hospital_id=? OR EXISTS (SELECT 1 FROM tbl_appointments a WHERE a.patient_id=p.patient_id AND a.hospital_id=?)
        OR EXISTS (SELECT 1 FROM tbl_admissions ad WHERE ad.patient_id=p.patient_id AND ad.hospital_id=?))`, [id, u.hospitalId, u.hospitalId, u.hospitalId]);
  if (!ok) throw notFound('Patient not found');
}

/** Patient profile + medical history (medical info only for doctors, admin and clinical staff of this hospital) */
router.get('/:id', HOSPITAL, ah(async (req, res) => {
  await assertHospitalPatient(req, req.params.id);
  const u = req.user;
  const p = await one(`SELECT ${PUBLIC_COLS}, ${MEDICAL_COLS}, c.city_name, s.state_name FROM tbl_patients p LEFT JOIN tbl_cities c ON c.city_id=p.city_id
    LEFT JOIN tbl_states s ON s.state_id=p.state_id WHERE p.patient_id=?`, [req.params.id]);
  const scope = u.role === 'DOCTOR' ? '' : 'AND a.hospital_id=?';
  const sp = u.role === 'DOCTOR' ? [p.patient_id] : [p.patient_id, u.hospitalId];
  p.appointments = await query(`SELECT a.appointment_id, a.appointment_no, a.appointment_date, a.appointment_time, a.appointment_status, a.appointment_type, d.doctor_name, h.hospital_name
    FROM tbl_appointments a JOIN tbl_doctors d ON d.doctor_id=a.doctor_id JOIN tbl_hospitals h ON h.hospital_id=a.hospital_id WHERE a.patient_id=? ${scope} ORDER BY a.appointment_date DESC, a.appointment_time DESC`, sp);
  p.admissions = await query(`SELECT ad.admission_id, ad.admission_no, ad.admission_datetime, ad.admission_status, ad.discharge_datetime, d.doctor_name FROM tbl_admissions ad
    JOIN tbl_doctors d ON d.doctor_id=ad.doctor_id WHERE ad.patient_id=? AND ad.hospital_id=? ORDER BY ad.admission_datetime DESC`, [p.patient_id, u.hospitalId]);
  res.json({ success: true, data: p });
}));

/** Update contact info (reception/admin) or medical info (doctor) */
router.put('/:id', HOSPITAL, ah(async (req, res) => {
  await assertHospitalPatient(req, req.params.id);
  const u = req.user;
  const b = req.body;
  validateProfile(b);
  let fields;
  if (u.role === 'DOCTOR') fields = MEDICAL_FIELDS;
  else if (u.role === 'ADMIN' || isReceptionist(u.designation)) fields = PROFILE_FIELDS;
  else throw forbidden('You are not allowed to update patient records');
  const set = fields.filter((f) => b[f] !== undefined);
  if (!set.length) throw bad('Nothing to update');
  const cur = await one('SELECT * FROM tbl_patients WHERE patient_id=?', [req.params.id]);
  const next = { ...cur }; for (const f of set) next[f] = b[f] === '' ? null : b[f];
  await query(`UPDATE tbl_patients SET ${set.map((f) => `${f}=?`).join(',')}, profile_completed=?, updated_by_id=?, updated_by_role=? WHERE patient_id=?`,
    [...set.map((f) => next[f]), isComplete(next) ? 1 : 0, u.id, u.role, req.params.id]);
  res.json({ success: true, message: 'Patient record updated' });
}));

module.exports = router;
