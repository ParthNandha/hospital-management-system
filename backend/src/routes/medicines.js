const router = require('express').Router();
const { query, one, tx } = require('../config/db');
const { auth, isPharmacist, staffDesignation } = require('../middleware/auth');
const { ah, required, bad, notFound, forbidden, isEmail } = require('../utils/http');
const { fmtDate } = require('../utils/helpers');
const { MED_SELECT, medicineProblem } = require('../services/pharmacy');

const CAT_MANAGERS = auth(['SUPER_ADMIN', 'ADMIN']);
const CAT_READERS = auth(['SUPER_ADMIN', 'ADMIN', 'STAFF']);
const PHARMA = [auth(['ADMIN', 'STAFF']), staffDesignation(isPharmacist, 'PHARMACIST')];

router.get('/categories', CAT_READERS, ah(async (req, res) => {
  const u = req.user;
  if (u.role === 'STAFF' && !isPharmacist(u.designation)) throw forbidden('Only pharmacist staff can view medicine categories');
  const p = [];
  let w = u.role === 'SUPER_ADMIN' ? 'WHERE c.hospital_id IS NULL' : 'WHERE (c.hospital_id IS NULL OR c.hospital_id=?)';
  if (u.role !== 'SUPER_ADMIN') p.push(u.hospitalId);
  if (req.query.active === '1') w += ' AND c.status_flag=1';
  const rows = await query(`SELECT c.*, IF(c.hospital_id IS NULL,'GLOBAL','HOSPITAL') AS scope,
    (SELECT COUNT(*) FROM tbl_medicines m WHERE m.category_id=c.category_id ${u.role !== 'SUPER_ADMIN' ? 'AND m.hospital_id=?' : ''}) AS medicine_count
    FROM tbl_medicine_categories c ${w} ORDER BY c.category_name`, u.role !== 'SUPER_ADMIN' ? [u.hospitalId, ...p] : p);
  res.json({ success: true, data: rows });
}));

function catFields(b) {
  required(b, ['category_name']);
  if (b.supplier_email && !isEmail(b.supplier_email)) throw bad('Invalid supplier email');
  if (b.supplier_phone && !/^[+]?[0-9\s-]{7,20}$/.test(b.supplier_phone)) throw bad('Invalid supplier phone');
  return [b.category_name.trim(), b.description || null, b.supplier_name || null, b.supplier_email || null, b.supplier_phone || null, b.supplier_address || null];
}

router.post('/categories', CAT_MANAGERS, ah(async (req, res) => {
  const hospitalId = req.user.role === 'SUPER_ADMIN' ? null : req.user.hospitalId;
  const dup = await one('SELECT category_id FROM tbl_medicine_categories WHERE category_name=? AND (hospital_id IS NULL OR hospital_id <=> ?)', [String(req.body.category_name || '').trim(), hospitalId]);
  if (dup) throw bad('A medicine category with this name already exists');
  const r = await query(`INSERT INTO tbl_medicine_categories (category_name,description,supplier_name,supplier_email,supplier_phone,supplier_address,hospital_id,created_by,created_by_role)
    VALUES (?,?,?,?,?,?,?,?,?)`, [...catFields(req.body), hospitalId, req.user.id, req.user.role]);
  res.status(201).json({ success: true, data: { category_id: r.insertId } });
}));

async function ownCategory(req) {
  const c = await one('SELECT * FROM tbl_medicine_categories WHERE category_id=?', [req.params.id]);
  if (!c) throw notFound('Category not found');
  if (req.user.role === 'SUPER_ADMIN' && c.hospital_id !== null) throw forbidden('Hospital categories are managed by that hospital');
  if (req.user.role === 'ADMIN' && c.hospital_id !== req.user.hospitalId) throw forbidden('Global categories are managed by the Super Admin');
  return c;
}

router.put('/categories/:id', CAT_MANAGERS, ah(async (req, res) => {
  const c = await ownCategory(req);
  await query('UPDATE tbl_medicine_categories SET category_name=?,description=?,supplier_name=?,supplier_email=?,supplier_phone=?,supplier_address=?,updated_by=?,updated_by_role=? WHERE category_id=?',
    [...catFields(req.body), req.user.id, req.user.role, c.category_id]);
  res.json({ success: true });
}));

