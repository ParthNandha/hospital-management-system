/** Hospital Admin creates & manages Doctors and Staff (and doctor schedules). */
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { query, one, tx } = require('../config/db');
const { auth } = require('../middleware/auth');
const { uploader, fileUrl } = require('../middleware/upload');
const { ah, required, bad, notFound, isEmail, isMobile } = require('../utils/http');
const { tempPassword, fmtDateTime, addHours, parseJSON } = require('../utils/helpers');
const { hid } = require('./hospital');
const mail = require('../services/mailer');

const ADMIN = auth(['ADMIN']);
const HOSPITAL_USERS = auth(['ADMIN', 'DOCTOR', 'STAFF']);
const docUp = uploader('doctors').single('profile_image');
const staffUp = uploader('staff').single('profile_image');
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

async function checkDeptDesignation(hospitalId, departmentId, designationId, appliesTo) {
  const d = await one(`SELECT d.department_id FROM tbl_departments d JOIN tbl_department_master dm ON dm.department_master_id=d.department_master_id
    WHERE d.department_id=? AND d.hospital_id=? AND d.status_flag=1 AND dm.status_flag=1`, [departmentId, hospitalId]);
  if (!d) throw bad('Selected department is not active in your hospital');
  const g = await one(`SELECT designation_master_id FROM tbl_designation_master WHERE designation_master_id=? AND status_flag=1 AND applies_to IN (?, 'BOTH')`, [designationId, appliesTo]);
  if (!g) throw bad('Selected designation is inactive or not applicable');
}

function commonValidate(b) {
  if (!isEmail(b.email)) throw bad('Invalid email address');
  if (!isMobile(b.mobile_number)) throw bad('Invalid mobile number');
  if (b.blood_group && !BLOOD.includes(b.blood_group)) throw bad('Invalid blood group');
  if (b.gender && !['Male', 'Female', 'Others'].includes(b.gender)) throw bad('Invalid gender');
  if (b.pincode && !/^[0-9]{4,10}$/.test(b.pincode)) throw bad('Invalid pincode');
}

// ======================= DOCTORS =======================
const DOCTOR_SELECT = `SELECT d.doctor_id, d.doctor_name, d.email, d.mobile_number, d.hospital_id, d.date_of_birth, d.profile_image, d.years_of_experience,
  d.department_id, d.designation_id, d.medical_licence_number, d.languages_spoken, d.blood_group, d.gender, d.bio, d.address_line1, d.address_line2,
  d.pincode, d.city_id, d.state_id, d.country_id, d.education, d.consultation_charges, d.slot_duration_minutes, d.status_flag, d.is_temporary_password, d.created_at,
  dm.department_name, g.designation_name, c.city_name, s.state_name
  FROM tbl_doctors d JOIN tbl_departments dep ON dep.department_id=d.department_id
  JOIN tbl_department_master dm ON dm.department_master_id=dep.department_master_id
  JOIN tbl_designation_master g ON g.designation_master_id=d.designation_id
  LEFT JOIN tbl_cities c ON c.city_id=d.city_id LEFT JOIN tbl_states s ON s.state_id=d.state_id`;

function doctorFields(b) {
  const charges = parseJSON(b.consultation_charges, {});
  for (const [k, v] of Object.entries(charges)) if (v !== null && v !== '' && !(Number(v) > 0)) throw bad(`Consultation charge for ${k} must be greater than 0`);
  if (!Object.values(charges).some((v) => Number(v) > 0)) throw bad('Enter at least one consultation charge');
  const exp = Number(b.years_of_experience || 0);
  if (exp < 0 || exp > 70) throw bad('Invalid years of experience');
  const slot = Number(b.slot_duration_minutes || 15);
  if (![10, 15, 20, 30, 45, 60].includes(slot)) throw bad('Slot duration must be 10, 15, 20, 30, 45 or 60 minutes');
  return [b.doctor_name.trim(), b.email.trim().toLowerCase(), b.mobile_number, b.date_of_birth || null, exp, b.department_id, b.designation_id,
    b.medical_licence_number.trim(), JSON.stringify(parseJSON(b.languages_spoken, [])), b.blood_group || null, b.gender || null, b.bio || null,
    b.address_line1 || null, b.address_line2 || null, b.pincode || null, b.city_id || null, b.state_id || null, b.country_id || null,
    JSON.stringify(parseJSON(b.education, [])), JSON.stringify(charges), slot];
}

