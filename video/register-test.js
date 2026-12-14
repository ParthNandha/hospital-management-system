/**
 * UI test: a brand-new patient registers on the website, verifies the email OTP, completes the profile,
 * and reaches the booking page. The OTP is read from the database (it is what the patient gets by email).
 *   node register-test.js
 */
require('../backend/node_modules/dotenv').config({ path: require('path').join(__dirname, '..', 'backend', '.env') });
const mysql = require('../backend/node_modules/mysql2/promise');
const { chromium } = require('playwright');

(async () => {
  const db = await mysql.createConnection({ host: process.env.DB_HOST, port: process.env.DB_PORT, user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME });
  const stamp = Date.now().toString().slice(-6);
  const email = `uitest.${stamp}@example.com`;
  const mobile = `97${stamp}${String(Math.floor(Math.random() * 90) + 10)}`;
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1366, height: 860 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => { if (r.method() === 'PUT' && r.url().includes('/patients/me/profile')) console.log('  PUT body', r.postData()); });
  p.on('response', async (r) => { if (r.request().method() === 'PUT' && r.url().includes('/patients/me/profile')) console.log('  PUT resp', r.status(), (await r.text()).slice(0, 200)); });
  const step = (m) => console.log('•', m);
  try {
    await p.goto('http://localhost:3000/register');
    await p.getByLabel('Full name').fill('UI Test Patient');
    await p.getByLabel('Email').fill(email);
    await p.getByLabel('Mobile number').fill(mobile);
    await p.getByLabel('Password', { exact: true }).fill('Test@1234');
    await p.getByLabel('Confirm password').fill('Test@1234');
    await p.getByRole('checkbox').check();
    await p.getByRole('button', { name: 'Send OTP' }).click();
    await p.getByText(/OTP sent to/).waitFor({ timeout: 15000 });
    step('Registration form submitted, OTP screen shown');
    const devNote = await p.getByText('Email delivery is not set up on this server yet').isVisible().catch(() => false);
    step(`Dev-outbox notice shown: ${devNote}`);
    const [[reg]] = await db.query('SELECT otp FROM tbl_patient_registrations WHERE email=?', [email]);
    if (!reg) throw new Error('No pending registration row');
    const [[log]] = await db.query("SELECT status FROM tbl_email_logs WHERE to_email=? AND template='OTP' ORDER BY email_log_id DESC LIMIT 1", [email]);
    step(`OTP email status: ${log?.status}`);
    await p.locator('.ant-otp input').first().click();
    await p.keyboard.type(reg.otp, { delay: 50 });
    const verifyBtn = p.getByRole('button', { name: /Verify/ });
    if (await verifyBtn.isVisible().catch(() => false)) await verifyBtn.click();
    await p.waitForURL(/profile|dashboard|complete/, { timeout: 15000 });
    step(`OTP verified, now at ${new URL(p.url()).pathname}${new URL(p.url()).search}`);
    const [[pt]] = await db.query('SELECT patient_id, is_email_verified FROM tbl_patients WHERE email=?', [email]);
    if (!pt) throw new Error('Patient account not created');
    step(`Patient account created (id ${pt.patient_id}, email verified ${pt.is_email_verified})`);
    if (!/profile/.test(p.url())) await p.goto('http://localhost:3000/profile');
    await p.getByLabel('Date of birth').click(); await p.getByLabel('Date of birth').fill('15 Aug 1995'); await p.keyboard.press('Enter');
    await p.locator('.ant-form-item').filter({ hasText: 'Gender' }).locator('.ant-select').first().click();
    await p.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: /^Male$/ }).first().click();
    await p.getByLabel('Address line 1').fill('12, MG Road');
    for (const [label, text] of [['Country', 'India'], ['State', 'Gujarat'], ['City', 'Ahmedabad']]) {
      await p.locator('.ant-form-item').filter({ has: p.locator('label', { hasText: new RegExp(`^${label}$`) }) }).locator('.ant-select').first().click();
      await p.keyboard.type(text); await p.waitForTimeout(400);
      await p.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: text }).first().click();
      await p.waitForTimeout(500);
    }
    await p.getByLabel('Pincode').fill('380001');
    await p.getByRole('button', { name: /Save/ }).first().click();
    await p.waitForTimeout(2500);
    await p.screenshot({ path: require('path').join(__dirname, 'out', 'after-profile-save.png'), fullPage: true });
    const [[pt2]] = await db.query('SELECT profile_completed FROM tbl_patients WHERE email=?', [email]);
    step(`Profile saved, profile_completed=${pt2.profile_completed}`);
    await p.goto('http://localhost:3000/book');
    await p.getByText('Hospital', { exact: true }).first().waitFor({ timeout: 10000 });
    step('Booking wizard opens for the new patient');
    if (errors.length) throw new Error('Page errors: ' + errors.join(' | '));
    if (!pt2.profile_completed) throw new Error('Profile not marked complete');
    console.log('REGISTRATION FLOW OK');
  } catch (e) {
    console.log('REGISTRATION FLOW FAILED:', e.message.split('\n')[0]);
    await p.screenshot({ path: require('path').join(__dirname, 'out', 'fail-register.png') });
    process.exitCode = 1;
  } finally {
    // remove the test patient so demo data stays clean
    await db.query('DELETE FROM tbl_patient_registrations WHERE email=?', [email]);
    await db.query('DELETE FROM tbl_notifications WHERE user_role="PATIENT" AND user_id IN (SELECT patient_id FROM tbl_patients WHERE email=?)', [email]).catch(() => {});
    await db.query('DELETE FROM tbl_patients WHERE email=?', [email]);
    await db.end(); await b.close();
  }
})();