router.patch('/categories/:id/status', CAT_MANAGERS, ah(async (req, res) => {
  const c = await ownCategory(req);
  await query('UPDATE tbl_medicine_categories SET status_flag=?, updated_by=?, updated_by_role=? WHERE category_id=?', [req.body.status_flag ? 1 : 0, req.user.id, req.user.role, c.category_id]);
  res.json({ success: true });
}));

router.get('/', auth(['ADMIN', 'STAFF', 'DOCTOR']), ah(async (req, res) => {
  const u = req.user;
  const p = [u.hospitalId];
  let w = 'WHERE m.hospital_id=?';
  const prescribable = u.role === 'DOCTOR' || req.query.prescribable === '1';
  if (u.role === 'STAFF' && !isPharmacist(u.designation) && !prescribable) throw forbidden('Only pharmacist staff can manage medicines');
  if (prescribable) { w += ' AND m.status_flag=1 AND c.status_flag=1 AND m.expiry_date>? AND m.available_quantity>0 AND m.sale_price>0'; p.push(fmtDate()); }
  if (req.query.category_id) { w += ' AND m.category_id=?'; p.push(req.query.category_id); }
  if (req.query.search) { w += ' AND (m.medicine_name LIKE ? OR m.generic_name LIKE ? OR m.sku_code LIKE ?)'; const s = `%${req.query.search}%`; p.push(s, s, s); }
  if (req.query.stock === 'low') w += ' AND m.available_quantity<=m.min_stock_alert';
  if (req.query.stock === 'expired') { w += ' AND m.expiry_date<=?'; p.push(fmtDate()); }
  const rows = await query(`${MED_SELECT} ${w} ORDER BY m.medicine_name`, p);
  const out = rows.map((m) => {
    const base = { ...m, is_low_stock: m.available_quantity <= m.min_stock_alert, availability_issue: medicineProblem(m, 1) };
    if (u.role === 'DOCTOR') { delete base.purchase_price; }
    return base;
  });
  res.json({ success: true, data: out });
}));

function medFields(b) {
  required(b, ['medicine_name', 'category_id', 'sku_code', 'purchase_price', 'sale_price', 'expiry_date', 'min_stock_alert']);
  const pp = Number(b.purchase_price), sp = Number(b.sale_price), disc = Number(b.discount_percent || 0), min = Number(b.min_stock_alert);
  if (!(pp >= 0) || !(sp > 0)) throw bad('Prices must be valid positive numbers');
  if (disc < 0 || disc > 100) throw bad('Discount must be between 0 and 100%');
  if (!Number.isInteger(min) || min < 0) throw bad('Minimum stock alert must be 0 or more');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.expiry_date)) throw bad('Invalid expiry date');
  if (!/^[A-Za-z0-9\-_]{3,60}$/.test(b.sku_code)) throw bad('SKU code may contain letters, numbers, - and _ only');
  return [b.medicine_name.trim(), b.category_id, b.dosage || null, b.generic_name || null, b.sku_code.trim().toUpperCase(), pp, sp, disc, b.expiry_date, min];
}

async function activeCategory(categoryId, hospitalId) {
  const c = await one('SELECT * FROM tbl_medicine_categories WHERE category_id=? AND (hospital_id IS NULL OR hospital_id=?)', [categoryId, hospitalId]);
  if (!c) throw bad('Invalid medicine category');
  if (!c.status_flag) throw bad('Inactive categories cannot be used for medicines');
}

