const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { query, one, tx } = require('../config/db');
const { auth, sign, ROLE_TABLES, loadUser } = require('../middleware/auth');
const { ah, bad, required, isEmail, ApiError } = require('../utils/http');
const { otp, validatePassword, fmtDateTime, addMinutes } = require('../utils/helpers');
const mail = require('../services/mailer');

const ROLE_IDS = { SUPER_ADMIN: 1, ADMIN: 2, DOCTOR: 3, STAFF: 4, PATIENT: 5 };

async function buildSession(role, id) {
  const u = await loadUser(role, id);
  const token = sign({ id, role });
  return { token, user: { ...u, role }, mustChangePassword: !!u.is_temporary_password };
}

router.post('/login', ah(async (req, res) => {
  required(req.body, ['role', 'email', 'password']);
  const role = String(req.body.role).toUpperCase();
  const t = ROLE_TABLES[role];
  if (!t) throw bad('Invalid login panel');
  const row = await one(`SELECT * FROM ${t.table} WHERE email=?`, [String(req.body.email).trim().toLowerCase()]);
  if (!row || !row.password_hash || !(await bcrypt.compare(req.body.password, row.password_hash))) throw new ApiError(401, 'Invalid email or password');
  if (!row.status_flag) throw new ApiError(403, 'Your account is inactive. Please contact the administrator.');
  if (role === 'PATIENT' && !row.is_email_verified && row.login_type === 'LOCAL' && row.created_by_role === 'PATIENT') throw new ApiError(403, 'Please verify your email before logging in');
  if (row.is_temporary_password && row.password_expires_at && new Date(row.password_expires_at.replace(' ', 'T')) < new Date()) {
    throw new ApiError(403, 'Your temporary password has expired. Please use "Forgot Password" to set a new one.');
  }
  if (role === 'ADMIN') {
    const h = await one('SELECT status_flag FROM tbl_hospitals WHERE admin_id=?', [row.admin_id]);
    if (h && !h.status_flag) throw new ApiError(403, 'Your hospital is currently deactivated.');
  }
  if (req.body.deviceToken && ['DOCTOR', 'STAFF', 'PATIENT'].includes(role)) {
    await query(`UPDATE ${t.table} SET device_token=?, device_type=? WHERE ${t.id}=?`, [req.body.deviceToken, req.body.deviceType || 'WEB', row[t.id]]);
  }
  res.json({ success: true, data: await buildSession(role, row[t.id]) });
}));

router.get('/me', auth([], { allowTemp: true }), ah(async (req, res) => {
  res.json({ success: true, data: { ...req.user, mustChangePassword: !!req.user.is_temporary_password } });
}));

router.post('/change-password', auth([], { allowTemp: true }), ah(async (req, res) => {
  required(req.body, ['currentPassword', 'newPassword']);
  const t = ROLE_TABLES[req.user.role];
  const row = await one(`SELECT password_hash FROM ${t.table} WHERE ${t.id}=?`, [req.user.id]);
  if (!row.password_hash || !(await bcrypt.compare(req.body.currentPassword, row.password_hash))) throw bad('Current password is incorrect');
  const err = validatePassword(req.body.newPassword);
  if (err) throw bad(err);
  if (req.body.currentPassword === req.body.newPassword) throw bad('New password must be different from the current password');
  await query(`UPDATE ${t.table} SET password_hash=?, is_temporary_password=0, password_expires_at=NULL WHERE ${t.id}=?`, [await bcrypt.hash(req.body.newPassword, 10), req.user.id]);
  mail.passwordChanged({ to: req.user.email, name: req.user.name, hospitalId: req.user.hospitalId || null });
  res.json({ success: true, message: 'Password updated successfully', data: await buildSession(req.user.role, req.user.id) });
}));

