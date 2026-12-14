/** Public browsing for the patient website: only ACTIVE hospitals/departments/doctors are exposed. */
const router = require('express').Router();
const { query, one } = require('../config/db');
const { ah, notFound, required } = require('../utils/http');
const { availableSlots } = require('../services/appointments');

const DOC_COLS = `d.doctor_id, d.doctor_name, d.profile_image, d.years_of_experience, d.languages_spoken, d.gender, d.bio, d.education, d.consultation_charges,
  d.department_id, d.hospital_id, d.slot_duration_minutes, dm.department_name, g.designation_name, h.hospital_name`;
const DOC_JOIN = `FROM tbl_doctors d JOIN tbl_departments dep ON dep.department_id=d.department_id AND dep.status_flag=1
  JOIN tbl_department_master dm ON dm.department_master_id=dep.department_master_id AND dm.status_flag=1
  JOIN tbl_designation_master g ON g.designation_master_id=d.designation_id
  JOIN tbl_hospitals h ON h.hospital_id=d.hospital_id AND h.status_flag=1`;

router.get('/stats', ah(async (_req, res) => {
  const [s] = await query(`SELECT (SELECT COUNT(*) FROM tbl_hospitals WHERE status_flag=1) hospitals, (SELECT COUNT(*) FROM tbl_doctors WHERE status_flag=1) doctors,
    (SELECT COUNT(*) FROM tbl_department_master WHERE status_flag=1) departments, (SELECT COUNT(*) FROM tbl_appointments WHERE appointment_status='COMPLETED') consultations`);
  res.json({ success: true, data: s });
}));

router.get('/departments', ah(async (_req, res) => {
  res.json({ success: true, data: await query(`SELECT dm.*, (SELECT COUNT(DISTINCT d.hospital_id) FROM tbl_departments d JOIN tbl_hospitals h ON h.hospital_id=d.hospital_id AND h.status_flag=1
    WHERE d.department_master_id=dm.department_master_id AND d.status_flag=1) AS hospital_count FROM tbl_department_master dm WHERE dm.status_flag=1 ORDER BY dm.department_name`) });
}));

router.get('/hospitals', ah(async (req, res) => {
  const p = [];
  let w = 'WHERE h.status_flag=1';
  if (req.query.search) { w += ' AND (h.hospital_name LIKE ? OR c.city_name LIKE ? OR h.hospital_address LIKE ?)'; const s = `%${req.query.search}%`; p.push(s, s, s); }
  if (req.query.city_id) { w += ' AND h.city_id=?'; p.push(req.query.city_id); }
  if (req.query.state_id) { w += ' AND h.state_id=?'; p.push(req.query.state_id); }
  if (req.query.department_master_id) { w += ' AND EXISTS (SELECT 1 FROM tbl_departments d WHERE d.hospital_id=h.hospital_id AND d.status_flag=1 AND d.department_master_id=?)'; p.push(req.query.department_master_id); }
  res.json({ success: true, data: await query(`SELECT h.hospital_id, h.hospital_name, h.hospital_address, h.pincode, h.contact_number, h.working_hours, h.hospital_images, h.description,
      c.city_name, s.state_name, co.country_name,
      (SELECT COUNT(*) FROM tbl_doctors d WHERE d.hospital_id=h.hospital_id AND d.status_flag=1) AS doctor_count,
      (SELECT GROUP_CONCAT(dm.department_name ORDER BY dm.department_name SEPARATOR ', ') FROM tbl_departments d JOIN tbl_department_master dm ON dm.department_master_id=d.department_master_id
        WHERE d.hospital_id=h.hospital_id AND d.status_flag=1 AND dm.status_flag=1) AS departments
    FROM tbl_hospitals h JOIN tbl_cities c ON c.city_id=h.city_id JOIN tbl_states s ON s.state_id=h.state_id JOIN tbl_countries co ON co.country_id=h.country_id
    ${w} ORDER BY h.hospital_name`, p) });
}));

router.get('/hospitals/:id', ah(async (req, res) => {
  const h = await one(`SELECT h.hospital_id, h.hospital_name, h.hospital_address, h.pincode, h.contact_number, h.working_hours, h.hospital_images, h.description, h.upi_id, h.qr_code,
      h.cancellation_hours, c.city_name, s.state_name, co.country_name
    FROM tbl_hospitals h JOIN tbl_cities c ON c.city_id=h.city_id JOIN tbl_states s ON s.state_id=h.state_id JOIN tbl_countries co ON co.country_id=h.country_id
    WHERE h.hospital_id=? AND h.status_flag=1`, [req.params.id]);
  if (!h) throw notFound('Hospital not found');
  h.departments = await query(`SELECT d.department_id, dm.department_name, dm.description, dm.department_image,
      (SELECT COUNT(*) FROM tbl_doctors x WHERE x.department_id=d.department_id AND x.status_flag=1) AS doctor_count
    FROM tbl_departments d JOIN tbl_department_master dm ON dm.department_master_id=d.department_master_id
    WHERE d.hospital_id=? AND d.status_flag=1 AND dm.status_flag=1 ORDER BY dm.department_name`, [h.hospital_id]);
  h.doctors = await query(`SELECT ${DOC_COLS} ${DOC_JOIN} WHERE d.hospital_id=? AND d.status_flag=1 ORDER BY d.doctor_name`, [h.hospital_id]);
  res.json({ success: true, data: h });
}));

router.get('/doctors', ah(async (req, res) => {
  const p = [];
  let w = 'WHERE d.status_flag=1';
  if (req.query.hospital_id) { w += ' AND d.hospital_id=?'; p.push(req.query.hospital_id); }
  if (req.query.department_id) { w += ' AND d.department_id=?'; p.push(req.query.department_id); }
  if (req.query.department_master_id) { w += ' AND dep.department_master_id=?'; p.push(req.query.department_master_id); }
  if (req.query.search) { w += ' AND (d.doctor_name LIKE ? OR dm.department_name LIKE ?)'; p.push(`%${req.query.search}%`, `%${req.query.search}%`); }
  res.json({ success: true, data: await query(`SELECT ${DOC_COLS} ${DOC_JOIN} ${w} ORDER BY d.doctor_name LIMIT 300`, p) });
}));

router.get('/doctors/:id', ah(async (req, res) => {
  const d = await one(`SELECT ${DOC_COLS} ${DOC_JOIN} WHERE d.doctor_id=? AND d.status_flag=1`, [req.params.id]);
  if (!d) throw notFound('Doctor not found');
  d.schedules = await query('SELECT day_of_week, start_time, end_time FROM tbl_doctor_schedules WHERE doctor_id=? AND status_flag=1 ORDER BY day_of_week, start_time', [d.doctor_id]);
  res.json({ success: true, data: d });
}));

router.get('/slots', ah(async (req, res) => {
  required(req.query, ['doctor_id', 'date']);
  res.json({ success: true, data: await availableSlots(req.query.doctor_id, req.query.date) });
}));

module.exports = router;
