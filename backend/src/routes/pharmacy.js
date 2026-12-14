/** Pharmacy: prescription queue, billing (12% GST), payment, dispensing, refunds, transactions, dashboard. Admin + PHARMACIST staff. */
const router = require('express').Router();
const { query, one } = require('../config/db');
const { auth, isPharmacist, staffDesignation } = require('../middleware/auth');
const { ah, required, bad, notFound } = require('../utils/http');
const { fmtDate } = require('../utils/helpers');
const ph = require('../services/pharmacy');

const PHARMA = [auth(['ADMIN', 'STAFF']), staffDesignation(isPharmacist, 'PHARMACIST')];

router.get('/dashboard', ...PHARMA, ah(async (req, res) => {
  const h = req.user.hospitalId;
  const [s] = await query(`SELECT
    (SELECT COUNT(*) FROM tbl_prescriptions WHERE hospital_id=?) total_prescriptions,
    (SELECT COUNT(*) FROM tbl_prescriptions WHERE hospital_id=? AND prescription_status IN ('ACTIVE','PARTIALLY_DISPENSED') AND pharmacy_status<>'OUTSIDE_PHARMACY') pending_dispensing,
    (SELECT COUNT(*) FROM tbl_pharmacy_bills WHERE hospital_id=? AND bill_status='COMPLETED') completed_bills,
    (SELECT COUNT(*) FROM tbl_pharmacy_bills WHERE hospital_id=? AND payment_status='PENDING') pending_payments,
    (SELECT COUNT(*) FROM tbl_medicines WHERE hospital_id=? AND status_flag=1 AND available_quantity<=min_stock_alert) low_stock,
    (SELECT COUNT(*) FROM tbl_medicines WHERE hospital_id=? AND expiry_date<=?) expired,
    (SELECT IFNULL(SUM(total_amount),0) FROM tbl_pharmacy_bills WHERE hospital_id=? AND payment_status='COMPLETED' AND DATE(paid_at)=?) today_revenue`,
  [h, h, h, h, h, h, fmtDate(), h, fmtDate()]);
  const lowStock = await query('SELECT medicine_id, medicine_name, sku_code, available_quantity, min_stock_alert FROM tbl_medicines WHERE hospital_id=? AND status_flag=1 AND available_quantity<=min_stock_alert ORDER BY available_quantity LIMIT 10', [h]);
  res.json({ success: true, data: { ...s, lowStock } });
}));

/** Prescription queue with search (number / patient) and filters (date range, status) */
router.get('/prescriptions', ...PHARMA, ah(async (req, res) => {
  const p = [req.user.hospitalId];
  let w = "WHERE pr.hospital_id=? AND pr.prescription_status<>'DRAFT'";
  const f = req.query;
  if (f.status) { w += ' AND pr.prescription_status IN (?)'; p.push(String(f.status).split(',')); }
  if (f.pharmacy_status) { w += ' AND pr.pharmacy_status=?'; p.push(f.pharmacy_status); }
  if (f.from) { w += ' AND DATE(pr.created_at)>=?'; p.push(f.from); }
  if (f.to) { w += ' AND DATE(pr.created_at)<=?'; p.push(f.to); }
  if (f.search) { w += ' AND (pr.prescription_no LIKE ? OR p.full_name LIKE ? OR p.patient_id=?)'; p.push(`%${f.search}%`, `%${f.search}%`, Number(f.search) || 0); }
  const rows = await query(`SELECT pr.*, p.full_name AS patient_name, p.mobile_number AS patient_mobile, d.doctor_name,
      (SELECT COUNT(*) FROM tbl_prescription_items pi WHERE pi.prescription_id=pr.prescription_id) AS item_count,
      (SELECT GROUP_CONCAT(m.medicine_name SEPARATOR ', ') FROM tbl_prescription_items pi JOIN tbl_medicines m ON m.medicine_id=pi.medicine_id WHERE pi.prescription_id=pr.prescription_id) AS medicines
    FROM tbl_prescriptions pr JOIN tbl_patients p ON p.patient_id=pr.patient_id JOIN tbl_doctors d ON d.doctor_id=pr.doctor_id
    ${w} ORDER BY pr.prescription_id DESC LIMIT 500`, p);
  res.json({ success: true, data: rows });
}));

router.get('/prescriptions/:id', ...PHARMA, ah(async (req, res) => {
  res.json({ success: true, data: await ph.prescriptionDetail(req.params.id, req.user.hospitalId) });
}));

/** Patient buys from an outside pharmacy: no bill, no invoice, no stock deduction. */
router.post('/prescriptions/:id/outside', ...PHARMA, ah(async (req, res) => {
  const rx = await ph.prescriptionDetail(req.params.id, req.user.hospitalId);
  if (rx.bills.some((b) => b.payment_status === 'COMPLETED' || b.payment_status === 'PENDING')) throw bad('A hospital pharmacy bill already exists for this prescription');
  if (rx.prescription_status === 'CANCELLED') throw bad('Prescription is cancelled');
  await query("UPDATE tbl_prescriptions SET pharmacy_status='OUTSIDE_PHARMACY', updated_by=? WHERE prescription_id=?", [req.user.id, rx.prescription_id]);
  res.json({ success: true, message: 'Marked as purchased from an outside pharmacy' });
}));

