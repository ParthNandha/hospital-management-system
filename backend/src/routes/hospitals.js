const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { query, one, tx } = require('../config/db');
const { auth } = require('../middleware/auth');
const { uploader } = require('../middleware/upload');
const { ah, required, bad, notFound, isEmail, isMobile } = require('../utils/http');
const { tempPassword, fmtDateTime, addHours, parseJSON } = require('../utils/helpers');
const mail = require('../services/mailer');

const SA = auth(['SUPER_ADMIN']);
const up = uploader('hospitals').fields([{ name: 'hospital_images', maxCount: 8 }, { name: 'qr_code', maxCount: 1 }]);
const ADMIN_ROLE = 2;

const HOSPITAL_SELECT = `SELECT h.*, c.city_name, s.state_name, co.country_name, a.full_name AS admin_full_name, a.mobile_number AS admin_mobile, a.status_flag AS admin_status,
  (SELECT COUNT(*) FROM tbl_departments d WHERE d.hospital_id=h.hospital_id AND d.status_flag=1) AS department_count,
  (SELECT COUNT(*) FROM tbl_doctors d WHERE d.hospital_id=h.hospital_id) AS doctor_count,
  (SELECT COUNT(*) FROM tbl_staffs s2 WHERE s2.hospital_id=h.hospital_id) AS staff_count,
  (SELECT COUNT(*) FROM tbl_appointments ap WHERE ap.hospital_id=h.hospital_id) AS appointment_count
  FROM tbl_hospitals h
  JOIN tbl_cities c ON c.city_id=h.city_id JOIN tbl_states s ON s.state_id=h.state_id JOIN tbl_countries co ON co.country_id=h.country_id
  LEFT JOIN tbl_admin a ON a.admin_id=h.admin_id`;

function validateHospital(b, isCreate) {
  required(b, ['hospital_name', 'hospital_address', 'country_id', 'state_id', 'city_id', 'pincode', 'contact_number']);
  if (isCreate) required(b, ['admin_name', 'admin_email', 'admin_mobile']);
  if (!/^[0-9]{4,10}$/.test(b.pincode)) throw bad('Invalid pincode');
  if (!isMobile(b.contact_number)) throw bad('Invalid hospital contact number');
  if (isCreate && !isEmail(b.admin_email)) throw bad('Invalid admin email');
  if (isCreate && !isMobile(b.admin_mobile)) throw bad('Invalid admin mobile number');
  if (b.upi_id && !/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(b.upi_id)) throw bad('Invalid UPI ID (example: hospital@okaxis)');
}

async function validateLocation(b) {
  const city = await one(`SELECT c.city_id FROM tbl_cities c JOIN tbl_states s ON s.state_id=c.state_id
    WHERE c.city_id=? AND s.state_id=? AND s.country_id=? AND c.status_flag=1 AND s.status_flag=1`, [b.city_id, b.state_id, b.country_id]);
  if (!city) throw bad('Selected country, state and city do not match or are inactive');
}

router.get('/', SA, ah(async (req, res) => {
  const params = [];
  let where = 'WHERE 1=1';
  if (req.query.search) { where += ' AND (h.hospital_name LIKE ? OR c.city_name LIKE ? OR h.admin_email LIKE ?)'; const s = `%${req.query.search}%`; params.push(s, s, s); }
  if (req.query.status !== undefined && req.query.status !== '') { where += ' AND h.status_flag=?'; params.push(Number(req.query.status)); }
  res.json({ success: true, data: await query(`${HOSPITAL_SELECT} ${where} ORDER BY h.created_at DESC`, params) });
}));

router.get('/stats', SA, ah(async (_req, res) => {
  const [totals] = await query(`SELECT
    (SELECT COUNT(*) FROM tbl_hospitals) hospitals, (SELECT COUNT(*) FROM tbl_hospitals WHERE status_flag=1) active_hospitals,
    (SELECT COUNT(*) FROM tbl_doctors) doctors, (SELECT COUNT(*) FROM tbl_staffs) staff, (SELECT COUNT(*) FROM tbl_patients) patients,
    (SELECT COUNT(*) FROM tbl_appointments) appointments, (SELECT COUNT(*) FROM tbl_appointments WHERE appointment_date=CURDATE()) today_appointments,
    (SELECT COUNT(*) FROM tbl_department_master WHERE status_flag=1) departments,
    (SELECT IFNULL(SUM(consultation_fee),0) FROM tbl_consultation_bills WHERE payment_status='COMPLETED') consultation_revenue,
    (SELECT IFNULL(SUM(total_amount),0) FROM tbl_pharmacy_bills WHERE payment_status='COMPLETED') pharmacy_revenue`);
  const byStatus = await query('SELECT appointment_status AS status, COUNT(*) AS count FROM tbl_appointments GROUP BY appointment_status');
  const perHospital = await query(`SELECT h.hospital_id, h.hospital_name, h.status_flag, COUNT(a.appointment_id) AS appointments,
    SUM(a.appointment_status='COMPLETED') AS completed
    FROM tbl_hospitals h LEFT JOIN tbl_appointments a ON a.hospital_id=h.hospital_id GROUP BY h.hospital_id ORDER BY appointments DESC`);
  const trend = await query(`SELECT DATE_FORMAT(created_at,'%Y-%m') AS month, COUNT(*) AS count FROM tbl_appointments
    WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH) GROUP BY month ORDER BY month`);
  res.json({ success: true, data: { totals, byStatus, perHospital, trend } });
}));

