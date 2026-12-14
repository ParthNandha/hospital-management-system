const router = require('express').Router();
const { query, one } = require('../config/db');
const { auth } = require('../middleware/auth');
const { uploader, fileUrl } = require('../middleware/upload');
const { ah, required, bad, notFound } = require('../utils/http');

const SA = auth(['SUPER_ADMIN']);
const activeOnly = (req) => req.query.all === '1' ? '' : 'AND x.status_flag=1';

router.get('/countries', ah(async (req, res) => {
  res.json({ success: true, data: await query(`SELECT x.* FROM tbl_countries x WHERE 1=1 ${activeOnly(req)} ORDER BY country_name`) });
}));
router.post('/countries', SA, ah(async (req, res) => {
  required(req.body, ['country_name']);
  const r = await query('INSERT INTO tbl_countries (country_name, created_by) VALUES (?,?)', [req.body.country_name.trim(), req.user.id]);
  res.status(201).json({ success: true, data: { country_id: r.insertId } });
}));
router.put('/countries/:id', SA, ah(async (req, res) => {
  required(req.body, ['country_name']);
  await query('UPDATE tbl_countries SET country_name=?, updated_by=? WHERE country_id=?', [req.body.country_name.trim(), req.user.id, req.params.id]);
  res.json({ success: true });
}));

router.get('/states', ah(async (req, res) => {
  const where = req.query.country_id ? 'AND x.country_id=?' : '';
  res.json({ success: true, data: await query(`SELECT x.*, c.country_name FROM tbl_states x JOIN tbl_countries c ON c.country_id=x.country_id WHERE 1=1 ${activeOnly(req)} ${where} ORDER BY state_name`, req.query.country_id ? [req.query.country_id] : []) });
}));
router.post('/states', SA, ah(async (req, res) => {
  required(req.body, ['country_id', 'state_name']);
  const r = await query('INSERT INTO tbl_states (country_id, state_name, created_by) VALUES (?,?,?)', [req.body.country_id, req.body.state_name.trim(), req.user.id]);
  res.status(201).json({ success: true, data: { state_id: r.insertId } });
}));
router.put('/states/:id', SA, ah(async (req, res) => {
  required(req.body, ['country_id', 'state_name']);
  await query('UPDATE tbl_states SET country_id=?, state_name=?, updated_by=? WHERE state_id=?', [req.body.country_id, req.body.state_name.trim(), req.user.id, req.params.id]);
  res.json({ success: true });
}));

router.get('/cities', ah(async (req, res) => {
  const where = req.query.state_id ? 'AND x.state_id=?' : '';
  res.json({ success: true, data: await query(`SELECT x.*, s.state_name, c.country_name, c.country_id FROM tbl_cities x JOIN tbl_states s ON s.state_id=x.state_id JOIN tbl_countries c ON c.country_id=s.country_id WHERE 1=1 ${activeOnly(req)} ${where} ORDER BY city_name`, req.query.state_id ? [req.query.state_id] : []) });
}));
router.post('/cities', SA, ah(async (req, res) => {
  required(req.body, ['state_id', 'city_name']);
  if (req.body.pincode && !/^[0-9]{4,10}$/.test(req.body.pincode)) throw bad('Invalid pincode');
  const r = await query('INSERT INTO tbl_cities (state_id, city_name, pincode, created_by) VALUES (?,?,?,?)', [req.body.state_id, req.body.city_name.trim(), req.body.pincode || null, req.user.id]);
  res.status(201).json({ success: true, data: { city_id: r.insertId } });
}));
router.put('/cities/:id', SA, ah(async (req, res) => {
  required(req.body, ['state_id', 'city_name']);
  if (req.body.pincode && !/^[0-9]{4,10}$/.test(req.body.pincode)) throw bad('Invalid pincode');
  await query('UPDATE tbl_cities SET state_id=?, city_name=?, pincode=?, updated_by=? WHERE city_id=?', [req.body.state_id, req.body.city_name.trim(), req.body.pincode || null, req.user.id, req.params.id]);
  res.json({ success: true });
}));

