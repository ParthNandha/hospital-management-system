/** Ward & Bed management + Patient Admission. Strict hospital isolation: every query filters by req.user.hospitalId. */
const router = require('express').Router();
const { query, one, tx } = require('../config/db');
const { auth, staffDesignation } = require('../middleware/auth');
const { ah, required, bad, notFound, conflict, forbidden } = require('../utils/http');
const { docNo, fmtDateTime, pad } = require('../utils/helpers');
const appt = require('../services/appointments');
const { notify } = require('../services/notify');

const ADMIN = auth(['ADMIN']);
const VIEW = auth(['ADMIN', 'STAFF', 'DOCTOR']);
const isWardStaff = (d) => /nurse|recept|front\s*desk|ward/i.test(d || '');
const WARD_STAFF = [auth(['ADMIN', 'STAFF']), staffDesignation(isWardStaff, 'nursing / reception')];
const ADMITTERS = auth(['ADMIN', 'STAFF', 'DOCTOR']);

async function ownDept(hospitalId, departmentId) {
  const d = await one('SELECT department_id FROM tbl_departments WHERE department_id=? AND hospital_id=? AND status_flag=1', [departmentId, hospitalId]);
  if (!d) throw bad('Department is not assigned to (or not active in) your hospital');
}
async function ownWard(hospitalId, wardId) {
  const w = await one('SELECT * FROM tbl_wards WHERE ward_id=? AND hospital_id=?', [wardId, hospitalId]);
  if (!w) throw notFound('Ward not found');
  return w;
}

// ---------------- Wards ----------------
router.get('/wards', VIEW, ah(async (req, res) => {
  const p = [req.user.hospitalId];
  let w = 'WHERE w.hospital_id=?';
  if (req.query.department_id) { w += ' AND w.department_id=?'; p.push(req.query.department_id); }
  res.json({ success: true, data: await query(`SELECT w.*, dm.department_name,
      COUNT(b.bed_id) AS total_beds, SUM(b.bed_status='AVAILABLE') AS available_beds, SUM(b.bed_status='OCCUPIED') AS occupied_beds, SUM(b.bed_status='MAINTENANCE') AS maintenance_beds
    FROM tbl_wards w JOIN tbl_departments d ON d.department_id=w.department_id JOIN tbl_department_master dm ON dm.department_master_id=d.department_master_id
    LEFT JOIN tbl_beds b ON b.ward_id=w.ward_id AND b.status_flag=1 ${w} GROUP BY w.ward_id ORDER BY dm.department_name, w.ward_name`, p) });
}));

/** POST { department_id, ward_name, ward_code, description, bed_count } — creates the ward and its beds */
router.post('/wards', ADMIN, ah(async (req, res) => {
  const b = req.body;
  required(b, ['department_id', 'ward_name', 'bed_count']);
  await ownDept(req.user.hospitalId, b.department_id);
  const n = Number(b.bed_count);
  if (!Number.isInteger(n) || n < 1 || n > 500) throw bad('Number of beds must be between 1 and 500');
  const prefix = (b.ward_code || b.ward_name).replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'BED';
  const id = await tx(async ({ q }) => {
    const r = await q('INSERT INTO tbl_wards (hospital_id,department_id,ward_name,ward_code,description,created_by) VALUES (?,?,?,?,?,?)',
      [req.user.hospitalId, b.department_id, b.ward_name.trim(), b.ward_code || null, b.description || null, req.user.id]);
    for (let i = 1; i <= n; i++) await q('INSERT INTO tbl_beds (hospital_id,department_id,ward_id,bed_number,created_by) VALUES (?,?,?,?,?)', [req.user.hospitalId, b.department_id, r.insertId, `${prefix}-${pad(i, 2)}`, req.user.id]);
    return r.insertId;
  });
  res.status(201).json({ success: true, message: `Ward created with ${n} beds`, data: { ward_id: id } });
}));

router.put('/wards/:id', ADMIN, ah(async (req, res) => {
  const w = await ownWard(req.user.hospitalId, req.params.id);
  required(req.body, ['ward_name']);
  await query('UPDATE tbl_wards SET ward_name=?, ward_code=?, description=?, updated_by=? WHERE ward_id=?', [req.body.ward_name.trim(), req.body.ward_code || null, req.body.description || null, req.user.id, w.ward_id]);
  res.json({ success: true });
}));