router.post('/bills', ...PHARMA, ah(async (req, res) => {
  required(req.body, ['prescription_id']);
  const bill = await ph.createBill(req.body.prescription_id, req.body.items, req.user);
  res.status(201).json({ success: true, message: 'Bill generated', data: bill });
}));

/** Transaction history with search & filters */
router.get('/bills', ...PHARMA, ah(async (req, res) => {
  const p = [req.user.hospitalId];
  let w = 'WHERE b.hospital_id=?';
  const f = req.query;
  if (f.search) { w += ' AND (b.bill_no LIKE ? OR pr.prescription_no LIKE ? OR p.full_name LIKE ?)'; const s = `%${f.search}%`; p.push(s, s, s); }
  if (f.payment_status) { w += ' AND b.payment_status=?'; p.push(f.payment_status); }
  if (f.dispense_status) { w += ' AND b.dispense_status=?'; p.push(f.dispense_status); }
  if (f.bill_status) { w += ' AND b.bill_status=?'; p.push(f.bill_status); }
  if (f.from) { w += ' AND DATE(b.created_at)>=?'; p.push(f.from); }
  if (f.to) { w += ' AND DATE(b.created_at)<=?'; p.push(f.to); }
  const rows = await query(`SELECT b.*, pr.prescription_no, p.full_name AS patient_name, d.doctor_name, s.full_name AS dispensed_by_name,
      (SELECT GROUP_CONCAT(CONCAT(m.medicine_name,' × ',bi.quantity,' @ ₹',bi.unit_price) SEPARATOR '; ') FROM tbl_pharmacy_bill_items bi JOIN tbl_medicines m ON m.medicine_id=bi.medicine_id WHERE bi.bill_id=b.bill_id) AS items_summary
    FROM tbl_pharmacy_bills b JOIN tbl_prescriptions pr ON pr.prescription_id=b.prescription_id JOIN tbl_patients p ON p.patient_id=b.patient_id
    JOIN tbl_doctors d ON d.doctor_id=pr.doctor_id LEFT JOIN tbl_staffs s ON s.staff_id=b.dispensed_by ${w} ORDER BY b.bill_id DESC LIMIT 1000`, p);
  res.json({ success: true, data: rows });
}));

router.get('/bills/:id', ...PHARMA, ah(async (req, res) => {
  res.json({ success: true, data: await ph.billDetail(req.params.id, req.user.hospitalId) });
}));

/** POST { payment_mode, payment_reference, outcome: COMPLETED|FAILED } */
router.post('/bills/:id/pay', ...PHARMA, ah(async (req, res) => {
  required(req.body, ['payment_mode']);
  const bill = await ph.pay(req.params.id, req.body, req.user);
  res.json({ success: true, message: bill.payment_status === 'COMPLETED' ? 'Payment recorded' : 'Payment marked as failed', data: bill });
}));

router.post('/bills/:id/dispense', ...PHARMA, ah(async (req, res) => {
  const bill = await ph.dispense(req.params.id, req.user);
  res.json({ success: true, message: 'Medicines dispensed and stock updated. Invoice emailed to the patient.', data: bill });
}));

router.post('/bills/:id/refund', ...PHARMA, ah(async (req, res) => {
  const bill = await ph.refund(req.params.id, req.body.reason, req.user);
  res.json({ success: true, message: 'Bill refunded', data: bill });
}));

/** Cancel an unpaid bill (e.g. patient decided not to buy). */
router.post('/bills/:id/cancel', ...PHARMA, ah(async (req, res) => {
  const r = await query("UPDATE tbl_pharmacy_bills SET bill_status='CANCELLED', updated_by=? WHERE bill_id=? AND hospital_id=? AND payment_status IN ('PENDING','FAILED')", [req.user.id, req.params.id, req.user.hospitalId]);
  if (!r.affectedRows) throw bad('Only unpaid bills can be cancelled');
  res.json({ success: true, message: 'Bill cancelled' });
}));

// Doctor may cancel own prescription before anything is dispensed
router.post('/prescriptions/:id/cancel', auth(['DOCTOR', 'ADMIN']), ah(async (req, res) => {
  const rx = await one('SELECT * FROM tbl_prescriptions WHERE prescription_id=? AND hospital_id=?', [req.params.id, req.user.hospitalId]);
  if (!rx || (req.user.role === 'DOCTOR' && rx.doctor_id !== req.user.id)) throw notFound('Prescription not found');
  if (!['ACTIVE', 'DRAFT'].includes(rx.prescription_status)) throw bad('Only undispensed prescriptions can be cancelled');
  const live = await one("SELECT bill_id FROM tbl_pharmacy_bills WHERE prescription_id=? AND payment_status='COMPLETED'", [rx.prescription_id]);
  if (live) throw bad('A paid bill exists for this prescription; refund it first');
  await query("UPDATE tbl_prescriptions SET prescription_status='CANCELLED', updated_by=? WHERE prescription_id=?", [req.user.id, rx.prescription_id]);
  await query("UPDATE tbl_pharmacy_bills SET bill_status='CANCELLED' WHERE prescription_id=? AND payment_status IN ('PENDING','FAILED')", [rx.prescription_id]);
  res.json({ success: true, message: 'Prescription cancelled' });
}));

module.exports = router;
