const router = require('express').Router();
const { query, one } = require('../config/db');
const { auth } = require('../middleware/auth');
const { uploader } = require('../middleware/upload');
const { ah, required, bad, notFound, forbidden, isMobile } = require('../utils/http');
const { parseJSON } = require('../utils/helpers');

const ADMIN = auth(['ADMIN']);
const HOSPITAL_USERS = auth(['ADMIN', 'DOCTOR', 'STAFF']);
const up = uploader('hospitals').fields([{ name: 'hospital_images', maxCount: 8 }, { name: 'qr_code', maxCount: 1 }]);

function hid(req) {
  if (!req.user.hospitalId) throw forbidden('No hospital is linked to your account');
  return req.user.hospitalId;
}

router.get('/profile', HOSPITAL_USERS, ah(async (req, res) => {
  const h = await one(`SELECT h.*, c.city_name, s.state_name, co.country_name FROM tbl_hospitals h
    JOIN tbl_cities c ON c.city_id=h.city_id JOIN tbl_states s ON s.state_id=h.state_id JOIN tbl_countries co ON co.country_id=h.country_id
    WHERE h.hospital_id=?`, [hid(req)]);
  res.json({ success: true, data: h });
}));

router.put('/profile', ADMIN, up, ah(async (req, res) => {
  const b = req.body;
  const h = await one('SELECT * FROM tbl_hospitals WHERE hospital_id=?', [hid(req)]);
  required(b, ['contact_number', 'hospital_address']);
  if (!isMobile(b.contact_number)) throw bad('Invalid contact number');
  if (b.upi_id && !/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(b.upi_id)) throw bad('Invalid UPI ID');
  const ch = b.cancellation_hours !== undefined && b.cancellation_hours !== '' ? Number(b.cancellation_hours) : h.cancellation_hours;
  if (!(ch >= 0 && ch <= 72)) throw bad('Cancellation period must be between 0 and 72 hours');
  const keep = parseJSON(b.existing_images, parseJSON(h.hospital_images, []));
  const images = [...keep, ...(req.files?.hospital_images || []).map((f) => `/uploads/hospitals/${f.filename}`)];
  const qr = req.files?.qr_code?.[0] ? `/uploads/hospitals/${req.files.qr_code[0].filename}` : h.qr_code;
  await query(`UPDATE tbl_hospitals SET contact_number=?, hospital_address=?, upi_id=?, qr_code=?, working_hours=?, hospital_images=?, description=?, cancellation_hours=?, updated_by=? WHERE hospital_id=?`,
    [b.contact_number, b.hospital_address, b.upi_id || null, qr, JSON.stringify(parseJSON(b.working_hours, parseJSON(h.working_hours, {}))), JSON.stringify(images), b.description ?? h.description, ch, req.user.id, h.hospital_id]);
  res.json({ success: true, message: 'Hospital information updated' });
}));

router.get('/departments', HOSPITAL_USERS, ah(async (req, res) => {
  const active = req.query.active === '1' ? 'AND d.status_flag=1 AND dm.status_flag=1' : '';
  res.json({ success: true, data: await query(`SELECT d.department_id, d.department_master_id, d.status_flag, d.created_at, dm.department_name, dm.description, dm.department_image,
      (SELECT COUNT(*) FROM tbl_doctors doc WHERE doc.department_id=d.department_id) AS doctor_count,
      (SELECT COUNT(*) FROM tbl_staffs s WHERE s.department_id=d.department_id) AS staff_count,
      (SELECT COUNT(*) FROM tbl_wards w WHERE w.department_id=d.department_id) AS ward_count
    FROM tbl_departments d JOIN tbl_department_master dm ON dm.department_master_id=d.department_master_id
    WHERE d.hospital_id=? ${active} ORDER BY dm.department_name`, [hid(req)]) });
}));