router.get('/doctors', HOSPITAL_USERS, ah(async (req, res) => {
  const p = [hid(req)];
  let w = 'WHERE d.hospital_id=?';
  if (req.query.department_id) { w += ' AND d.department_id=?'; p.push(req.query.department_id); }
  if (req.query.active === '1') w += ' AND d.status_flag=1';
  if (req.query.search) { w += ' AND (d.doctor_name LIKE ? OR d.email LIKE ? OR d.mobile_number LIKE ?)'; const s = `%${req.query.search}%`; p.push(s, s, s); }
  res.json({ success: true, data: await query(`${DOCTOR_SELECT} ${w} ORDER BY d.doctor_name`, p) });
}));

router.get('/doctors/:id', HOSPITAL_USERS, ah(async (req, res) => {
  const d = await one(`${DOCTOR_SELECT} WHERE d.doctor_id=? AND d.hospital_id=?`, [req.params.id, hid(req)]);
  if (!d) throw notFound('Doctor not found');
  d.schedules = await query('SELECT * FROM tbl_doctor_schedules WHERE doctor_id=? AND status_flag=1 ORDER BY day_of_week, start_time', [d.doctor_id]);
  res.json({ success: true, data: d });
}));

router.post('/doctors', ADMIN, docUp, ah(async (req, res) => {
  const b = req.body;
  required(b, ['doctor_name', 'email', 'mobile_number', 'department_id', 'designation_id', 'medical_licence_number', 'consultation_charges']);
  commonValidate(b);
  await checkDeptDesignation(hid(req), b.department_id, b.designation_id, 'DOCTOR');
  const password = tempPassword();
  const r = await query(`INSERT INTO tbl_doctors (doctor_name,email,mobile_number,date_of_birth,years_of_experience,department_id,designation_id,medical_licence_number,
      languages_spoken,blood_group,gender,bio,address_line1,address_line2,pincode,city_id,state_id,country_id,education,consultation_charges,slot_duration_minutes,
      password_hash,is_temporary_password,password_expires_at,role_id,hospital_id,profile_image,created_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,3,?,?,?)`,
  [...doctorFields(b), await bcrypt.hash(password, 10), fmtDateTime(addHours(new Date(), 24 * 7)), hid(req), fileUrl('doctors', req.file), req.user.id]);
  // Default schedule: Mon–Sat 10:00–13:00 & 17:00–20:00 (admin can change)
  const sched = parseJSON(b.schedules, null);
  await saveSchedules(r.insertId, hid(req), sched || defaultSchedule(), req.user.id);
  mail.credentials({ to: b.email.trim().toLowerCase(), name: b.doctor_name, roleLabel: 'Doctor', loginUrl: process.env.DOCTOR_URL, password, hospitalName: req.user.hospital_name, hospitalId: req.user.hospitalId });
  res.status(201).json({ success: true, message: 'Doctor created. Login credentials have been emailed to the doctor.', data: { doctor_id: r.insertId } });
}));

router.put('/doctors/:id', ADMIN, docUp, ah(async (req, res) => {
  const b = req.body;
  required(b, ['doctor_name', 'email', 'mobile_number', 'department_id', 'designation_id', 'medical_licence_number', 'consultation_charges']);
  commonValidate(b);
  const d = await one('SELECT doctor_id FROM tbl_doctors WHERE doctor_id=? AND hospital_id=?', [req.params.id, hid(req)]);
  if (!d) throw notFound('Doctor not found');
  await checkDeptDesignation(hid(req), b.department_id, b.designation_id, 'DOCTOR');
  const img = fileUrl('doctors', req.file);
  await query(`UPDATE tbl_doctors SET doctor_name=?,email=?,mobile_number=?,date_of_birth=?,years_of_experience=?,department_id=?,designation_id=?,medical_licence_number=?,
      languages_spoken=?,blood_group=?,gender=?,bio=?,address_line1=?,address_line2=?,pincode=?,city_id=?,state_id=?,country_id=?,education=?,consultation_charges=?,slot_duration_minutes=?,
      ${img ? 'profile_image=?,' : ''} updated_by=? WHERE doctor_id=?`,
  [...doctorFields(b), ...(img ? [img] : []), req.user.id, d.doctor_id]);
  res.json({ success: true, message: 'Doctor updated' });
}));

router.patch('/doctors/:id/status', ADMIN, ah(async (req, res) => {
  const r = await query('UPDATE tbl_doctors SET status_flag=?, updated_by=? WHERE doctor_id=? AND hospital_id=?', [req.body.status_flag ? 1 : 0, req.user.id, req.params.id, hid(req)]);
  if (!r.affectedRows) throw notFound('Doctor not found');
  res.json({ success: true });
}));