router.get('/:id', SA, ah(async (req, res) => {
  const h = await one(`${HOSPITAL_SELECT} WHERE h.hospital_id=?`, [req.params.id]);
  if (!h) throw notFound('Hospital not found');
  h.departments = await query(`SELECT d.department_id, dm.department_name, d.status_flag FROM tbl_departments d JOIN tbl_department_master dm ON dm.department_master_id=d.department_master_id WHERE d.hospital_id=?`, [h.hospital_id]);
  res.json({ success: true, data: h });
}));

router.post('/', SA, up, ah(async (req, res) => {
  const b = req.body;
  validateHospital(b, true);
  await validateLocation(b);
  const adminEmail = b.admin_email.trim().toLowerCase();
  if (await one('SELECT admin_id FROM tbl_admin WHERE email=? OR mobile_number=?', [adminEmail, b.admin_mobile])) throw bad('An administrator with this email or mobile number already exists');
  const images = (req.files?.hospital_images || []).map((f) => `/uploads/hospitals/${f.filename}`);
  const qr = req.files?.qr_code?.[0] ? `/uploads/hospitals/${req.files.qr_code[0].filename}` : null;
  const password = tempPassword();

  const result = await tx(async ({ q }) => {
    const a = await q(`INSERT INTO tbl_admin (full_name,email,mobile_number,password_hash,is_temporary_password,password_expires_at,role_id,created_by)
      VALUES (?,?,?,?,1,?,?,?)`, [b.admin_name.trim(), adminEmail, b.admin_mobile, await bcrypt.hash(password, 10), fmtDateTime(addHours(new Date(), 24 * 7)), ADMIN_ROLE, req.user.id]);
    const h = await q(`INSERT INTO tbl_hospitals (admin_id,hospital_name,hospital_address,pincode,city_id,state_id,country_id,contact_number,admin_name,admin_email,
      qr_code,upi_id,working_hours,hospital_images,description,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [a.insertId, b.hospital_name.trim(), b.hospital_address.trim(), b.pincode, b.city_id, b.state_id, b.country_id, b.contact_number, b.admin_name.trim(), adminEmail,
      qr, b.upi_id || null, JSON.stringify(parseJSON(b.working_hours, {})), JSON.stringify(images), b.description || null, req.user.id]);
    return { hospital_id: h.insertId, admin_id: a.insertId };
  });

  mail.hospitalCreated({ to: adminEmail, name: b.admin_name, hospitalName: b.hospital_name, hospitalId: result.hospital_id });
  mail.credentials({ to: adminEmail, name: b.admin_name, roleLabel: 'Hospital Admin', loginUrl: process.env.ADMIN_URL, password, hospitalName: b.hospital_name, hospitalId: result.hospital_id });
  res.status(201).json({ success: true, message: 'Hospital created. Login credentials have been emailed to the Hospital Admin.', data: result });
}));

router.put('/:id', SA, up, ah(async (req, res) => {
  const b = req.body;
  validateHospital(b, false);
  await validateLocation(b);
  const h = await one('SELECT * FROM tbl_hospitals WHERE hospital_id=?', [req.params.id]);
  if (!h) throw notFound('Hospital not found');
  const keep = parseJSON(b.existing_images, parseJSON(h.hospital_images, []));
  const images = [...keep, ...(req.files?.hospital_images || []).map((f) => `/uploads/hospitals/${f.filename}`)];
  const qr = req.files?.qr_code?.[0] ? `/uploads/hospitals/${req.files.qr_code[0].filename}` : h.qr_code;
  await query(`UPDATE tbl_hospitals SET hospital_name=?,hospital_address=?,pincode=?,city_id=?,state_id=?,country_id=?,contact_number=?,qr_code=?,upi_id=?,
    working_hours=?,hospital_images=?,description=?,updated_by=? WHERE hospital_id=?`,
  [b.hospital_name.trim(), b.hospital_address.trim(), b.pincode, b.city_id, b.state_id, b.country_id, b.contact_number, qr, b.upi_id || null,
    JSON.stringify(parseJSON(b.working_hours, parseJSON(h.working_hours, {}))), JSON.stringify(images), b.description || null, req.user.id, req.params.id]);
  res.json({ success: true, message: 'Hospital updated' });
}));

router.patch('/:id/status', SA, ah(async (req, res) => {
  const r = await query('UPDATE tbl_hospitals SET status_flag=?, updated_by=? WHERE hospital_id=?', [req.body.status_flag ? 1 : 0, req.user.id, req.params.id]);
  if (!r.affectedRows) throw notFound('Hospital not found');
  res.json({ success: true, message: req.body.status_flag ? 'Hospital activated' : 'Hospital deactivated' });
}));

router.post('/:id/resend-credentials', SA, ah(async (req, res) => {
  const h = await one('SELECT h.hospital_name, a.* FROM tbl_hospitals h JOIN tbl_admin a ON a.admin_id=h.admin_id WHERE h.hospital_id=?', [req.params.id]);
  if (!h) throw notFound('Hospital not found');
  const password = tempPassword();
  await query('UPDATE tbl_admin SET password_hash=?, is_temporary_password=1, password_expires_at=? WHERE admin_id=?', [await bcrypt.hash(password, 10), fmtDateTime(addHours(new Date(), 24 * 7)), h.admin_id]);
  mail.credentials({ to: h.email, name: h.full_name, roleLabel: 'Hospital Admin', loginUrl: process.env.ADMIN_URL, password, hospitalName: h.hospital_name, hospitalId: Number(req.params.id) });
  res.json({ success: true, message: 'New temporary credentials emailed to the Hospital Admin' });
}));

module.exports = router;