router.post('/', ...PHARMA, ah(async (req, res) => {
  const f = medFields(req.body);
  await activeCategory(req.body.category_id, req.user.hospitalId);
  if (f[8] <= fmtDate()) throw bad('Expiry date must be in the future');
  const qty = Number(req.body.available_quantity || 0);
  if (!Number.isInteger(qty) || qty < 0) throw bad('Opening quantity must be 0 or more');
  const id = await tx(async ({ q }) => {
    const r = await q(`INSERT INTO tbl_medicines (medicine_name,category_id,dosage,generic_name,sku_code,purchase_price,sale_price,discount_percent,expiry_date,min_stock_alert,
      available_quantity,hospital_id,created_by,created_by_role) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [...f, qty, req.user.hospitalId, req.user.id, req.user.role]);
    if (qty > 0) await q(`INSERT INTO tbl_stock_movements (hospital_id,medicine_id,movement_type,quantity,balance_after,note,created_by,created_by_role) VALUES (?,?,'OPENING',?,?,'Opening stock',?,?)`,
      [req.user.hospitalId, r.insertId, qty, qty, req.user.id, req.user.role]);
    return r.insertId;
  });
  res.status(201).json({ success: true, data: { medicine_id: id } });
}));

router.put('/:id', ...PHARMA, ah(async (req, res) => {
  const m = await one('SELECT medicine_id FROM tbl_medicines WHERE medicine_id=? AND hospital_id=?', [req.params.id, req.user.hospitalId]);
  if (!m) throw notFound('Medicine not found');
  const f = medFields(req.body);
  await activeCategory(req.body.category_id, req.user.hospitalId);
  await query(`UPDATE tbl_medicines SET medicine_name=?,category_id=?,dosage=?,generic_name=?,sku_code=?,purchase_price=?,sale_price=?,discount_percent=?,expiry_date=?,min_stock_alert=?,
    updated_by=?,updated_by_role=? WHERE medicine_id=?`, [...f, req.user.id, req.user.role, m.medicine_id]);
  res.json({ success: true });
}));

router.patch('/:id/status', ...PHARMA, ah(async (req, res) => {
  const r = await query('UPDATE tbl_medicines SET status_flag=?, updated_by=?, updated_by_role=? WHERE medicine_id=? AND hospital_id=?', [req.body.status_flag ? 1 : 0, req.user.id, req.user.role, req.params.id, req.user.hospitalId]);
  if (!r.affectedRows) throw notFound('Medicine not found');
  res.json({ success: true });
}));

router.post('/:id/stock', ...PHARMA, ah(async (req, res) => {
  const qty = Number(req.body.quantity);
  const type = req.body.movement_type || 'STOCK_IN';
  if (!['STOCK_IN', 'ADJUSTMENT'].includes(type)) throw bad('Invalid stock movement type');
  if (!Number.isInteger(qty) || qty === 0 || (type === 'STOCK_IN' && qty < 0)) throw bad('Enter a valid quantity');
  if (type === 'ADJUSTMENT' && !req.body.note) throw bad('A note is required for stock adjustments');
  const balance = await tx(async ({ q, one: o }) => {
    const m = await o('SELECT * FROM tbl_medicines WHERE medicine_id=? AND hospital_id=? FOR UPDATE', [req.params.id, req.user.hospitalId]);
    if (!m) throw notFound('Medicine not found');
    const next = m.available_quantity + qty;
    if (next < 0) throw bad(`Stock cannot go below zero (current ${m.available_quantity})`);
    await q('UPDATE tbl_medicines SET available_quantity=?, updated_by=?, updated_by_role=? WHERE medicine_id=?', [next, req.user.id, req.user.role, m.medicine_id]);
    await q('INSERT INTO tbl_stock_movements (hospital_id,medicine_id,movement_type,quantity,balance_after,note,created_by,created_by_role) VALUES (?,?,?,?,?,?,?,?)',
      [req.user.hospitalId, m.medicine_id, type, qty, next, req.body.note || null, req.user.id, req.user.role]);
    return next;
  });
  res.json({ success: true, message: 'Stock updated', data: { available_quantity: balance } });
}));

router.get('/movements/all', ...PHARMA, ah(async (req, res) => {
  const p = [req.user.hospitalId];
  let w = 'WHERE sm.hospital_id=?';
  if (req.query.medicine_id) { w += ' AND sm.medicine_id=?'; p.push(req.query.medicine_id); }
  if (req.query.type) { w += ' AND sm.movement_type=?'; p.push(req.query.type); }
  if (req.query.from) { w += ' AND DATE(sm.created_at)>=?'; p.push(req.query.from); }
  if (req.query.to) { w += ' AND DATE(sm.created_at)<=?'; p.push(req.query.to); }
  res.json({ success: true, data: await query(`SELECT sm.*, m.medicine_name, m.sku_code FROM tbl_stock_movements sm JOIN tbl_medicines m ON m.medicine_id=sm.medicine_id ${w} ORDER BY sm.movement_id DESC LIMIT 1000`, p) });
}));

module.exports = router;