router.post('/doctors/:id/resend-credentials', ADMIN, ah(async (req, res) => {
  const d = await one('SELECT * FROM tbl_doctors WHERE doctor_id=? AND hospital_id=?', [req.params.id, hid(req)]);
  if (!d) throw notFound('Doctor not found');
  const password = tempPassword();
  await query('UPDATE tbl_doctors SET password_hash=?, is_temporary_password=1, password_expires_at=? WHERE doctor_id=?', [await bcrypt.hash(password, 10), fmtDateTime(addHours(new Date(), 24 * 7)), d.doctor_id]);
  mail.credentials({ to: d.email, name: d.doctor_name, roleLabel: 'Doctor', loginUrl: process.env.DOCTOR_URL, password, hospitalName: req.user.hospital_name, hospitalId: req.user.hospitalId });
  res.json({ success: true, message: 'New temporary credentials emailed' });
}));

// ---------------- Doctor schedules ----------------
function defaultSchedule() {
  const out = [];
  for (let d = 1; d <= 6; d++) out.push({ day_of_week: d, start_time: '10:00', end_time: '13:00' }, { day_of_week: d, start_time: '17:00', end_time: '20:00' });
  return out;
}
async function saveSchedules(doctorId, hospitalId, list, userId) {
  if (!Array.isArray(list)) throw bad('Schedules must be a list');
  for (const s of list) {
    if (!(s.day_of_week >= 0 && s.day_of_week <= 6)) throw bad('Invalid day of week');
    if (!/^\d{2}:\d{2}/.test(s.start_time) || !/^\d{2}:\d{2}/.test(s.end_time) || s.start_time >= s.end_time) throw bad('Schedule start time must be before end time');
  }
  // overlapping blocks on the same day
  for (const a of list) for (const b of list) if (a !== b && a.day_of_week === b.day_of_week && a.start_time < b.end_time && b.start_time < a.end_time) throw bad('Schedule time blocks overlap on the same day');
  await tx(async ({ q }) => {
    await q('DELETE FROM tbl_doctor_schedules WHERE doctor_id=?', [doctorId]);
    for (const s of list) await q('INSERT INTO tbl_doctor_schedules (doctor_id,hospital_id,day_of_week,start_time,end_time,created_by) VALUES (?,?,?,?,?,?)', [doctorId, hospitalId, s.day_of_week, s.start_time, s.end_time, userId]);
  });
}
router.get('/doctors/:id/schedules', HOSPITAL_USERS, ah(async (req, res) => {
  const d = await one('SELECT doctor_id FROM tbl_doctors WHERE doctor_id=? AND hospital_id=?', [req.params.id, hid(req)]);
  if (!d) throw notFound('Doctor not found');
  res.json({ success: true, data: await query('SELECT * FROM tbl_doctor_schedules WHERE doctor_id=? ORDER BY day_of_week, start_time', [d.doctor_id]) });
}));
router.put('/doctors/:id/schedules', ADMIN, ah(async (req, res) => {
  const d = await one('SELECT doctor_id FROM tbl_doctors WHERE doctor_id=? AND hospital_id=?', [req.params.id, hid(req)]);
  if (!d) throw notFound('Doctor not found');
  await saveSchedules(d.doctor_id, hid(req), req.body.schedules, req.user.id);
  res.json({ success: true, message: 'Schedule saved' });
}));

// ======================= STAFF =======================
const STAFF_SELECT = `SELECT s.staff_id, s.hospital_id, s.full_name, s.email, s.mobile_number, s.gender, s.date_of_birth, s.blood_group, s.address, s.pincode,
  s.city_id, s.state_id, s.country_id, s.profile_image, s.department_id, s.designation_id, s.shift_timing, s.employment_type, s.status_flag, s.is_temporary_password, s.created_at,
  dm.department_name, g.designation_name, c.city_name
  FROM tbl_staffs s JOIN tbl_departments dep ON dep.department_id=s.department_id
  JOIN tbl_department_master dm ON dm.department_master_id=dep.department_master_id
  JOIN tbl_designation_master g ON g.designation_master_id=s.designation_id
  LEFT JOIN tbl_cities c ON c.city_id=s.city_id`;

function staffFields(b) {
  if (b.employment_type && !['Full-Time', 'Part-Time'].includes(b.employment_type)) throw bad('Invalid employment type');
  return [b.full_name.trim(), b.email.trim().toLowerCase(), b.mobile_number, b.gender || null, b.date_of_birth || null, b.blood_group || null, b.address || null,
    b.pincode || null, b.city_id || null, b.state_id || null, b.country_id || null, b.department_id, b.designation_id, b.shift_timing || null, b.employment_type || 'Full-Time'];
}

