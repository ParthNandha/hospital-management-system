const { query, one, tx } = require('../config/db');
const { bad, notFound, conflict } = require('../utils/http');
const { fmtDate, fmtDateTime, docNo, money } = require('../utils/helpers');
const mail = require('./mailer');

const GST = () => Number(process.env.GST_RATE || 12);

/** Returns null when usable, otherwise a human-readable reason. */
function medicineProblem(m, qty = 1) {
  if (!m) return 'Medicine not found';
  if (!m.status_flag) return `${m.medicine_name} is inactive`;
  if (m.category_status === 0) return `${m.medicine_name}: medicine category is inactive`;
  if (String(m.expiry_date).slice(0, 10) <= fmtDate()) return `${m.medicine_name} has expired (${String(m.expiry_date).slice(0, 10)})`;
  if (!(Number(m.sale_price) > 0)) return `${m.medicine_name} has no valid sale price configured`;
  if (Number(m.available_quantity) < qty) return `${m.medicine_name}: insufficient stock (available ${m.available_quantity}, required ${qty})`;
  return null;
}

const MED_SELECT = `SELECT m.*, c.category_name, c.status_flag AS category_status FROM tbl_medicines m JOIN tbl_medicine_categories c ON c.category_id=m.category_id`;

async function prescriptionDetail(id, hospitalId) {
  const rx = await one(`SELECT pr.*, p.full_name AS patient_name, p.email AS patient_email, p.mobile_number AS patient_mobile, d.doctor_name, a.appointment_no
    FROM tbl_prescriptions pr JOIN tbl_patients p ON p.patient_id=pr.patient_id JOIN tbl_doctors d ON d.doctor_id=pr.doctor_id
    LEFT JOIN tbl_appointments a ON a.appointment_id=pr.appointment_id WHERE pr.prescription_id=? ${hospitalId ? 'AND pr.hospital_id=?' : ''}`, hospitalId ? [id, hospitalId] : [id]);
  if (!rx) throw notFound('Prescription not found');
  rx.items = await query(`SELECT pi.*, m.medicine_name, m.generic_name, m.dosage AS medicine_dosage, m.sale_price, m.discount_percent, m.available_quantity, m.expiry_date, m.status_flag, m.sku_code,
      c.status_flag AS category_status, c.category_name
    FROM tbl_prescription_items pi JOIN tbl_medicines m ON m.medicine_id=pi.medicine_id JOIN tbl_medicine_categories c ON c.category_id=m.category_id
    WHERE pi.prescription_id=?`, [id]);
  for (const it of rx.items) {
    it.remaining_quantity = it.quantity - it.dispensed_quantity;
    it.validation_error = it.remaining_quantity > 0 ? medicineProblem(it, it.remaining_quantity) : null;
  }
  rx.bills = await query('SELECT bill_id, bill_no, total_amount, payment_status, dispense_status, bill_status, created_at FROM tbl_pharmacy_bills WHERE prescription_id=? ORDER BY bill_id DESC', [id]);
  return rx;
}