router.post('/forgot-password', ah(async (req, res) => {
  required(req.body, ['role', 'email']);
  const t = ROLE_TABLES[String(req.body.role).toUpperCase()];
  if (!t) throw bad('Invalid panel');
  const row = await one(`SELECT ${t.id} AS id, ${t.name} AS name, email, otp_last_sent_at FROM ${t.table} WHERE email=? AND status_flag=1`, [String(req.body.email).trim().toLowerCase()]);
  if (row) {
    if (row.otp_last_sent_at && Date.now() - new Date(row.otp_last_sent_at.replace(' ', 'T')).getTime() < 60000) throw bad('Please wait a minute before requesting another OTP');
    const code = otp();
    await query(`UPDATE ${t.table} SET otp=?, otp_expires_at=?, otp_used=0, otp_last_sent_at=NOW() WHERE ${t.id}=?`, [code, fmtDateTime(addMinutes(new Date(), 10)), row.id]);
    const sent = await mail.otpMail({ to: row.email, name: row.name, code, purpose: 'RESET' });
    if (sent === 'FAILED') throw bad('We could not send the OTP email right now. Please check the email address and try again in a few minutes.');
  }
  
  res.json({ success: true, message: 'If the email is registered, an OTP has been sent to it.' });
}));

router.post('/reset-password', ah(async (req, res) => {
  required(req.body, ['role', 'email', 'otp', 'newPassword']);
  const t = ROLE_TABLES[String(req.body.role).toUpperCase()];
  if (!t) throw bad('Invalid panel');
  const row = await one(`SELECT ${t.id} AS id, ${t.name} AS name, email, otp, otp_expires_at, otp_used FROM ${t.table} WHERE email=?`, [String(req.body.email).trim().toLowerCase()]);
  if (!row || !row.otp || row.otp_used || row.otp !== String(req.body.otp).trim()) throw bad('Invalid OTP');
  if (new Date(row.otp_expires_at.replace(' ', 'T')) < new Date()) throw bad('OTP has expired. Please request a new one.');
  const err = validatePassword(req.body.newPassword);
  if (err) throw bad(err);
  const extra = t.table === 'tbl_patients' ? ', is_email_verified=1' : '';
  await query(`UPDATE ${t.table} SET password_hash=?, otp_used=1, is_temporary_password=0, password_expires_at=NULL${extra} WHERE ${t.id}=?`, [await bcrypt.hash(req.body.newPassword, 10), row.id]);
  mail.passwordChanged({ to: row.email, name: row.name });
  res.json({ success: true, message: 'Password reset successfully. Please log in.' });
}));

router.post('/patient/register', ah(async (req, res) => {
  required(req.body, ['fullName', 'email', 'password']);
  const email = String(req.body.email).trim().toLowerCase();
  if (!isEmail(email)) throw bad('Please enter a valid email address');
  const err = validatePassword(req.body.password);
  if (err) throw bad(err);
  if (await one('SELECT patient_id FROM tbl_patients WHERE email=?', [email])) throw bad('This email is already registered. Please log in.');
  if (req.body.mobileNumber && await one('SELECT patient_id FROM tbl_patients WHERE mobile_number=?', [req.body.mobileNumber])) throw bad('This mobile number is already registered.');
  const code = otp();
  await query(
    `INSERT INTO tbl_patient_registrations (full_name,email,mobile_number,password_hash,otp,otp_expires_at) VALUES (?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE full_name=VALUES(full_name), mobile_number=VALUES(mobile_number), password_hash=VALUES(password_hash), otp=VALUES(otp), otp_expires_at=VALUES(otp_expires_at), created_at=NOW()`,
    [req.body.fullName.trim(), email, req.body.mobileNumber || null, await bcrypt.hash(req.body.password, 10), code, fmtDateTime(addMinutes(new Date(), 10))],
  );
  const sent = await mail.otpMail({ to: email, name: req.body.fullName, code, purpose: 'VERIFY' });
  if (sent === 'FAILED') throw bad('We could not send the OTP email right now. Please check the email address and try again in a few minutes.');
  res.json({ success: true, message: 'OTP sent to your email. Please verify to create your account.' });
}));