router.patch('/wards/:id/status', ADMIN, ah(async (req, res) => {
  const w = await ownWard(req.user.hospitalId, req.params.id);
  if (!req.body.status_flag) {
    const occ = await one("SELECT COUNT(*) n FROM tbl_beds WHERE ward_id=? AND bed_status='OCCUPIED'", [w.ward_id]);
    if (occ.n) throw bad('Cannot deactivate a ward with occupied beds');
  }
  await query('UPDATE tbl_wards SET status_flag=?, updated_by=? WHERE ward_id=?', [req.body.status_flag ? 1 : 0, req.user.id, w.ward_id]);
  res.json({ success: true });
}));

/** POST { count } — add more beds to a ward */
router.post('/wards/:id/beds', ADMIN, ah(async (req, res) => {
  const w = await ownWard(req.user.hospitalId, req.params.id);
  const n = Number(req.body.count);
  if (!Number.isInteger(n) || n < 1 || n > 200) throw bad('Enter between 1 and 200 beds');
  const prefix = (w.ward_code || w.ward_name).replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'BED';
  await tx(async ({ q, one: o }) => {
    const last = await o('SELECT COUNT(*) n FROM tbl_beds WHERE ward_id=?', [w.ward_id]);
    let i = last.n;
    for (let k = 0; k < n; k++) {
      let num;
      do { i++; num = `${prefix}-${pad(i, 2)}`; } while (await o('SELECT bed_id FROM tbl_beds WHERE ward_id=? AND bed_number=?', [w.ward_id, num]));
      await q('INSERT INTO tbl_beds (hospital_id,department_id,ward_id,bed_number,created_by) VALUES (?,?,?,?,?)', [w.hospital_id, w.department_id, w.ward_id, num, req.user.id]);
    }
  });
  res.status(201).json({ success: true, message: `${n} bed(s) added` });
}));

// ---------------- Beds ----------------
router.get('/beds', VIEW, ah(async (req, res) => {
  const p = [req.user.hospitalId];
  let w = 'WHERE b.hospital_id=? AND b.status_flag=1';
  if (req.query.ward_id) { w += ' AND b.ward_id=?'; p.push(req.query.ward_id); }
  if (req.query.department_id) { w += ' AND b.department_id=?'; p.push(req.query.department_id); }
  if (req.query.status) { w += ' AND b.bed_status=?'; p.push(req.query.status); }
  res.json({ success: true, data: await query(`SELECT b.*, w.ward_name, w.status_flag AS ward_status, dm.department_name,
      ba.assignment_id, ba.assigned_at, ba.admission_id, ad.admission_no, p.patient_id, p.full_name AS patient_name
    FROM tbl_beds b JOIN tbl_wards w ON w.ward_id=b.ward_id JOIN tbl_departments d ON d.department_id=b.department_id
    JOIN tbl_department_master dm ON dm.department_master_id=d.department_master_id
    LEFT JOIN tbl_bed_assignments ba ON ba.bed_id=b.bed_id AND ba.released_at IS NULL
    LEFT JOIN tbl_admissions ad ON ad.admission_id=ba.admission_id LEFT JOIN tbl_patients p ON p.patient_id=ba.patient_id
    ${w} ORDER BY w.ward_name, b.bed_number`, p) });
}));

/** PATCH { bed_status: MAINTENANCE|AVAILABLE, note } — occupied beds can't go to maintenance */
router.patch('/beds/:id/status', ...WARD_STAFF, ah(async (req, res) => {
  const to = req.body.bed_status;
  if (!['MAINTENANCE', 'AVAILABLE'].includes(to)) throw bad('Bed status can only be set to Maintenance or Available manually');
  await tx(async ({ q, one: o }) => {
    const b = await o('SELECT * FROM tbl_beds WHERE bed_id=? AND hospital_id=? FOR UPDATE', [req.params.id, req.user.hospitalId]);
    if (!b) throw notFound('Bed not found');
    if (b.bed_status === 'OCCUPIED') throw bad('This bed is occupied. Transfer or discharge the patient before changing its status.');
    if (b.bed_status === to) throw bad(`Bed is already ${to.toLowerCase()}`);
    if (to === 'MAINTENANCE' && !req.body.note) throw bad('Please add a maintenance note');
    await q('UPDATE tbl_beds SET bed_status=?, maintenance_note=?, updated_by=? WHERE bed_id=?', [to, to === 'MAINTENANCE' ? req.body.note : null, req.user.id, b.bed_id]);
    await q('INSERT INTO tbl_bed_maintenance_logs (hospital_id,bed_id,from_status,to_status,note,changed_by,changed_by_role) VALUES (?,?,?,?,?,?,?)',
      [b.hospital_id, b.bed_id, b.bed_status, to, req.body.note || null, req.user.id, req.user.role]);
  });
  res.json({ success: true, message: `Bed marked ${to.toLowerCase()}` });
}));