router.post('/departments', ADMIN, ah(async (req, res) => {
  const ids = Array.isArray(req.body.department_master_ids) ? req.body.department_master_ids.map(Number) : [];
  if (!ids.length) throw bad('Select at least one department');
  const valid = await query('SELECT department_master_id FROM tbl_department_master WHERE status_flag=1 AND department_master_id IN (?)', [ids]);
  if (valid.length !== ids.length) throw bad('One or more selected departments are inactive or invalid');
  let added = 0;
  for (const id of ids) {
    const exists = await one('SELECT department_id, status_flag FROM tbl_departments WHERE hospital_id=? AND department_master_id=?', [hid(req), id]);
    if (exists) {
      if (!exists.status_flag) { await query('UPDATE tbl_departments SET status_flag=1, updated_by=? WHERE department_id=?', [req.user.id, exists.department_id]); added++; }
      continue;
    }
    await query('INSERT INTO tbl_departments (admin_id, hospital_id, department_master_id, created_by) VALUES (?,?,?,?)', [req.user.id, hid(req), id, req.user.id]);
    added++;
  }
  res.status(201).json({ success: true, message: `${added} department(s) added to your hospital` });
}));

router.patch('/departments/:id/status', ADMIN, ah(async (req, res) => {
  const r = await query('UPDATE tbl_departments SET status_flag=?, updated_by=? WHERE department_id=? AND hospital_id=?', [req.body.status_flag ? 1 : 0, req.user.id, req.params.id, hid(req)]);
  if (!r.affectedRows) throw notFound('Department not found in your hospital');
  res.json({ success: true });
}));

router.get('/lab-tests', HOSPITAL_USERS, ah(async (req, res) => {
  const active = req.query.active === '1' ? 'AND hl.status_flag=1 AND m.status_flag=1' : '';
  res.json({ success: true, data: await query(`SELECT hl.*, m.test_name, m.test_code, m.sample_type, m.description, m.status_flag AS master_status
    FROM tbl_hospital_lab_test hl JOIN tbl_master_lab_test m ON m.master_lab_test_id=hl.master_lab_test_id
    WHERE hl.hospital_id=? ${active} ORDER BY m.test_name`, [hid(req)]) });
}));

router.post('/lab-tests', ADMIN, ah(async (req, res) => {
  required(req.body, ['master_lab_test_id', 'price']);
  const price = Number(req.body.price);
  if (!(price > 0)) throw bad('Price must be greater than 0');
  const m = await one('SELECT status_flag FROM tbl_master_lab_test WHERE master_lab_test_id=?', [req.body.master_lab_test_id]);
  if (!m || !m.status_flag) throw bad('Lab test must be an active master test');
  const r = await query('INSERT INTO tbl_hospital_lab_test (hospital_id, master_lab_test_id, price, turnaround_hours, created_by) VALUES (?,?,?,?,?)',
    [hid(req), req.body.master_lab_test_id, price, Number(req.body.turnaround_hours) || 24, req.user.id]);
  res.status(201).json({ success: true, data: { hospital_lab_test_id: r.insertId } });
}));

router.put('/lab-tests/:id', ADMIN, ah(async (req, res) => {
  const price = Number(req.body.price);
  if (!(price > 0)) throw bad('Price must be greater than 0');
  const r = await query('UPDATE tbl_hospital_lab_test SET price=?, turnaround_hours=?, updated_by=? WHERE hospital_lab_test_id=? AND hospital_id=?',
    [price, Number(req.body.turnaround_hours) || 24, req.user.id, req.params.id, hid(req)]);
  if (!r.affectedRows) throw notFound();
  res.json({ success: true });
}));

router.patch('/lab-tests/:id/status', ADMIN, ah(async (req, res) => {
  const r = await query('UPDATE tbl_hospital_lab_test SET status_flag=?, updated_by=? WHERE hospital_lab_test_id=? AND hospital_id=?', [req.body.status_flag ? 1 : 0, req.user.id, req.params.id, hid(req)]);
  if (!r.affectedRows) throw notFound();
  res.json({ success: true });
}));

module.exports = router;
module.exports.hid = hid;