router.post('/patient/resend-otp', ah(async (req, res) => {
  required(req.body, ['email']);
  const reg = await one('SELECT * FROM tbl_patient_registrations WHERE email=?', [String(req.body.email).trim().toLowerCase()]);
  if (!reg) throw bad('No pending registration found for this email');
  if (Date.now() - new Date(reg.created_at.replace(' ', 'T')).getTime() < 60000) throw bad('Please wait a minute before requesting another OTP');
  const code = otp();
  await query('UPDATE tbl_patient_registrations SET otp=?, otp_expires_at=?, created_at=NOW() WHERE registration_id=?', [code, fmtDateTime(addMinutes(new Date(), 10)), reg.registration_id]);
  const sent = await mail.otpMail({ to: reg.email, name: reg.full_name, code, purpose: 'VERIFY' });
  if (sent === 'FAILED') throw bad('We could not send the OTP email right now. Please check the email address and try again in a few minutes.');
  res.json({ success: true, message: 'A new OTP has been sent.' });
}));

router.post('/patient/verify-otp', ah(async (req, res) => {
  required(req.body, ['email', 'otp']);
  const email = String(req.body.email).trim().toLowerCase();
  const reg = await one('SELECT * FROM tbl_patient_registrations WHERE email=?', [email]);
  if (!reg || reg.otp !== String(req.body.otp).trim()) throw bad('Invalid OTP');
  if (new Date(reg.otp_expires_at.replace(' ', 'T')) < new Date()) throw bad('OTP has expired. Please request a new one.');
  const id = await tx(async ({ q }) => {
    const r = await q(`INSERT INTO tbl_patients (full_name,email,mobile_number,password_hash,is_email_verified,role_id,created_by_role,login_type,notification_preferences)
                       VALUES (?,?,?,?,1,?,'PATIENT','LOCAL',?)`, [reg.full_name, reg.email, reg.mobile_number, reg.password_hash, ROLE_IDS.PATIENT, JSON.stringify({ email: true, sms: false })]);
    await q('DELETE FROM tbl_patient_registrations WHERE registration_id=?', [reg.registration_id]);
    return r.insertId;
  });
  res.json({ success: true, message: 'Email verified. Your account has been created.', data: await buildSession('PATIENT', id) });
}));

router.post('/patient/google', ah(async (req, res) => {
  if (!process.env.GOOGLE_CLIENT_ID) throw bad('Google Sign-In is not configured');
  required(req.body, ['credential']);
  const { OAuth2Client } = require('google-auth-library');
  const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
  const ticket = await client.verifyIdToken({ idToken: req.body.credential, audience: process.env.GOOGLE_CLIENT_ID }).catch(() => null);
  const p = ticket?.getPayload();
  if (!p?.email || !p.email_verified) throw bad('Google sign-in failed');
  let row = await one('SELECT patient_id, status_flag FROM tbl_patients WHERE email=?', [p.email.toLowerCase()]);
  if (!row) {
    const r = await query(`INSERT INTO tbl_patients (full_name,email,is_email_verified,role_id,created_by_role,login_type,notification_preferences) VALUES (?,?,1,?,'PATIENT','GOOGLE',?)`,
      [p.name || p.email, p.email.toLowerCase(), ROLE_IDS.PATIENT, JSON.stringify({ email: true, sms: false })]);
    row = { patient_id: r.insertId, status_flag: 1 };
  }
  if (!row.status_flag) throw new ApiError(403, 'Your account is inactive.');
  res.json({ success: true, data: await buildSession('PATIENT', row.patient_id) });
}));

router.get('/config', (_req, res) => res.json({ success: true, data: {
  googleClientId: process.env.GOOGLE_CLIENT_ID || null,
  // true while no SMTP server is configured: emails (incl. OTP) are stored in the dev outbox instead of being delivered
  emailDevOutbox: !process.env.SMTP_HOST,
} }));

module.exports = router;
module.exports.ROLE_IDS = ROLE_IDS;