router.get('/staff', ADMIN, ah(async (req, res) => {
  const p = [hid(req)];
  let w = 'WHERE s.hospital_id=?';
  if (req.query.department_id) { w += ' AND s.department_id=?'; p.push(req.query.department_id); }
  if (req.query.search) { w += ' AND (s.full_name LIKE ? OR s.email LIKE ? OR s.mobile_number LIKE ?)'; const x = `%${req.query.search}%`; p.push(x, x, x); }
  res.json({ success: true, data: await query(`${STAFF_SELECT} ${w} ORDER BY s.full_name`, p) });
}));

router.post('/staff', ADMIN, staffUp, ah(async (req, res) => {
  const b = req.body;
  required(b, ['full_name', 'email', 'mobile_number', 'department_id', 'designation_id']);
  commonValidate(b);
  await checkDeptDesignation(hid(req), b.department_id, b.designation_id, 'STAFF');
  const password = tempPassword();
  const r = await query(`INSERT INTO tbl_staffs (full_name,email,mobile_number,gender,date_of_birth,blood_group,address,pincode,city_id,state_id,country_id,department_id,designation_id,
      shift_timing,employment_type,password_hash,is_temporary_password,password_expires_at,role_id,hospital_id,profile_image,created_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,4,?,?,?)`,
  [...staffFields(b), await bcrypt.hash(password, 10), fmtDateTime(addHours(new Date(), 24 * 7)), hid(req), fileUrl('staff', req.file), req.user.id]);
  mail.credentials({ to: b.email.trim().toLowerCase(), name: b.full_name, roleLabel: 'Staff', loginUrl: process.env.STAFF_URL, password, hospitalName: req.user.hospital_name, hospitalId: req.user.hospitalId });
  res.status(201).json({ success: true, message: 'Staff member created. Login credentials have been emailed.', data: { staff_id: r.insertId } });
}));

router.put('/staff/:id', ADMIN, staffUp, ah(async (req, res) => {
  const b = req.body;
  required(b, ['full_name', 'email', 'mobile_number', 'department_id', 'designation_id']);
  commonValidate(b);
  const s = await one('SELECT staff_id FROM tbl_staffs WHERE staff_id=? AND hospital_id=?', [req.params.id, hid(req)]);
  if (!s) throw notFound('Staff member not found');
  await checkDeptDesignation(hid(req), b.department_id, b.designation_id, 'STAFF');
  const img = fileUrl('staff', req.file);
  await query(`UPDATE tbl_staffs SET full_name=?,email=?,mobile_number=?,gender=?,date_of_birth=?,blood_group=?,address=?,pincode=?,city_id=?,state_id=?,country_id=?,
    department_id=?,designation_id=?,shift_timing=?,employment_type=?, ${img ? 'profile_image=?,' : ''} updated_by=? WHERE staff_id=?`,
  [...staffFields(b), ...(img ? [img] : []), req.user.id, s.staff_id]);
  res.json({ success: true, message: 'Staff member updated' });
}));

router.patch('/staff/:id/status', ADMIN, ah(async (req, res) => {
  const r = await query('UPDATE tbl_staffs SET status_flag=?, updated_by=? WHERE staff_id=? AND hospital_id=?', [req.body.status_flag ? 1 : 0, req.user.id, req.params.id, hid(req)]);
  if (!r.affectedRows) throw notFound('Staff member not found');
  res.json({ success: true });
}));

router.post('/staff/:id/resend-credentials', ADMIN, ah(async (req, res) => {
  const s = await one('SELECT * FROM tbl_staffs WHERE staff_id=? AND hospital_id=?', [req.params.id, hid(req)]);
  if (!s) throw notFound('Staff member not found');
  const password = tempPassword();
  await query('UPDATE tbl_staffs SET password_hash=?, is_temporary_password=1, password_expires_at=? WHERE staff_id=?', [await bcrypt.hash(password, 10), fmtDateTime(addHours(new Date(), 24 * 7)), s.staff_id]);
  mail.credentials({ to: s.email, name: s.full_name, roleLabel: 'Staff', loginUrl: process.env.STAFF_URL, password, hospitalName: req.user.hospital_name, hospitalId: req.user.hospitalId });
  res.json({ success: true, message: 'New temporary credentials emailed' });
}));

module.exports = router;
module.exports.saveSchedules = saveSchedules;
module.exports.defaultSchedule = defaultSchedule;