/** items: [{ prescription_item_id, quantity }] — prices are always taken from the medicine master, totals computed here. */
async function createBill(prescriptionId, items, user) {
  if (!Array.isArray(items) || !items.length) throw bad('Select at least one medicine to bill');
  const rx = await prescriptionDetail(prescriptionId, user.hospitalId);
  if (rx.prescription_status === 'CANCELLED') throw bad('Cancelled prescriptions cannot be processed');
  if (rx.prescription_status === 'DISPENSED') throw bad('This prescription has already been fully dispensed');
  if (rx.prescription_status === 'DRAFT') throw bad('Draft prescriptions cannot be billed');
  if (rx.pharmacy_status === 'OUTSIDE_PHARMACY') throw bad('Patient chose to buy these medicines from an outside pharmacy');
  if (rx.bills.some((b) => !['FAILED', 'REFUNDED'].includes(b.payment_status) && b.bill_status !== 'CANCELLED' && b.dispense_status === 'PENDING')) throw conflict('A bill already exists for this prescription and is awaiting payment/dispensing');
  const seen = new Set();
  const lines = [];
  for (const it of items) {
    const pi = rx.items.find((x) => x.prescription_item_id === Number(it.prescription_item_id));
    if (!pi) throw bad('Medicine does not belong to this prescription');
    if (seen.has(pi.medicine_id)) throw bad(`${pi.medicine_name} is added more than once`);
    seen.add(pi.medicine_id);
    const qty = Number(it.quantity);
    if (!Number.isInteger(qty) || qty <= 0) throw bad(`Quantity for ${pi.medicine_name} must be a whole number greater than 0`);
    if (qty > pi.remaining_quantity) throw bad(`Quantity for ${pi.medicine_name} exceeds the remaining prescribed quantity (${pi.remaining_quantity})`);
    const problem = medicineProblem(pi, qty);
    if (problem) throw bad(problem);
    const unit = money(pi.sale_price);
    const disc = Number(pi.discount_percent || 0);
    const gross = money(unit * qty);
    const line = money(gross * (1 - disc / 100));
    lines.push({ pi, qty, unit, disc, gross, line });
  }
  const grossTotal = money(lines.reduce((s, l) => s + l.gross, 0));
  const subtotal = money(lines.reduce((s, l) => s + l.line, 0));
  const discount = money(grossTotal - subtotal);
  const gstAmount = money((subtotal * GST()) / 100);
  const total = money(subtotal + gstAmount);
  const billId = await tx(async ({ q }) => {
    const r = await q(`INSERT INTO tbl_pharmacy_bills (bill_no,hospital_id,prescription_id,patient_id,subtotal,discount_amount,gst_rate,gst_amount,total_amount,payment_status,bill_status,created_by,created_by_role)
      VALUES (?,?,?,?,?,?,?,?,?,'PENDING','PENDING',?,?)`, [docNo('PB'), rx.hospital_id, rx.prescription_id, rx.patient_id, subtotal, discount, GST(), gstAmount, total, user.id, user.role]);
    for (const l of lines) {
      await q('INSERT INTO tbl_pharmacy_bill_items (bill_id,prescription_item_id,medicine_id,quantity,unit_price,discount_percent,line_total) VALUES (?,?,?,?,?,?,?)',
        [r.insertId, l.pi.prescription_item_id, l.pi.medicine_id, l.qty, l.unit, l.disc, l.line]);
    }
    return r.insertId;
  });
  return billDetail(billId, user.hospitalId);
}

async function billDetail(id, hospitalId) {
  const b = await one(`SELECT b.*, pr.prescription_no, pr.prescription_status, p.full_name AS patient_name, p.email AS patient_email, p.mobile_number AS patient_mobile,
      d.doctor_name, h.hospital_name, h.hospital_address, h.contact_number AS hospital_contact, h.upi_id, h.qr_code, s.full_name AS dispensed_by_name
    FROM tbl_pharmacy_bills b JOIN tbl_prescriptions pr ON pr.prescription_id=b.prescription_id JOIN tbl_patients p ON p.patient_id=b.patient_id
    JOIN tbl_doctors d ON d.doctor_id=pr.doctor_id JOIN tbl_hospitals h ON h.hospital_id=b.hospital_id LEFT JOIN tbl_staffs s ON s.staff_id=b.dispensed_by
    WHERE b.bill_id=? ${hospitalId ? 'AND b.hospital_id=?' : ''}`, hospitalId ? [id, hospitalId] : [id]);
  if (!b) throw notFound('Bill not found');
  b.items = await query(`SELECT bi.*, m.medicine_name, m.generic_name, m.sku_code, m.dosage, m.expiry_date FROM tbl_pharmacy_bill_items bi
    JOIN tbl_medicines m ON m.medicine_id=bi.medicine_id WHERE bi.bill_id=?`, [id]);
  return b;
}