const deptUpload = uploader('departments');
router.get('/departments', ah(async (req, res) => {
  res.json({ success: true, data: await query(`SELECT x.* FROM tbl_department_master x WHERE 1=1 ${activeOnly(req)} ORDER BY department_name`) });
}));
router.post('/departments', SA, deptUpload.single('department_image'), ah(async (req, res) => {
  required(req.body, ['department_name']);
  const r = await query('INSERT INTO tbl_department_master (department_name, description, department_image, created_by) VALUES (?,?,?,?)',
    [req.body.department_name.trim(), req.body.description || null, fileUrl('departments', req.file), req.user.id]);
  res.status(201).json({ success: true, data: { department_master_id: r.insertId } });
}));
router.put('/departments/:id', SA, deptUpload.single('department_image'), ah(async (req, res) => {
  required(req.body, ['department_name']);
  const img = fileUrl('departments', req.file);
  await query(`UPDATE tbl_department_master SET department_name=?, description=?, ${img ? 'department_image=?,' : ''} updated_by=? WHERE department_master_id=?`,
    [req.body.department_name.trim(), req.body.description || null, ...(img ? [img] : []), req.user.id, req.params.id]);
  res.json({ success: true });
}));

router.get('/designations', ah(async (req, res) => {
  const where = req.query.applies_to ? "AND x.applies_to IN (?, 'BOTH')" : '';
  res.json({ success: true, data: await query(`SELECT x.* FROM tbl_designation_master x WHERE 1=1 ${activeOnly(req)} ${where} ORDER BY designation_name`, req.query.applies_to ? [req.query.applies_to] : []) });
}));
router.post('/designations', SA, ah(async (req, res) => {
  required(req.body, ['designation_name']);
  const r = await query('INSERT INTO tbl_designation_master (designation_name, applies_to, created_by) VALUES (?,?,?)', [req.body.designation_name.trim(), req.body.applies_to || 'BOTH', req.user.id]);
  res.status(201).json({ success: true, data: { designation_master_id: r.insertId } });
}));
router.put('/designations/:id', SA, ah(async (req, res) => {
  required(req.body, ['designation_name']);
  await query('UPDATE tbl_designation_master SET designation_name=?, applies_to=?, updated_by=? WHERE designation_master_id=?', [req.body.designation_name.trim(), req.body.applies_to || 'BOTH', req.user.id, req.params.id]);
  res.json({ success: true });
}));

router.get('/lab-tests', auth(), ah(async (req, res) => {
  res.json({ success: true, data: await query(`SELECT x.* FROM tbl_master_lab_test x WHERE 1=1 ${activeOnly(req)} ORDER BY test_name`) });
}));
router.post('/lab-tests', SA, ah(async (req, res) => {
  required(req.body, ['test_name']);
  const r = await query('INSERT INTO tbl_master_lab_test (test_name, test_code, sample_type, description, created_by) VALUES (?,?,?,?,?)',
    [req.body.test_name.trim(), req.body.test_code || null, req.body.sample_type || null, req.body.description || null, req.user.id]);
  res.status(201).json({ success: true, data: { master_lab_test_id: r.insertId } });
}));
router.put('/lab-tests/:id', SA, ah(async (req, res) => {
  required(req.body, ['test_name']);
  await query('UPDATE tbl_master_lab_test SET test_name=?, test_code=?, sample_type=?, description=?, updated_by=? WHERE master_lab_test_id=?',
    [req.body.test_name.trim(), req.body.test_code || null, req.body.sample_type || null, req.body.description || null, req.user.id, req.params.id]);
  res.json({ success: true });
}));

const TOGGLE = {
  countries: ['tbl_countries', 'country_id'], states: ['tbl_states', 'state_id'], cities: ['tbl_cities', 'city_id'],
  departments: ['tbl_department_master', 'department_master_id'], designations: ['tbl_designation_master', 'designation_master_id'],
  'lab-tests': ['tbl_master_lab_test', 'master_lab_test_id'],
};
router.patch('/:type/:id/status', SA, ah(async (req, res) => {
  const t = TOGGLE[req.params.type];
  if (!t) throw notFound();
  const r = await query(`UPDATE ${t[0]} SET status_flag=?, updated_by=? WHERE ${t[1]}=?`, [req.body.status_flag ? 1 : 0, req.user.id, req.params.id]);
  if (!r.affectedRows) throw notFound();
  res.json({ success: true });
}));

module.exports = router;