router.get('/beds/:id/history', VIEW, ah(async (req, res) => {
  const b = await one('SELECT bed_id FROM tbl_beds WHERE bed_id=? AND hospital_id=?', [req.params.id, req.user.hospitalId]);
  if (!b) throw notFound('Bed not found');
  const assignments = await query(`SELECT ba.*, p.full_name AS patient_name, ad.admission_no FROM tbl_bed_assignments ba JOIN tbl_patients p ON p.patient_id=ba.patient_id
    JOIN tbl_admissions ad ON ad.admission_id=ba.admission_id WHERE ba.bed_id=? ORDER BY ba.assigned_at DESC`, [b.bed_id]);
  const maintenance = await query('SELECT * FROM tbl_bed_maintenance_logs WHERE bed_id=? ORDER BY log_id DESC', [b.bed_id]);
  res.json({ success: true, data: { assignments, maintenance } });
}));

// ---------------- Admissions ----------------
/** Assign a bed inside an open transaction (row locks; only AVAILABLE beds in the same hospital). */
async function assignBed(q, o, { bedId, admission, user }) {
  const bed = await o('SELECT b.*, w.status_flag AS ward_status FROM tbl_beds b JOIN tbl_wards w ON w.ward_id=b.ward_id WHERE b.bed_id=? AND b.hospital_id=? FOR UPDATE', [bedId, admission.hospital_id]);
  if (!bed || !bed.status_flag) throw bad('Bed not found in your hospital');
  if (!bed.ward_status) throw bad('Ward is inactive');
  if (bed.bed_status === 'OCCUPIED') throw conflict('This bed is already occupied');
  if (bed.bed_status === 'MAINTENANCE') throw bad('This bed is under maintenance and cannot be assigned');
  await q('INSERT INTO tbl_bed_assignments (hospital_id,bed_id,admission_id,patient_id,assigned_at,assigned_by,assigned_by_role) VALUES (?,?,?,?,NOW(),?,?)',
    [admission.hospital_id, bed.bed_id, admission.admission_id, admission.patient_id, user.id, user.role]);
  await q("UPDATE tbl_beds SET bed_status='OCCUPIED', updated_by=? WHERE bed_id=?", [user.id, bed.bed_id]);
}
async function releaseBed(q, o, admissionId, user, reason) {
  const cur = await o('SELECT * FROM tbl_bed_assignments WHERE admission_id=? AND released_at IS NULL FOR UPDATE', [admissionId]);
  if (!cur) return;
  await q('UPDATE tbl_bed_assignments SET released_at=NOW(), release_reason=?, released_by=?, released_by_role=? WHERE assignment_id=?', [reason, user.id, user.role, cur.assignment_id]);
  await q("UPDATE tbl_beds SET bed_status='AVAILABLE', updated_by=? WHERE bed_id=?", [user.id, cur.bed_id]);
}

const ADM_SELECT = `SELECT ad.*, p.full_name AS patient_name, p.mobile_number AS patient_mobile, p.gender AS patient_gender, p.blood_group AS patient_blood_group,
  d.doctor_name, dm.department_name, b.bed_id, b.bed_number, w.ward_name, ba.assigned_at AS bed_assigned_at,
  (SELECT patient_condition FROM tbl_consultations c WHERE c.admission_id=ad.admission_id ORDER BY visit_datetime DESC LIMIT 1) AS latest_condition
  FROM tbl_admissions ad JOIN tbl_patients p ON p.patient_id=ad.patient_id JOIN tbl_doctors d ON d.doctor_id=ad.doctor_id
  JOIN tbl_departments dep ON dep.department_id=ad.department_id JOIN tbl_department_master dm ON dm.department_master_id=dep.department_master_id
  LEFT JOIN tbl_bed_assignments ba ON ba.admission_id=ad.admission_id AND ba.released_at IS NULL
  LEFT JOIN tbl_beds b ON b.bed_id=ba.bed_id LEFT JOIN tbl_wards w ON w.ward_id=b.ward_id`;