async function pay(billId, { payment_mode, payment_reference, outcome = 'COMPLETED' }, user) {
  if (!['CASH', 'UPI', 'CARD'].includes(payment_mode)) throw bad('Payment mode must be CASH, UPI or CARD');
  if (!['COMPLETED', 'FAILED'].includes(outcome)) throw bad('Invalid payment outcome');
  if (outcome === 'COMPLETED' && payment_mode !== 'CASH' && !payment_reference) throw bad(`Enter the ${payment_mode} transaction reference`);
  const b = await billDetail(billId, user.hospitalId);
  if (!['PENDING', 'FAILED'].includes(b.payment_status) || b.bill_status === 'CANCELLED') throw bad(`Bill payment is already ${b.payment_status.toLowerCase()}`);
  const r = await query(`UPDATE tbl_pharmacy_bills SET payment_mode=?, payment_reference=?, payment_status=?, paid_at=${outcome === 'COMPLETED' ? 'NOW()' : 'NULL'}, updated_by=?
    WHERE bill_id=? AND payment_status IN ('PENDING','FAILED') AND bill_status<>'CANCELLED'`, [payment_mode, payment_reference || null, outcome, user.id, billId]);
  if (!r.affectedRows) throw conflict('Bill was updated by someone else. Please refresh.');
  return billDetail(billId, user.hospitalId);
}

/** Dispense in one DB transaction: row-lock medicines, re-validate, deduct stock, log movements, update statuses. */
async function dispense(billId, user) {
  await tx(async ({ q, one: o }) => {
    const b = await o('SELECT * FROM tbl_pharmacy_bills WHERE bill_id=? AND hospital_id=? FOR UPDATE', [billId, user.hospitalId]);
    if (!b) throw notFound('Bill not found');
    if (b.payment_status !== 'COMPLETED') throw bad('Payment must be completed before dispensing');
    if (b.dispense_status !== 'PENDING') throw conflict('Medicines for this bill have already been dispensed');
    const rx = await o('SELECT * FROM tbl_prescriptions WHERE prescription_id=? FOR UPDATE', [b.prescription_id]);
    if (rx.prescription_status === 'CANCELLED') throw bad('Prescription has been cancelled');
    const items = await q('SELECT * FROM tbl_pharmacy_bill_items WHERE bill_id=?', [billId]);
    for (const it of items) {
      const m = await o(`${MED_SELECT} WHERE m.medicine_id=? FOR UPDATE`, [it.medicine_id]);
      const problem = medicineProblem(m, it.quantity);
      if (problem) throw bad(`Cannot dispense – ${problem}`);
      const pi = await o('SELECT * FROM tbl_prescription_items WHERE prescription_item_id=? FOR UPDATE', [it.prescription_item_id]);
      if (pi.dispensed_quantity + it.quantity > pi.quantity) throw conflict(`${m.medicine_name} would exceed the prescribed quantity`);
      const upd = await q('UPDATE tbl_medicines SET available_quantity=available_quantity-? WHERE medicine_id=? AND available_quantity>=?', [it.quantity, it.medicine_id, it.quantity]);
      if (!upd.affectedRows) throw conflict(`Insufficient stock for ${m.medicine_name}`);
      await q(`INSERT INTO tbl_stock_movements (hospital_id,medicine_id,movement_type,quantity,balance_after,reference_type,reference_id,note,created_by,created_by_role)
        VALUES (?,?,'DISPENSE',?,?,'PHARMACY_BILL',?,?,?,?)`, [b.hospital_id, it.medicine_id, -it.quantity, m.available_quantity - it.quantity, billId, `Bill ${b.bill_no}`, user.id, user.role]);
      await q('UPDATE tbl_prescription_items SET dispensed_quantity=dispensed_quantity+? WHERE prescription_item_id=?', [it.quantity, it.prescription_item_id]);
      await q('UPDATE tbl_pharmacy_bill_items SET dispensed_quantity=? WHERE bill_item_id=?', [it.quantity, it.bill_item_id]);
    }
    const left = await o('SELECT SUM(quantity-dispensed_quantity) AS remaining FROM tbl_prescription_items WHERE prescription_id=?', [b.prescription_id]);
    const full = Number(left.remaining) <= 0;
    await q("UPDATE tbl_prescriptions SET prescription_status=?, pharmacy_status='COMPLETED' WHERE prescription_id=?", [full ? 'DISPENSED' : 'PARTIALLY_DISPENSED', b.prescription_id]);
    await q(`UPDATE tbl_pharmacy_bills SET dispense_status=?, bill_status='COMPLETED', dispensed_by=?, dispensed_at=NOW(), updated_by=? WHERE bill_id=?`,
      [full ? 'DISPENSED' : 'PARTIALLY_DISPENSED', user.role === 'STAFF' ? user.id : null, user.id, billId]);
  });
  const bill = await billDetail(billId, user.hospitalId);
  mail.pharmacyInvoice(bill, bill.items);
  await query('UPDATE tbl_pharmacy_bills SET invoice_sent=1 WHERE bill_id=?', [billId]);
  return bill;
}

