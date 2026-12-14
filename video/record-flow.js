/**
 * Records ONE continuous video of the full HMS flow across all panels.
 *   node record-flow.js            -> records video to ./out
 *   node record-flow.js --dry      -> runs without recording (debug), screenshots on failure
 * Requires: API on :5000 and the 5 panels on :3000-3004 (npm start), and a freshly reset demo DB.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const DRY = process.argv.includes('--dry');
const HEADED = process.argv.includes('--headed');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const API = 'http://localhost:5000/api';
const U = { patient: 'http://localhost:3000', sa: 'http://localhost:3001', admin: 'http://localhost:3002', doctor: 'http://localhost:3003', staff: 'http://localhost:3004' };
const W = 1440; const H = 900;
const SPEED = DRY ? 0.15 : 1; // pauses shrink in dry runs

let page;
const wait = (ms) => page.waitForTimeout(Math.round(ms * SPEED));

// ---------- API helpers (only to look up ids; every action is done in the UI) ----------
async function api(method, url, token, body) {
  const r = await fetch(API + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return r.json();
}
const apiLogin = async (role, email, password) => (await api('POST', '/auth/login', null, { role, email, password })).data.token;

// ---------- on-screen caption + title cards ----------
async function caption(title, sub = '') {
  await page.evaluate(([t, s]) => {
    let el = document.getElementById('__cap');
    if (!el) {
      el = document.createElement('div');
      el.id = '__cap';
      el.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:2147483647;background:rgba(15,23,42,.92);color:#fff;'
        + 'padding:12px 22px;border-radius:12px;font:600 18px Segoe UI,Arial;box-shadow:0 10px 30px rgba(0,0,0,.25);max-width:80%;text-align:center;pointer-events:none';
      document.body.appendChild(el);
    }
    el.innerHTML = `${t}${s ? `<div style="font-weight:400;font-size:14px;opacity:.85;margin-top:3px">${s}</div>` : ''}`;
  }, [title, sub]).catch(() => {});
}
async function card(title, sub, ms = 3500) {
  await page.setContent(`<html><body style="margin:0;height:100vh;display:grid;place-items:center;background:linear-gradient(135deg,#0e9f9a,#0b5f7a);font-family:Segoe UI,Arial;color:#fff">
    <div style="text-align:center;max-width:1000px;padding:20px"><div style="font-size:52px;font-weight:700;letter-spacing:-.5px">${title}</div>
    <div style="font-size:24px;opacity:.9;margin-top:16px;line-height:1.5">${sub}</div></div></body></html>`);
  await wait(ms);
}
async function go(url, title, sub) { await page.goto(url, { waitUntil: 'domcontentloaded' }); await page.waitForLoadState('networkidle').catch(() => {}); if (title) await caption(title, sub); }
/** Click a sidebar menu link by its route (opens the parent group if collapsed). */
async function clickMenu(href, title, sub) {
  const link = page.locator(`.ant-menu a[href="${href}"]`).first();
  await link.waitFor({ state: 'attached', timeout: 10000 });
  if (!(await link.isVisible())) {
    const group = page.locator('li.ant-menu-submenu').filter({ has: link }).locator('.ant-menu-submenu-title').first();
    await group.click(); await page.waitForTimeout(500);
  }
  await link.click();
  await page.waitForLoadState('networkidle').catch(() => {});
  await wait(300);
  if (title) await caption(title, sub);
}
async function slowScroll(px = 600) { await page.mouse.wheel(0, px); await wait(900); }
async function type(locator, text) { await locator.click(); await locator.pressSequentially(text, { delay: DRY ? 0 : 35 }); }
async function selectOption(label, optionText, root = page) {
  const item = root.locator('.ant-form-item').filter({ has: root.locator('label', { hasText: label }) }).first();
  await item.locator('.ant-select').first().click();
  await wait(300);
  if (optionText) await page.keyboard.type(optionText, { delay: DRY ? 0 : 40 });
  await wait(400);
  if (optionText) await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: optionText }).first().click();
  else await page.locator('.ant-select-dropdown:visible .ant-select-item-option').first().click();
  await wait(300);
}