router.get('/admissions', VIEW, ah(async (req, res) => {
  const p = [req.user.hospitalId];
  let w = 'WHERE ad.hospital_id=?';
  if (req.user.role === 'DOCTOR' && req.query.mine !== '0') { w += ' AND ad.doctor_id=?'; p.push(req.user.id); }
  if (req.query.status) { w += ' AND ad.admission_status=?'; p.push(req.query.status); }
  if (req.query.patient_id) { w += ' AND ad.patient_id=?'; p.push(req.query.patient_id); }
  if (req.query.search) { w += ' AND (ad.admission_no LIKE ? OR p.full_name LIKE ?)'; p.push(`%${req.query.search}%`, `%${req.query.search}%`); }
  res.json({ success: true, data: await query(`${ADM_SELECT} ${w} ORDER BY ad.admission_datetime DESC LIMIT 500`, p) });
}));

router.get('/admissions/:id', VIEW, ah(async (req, res) => {
  const ad = await one(`${ADM_SELECT} WHERE ad.admission_id=? AND ad.hospital_id=?`, [req.params.id, req.user.hospitalId]);
  if (!ad) throw notFound('Admission not found');
  if (req.user.role === 'DOCTOR' && ad.doctor_id !== req.user.id) {
    // doctors may view admissions in their hospital but only the treating doctor records rounds
    ad.read_only = true;
  }
  ad.bed_history = await query(`SELECT ba.*, b.bed_number, w.ward_name FROM tbl_bed_assignments ba JOIN tbl_beds b ON b.bed_id=ba.bed_id JOIN tbl_wards w ON w.ward_id=b.ward_id
    WHERE ba.admission_id=? ORDER BY ba.assigned_at`, [ad.admission_id]);
  res.json({ success: true, data: ad });
}));