/** Refund a paid bill. If already dispensed, medicines are returned to stock. */
async function refund(billId, reason, user) {
  if (!reason) throw bad('Refund reason is required');
  await tx(async ({ q, one: o }) => {
    const b = await o('SELECT * FROM tbl_pharmacy_bills WHERE bill_id=? AND hospital_id=? FOR UPDATE', [billId, user.hospitalId]);
    if (!b) throw notFound('Bill not found');
    if (b.payment_status !== 'COMPLETED') throw bad('Only paid bills can be refunded');
    if (b.dispense_status !== 'PENDING') {
      const items = await q('SELECT * FROM tbl_pharmacy_bill_items WHERE bill_id=?', [billId]);
      for (const it of items) {
        if (!it.dispensed_quantity) continue;
        const m = await o('SELECT available_quantity FROM tbl_medicines WHERE medicine_id=? FOR UPDATE', [it.medicine_id]);
        await q('UPDATE tbl_medicines SET available_quantity=available_quantity+? WHERE medicine_id=?', [it.dispensed_quantity, it.medicine_id]);
        await q(`INSERT INTO tbl_stock_movements (hospital_id,medicine_id,movement_type,quantity,balance_after,reference_type,reference_id,note,created_by,created_by_role)
          VALUES (?,?,'REFUND_RETURN',?,?,'PHARMACY_BILL',?,?,?,?)`, [b.hospital_id, it.medicine_id, it.dispensed_quantity, m.available_quantity + it.dispensed_quantity, billId, `Refund ${b.bill_no}`, user.id, user.role]);
        await q('UPDATE tbl_prescription_items SET dispensed_quantity=GREATEST(dispensed_quantity-?,0) WHERE prescription_item_id=?', [it.dispensed_quantity, it.prescription_item_id]);
      }
      const left = await o('SELECT SUM(dispensed_quantity) AS d FROM tbl_prescription_items WHERE prescription_id=?', [b.prescription_id]);
      await q("UPDATE tbl_prescriptions SET prescription_status=?, pharmacy_status=? WHERE prescription_id=?", [Number(left.d) > 0 ? 'PARTIALLY_DISPENSED' : 'ACTIVE', Number(left.d) > 0 ? 'COMPLETED' : 'NOT_ARRIVED', b.prescription_id]);
    }
    await q("UPDATE tbl_pharmacy_bills SET payment_status='REFUNDED', bill_status='REFUNDED', refunded_at=NOW(), refund_reason=?, updated_by=? WHERE bill_id=?", [reason, user.id, billId]);
  });
  const bill = await billDetail(billId, user.hospitalId);
  mail.pharmacyRefund(bill);
  return bill;
}

module.exports = { medicineProblem, MED_SELECT, prescriptionDetail, createBill, billDetail, pay, dispense, refund, GST, fmtDateTime };