async function loginAs(base, email, password, title) {
  await go(`${base}/login`, title, `Login as ${email}`);
  await wait(800);
  await type(page.getByLabel('Email', { exact: true }), email);
  await type(page.getByLabel('Password', { exact: true }), password);
  await wait(400);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 });
  await page.waitForLoadState('networkidle').catch(() => {});
  await caption(title, `Signed in as ${email}`);
  await wait(1500);
}
async function logout(base) {
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${base}/login`).catch(() => {});
}

/** Open the "Action" dropdown in the table row containing rowText and pick an item. */
async function rowAction(rowText, itemText) {
  const row = page.locator('tr').filter({ hasText: rowText }).first();
  await row.scrollIntoViewIfNeeded();
  await row.getByRole('button', { name: /Action/ }).click();
  await wait(700);
  await page.locator('.ant-dropdown:visible .ant-dropdown-menu-item').filter({ hasText: itemText }).first().click();
  await wait(600);
  const ok = page.locator('.ant-modal-confirm:visible .ant-btn-primary, .ant-modal:visible .ant-modal-footer .ant-btn-primary').first();
  if (await ok.isVisible().catch(() => false)) { await wait(800); await ok.click(); }
  await page.waitForLoadState('networkidle').catch(() => {});
  await wait(1200);
}
async function toastWait() { await page.locator('.ant-message-notice').first().waitFor({ timeout: 8000 }).catch(() => {}); await wait(1200); }

// ================================================================
async function main() {
  // ----- look up ids for the booking deep link (doctor with a slot later today) -----
  const docs = (await api('GET', '/public/doctors')).data;
  const amit = docs.find((d) => /Amit/.test(d.doctor_name));
  const pad = (n) => String(n).padStart(2, '0');
  const now = new Date();
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const slots = (await api('GET', `/public/slots?doctor_id=${amit.doctor_id}&date=${today}`)).data || [];
  const slot = slots.find((s) => s.available);
  if (!slot) throw new Error(`Dr. Amit has no free slot today (${today}) — the in-clinic part of the flow needs a same-day appointment`);
  const hospitalId = amit.hospital_id; const departmentId = amit.department_id;

  const browser = await chromium.launch({ headless: !HEADED });
  const context = await browser.newContext({
    viewport: { width: W, height: H }, deviceScaleFactor: 1,
    ...(DRY ? {} : { recordVideo: { dir: OUT, size: { width: W, height: H } } }),
  });
  page = await context.newPage();
  page.setDefaultTimeout(15000);

  let scene = 'start';
  try {
    // ============ INTRO ============
    scene = 'intro';
    await card('CareConnect HMS', 'Hospital Management System — full project flow<br><span style="font-size:18px;opacity:.8">Super Admin → Hospital Admin → Patient → Doctor → Staff (Reception · Pharmacy · Lab) → Patient</span>', 5000);

    // ============ 1. SUPER ADMIN ============
    scene = 'superadmin';
    await card('1 · Super Admin', 'Onboards hospitals and manages master data<br><span style="font-size:18px;opacity:.8">http://localhost:3001</span>');
    await loginAs(U.sa, 'superadmin@hms.local', 'SuperAdmin@123', 'Super Admin panel');
    await caption('Super Admin dashboard', 'Platform-wide hospitals, doctors, patients, appointments and revenue');
    await wait(2500); await slowScroll(500); await wait(1500); await page.mouse.wheel(0, -2000);
    await clickMenu('/hospitals', 'Hospitals', 'Each hospital gets its own admin; credentials are emailed automatically');
    await wait(2000);
    await page.locator('tr').filter({ hasText: 'CityCare' }).first().locator('button').first().click();
    await caption('Hospital details', 'Admin, departments, working hours, images and UPI QR');
    await wait(3000); await page.keyboard.press('Escape'); await wait(800);
    await page.getByRole('button', { name: /Create Hospital/i }).first().click();
    await caption('Add hospital form', 'Hospital info, location, working hours, UPI & QR, and the hospital admin');
    await wait(3000); await page.keyboard.press('Escape'); await wait(600);
    await clickMenu('/masters/departments', 'Master data: Departments', 'Also designations, countries, states, cities, lab tests and medicine categories');
    await wait(2500);
    await logout(U.sa);

    // ============ 2. HOSPITAL ADMIN ============
    scene = 'admin';
    await card('2 · Hospital Admin', 'Sets up the hospital: doctors, staff, schedules, wards, lab prices and pharmacy<br><span style="font-size:18px;opacity:.8">http://localhost:3002</span>');
    await loginAs(U.admin, 'admin@citycare.local', 'Admin@123', 'Hospital Admin panel — CityCare');
    await caption('Hospital dashboard', "Today's appointments, admissions, beds, revenue");
    await wait(2500);
    await clickMenu('/doctors', 'Doctors', 'Only the admin creates doctors — login credentials are emailed to them');
    await wait(2000);
    const scheduleBtn = page.locator('tr').filter({ hasText: 'Amit' }).first().locator('button[aria-label*="chedule"]').first();
    if (await scheduleBtn.count()) { await scheduleBtn.click(); await caption('Weekly schedule', 'Booking slots are generated from this schedule'); await wait(2500); await page.keyboard.press('Escape'); await wait(600); }
    await clickMenu('/staff', 'Staff', 'Receptionist, pharmacist, lab technician and nurse — each sees a menu for their designation');
    await wait(2200);
    await clickMenu('/beds', 'Wards & bed board', 'Available / occupied / maintenance beds per ward');
    await wait(2500);
    await clickMenu('/lab/tests', 'Lab tests & pricing', 'Hospital picks tests from the master list and sets its own prices');
    await wait(2200);
    await clickMenu('/pharmacy/medicines', 'Pharmacy medicines', 'Stock, price, expiry — low-stock and expired items are highlighted');
    await wait(2500);
    await logout(U.admin);

    // ============ 3. PATIENT BOOKS ============
    scene = 'patient-book';
    await card('3 · Patient website', 'Patients find a hospital and doctor, then book online<br><span style="font-size:18px;opacity:.8">http://localhost:3000</span>');
    await go(U.patient, 'Patient website — home', 'Search hospitals by city and speciality');
    await wait(2500); await slowScroll(700); await slowScroll(700); await page.mouse.wheel(0, -3000); await wait(600);
    await go(`${U.patient}/hospitals`, 'Find a hospital', 'Filter by state, city and speciality');
    await wait(2500);
    await go(`${U.patient}/doctors/${amit.doctor_id}`, `Doctor profile — ${amit.doctor_name}`, 'Experience, fees per appointment type and weekly availability');
    await wait(3000); await slowScroll(500);
    await go(`${U.patient}/login`, 'Patient login', 'Patients can also register with email OTP');
    await wait(600);
    await type(page.getByLabel('Email', { exact: true }), 'patient@demo.local');
    await type(page.getByLabel('Password', { exact: true }), 'Patient@123');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 });
    await wait(1200);
    await go(`${U.patient}/settings`, 'Notification preferences', 'Patient turns on SMS — emails and SMS respect these switches');
    await wait(1500);
    const smsSwitch = page.getByRole('switch', { name: 'SMS notifications' });
    if (!(await smsSwitch.isChecked())) await smsSwitch.click();
    await wait(1200);
    await page.getByRole('button', { name: /Save preferences/ }).click(); await toastWait();
    await go(`${U.patient}/book?hospital=${hospitalId}&department=${departmentId}&doctor=${amit.doctor_id}&date=${today}&time=${slot.time}`,
      'Book appointment', `Hospital → Department → Doctor → Date & time (${slot.time} today) already chosen`);
    await wait(2500);
    await type(page.getByPlaceholder(/Briefly describe/), 'Chest discomfort and breathlessness while climbing stairs for 1 week.');
    await caption('Appointment type & reason', 'Fee shown for each type');
    await wait(1200);
    await page.getByRole('button', { name: /Continue/ }).click(); await wait(1000);
    await caption('Payment', 'Cash at hospital, or UPI with QR + transaction reference');
    await page.locator('.choice-grid').getByText('Cash at hospital').first().click(); await wait(1500);
    await page.getByRole('button', { name: /Continue/ }).click(); await wait(1000);
    await caption('Review & confirm', 'Status starts as PENDING — the doctor must confirm within 4 hours');
    await wait(2500);
    await page.getByRole('button', { name: /Confirm booking/ }).click();
    await page.getByText(/Booking (received|confirmed|submitted)|Appointment (booked|requested)/i).first().waitFor({ timeout: 15000 }).catch(() => {});
    await caption('Booked!', 'Arrive 30 minutes early — confirmation email + SMS sent');
    await wait(3500);
    await go(`${U.patient}/appointments`, 'My appointments', 'Pending until the doctor confirms (auto-cancelled after 4 h otherwise)');
    await wait(3000);
    const pTok = await apiLogin('PATIENT', 'patient@demo.local', 'Patient@123');
    const myAppts = (await api('GET', '/appointments?scope=today', pTok)).data;
    const appt = myAppts.find((a) => a.appointment_status === 'PENDING') || myAppts[0];
    const apptNo = appt.appointment_no;
    await logout(U.patient);

    // ============ 4. DOCTOR CONFIRMS ============
    scene = 'doctor-confirm';
    await card('4 · Doctor confirms', `Appointment ${apptNo} is waiting for the doctor<br><span style="font-size:18px;opacity:.8">http://localhost:3003</span>`);
    await loginAs(U.doctor, 'amit@citycare.local', 'Doctor@123', 'Doctor panel — Dr. Amit Shah');
    await caption('Doctor dashboard', 'Pending confirmations show the time left in the 4-hour window');
    await wait(3000);
    await clickMenu('/appointments', 'Appointments', 'One Action menu shows only the valid next statuses');
    await wait(1500);
    await rowAction(apptNo, 'Confirm');
    await caption('Confirmed ✔', 'Patient receives a confirmation email and SMS');
    await toastWait(); await wait(1500);
    await logout(U.doctor);

    // ============ 5. RECEPTION ============
    scene = 'reception';
    await card('5 · Reception', 'Patient arrives — receptionist checks them in and collects the cash fee<br><span style="font-size:18px;opacity:.8">http://localhost:3004</span>');
    await loginAs(U.staff, 'reception@citycare.local', 'Staff@123', 'Staff panel — Receptionist');
    await caption("Receptionist dashboard", "Today's queue");
    await wait(2500);
    await clickMenu('/appointments', 'Check-in', 'Confirmed → In Waiting');
    await wait(1200);
    await rowAction(apptNo, 'Waiting');
    await caption('Patient is In Waiting', 'Doctor sees the patient in the queue');
    await wait(2500);
    await logout(U.staff);

    // ============ 6. DOCTOR CONSULTATION ============
    scene = 'consultation';
    await card('6 · Consultation', 'Doctor starts the consultation and records clinical details, lab tests, medicines and a follow-up');
    await loginAs(U.doctor, 'amit@citycare.local', 'Doctor@123', 'Doctor panel');
    await clickMenu('/appointments', 'Start consultation', 'In Waiting → In Progress');
    await wait(1200);
    await rowAction(apptNo, 'Start consultation');
    await page.waitForURL(/consultation/, { timeout: 4000 }).catch(async () => {
      await page.goto(`${U.doctor}/consultation/${appt.appointment_id}`); await page.waitForLoadState('networkidle').catch(() => {});
    });
    await caption('Consultation form', 'All clinical details are mandatory');
    await wait(2000);
    await type(page.getByLabel('Blood pressure (mmHg)'), '130/85');
    await type(page.getByLabel(/Temperature/), '98.6');
    await type(page.getByLabel('SpO2 (%)'), '97');
    await type(page.getByLabel('Heart rate (bpm)'), '88');
    const cc = page.getByLabel('Chief complaint');
    if (!(await cc.inputValue())) await type(cc, 'Chest discomfort on exertion');
    await type(page.getByLabel('Diagnosis'), 'Suspected stable angina');
    await type(page.getByLabel(/Clinical description/), 'Mild ST changes suspected. Advised ECG and lipid profile. No distress at rest.');
    await type(page.getByLabel(/Advice/), 'Avoid heavy exertion. Low-salt diet.');
    await caption('Lab tests', 'Billed and processed by the hospital lab');
    await selectOption('Lab / investigation tests', 'ECG');
    await page.keyboard.press('Escape');
    await caption('Prescription', 'Only active, in-stock, non-expired medicines can be prescribed');
    await page.getByRole('button', { name: /Add medicine/ }).click(); await wait(600);
    await selectOption('Medicine', 'Atorvastatin');
    await type(page.getByLabel('Frequency').last(), '1-0-0'); await page.keyboard.press('Escape');
    await type(page.getByLabel('Duration (days)').last(), '10');
    await page.getByLabel('Instructions').last().fill('After breakfast');
    await wait(800);
    await caption('Follow-up', 'Saved as a CONFIRMED follow-up appointment');
    const fu = page.getByLabel('Follow-up date');
    await fu.scrollIntoViewIfNeeded();
    await fu.click(); await wait(500);
    const fuDate = new Date(Date.now() + 8 * 86400000); if (fuDate.getDay() === 0) fuDate.setDate(fuDate.getDate() + 1);
    const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    await fu.fill(`${pad(fuDate.getDate())} ${MON[fuDate.getMonth()]} ${fuDate.getFullYear()}`); await page.keyboard.press('Enter'); await wait(1500);
    await page.locator('.slot-grid button:not([disabled])').first().waitFor({ timeout: 10000 });
    const slotBtn = page.locator('.slot-grid button:not([disabled])').first();
    if (await slotBtn.count()) await slotBtn.click();
    await wait(1500);
    await page.getByRole('button', { name: /Submit consultation/ }).click(); await wait(1200);
    await page.locator('.ant-modal-confirm:visible .ant-btn-primary').first().click();
    await page.getByText(/Consultation (saved|completed|submitted)/i).first().waitFor({ timeout: 15000 }).catch(() => {});
    await caption('Consultation completed ✔', 'Appointment → COMPLETED · prescription → pharmacy · lab order → lab · follow-up booked');
    await wait(3500);
    await logout(U.doctor);

    // ============ 7. RECEPTION: CASH + LAB PAYMENT ============
    scene = 'payments';
    await card('7 · Payments at reception', 'Consultation fee (cash) and the lab test fee');
    await loginAs(U.staff, 'reception@citycare.local', 'Staff@123', 'Receptionist');
    await clickMenu('/consultation-bills', 'Consultation bill', 'Cash is collected and marked paid — the patient gets a receipt');
    await wait(1500);
    const billRow = page.locator('tr').filter({ hasText: apptNo }).first();
    await billRow.locator('button[aria-label="Mark cash received"]').click(); await wait(1200);
    await page.locator('.ant-modal-confirm:visible').getByRole('button', { name: 'Cash received', exact: true }).click(); await toastWait();
    await caption('Consultation fee paid ✔', 'Receipt emailed to the patient');
    await wait(1500);
    await clickMenu('/lab-tests', 'Lab payment', 'A lab report can be uploaded only after payment');
    await wait(1200);
    await page.locator('tr').filter({ hasText: 'ECG' }).first().locator('button[aria-label="Record payment"]').click(); await wait(1000);
    await page.locator('.ant-modal:visible').getByText('CASH', { exact: true }).click().catch(() => {});
    await wait(800);
    await page.getByRole('button', { name: 'Mark as paid' }).click(); await toastWait();
    await caption('Lab test paid ✔', 'Patient gets a payment receipt by email + SMS');
    await wait(2000);
    await logout(U.staff);

    // ============ 8. PHARMACY ============
    scene = 'pharmacy';
    await card('8 · Pharmacy', 'Prescription → bill with 12% GST → payment → dispense (stock reduced safely)');
    await loginAs(U.staff, 'pharmacy@citycare.local', 'Staff@123', 'Pharmacist');
    await caption('Pharmacy dashboard', 'New prescriptions, pending payments, low stock');
    await wait(2500);
    await clickMenu('/pharmacy/prescriptions', 'Prescription queue');
    await wait(1500);
    await page.locator('tr').filter({ hasText: 'Rohan' }).first().locator('button').first().click(); await wait(1500);
    await caption('Prescription', 'Stock, expiry and price are checked for every medicine');
    await wait(2500);
    await page.getByRole('button', { name: /Create bill/ }).click(); await wait(1800);
    await caption('Bill created', 'Subtotal + GST 12% calculated on the server');
    await wait(2500);
    await page.getByRole('button', { name: /Record payment/ }).click(); await wait(1000);
    await page.locator('.ant-modal:visible').getByText('CASH', { exact: true }).click().catch(() => {});
    await page.getByRole('button', { name: 'Save payment' }).click(); await toastWait();
    await page.getByRole('button', { name: /Dispense medicines/ }).click(); await wait(1200);
    await page.locator('.ant-modal-confirm:visible .ant-btn-primary').first().click(); await toastWait();
    await caption('Medicines dispensed ✔', 'Invoice emailed · stock movement recorded');
    await wait(3000);
    await logout(U.staff);

    // ============ 9. LAB ============
    scene = 'lab';
    await card('9 · Laboratory', 'Lab technician uploads the report (PDF / JPG / PNG, max 5 MB)');
    await loginAs(U.staff, 'lab@citycare.local', 'Staff@123', 'Lab Technician');
    await clickMenu('/lab-tests', 'Lab tests', 'Paid test is ready for the report');
    await wait(2000);
    await page.locator('tr').filter({ hasText: 'ECG' }).first().locator('button[aria-label="Upload report"]').click(); await wait(1000);
    await page.locator('.ant-modal:visible input[type=file]').setInputFiles(path.join(__dirname, 'sample-ecg-report.pdf'));
    await page.getByLabel('Result summary').fill('Sinus rhythm, rate 86 bpm. Minor ST-T changes in V4–V6.');
    await wait(1200);
    await page.locator('.ant-modal:visible .ant-modal-footer .ant-btn-primary').click(); await toastWait();
    await caption('Report uploaded ✔', 'Patient and doctor are notified by email + SMS');
    await wait(2500);
    await logout(U.staff);

    // ============ 10. PATIENT SEES EVERYTHING ============
    scene = 'patient-after';
    await card('10 · Patient account', 'Everything from the visit is in the patient portal');
    await go(`${U.patient}/login`, 'Patient login');
    await type(page.getByLabel('Email', { exact: true }), 'patient@demo.local');
    await type(page.getByLabel('Password', { exact: true }), 'Patient@123');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 });
    await go(`${U.patient}/appointments?tab=past`, 'Past appointments', 'Completed consultation');
    await wait(2500);
    await go(`${U.patient}/appointments`, 'Upcoming', 'The follow-up booked by the doctor — already CONFIRMED');
    await wait(2500);
    await go(`${U.patient}/history`, 'Treatment history', 'Vitals, diagnosis, medicines and lab tests');
    await wait(3000);
    await go(`${U.patient}/lab-reports`, 'Lab reports', 'Payment status and the downloadable report');
    await wait(3000);
    await go(`${U.patient}/bills`, 'Bills & payments', 'Consultation, medicine (with GST) and lab payments');
    await wait(2000);
    await page.getByRole('tab', { name: /Medicines/ }).click().catch(() => {}); await wait(2000);
    await page.getByRole('tab', { name: /Lab tests/ }).click().catch(() => {}); await wait(2000);
    await logout(U.patient);

    // ============ 11. ADMIN: LOGS + REPORTS ============
    scene = 'admin-logs';
    await card('11 · Hospital Admin oversight', 'Every email and SMS is logged · reports for the hospital');
    await loginAs(U.admin, 'admin@citycare.local', 'Admin@123', 'Hospital Admin');
    await clickMenu('/email-logs', 'Email logs', 'Every email this hospital sent — with preview');
    await wait(2500);
    const eye = page.locator('button[aria-label="View email"]').first();
    if (await eye.count()) { await eye.click(); await caption('Email preview', 'Exactly what the patient received'); await wait(4000); await page.keyboard.press('Escape'); await wait(600); }
    await clickMenu('/sms-logs', 'SMS logs', 'Texts sent to patients who turned on SMS');
    await wait(3500);
    await clickMenu('/reports', 'Reports', 'Revenue (consultation, pharmacy, lab), appointments by status, department and doctor');
    await wait(3500);

    await card('Thank you', 'CareConnect HMS — React · Express · MySQL<br><span style="font-size:18px;opacity:.8">Patient :3000 · Super Admin :3001 · Hospital Admin :3002 · Doctor :3003 · Staff :3004</span>', 4000);
    console.log('FLOW OK');
  } catch (e) {
    console.error(`FAILED in scene "${scene}":`, e.message.split('\n')[0]);
    await page.screenshot({ path: path.join(OUT, `fail-${scene}.png`) }).catch(() => {});
    process.exitCode = 1;
  } finally {
    const video = page.video();
    await context.close();
    await browser.close();
    if (video) {
      const src = await video.path();
      const dest = path.join(OUT, 'HMS-full-flow.webm');
      fs.renameSync(src, dest);
      console.log('VIDEO', dest);
    }
  }
}

main();
