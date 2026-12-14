/**
 * End-to-end API test of the main documented flows. Run with the API server up and a seeded DB:
 *   node tests/e2e.js
 * Uses direct SQL only to simulate the passage of time (e.g. "appointment time reached", "4 hours passed").
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const { pool, query, one } = require('../src/config/db');
const jobs = require('../src/services/appointments');

const API = `http://localhost:${process.env.PORT || 5000}/api`;
let pass = 0, fail = 0;
const results = [];
function check(name, cond, extra = '') {
  if (cond) { pass++; results.push(`PASS  ${name}`); } else { fail++; results.push(`FAIL  ${name} ${extra}`); }
}
async function call(method, url, token, body, isForm = false) {
  const res = await fetch(API + url, {
    method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ...json };
}
const login = async (role, email, password) => (await call('POST', '/auth/login', null, { role, email, password })).data?.token;
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function nextWorkday(offset) { const d = new Date(); d.setDate(d.getDate() + offset); while (d.getDay() === 0) d.setDate(d.getDate() + 1); return ymd(d); }

(async () => {
  const sa = await login('SUPER_ADMIN', 'superadmin@hms.local', 'SuperAdmin@123');
  const admin = await login('ADMIN', 'admin@citycare.local', 'Admin@123');
  const doc = await login('DOCTOR', 'amit@citycare.local', 'Doctor@123');
  const doc2 = await login('DOCTOR', 'neha@citycare.local', 'Doctor@123');
  const recep = await login('STAFF', 'reception@citycare.local', 'Staff@123');
  const pharma = await login('STAFF', 'pharmacy@citycare.local', 'Staff@123');
  const lab = await login('STAFF', 'lab@citycare.local', 'Staff@123');
  const nurse = await login('STAFF', 'nurse@citycare.local', 'Staff@123');
  const patient = await login('PATIENT', 'patient@demo.local', 'Patient@123');
  const sunrise = await login('ADMIN', 'admin@sunrise.local', 'Admin@123');
  check('All demo users can log in', [sa, admin, doc, doc2, recep, pharma, lab, nurse, patient, sunrise].every(Boolean));

  // ---------- Super admin creates hospital; admin first login must change password ----------
  const loc = await one("SELECT c.city_id, s.state_id, s.country_id FROM tbl_cities c JOIN tbl_states s ON s.state_id=c.state_id WHERE c.city_name='Vadodara'");
  const stamp = Date.now().toString().slice(-6);
  const fd = new FormData();
  Object.entries({ hospital_name: `Test Hospital ${stamp}`, hospital_address: '1 Test Rd', pincode: '390001', city_id: loc.city_id, state_id: loc.state_id, country_id: loc.country_id,
    contact_number: '9123456780', admin_name: 'Test Admin', admin_email: `t${stamp}@test.local`, admin_mobile: `98${stamp}12`, upi_id: 'test@okaxis', working_hours: '{"mon":"9-5"}' }).forEach(([k, v]) => fd.append(k, v));
  const created = await call('POST', '/hospitals', sa, fd, true);
  check('Super Admin creates hospital + admin', created.status === 201, JSON.stringify(created));
  await new Promise((r) => setTimeout(r, 400));
  const mailFile = fs.readdirSync(path.join(__dirname, '..', 'outbox')).filter((f) => f.includes('credentials') && f.includes(`t${stamp}`)).pop();
  check('Credentials email written to outbox', !!mailFile);
  const tmpPw = mailFile && /<code[^>]*>([^<]+)<\/code>/.exec(fs.readFileSync(path.join(__dirname, '..', 'outbox', mailFile), 'utf8'))[1].replace(/&amp;/g, '&');
  const tmpLogin = await call('POST', '/auth/login', null, { role: 'ADMIN', email: `t${stamp}@test.local`, password: tmpPw });
  check('Temp password login flags mustChangePassword', tmpLogin.data?.mustChangePassword === true);
  const blocked = await call('GET', '/hospital/departments', tmpLogin.data?.token);
  check('Other APIs blocked until password changed', blocked.status === 403);
  const changed = await call('POST', '/auth/change-password', tmpLogin.data?.token, { currentPassword: tmpPw, newPassword: 'NewPass@123' });
  check('Mandatory password change works', changed.success && changed.data?.mustChangePassword === false);

  // ---------- Booking validations ----------
  const amit = await one("SELECT doctor_id, department_id FROM tbl_doctors WHERE email='amit@citycare.local'");
  const p = await one("SELECT patient_id FROM tbl_patients WHERE email='patient@demo.local'");
  const date = nextWorkday(3);
  const slots = await call('GET', `/public/slots?doctor_id=${amit.doctor_id}&date=${date}`);
  const free = slots.data.filter((s) => s.available);
  check('Slots generated from doctor schedule', free.length > 5);
  const past = await call('POST', '/appointments', patient, { doctor_id: amit.doctor_id, appointment_type: 'VISIT_HOSPITAL', appointment_date: '2020-01-01', appointment_time: '10:00', payment_mode: 'CASH' });
  check('Past date booking rejected', past.status === 400);
  const far = new Date(); far.setMonth(far.getMonth() + 4);
  const tooFar = await call('POST', '/appointments', patient, { doctor_id: amit.doctor_id, appointment_type: 'VISIT_HOSPITAL', appointment_date: ymd(far), appointment_time: '10:00', payment_mode: 'CASH' });
  check('Booking beyond 3 months rejected', tooFar.status === 400);
  const upiNoRef = await call('POST', '/appointments', patient, { doctor_id: amit.doctor_id, appointment_type: 'VISIT_HOSPITAL', appointment_date: date, appointment_time: free[0].time, payment_mode: 'UPI' });
  check('UPI booking without transaction reference rejected', upiNoRef.status === 400);
  const b1 = await call('POST', '/appointments', patient, { doctor_id: amit.doctor_id, appointment_type: 'VISIT_HOSPITAL', appointment_date: date, appointment_time: free[0].time, appointment_reason: 'Chest pain', payment_mode: 'UPI', payment_reference: 'UTR123456789' });
  check('Patient books appointment → PENDING', b1.status === 201 && b1.data.appointment_status === 'PENDING', JSON.stringify(b1));
  const apptId = b1.data?.appointment_id;
  const ub = await one('SELECT payment_status FROM tbl_consultation_bills WHERE appointment_id=?', [apptId]);
  check('UPI consultation bill auto-COMPLETED', ub?.payment_status === 'COMPLETED');
  const other = await one("SELECT patient_id FROM tbl_patients WHERE email<>'patient@demo.local' LIMIT 1");
  let otherId = other?.patient_id;
  if (!otherId) {
    const reg = await call('POST', '/patients', recep, { full_name: 'Walk In', email: `walkin${stamp}@test.local`, mobile_number: `97${stamp}34`, gender: 'Female', date_of_birth: '1990-01-01' });
    otherId = reg.data?.patient_id;
    check('Receptionist registers walk-in patient', reg.status === 201, JSON.stringify(reg));
  }
  const dup = await call('POST', '/appointments', recep, { patient_id: otherId, doctor_id: amit.doctor_id, appointment_type: 'VISIT_HOSPITAL', appointment_date: date, appointment_time: free[0].time, payment_mode: 'CASH' });
  check('Same doctor slot cannot be double-booked', dup.status === 409, JSON.stringify(dup));
  const nurseBook = await call('POST', '/appointments', nurse, { patient_id: otherId, doctor_id: amit.doctor_id, appointment_type: 'VISIT_HOSPITAL', appointment_date: date, appointment_time: free[1].time, payment_mode: 'CASH' });
  check('Non-receptionist staff cannot book', nurseBook.status === 403);
  const recBook = await call('POST', '/appointments', recep, { patient_id: otherId, doctor_id: amit.doctor_id, appointment_type: 'VISIT_HOSPITAL', appointment_date: date, appointment_time: free[1].time, payment_mode: 'CASH' });
  check('Receptionist books on behalf of patient', recBook.status === 201, JSON.stringify(recBook));

  // ---------- Visibility ----------
  const neha = await one("SELECT doctor_id FROM tbl_doctors WHERE email='neha@citycare.local'");
  const nehaSlots = (await call('GET', `/public/slots?doctor_id=${neha.doctor_id}&date=${date}`)).data.filter((s) => s.available);
  const b2 = await call('POST', '/appointments', patient, { doctor_id: neha.doctor_id, appointment_type: 'VISIT_HOSPITAL', appointment_date: date, appointment_time: nehaSlots[3].time, payment_mode: 'CASH' });
  check('Same patient books a second doctor', b2.status === 201);
  const amitList = await call('GET', '/appointments', doc);
  check('Doctor A sees only own appointments', amitList.data.every((a) => a.doctor_id === amit.doctor_id) && !amitList.data.some((a) => a.appointment_id === b2.data.appointment_id));
  const adminList = await call('GET', '/appointments', admin);
  check('Admin sees all hospital appointments', [apptId, b2.data.appointment_id].every((id) => adminList.data.some((a) => a.appointment_id === id)));
  const sunriseView = await call('GET', `/appointments/${apptId}`, sunrise);
  check('Other hospital admin cannot see appointment', sunriseView.status === 404);
  const patientBills = await call('GET', '/billing/consultation', patient);
  check('Patient does not see PENDING cash bills', !patientBills.data.some((b) => b.payment_status === 'PENDING') && patientBills.data.some((b) => b.appointment_id === apptId));

  // ---------- Status rules ----------
  const staffConfirm = await call('PATCH', `/appointments/${apptId}/status`, recep, { status: 'CONFIRMED' });
  check('Staff cannot confirm (doctor only)', staffConfirm.status === 400);
  const confirm = await call('PATCH', `/appointments/${apptId}/status`, doc, { status: 'CONFIRMED' });
  check('Doctor confirms within 4h → CONFIRMED + email', confirm.data?.appointment_status === 'CONFIRMED');
  // patient reschedule (≥10h before)
  const newSlot = (await call('GET', `/public/slots?doctor_id=${amit.doctor_id}&date=${nextWorkday(4)}`)).data.find((s) => s.available);
  const rs = await call('PATCH', `/appointments/${apptId}/reschedule`, patient, { appointment_date: nextWorkday(4), appointment_time: newSlot.time });
  check('Patient reschedules confirmed appointment', rs.success && rs.data.appointment_status === 'CONFIRMED', JSON.stringify(rs));
  const occupied = await one('SELECT appointment_date, TIME_FORMAT(appointment_time, "%H:%i") t FROM tbl_appointments WHERE appointment_id=?', [recBook.data.appointment_id]);
  const rsClash = await call('PATCH', `/appointments/${apptId}/reschedule`, admin, { appointment_date: occupied.appointment_date, appointment_time: occupied.t });
  check('Reschedule to occupied slot rejected', rsClash.status === 409, JSON.stringify(rsClash));

  // Simulate the appointment being today 9h from now → patient can no longer reschedule (10h rule) but can still cancel (4h rule)
  const soon = new Date(Date.now() + 9 * 3600000);
  await query('UPDATE tbl_appointments SET appointment_date=?, appointment_time=? WHERE appointment_id=?', [ymd(soon), `${pad(soon.getHours())}:${pad(soon.getMinutes())}:00`, b2.data.appointment_id]);
  const late = await call('PATCH', `/appointments/${b2.data.appointment_id}/reschedule`, patient, { appointment_date: nextWorkday(5), appointment_time: '10:00' });
  check('Patient reschedule blocked inside 10h window', late.status === 400);

  // Simulate time reached: appointment is now → receptionist checks in → auto In Progress
  const now = new Date(Date.now() - 60000);
  await query('UPDATE tbl_appointments SET appointment_date=?, appointment_time=? WHERE appointment_id=?', [ymd(now), `${pad(now.getHours())}:${pad(now.getMinutes())}:00`, apptId]);
  const detail = await call('GET', `/appointments/${apptId}`, recep);
  check('Receptionist sees only valid next statuses', JSON.stringify(detail.data.allowed_statuses) === JSON.stringify(['IN_WAITING', 'IN_PROGRESS', 'CANCELLED']), JSON.stringify(detail.data.allowed_statuses));
  const wait = await call('PATCH', `/appointments/${apptId}/status`, recep, { status: 'IN_WAITING' });
  check('Receptionist marks In Waiting', wait.data?.appointment_status === 'IN_WAITING');
  await jobs.autoStartWaiting();
  const ip = await one('SELECT appointment_status FROM tbl_appointments WHERE appointment_id=?', [apptId]);
  check('Auto In Progress at scheduled time', ip.appointment_status === 'IN_PROGRESS');
  const ipDetail = await call('GET', `/appointments/${apptId}`, doc);
  check('In Progress offers only Complete/Admit', JSON.stringify(ipDetail.data.allowed_statuses) === JSON.stringify(['COMPLETED', 'ADMITTED']));
  const direct = await call('PATCH', `/appointments/${apptId}/status`, doc, { status: 'COMPLETED' });
  check('Cannot complete without consultation', direct.status === 400);

  // ---------- Consultation ----------
  const meds = (await call('GET', '/medicines', doc)).data;
  check('Doctor list hides expired medicines', !meds.some((m) => m.sku_code.endsWith('CSEXP')) && meds.length > 0);
  const pcm = meds.find((m) => m.sku_code === 'CC-PCM500');
  const amx = meds.find((m) => m.sku_code === 'CC-AMX500');
  const tests = (await call('GET', '/hospital/lab-tests?active=1', doc)).data;
  const missing = await call('POST', `/consultations/appointment/${apptId}`, doc, { blood_pressure: '120/80', temperature: '98.6', spo2: '98' });
  check('Mandatory clinical fields enforced', missing.status === 400);
  const fuDate = nextWorkday(10);
  const fuSlot = (await call('GET', `/public/slots?doctor_id=${amit.doctor_id}&date=${fuDate}`)).data.find((s) => s.available);
  const cons = await call('POST', `/consultations/appointment/${apptId}`, doc, {
    blood_pressure: '130/85', temperature: '98.4', spo2: '97', heart_rate: '82', chief_complaint: 'Chest pain', diagnosis: 'Stable angina', clinical_description: 'ECG advised',
    lab_test_ids: [tests[0].hospital_lab_test_id],
    prescriptions: [
      { medicine_id: pcm.medicine_id, frequency: '1-0-1', duration_days: 1, meal_timing: 'AFTER_MEAL', quantity: 2 },
      { medicine_id: amx.medicine_id, frequency: 'BD', duration_days: 5, meal_timing: 'AFTER_MEAL', quantity: 10 },
    ],
    follow_up: { date: fuDate, time: fuSlot.time, notes: 'Review reports' },
  });
  check('Consultation submitted → appointment COMPLETED', cons.status === 201, JSON.stringify(cons));
  const fu = await one('SELECT a.appointment_status, a.parent_appointment_id FROM tbl_follow_ups f JOIN tbl_appointments a ON a.appointment_id=f.follow_up_appointment_id WHERE f.parent_appointment_id=?', [apptId]);
  check('Follow-up stored in follow_ups + appointments as CONFIRMED', fu?.appointment_status === 'CONFIRMED' && fu.parent_appointment_id === apptId);

  // ---------- Pharmacy ----------
  const rxId = cons.data.prescription_id;
  const docRx = await call('GET', `/pharmacy/prescriptions/${rxId}`, doc);
  check('Doctor cannot access pharmacy module', docRx.status === 403);
  const nurseMed = await call('POST', '/medicines', nurse, { medicine_name: 'X', category_id: 1, sku_code: 'XX1', purchase_price: 1, sale_price: 2, expiry_date: '2030-01-01', min_stock_alert: 1 });
  check('Non-pharmacist staff cannot add medicines', nurseMed.status === 403);
  const rx = await call('GET', `/pharmacy/prescriptions/${rxId}`, pharma);
  const items = rx.data.items;
  const over = await call('POST', '/pharmacy/bills', pharma, { prescription_id: rxId, items: [{ prescription_item_id: items[0].prescription_item_id, quantity: 999 }] });
  check('Bill quantity above prescribed rejected', over.status === 400);
  const neg = await call('POST', '/pharmacy/bills', pharma, { prescription_id: rxId, items: [{ prescription_item_id: items[0].prescription_item_id, quantity: -1 }] });
  check('Negative quantity rejected', neg.status === 400);
  const pcmItem = items.find((i) => i.medicine_id === pcm.medicine_id);
  const stockBefore = (await one('SELECT available_quantity q FROM tbl_medicines WHERE medicine_id=?', [pcm.medicine_id])).q;
  const bill = await call('POST', '/pharmacy/bills', pharma, { prescription_id: rxId, items: [{ prescription_item_id: pcmItem.prescription_item_id, quantity: 2, unit_price: 1 }] });
  check('GST: 2 × ₹100 → subtotal 200, GST 24, total 224 (client price ignored)', bill.data?.subtotal === 200 && bill.data?.gst_amount === 24 && bill.data?.total_amount === 224, JSON.stringify(bill.data && { s: bill.data.subtotal, g: bill.data.gst_amount, t: bill.data.total_amount }));
  const dupBill = await call('POST', '/pharmacy/bills', pharma, { prescription_id: rxId, items: [{ prescription_item_id: pcmItem.prescription_item_id, quantity: 1 }] });
  check('Duplicate bill for prescription prevented', dupBill.status === 409);
  const early = await call('POST', `/pharmacy/bills/${bill.data.bill_id}/dispense`, pharma);
  check('Cannot dispense before payment', early.status === 400);
  const paid = await call('POST', `/pharmacy/bills/${bill.data.bill_id}/pay`, pharma, { payment_mode: 'CARD', payment_reference: 'CARD-TXN-1' });
  check('Card payment recorded', paid.data?.payment_status === 'COMPLETED');
  const disp = await call('POST', `/pharmacy/bills/${bill.data.bill_id}/dispense`, pharma);
  const stockAfter = (await one('SELECT available_quantity q FROM tbl_medicines WHERE medicine_id=?', [pcm.medicine_id])).q;
  check('Dispense deducts stock exactly', disp.success && stockAfter === stockBefore - 2, `${stockBefore}→${stockAfter}`);
  check('Partial dispensing status', disp.data?.prescription_status === 'PARTIALLY_DISPENSED');
  const again = await call('POST', `/pharmacy/bills/${bill.data.bill_id}/dispense`, pharma);
  check('Duplicate dispensing blocked', again.status === 409);
  const mv = await one("SELECT COUNT(*) n FROM tbl_stock_movements WHERE reference_id=? AND movement_type='DISPENSE'", [bill.data.bill_id]);
  check('Stock movement history recorded', mv.n === 1);
  const myRx = await call('GET', '/patients/me/prescriptions', patient);
  check('Patient sees own medicine records', myRx.data.some((r) => r.prescription_id === rxId));

  // ---------- Lab ----------
  const lt = (await call('GET', '/lab/tests?status=PENDING', lab)).data.find((t) => t.appointment_id === apptId);
  check('Lab staff sees pending test', !!lt);
  const badFile = new FormData(); badFile.append('report', new Blob(['hello'], { type: 'text/plain' }), 'r.txt');
  const bf = await call('POST', `/lab/tests/${lt.lab_test_id}/report`, lab, badFile, true);
  check('Invalid report file type rejected', bf.status === 400);
  const good = new FormData(); good.append('report', new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }), 'report.pdf'); good.append('result_summary', 'Normal');
  const unpaid = await call('POST', `/lab/tests/${lt.lab_test_id}/report`, lab, good, true);
  check('Report upload blocked until lab test is paid', unpaid.status === 400 && /payment/i.test(unpaid.message || ''));
  const pBills1 = await call('GET', '/patients/me/bills', patient);
  check('Patient sees unpaid lab test in bills', pBills1.data.lab.some((t) => t.lab_test_id === lt.lab_test_id && t.payment_status === 'UNPAID'));
  const labPay = await call('PATCH', `/lab/tests/${lt.lab_test_id}/payment`, recep, { payment_mode: 'CASH' });
  check('Receptionist records lab payment', labPay.status === 200, JSON.stringify(labPay));
  const pBills2 = await call('GET', '/patients/me/bills', patient);
  check('Patient sees lab test as paid', pBills2.data.lab.some((t) => t.lab_test_id === lt.lab_test_id && t.payment_status === 'PAID' && t.payment_mode === 'CASH'));
  const pNotif = await one("SELECT COUNT(*) n FROM tbl_notifications WHERE user_role='PATIENT' AND title='Lab payment received'");
  check('Patient notified of lab payment', pNotif.n > 0);
  const good1 = new FormData(); good1.append('report', new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }), 'report.pdf'); good1.append('result_summary', 'Normal');
  const up = await call('POST', `/lab/tests/${lt.lab_test_id}/report`, lab, good1, true);
  check('Lab report uploaded', up.status === 201, JSON.stringify(up));
  const good2 = new FormData(); good2.append('report', new Blob(['%PDF-1.4 again'], { type: 'application/pdf' }), 'report2.pdf');
  const up2 = await call('POST', `/lab/tests/${lt.lab_test_id}/report`, lab, good2, true);
  check('Duplicate report prevented', up2.status === 400);
  const pdl = await fetch(`${API}/lab/reports/${lt.lab_test_id}/file`, { headers: { Authorization: `Bearer ${patient}` } });
  check('Patient can download own report', pdl.status === 200);
  const sdl = await fetch(`${API}/lab/reports/${lt.lab_test_id}/file`, { headers: { Authorization: `Bearer ${sunrise}` } });
  check('Other hospital cannot download report', sdl.status === 404);

  // ---------- Cash consultation bill ----------
  const cashBill = await one('SELECT consultation_bill_id FROM tbl_consultation_bills WHERE appointment_id=?', [recBook.data.appointment_id]);
  const early2 = await call('PATCH', `/billing/consultation/${cashBill.consultation_bill_id}/pay`, recep, {});
  check('Cash bill not collectable while appointment pending', early2.status === 400);

  // ---------- Auto cancel ----------
  await query("UPDATE tbl_appointments SET created_at=DATE_SUB(NOW(), INTERVAL 5 HOUR) WHERE appointment_id=?", [recBook.data.appointment_id]);
  await jobs.autoCancelUnconfirmed();
  const ac = await one('SELECT appointment_status, auto_cancelled FROM tbl_appointments WHERE appointment_id=?', [recBook.data.appointment_id]);
  check('Unconfirmed after 4h → auto CANCELLED', ac.appointment_status === 'CANCELLED' && ac.auto_cancelled === 1);
  const freed = await call('POST', '/appointments', recep, { patient_id: otherId, doctor_id: amit.doctor_id, appointment_type: 'VISIT_HOSPITAL', appointment_date: occupied.appointment_date, appointment_time: occupied.t, payment_mode: 'CASH' });
  check('Cancelled slot is released for booking', freed.status === 201, JSON.stringify(freed));

  // ---------- Wards & beds isolation ----------
  const beds = (await call('GET', '/hospital/beds?status=AVAILABLE', admin)).data;
  const sunBeds = (await call('GET', '/hospital/beds', sunrise)).data;
  check('Hospitals see only their own beds', !sunBeds.some((b) => beds.some((x) => x.bed_id === b.bed_id)));
  const adm = await call('POST', '/hospital/admissions', admin, { patient_id: p.patient_id, doctor_id: amit.doctor_id, admission_reason: 'Observation', admission_type: 'EMERGENCY', bed_id: beds[0].bed_id });
  check('Admit patient with bed', adm.status === 201, JSON.stringify(adm));
  const steal = await call('PATCH', `/hospital/admissions/${adm.data.admission_id}/bed`, sunrise, { bed_id: sunBeds[0].bed_id });
  check('Other hospital cannot touch admission', steal.status === 404);
  const occ = await call('PATCH', `/hospital/beds/${beds[0].bed_id}/status`, admin, { bed_status: 'MAINTENANCE', note: 'x' });
  check('Occupied bed cannot go to maintenance', occ.status === 400);
  const adm2 = await call('POST', '/hospital/admissions', admin, { patient_id: p.patient_id, doctor_id: amit.doctor_id, admission_reason: 'dup' });
  check('Duplicate active admission prevented', adm2.status === 409);
  const round = await call('POST', `/consultations/admission/${adm.data.admission_id}`, doc, { consultation_type: 'MORNING_ROUND', blood_pressure: '120/80', temperature: '98.6', spo2: '98', heart_rate: '76', clinical_description: 'Comfortable', patient_condition: 'IMPROVING' });
  check('Doctor records in-patient round', round.status === 201, JSON.stringify(round));
  const dis = await call('POST', `/hospital/admissions/${adm.data.admission_id}/discharge`, admin, { discharge_summary: 'Recovered' });
  const bedNow = await one('SELECT bed_status FROM tbl_beds WHERE bed_id=?', [beds[0].bed_id]);
  check('Discharge frees bed automatically', dis.success && bedNow.bed_status === 'AVAILABLE');

  // ---------- Emails ----------
  const tpl = await query("SELECT DISTINCT template FROM tbl_email_logs");
  const t = tpl.map((x) => x.template);
  check('Emails generated for booking/confirm/reschedule/complete/follow-up/invoice/cancel', ['APPT_BOOKED', 'APPT_CONFIRMED', 'APPT_RESCHEDULED', 'APPT_COMPLETED', 'APPT_FOLLOW_UP', 'PHARMACY_INVOICE', 'APPT_AUTO_CANCELLED'].every((x) => t.includes(x)), t.join(','));
  check('Lab payment receipt emailed to patient', t.includes('LAB_PAYMENT'), t.join(','));

  // ---------- Email preferences ----------
  const mailer = require('../src/services/mailer');
  const pEmail = 'patient@demo.local';
  const lastStatus = async (tpl) => (await one('SELECT status FROM tbl_email_logs WHERE to_email=? AND template=? ORDER BY email_log_id DESC LIMIT 1', [pEmail, tpl]))?.status;
  await call('PUT', '/patients/me/notification-preferences', patient, { email: false, appointment_reminders: true, sms: false });
  await mailer.send(pEmail, 'pref test', '<p>t</p>', 'LAB_PAYMENT');
  await mailer.send(pEmail, 'pref test', '<p>t</p>', 'APPT_CONFIRMED');
  await mailer.send(pEmail, 'pref test', '<p>t</p>', 'APPT_REMINDER');
  await mailer.send(pEmail, 'pref test', '<p>t</p>', 'PASSWORD_RESET');
  check('Email off: bill/lab email skipped', (await lastStatus('LAB_PAYMENT')) === 'SKIPPED');
  check('Email off: appointment email skipped', (await lastStatus('APPT_CONFIRMED')) === 'SKIPPED');
  check('Email off: reminder still sent (own switch)', (await lastStatus('APPT_REMINDER')) !== 'SKIPPED');
  check('Email off: security email always sent', (await lastStatus('PASSWORD_RESET')) !== 'SKIPPED');
  await call('PUT', '/patients/me/notification-preferences', patient, { email: true, appointment_reminders: false, sms: false });
  await mailer.send(pEmail, 'pref test', '<p>t</p>', 'APPT_REMINDER');
  await mailer.send(pEmail, 'pref test', '<p>t</p>', 'LAB_PAYMENT');
  check('Reminders off: reminder skipped', (await lastStatus('APPT_REMINDER')) === 'SKIPPED');
  check('Email on: bill/lab email sent', (await lastStatus('LAB_PAYMENT')) !== 'SKIPPED');
  await call('PUT', '/patients/me/notification-preferences', patient, { email: true, appointment_reminders: true, sms: false });

  // ---------- SMS ----------
  const smsSvc = require('../src/services/sms');
  const lastSms = async (tpl) => one('SELECT status, to_mobile, message, error FROM tbl_sms_logs sl JOIN tbl_patients p ON p.patient_id=sl.patient_id WHERE p.email=? AND sl.template=? ORDER BY sms_log_id DESC LIMIT 1', [pEmail, tpl]);
  check('SMS number formatting (+91 for 10 digits)', smsSvc.toE164('98765 43210') === '+919876543210' && smsSvc.toE164('+44 7700 900123') === '+447700900123' && smsSvc.toE164('123') === null);
  check('Real events attempt SMS (skipped while opted out)', (await lastSms('LAB_PAYMENT'))?.status === 'SKIPPED');
  await call('PUT', '/patients/me/notification-preferences', patient, { email: true, appointment_reminders: true, sms: true });
  await smsSvc.sendToPatient({ email: pEmail, text: 'CityCare: test confirmed', template: 'APPT_CONFIRMED' });
  const s1 = await lastSms('APPT_CONFIRMED');
  check('SMS on: message queued to patient mobile', s1?.status === 'OUTBOX' && /^\+\d{11,15}$/.test(s1.to_mobile), JSON.stringify(s1));
  await call('PUT', '/patients/me/notification-preferences', patient, { email: true, appointment_reminders: false, sms: true });
  await smsSvc.sendToPatient({ email: pEmail, text: 'CityCare: reminder', template: 'APPT_REMINDER' });
  check('SMS reminder follows reminders switch', (await lastSms('APPT_REMINDER'))?.status === 'SKIPPED');
  await call('PUT', '/patients/me/notification-preferences', patient, { email: true, appointment_reminders: true, sms: false });
  await smsSvc.sendToPatient({ email: pEmail, text: 'CityCare: report ready', template: 'LAB_REPORT' });
  check('SMS off: message skipped', (await lastSms('LAB_REPORT'))?.status === 'SKIPPED');
  const adminSms = await call('GET', '/sms-logs?pageSize=100', admin);
  check('Hospital admin sees own SMS logs', adminSms.status === 200 && adminSms.data.items.some((r) => r.template === 'LAB_PAYMENT') && typeof adminSms.data.summary.SKIPPED === 'number', JSON.stringify(adminSms).slice(0, 300));
  const sunriseSms = await call('GET', '/sms-logs?pageSize=100', sunrise);
  check('Other hospital admin cannot see these SMS logs', sunriseSms.status === 200 && !sunriseSms.data.items.some((r) => r.template === 'LAB_PAYMENT'));
  const filtered = await call('GET', '/sms-logs?status=SKIPPED&template=LAB_PAYMENT', admin);
  check('SMS logs filter by status and type', filtered.data.items.length > 0 && filtered.data.items.every((r) => r.status === 'SKIPPED' && r.template === 'LAB_PAYMENT'));
  check('Patients cannot read SMS logs', (await call('GET', '/sms-logs', patient)).status === 403);
  // ---------- Email logs (hospital admin) ----------
  const emailLogs = await call('GET', '/email-logs?pageSize=100', admin);
  const apptMail = emailLogs.data?.items.find((r) => r.template === 'APPT_CONFIRMED' && r.can_preview);
  check('Hospital admin sees own email logs', emailLogs.status === 200 && !!apptMail && apptMail.recipient_type === 'Patient', JSON.stringify(emailLogs).slice(0, 300));
  const sunriseMail = await call('GET', '/email-logs?pageSize=100', sunrise);
  check('Other hospital admin cannot see these emails', sunriseMail.status === 200 && !sunriseMail.data.items.some((r) => r.email_log_id === apptMail?.email_log_id));
  const prev = await call('GET', `/email-logs/${apptMail?.email_log_id}/preview`, admin);
  check('Admin can preview an appointment email', prev.status === 200 && /Appointment Details/.test(prev.data?.html || ''));
  check('Other hospital cannot preview it', (await call('GET', `/email-logs/${apptMail?.email_log_id}/preview`, sunrise)).status === 404);
  const credLog = await one("SELECT el.email_log_id FROM tbl_email_logs el JOIN tbl_hospitals h ON h.hospital_id=el.hospital_id WHERE el.template='CREDENTIALS' AND h.hospital_name LIKE 'CityCare%' LIMIT 1");
  if (credLog) check('Credential emails can never be previewed', (await call('GET', `/email-logs/${credLog.email_log_id}/preview`, admin)).status === 403);
  check('Patients cannot read email logs', (await call('GET', '/email-logs', patient)).status === 403);
  const smsPage = await fetch('http://localhost:5000/dev/sms');
  check('Dev SMS outbox page available', smsPage.status === 200);

  console.log(results.join('\n'));
  console.log(`\n${pass} passed, ${fail} failed`);
  await pool.end();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error(e); console.log(results.join('\n')); await pool.end(); process.exit(1); });