async function createAdmission(data, user) {
  required(data, ['patient_id', 'doctor_id', 'admission_reason']);
  const doctor = await one('SELECT doctor_id, department_id, status_flag FROM tbl_doctors WHERE doctor_id=? AND hospital_id=?', [data.doctor_id, user.hospitalId]);
  if (!doctor || !doctor.status_flag) throw bad('Doctor not found in your hospital');
  const departmentId = data.department_id || doctor.department_id;
  await ownDept(user.hospitalId, departmentId);
  const patient = await one('SELECT patient_id FROM tbl_patients WHERE patient_id=? AND status_flag=1', [data.patient_id]);
  if (!patient) throw bad('Patient not found');
  const active = await one("SELECT admission_no FROM tbl_admissions WHERE patient_id=? AND hospital_id=? AND admission_status='ADMITTED'", [data.patient_id, user.hospitalId]);
  if (active) throw conflict(`Patient already has an active admission (${active.admission_no})`);
  const type = data.admission_type || (data.appointment_id ? 'FROM_APPOINTMENT' : 'PLANNED');
  if (!['EMERGENCY', 'PLANNED', 'FROM_APPOINTMENT'].includes(type)) throw bad('Invalid admission type');
  return tx(async ({ q, one: o }) => {
    const r = await q(`INSERT INTO tbl_admissions (admission_no,patient_id,hospital_id,doctor_id,department_id,appointment_id,admission_datetime,admission_reason,admission_type,notes,created_by,created_by_role)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [docNo('ADM'), data.patient_id, user.hospitalId, doctor.doctor_id, departmentId, data.appointment_id || null,
      data.admission_datetime ? String(data.admission_datetime).replace('T', ' ').slice(0, 19) : fmtDateTime(), data.admission_reason, type, data.notes || null, user.id, user.role]);
    const admission = { admission_id: r.insertId, hospital_id: user.hospitalId, patient_id: Number(data.patient_id) };
    if (data.bed_id) await assignBed(q, o, { bedId: data.bed_id, admission, user });
    if (data.appointment_id) {
      const u = await q("UPDATE tbl_appointments SET appointment_status='ADMITTED', updated_by=?, updated_by_role=? WHERE appointment_id=? AND appointment_status='IN_PROGRESS'", [user.id, user.role, data.appointment_id]);
      if (!u.affectedRows) throw conflict('Appointment is no longer In Progress');
      await appt.history(q, data.appointment_id, 'IN_PROGRESS', 'ADMITTED', 'ADMITTED', user, data.admission_reason);
    }
    return r.insertId;
  });
}

/** Direct admission by admin / staff (emergency or planned). */
router.post('/admissions', ...WARD_STAFF, ah(async (req, res) => {
  const id = await createAdmission({ ...req.body, appointment_id: null }, req.user);
  const ad = await one(`${ADM_SELECT} WHERE ad.admission_id=?`, [id]);
  await notify('DOCTOR', ad.doctor_id, ad.hospital_id, 'Patient admitted under you', `${ad.patient_name} (${ad.admission_no})`, '/admissions');
  res.status(201).json({ success: true, message: 'Patient admitted', data: ad });
}));

/** Admit from an IN_PROGRESS appointment (doctor, admin or staff). */
router.post('/admissions/from-appointment/:id', ADMITTERS, ah(async (req, res) => {
  const a = await appt.getDetail(req.params.id);
  appt.assertAccess(a, req.user);
  if (a.appointment_status !== 'IN_PROGRESS') throw bad('Only appointments that are In Progress can be admitted');
  const id = await createAdmission({ ...req.body, patient_id: a.patient_id, doctor_id: a.doctor_id, department_id: a.department_id, appointment_id: a.appointment_id, admission_type: 'FROM_APPOINTMENT' }, req.user);
  res.status(201).json({ success: true, message: 'Patient admitted', data: await one(`${ADM_SELECT} WHERE ad.admission_id=?`, [id]) });
}));

/** PATCH { bed_id } — assign or transfer bed */
router.patch('/admissions/:id/bed', ...WARD_STAFF, ah(async (req, res) => {
  required(req.body, ['bed_id']);
  await tx(async ({ q, one: o }) => {
    const ad = await o('SELECT * FROM tbl_admissions WHERE admission_id=? AND hospital_id=? FOR UPDATE', [req.params.id, req.user.hospitalId]);
    if (!ad) throw notFound('Admission not found');
    if (ad.admission_status !== 'ADMITTED') throw bad('Patient is not currently admitted');
    const cur = await o('SELECT bed_id FROM tbl_bed_assignments WHERE admission_id=? AND released_at IS NULL', [ad.admission_id]);
    if (cur && cur.bed_id === Number(req.body.bed_id)) throw bad('Patient is already on this bed');
    await releaseBed(q, o, ad.admission_id, req.user, 'TRANSFER');
    await assignBed(q, o, { bedId: req.body.bed_id, admission: ad, user: req.user });
  });
  res.json({ success: true, message: 'Bed assigned' });
}));

/** POST { discharge_summary } — discharge & free the bed */
router.post('/admissions/:id/discharge', ADMITTERS, ah(async (req, res) => {
  required(req.body, ['discharge_summary']);
  await tx(async ({ q, one: o }) => {
    const ad = await o('SELECT * FROM tbl_admissions WHERE admission_id=? AND hospital_id=? FOR UPDATE', [req.params.id, req.user.hospitalId]);
    if (!ad) throw notFound('Admission not found');
    if (req.user.role === 'DOCTOR' && ad.doctor_id !== req.user.id) throw forbidden('Only the treating doctor can discharge this patient');
    if (ad.admission_status !== 'ADMITTED') throw bad('Patient is not currently admitted');
    await releaseBed(q, o, ad.admission_id, req.user, 'DISCHARGE');
    await q("UPDATE tbl_admissions SET admission_status='DISCHARGED', discharge_datetime=NOW(), discharge_summary=?, updated_by=?, updated_by_role=? WHERE admission_id=?",
      [req.body.discharge_summary, req.user.id, req.user.role, ad.admission_id]);
  });
  res.json({ success: true, message: 'Patient discharged and bed released' });
}));

module.exports = router;
