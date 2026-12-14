const { query, one, tx } = require('../config/db');
const { bad, forbidden, notFound, conflict } = require('../utils/http');
const { toDate, fmtDate, fmtDateTime, addHours, addMinutes, addMonths, docNo, parseJSON, pad, to12h, prettyDate } = require('../utils/helpers');
const { isReceptionist } = require('../middleware/auth');
const mail = require('./mailer');
const { notify, notifyHospital } = require('./notify');

const H = (k, d) => Number(process.env[k] || d);
const CONFIRM_WINDOW = () => H('CONFIRM_WINDOW_HOURS', 4);
const cancelHours = (a) => (a.cancellation_hours ?? H('PATIENT_CANCEL_HOURS', 4));

const DETAIL_SELECT = `SELECT a.*, p.full_name AS patient_name, p.email AS patient_email, p.mobile_number AS patient_mobile, p.gender AS patient_gender,
  p.date_of_birth AS patient_dob, p.blood_group AS patient_blood_group,
  d.doctor_name, d.email AS doctor_email, d.profile_image AS doctor_image, h.hospital_name, h.cancellation_hours, h.contact_number AS hospital_contact, h.upi_id, h.qr_code,
  dm.department_name, g.designation_name AS doctor_designation,
  cb.bill_no AS consultation_bill_no, cb.payment_status AS consultation_payment_status, cb.consultation_fee
  FROM tbl_appointments a
  JOIN tbl_patients p ON p.patient_id=a.patient_id
  JOIN tbl_doctors d ON d.doctor_id=a.doctor_id
  JOIN tbl_designation_master g ON g.designation_master_id=d.designation_id
  JOIN tbl_hospitals h ON h.hospital_id=a.hospital_id
  JOIN tbl_departments dep ON dep.department_id=a.department_id
  JOIN tbl_department_master dm ON dm.department_master_id=dep.department_master_id
  LEFT JOIN tbl_consultation_bills cb ON cb.appointment_id=a.appointment_id AND cb.payment_status<>'CANCELLED'`;

const getDetail = (id) => one(`${DETAIL_SELECT} WHERE a.appointment_id=?`, [id]);

const apptDateTime = (a) => toDate(a.appointment_date, a.appointment_time);
const hoursUntil = (a) => (apptDateTime(a).getTime() - Date.now()) / 3600000;

/** Free slots for a doctor on a date, from weekly schedule minus booked slots and past times. */
async function availableSlots(doctorId, date, { excludeAppointmentId = null } = {}) {
  const doc = await one(`SELECT d.doctor_id, d.slot_duration_minutes, d.status_flag, h.status_flag AS hospital_status FROM tbl_doctors d
    JOIN tbl_hospitals h ON h.hospital_id=d.hospital_id WHERE d.doctor_id=?`, [doctorId]);
  if (!doc) throw notFound('Doctor not found');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw bad('Invalid date');
  if (!doc.status_flag || !doc.hospital_status) return [];
  const day = toDate(date).getDay();
  const blocks = await query('SELECT start_time, end_time FROM tbl_doctor_schedules WHERE doctor_id=? AND day_of_week=? AND status_flag=1 ORDER BY start_time', [doctorId, day]);
  const booked = new Set((await query(
    `SELECT TIME_FORMAT(appointment_time,'%H:%i') t FROM tbl_appointments WHERE doctor_id=? AND appointment_date=? AND slot_lock=1 ${excludeAppointmentId ? 'AND appointment_id<>?' : ''}`,
    excludeAppointmentId ? [doctorId, date, excludeAppointmentId] : [doctorId, date],
  )).map((r) => r.t));
  const now = new Date();
  const maxDate = addMonths(now, H('BOOKING_WINDOW_MONTHS', 3));
  const slots = [];
  for (const b of blocks) {
    let t = toDate(date, b.start_time);
    const end = toDate(date, b.end_time);
    while (addMinutes(t, doc.slot_duration_minutes) <= end) {
      const hhmm = `${pad(t.getHours())}:${pad(t.getMinutes())}`;
      if (t > now && t <= maxDate) slots.push({ time: hhmm, label: to12h(hhmm), available: !booked.has(hhmm) });
      t = addMinutes(t, doc.slot_duration_minutes);
    }
  }
  return slots;
}

/** Validates doctor/hospital/department, the 3-month window, future time, schedule membership and the slot being free. */
async function validateSlot(doctorId, date, time, { excludeAppointmentId = null } = {}) {
  if (!date || !time) throw bad('Appointment date and time are required');
  const t = String(time).slice(0, 5);
  const when = toDate(date, t);
  if (Number.isNaN(when.getTime())) throw bad('Invalid appointment date/time');
  if (when <= new Date()) throw bad('Appointments cannot be booked or rescheduled to a past date or time');
  if (when > addMonths(new Date(), H('BOOKING_WINDOW_MONTHS', 3))) throw bad(`Appointments can only be booked within the next ${H('BOOKING_WINDOW_MONTHS', 3)} months`);
  const slots = await availableSlots(doctorId, date, { excludeAppointmentId });
  const s = slots.find((x) => x.time === t);
  if (!s) throw bad('The selected time is outside the doctor\'s available schedule');
  if (!s.available) throw conflict('This time slot is already booked for the selected doctor. Please choose another slot or contact hospital staff.');
  return t;
}

function feeFor(doctor, type) {
  const c = parseJSON(doctor.consultation_charges, {});
  const v = Number(c[type]) || Number(c.VISIT_HOSPITAL) || Number(Object.values(c).find((x) => Number(x) > 0));
  if (!(v > 0)) throw bad('Consultation charges are not configured for this doctor');
  return v;
}

async function history(q, id, from, to, action, user, note = null) {
  await q('INSERT INTO tbl_appointment_status_history (appointment_id,from_status,to_status,action,note,changed_by,changed_by_role) VALUES (?,?,?,?,?,?,?)',
    [id, from, to, action, note, user?.id || null, user?.role || 'SYSTEM']);
}

/**
 * Book an appointment (patient self-booking, staff on behalf, or doctor follow-up).
 * data: { patient_id, doctor_id, department_id?, appointment_type, appointment_date, appointment_time, appointment_reason, payment_mode, payment_reference?, parent_appointment_id? }
 */
async function book(data, user, { status = 'PENDING', isFollowUp = false } = {}) {
  const types = ['ONLINE_CONSULTATION', 'VISIT_HOSPITAL', 'OTHERS'];
  if (!types.includes(data.appointment_type)) throw bad('Invalid appointment type');
  if (!['CASH', 'UPI'].includes(data.payment_mode)) throw bad('Payment mode must be CASH or UPI');
  const doctor = await one(`SELECT d.*, dep.status_flag AS dept_status, h.status_flag AS hospital_status FROM tbl_doctors d
    JOIN tbl_departments dep ON dep.department_id=d.department_id JOIN tbl_hospitals h ON h.hospital_id=d.hospital_id WHERE d.doctor_id=?`, [data.doctor_id]);
  if (!doctor) throw notFound('Doctor not found');
  if (!doctor.status_flag) throw bad('This doctor is not accepting appointments');
  if (!doctor.hospital_status) throw bad('This hospital is not accepting appointments');
  if (!doctor.dept_status) throw bad('This department is not accepting appointments');
  if (data.department_id && Number(data.department_id) !== doctor.department_id) throw bad('Doctor does not belong to the selected department');
  if (data.hospital_id && Number(data.hospital_id) !== doctor.hospital_id) throw bad('Doctor does not belong to the selected hospital');
  if (user.hospitalId && user.hospitalId !== doctor.hospital_id) throw forbidden('You can only book appointments for your own hospital');
  const patient = await one('SELECT patient_id, profile_completed, status_flag FROM tbl_patients WHERE patient_id=?', [data.patient_id]);
  if (!patient || !patient.status_flag) throw bad('Patient not found or inactive');
  if (user.role === 'PATIENT' && !patient.profile_completed) throw bad('Please complete your profile before booking an appointment');
  const time = await validateSlot(doctor.doctor_id, data.appointment_date, data.appointment_time);
  // Same patient cannot hold two appointments at the exact same time
  const clash = await one(`SELECT appointment_id FROM tbl_appointments WHERE patient_id=? AND appointment_date=? AND TIME_FORMAT(appointment_time,'%H:%i')=? AND slot_lock=1`, [patient.patient_id, data.appointment_date, time]);
  if (clash) throw conflict('The patient already has another appointment at this date and time');
  const fee = feeFor(doctor, data.appointment_type);
  let upiOk = false;
  if (data.payment_mode === 'UPI') {
    if (!data.payment_reference || !/^[A-Za-z0-9]{8,35}$/.test(String(data.payment_reference).trim())) throw bad('Enter the UPI transaction reference (UTR) shown after successful payment');
    upiOk = true;
  }

  const id = await tx(async ({ q }) => {
    const r = await q(`INSERT INTO tbl_appointments (appointment_no,parent_appointment_id,patient_id,doctor_id,hospital_id,department_id,appointment_type,appointment_date,appointment_time,
        appointment_reason,payment_mode,appointment_status,is_follow_up,confirmed_at,created_by,created_by_role) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [docNo('APT'), data.parent_appointment_id || null, patient.patient_id, doctor.doctor_id, doctor.hospital_id, doctor.department_id, data.appointment_type,
      data.appointment_date, time, data.appointment_reason || null, data.payment_mode, status, isFollowUp ? 1 : 0, status === 'CONFIRMED' ? fmtDateTime() : null, user.id, user.role]);
    await history(q, r.insertId, null, status, isFollowUp ? 'FOLLOW_UP_CREATED' : 'BOOKED', user);
    await q(`INSERT INTO tbl_consultation_bills (bill_no,hospital_id,appointment_id,patient_id,doctor_id,consultation_fee,payment_method,payment_status,payment_reference,paid_at,received_by,received_by_role)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [docNo('CB'), doctor.hospital_id, r.insertId, patient.patient_id, doctor.doctor_id, fee, data.payment_mode, upiOk ? 'COMPLETED' : 'PENDING',
      upiOk ? String(data.payment_reference).trim() : null, upiOk ? fmtDateTime() : null, upiOk ? patient.patient_id : null, upiOk ? 'PATIENT' : null]);
    return r.insertId;
  });

  const a = await getDetail(id);
  if (!isFollowUp) {
    mail.appointmentMail(status === 'CONFIRMED' ? 'CONFIRMED' : 'BOOKED', a);
    await notify('DOCTOR', a.doctor_id, a.hospital_id, 'New appointment request', `${a.patient_name} booked ${prettyDate(a.appointment_date)} at ${to12h(a.appointment_time)} (${a.appointment_no}). Please confirm within ${CONFIRM_WINDOW()} hours.`, '/appointments');
    await notifyHospital(a.hospital_id, 'New appointment booked', `${a.patient_name} → ${a.doctor_name} on ${prettyDate(a.appointment_date)} at ${to12h(a.appointment_time)} (${a.appointment_no})`, '/appointments');
  }
  if (upiOk) { const b = await billDetail(id); if (b) mail.consultationBillPaid(b); }
  return a;
}

const billDetail = (appointmentId) => one(`SELECT cb.*, a.appointment_no, p.full_name AS patient_name, p.email AS patient_email, d.doctor_name, h.hospital_name
  FROM tbl_consultation_bills cb JOIN tbl_appointments a ON a.appointment_id=cb.appointment_id JOIN tbl_patients p ON p.patient_id=cb.patient_id
  JOIN tbl_doctors d ON d.doctor_id=cb.doctor_id JOIN tbl_hospitals h ON h.hospital_id=cb.hospital_id
  WHERE cb.appointment_id=? AND cb.payment_status<>'CANCELLED'`, [appointmentId]);

// ---------------------------------------------------------------------------
// Status machine. Returns the statuses the given user may move this appointment to.
// COMPLETED is reached only via consultation submission; ADMITTED via the admit action.
// ---------------------------------------------------------------------------
function allowedNext(a, user) {
  const s = a.appointment_status;
  const role = user.role;
  const recep = role === 'STAFF' && isReceptionist(user.designation);
  const out = [];
  const createdAt = new Date(String(a.created_at).replace(' ', 'T'));
  const withinConfirmWindow = Date.now() - createdAt.getTime() <= CONFIRM_WINDOW() * 3600000;
  const hrs = hoursUntil(a);
  const today = a.appointment_date === fmtDate();
  if (s === 'PENDING') {
    if (role === 'DOCTOR' && withinConfirmWindow && hrs > 0) out.push('CONFIRMED');
    if (role === 'DOCTOR') out.push('REJECTED');
    if (role === 'PATIENT' && hrs >= cancelHours(a)) out.push('CANCELLED');
    if (role === 'STAFF' || role === 'ADMIN') out.push('CANCELLED');
  } else if (s === 'CONFIRMED') {
    if ((recep || role === 'ADMIN') && today) out.push('IN_WAITING');
    if ((recep || role === 'DOCTOR') && today) out.push('IN_PROGRESS');
    if (role === 'PATIENT' && hrs >= cancelHours(a)) out.push('CANCELLED');
    if (['STAFF', 'ADMIN', 'DOCTOR'].includes(role)) out.push('CANCELLED');
  } else if (s === 'IN_WAITING') {
    if (role === 'DOCTOR' || recep) out.push('IN_PROGRESS');
    if (role === 'STAFF' || role === 'ADMIN') out.push('CANCELLED');
  } else if (s === 'IN_PROGRESS') {
    if (role === 'DOCTOR') out.push('COMPLETED');
    if (['DOCTOR', 'STAFF', 'ADMIN'].includes(role)) out.push('ADMITTED');
  }
  return out;
}

function canReschedule(a, user) {
  if (!['PENDING', 'CONFIRMED'].includes(a.appointment_status)) return false;
  const hrs = hoursUntil(a);
  if (user.role === 'PATIENT') return hrs >= H('PATIENT_RESCHEDULE_HOURS', 10);
  if (user.role === 'ADMIN' || (user.role === 'STAFF' && isReceptionist(user.designation))) return hrs >= H('STAFF_RESCHEDULE_HOURS', 4);
  return false;
}

function decorate(a, user) {
  return { ...a, allowed_statuses: allowedNext(a, user), can_reschedule: canReschedule(a, user) };
}

/** Ownership check: patient → own, doctor → own, admin/staff → own hospital */
function assertAccess(a, user) {
  if (!a) throw notFound('Appointment not found');
  if (user.role === 'PATIENT' && a.patient_id !== user.id) throw notFound('Appointment not found');
  if (user.role === 'DOCTOR' && a.doctor_id !== user.id) throw notFound('Appointment not found');
  if (['ADMIN', 'STAFF'].includes(user.role) && a.hospital_id !== user.hospitalId) throw notFound('Appointment not found');
}

async function changeStatus(id, to, user, { reason = null } = {}) {
  const a = await getDetail(id);
  assertAccess(a, user);
  if (to === 'COMPLETED') throw bad('Submit the consultation to complete this appointment');
  if (to === 'ADMITTED') throw bad('Use the Admit action to admit the patient');
  const allowed = allowedNext(a, user);
  if (!allowed.includes(to)) {
    if (to === 'CONFIRMED' && a.appointment_status === 'PENDING' && user.role === 'DOCTOR') throw bad(`The ${CONFIRM_WINDOW()}-hour confirmation window for this appointment has passed`);
    if (to === 'CANCELLED' && user.role === 'PATIENT') throw bad(`Appointments can only be cancelled up to ${cancelHours(a)} hours before the scheduled time`);
    throw bad(`Cannot change status from ${a.appointment_status.replace('_', ' ')} to ${to.replace('_', ' ')}`);
  }
  if (to === 'REJECTED' && !reason) throw bad('Please provide a reason for rejecting the appointment');
  await tx(async ({ q }) => {
    const sets = ['appointment_status=?', 'updated_by=?', 'updated_by_role=?'];
    const p = [to, user.id, user.role];
    if (to === 'CONFIRMED') sets.push('confirmed_at=NOW()');
    if (to === 'CANCELLED' || to === 'REJECTED') { sets.push('cancelled_by_role=?', 'cancelled_by=?', 'cancel_reason=?'); p.push(user.role, user.id, reason); }
    const r = await q(`UPDATE tbl_appointments SET ${sets.join(',')} WHERE appointment_id=? AND appointment_status=?`, [...p, id, a.appointment_status]);
    if (!r.affectedRows) throw conflict('Appointment was updated by someone else. Please refresh.');
    if (to === 'CANCELLED' || to === 'REJECTED') await q("UPDATE tbl_consultation_bills SET payment_status='CANCELLED' WHERE appointment_id=? AND payment_status='PENDING'", [id]);
    await history(q, id, a.appointment_status, to, to, user, reason);
  });
  const fresh = await getDetail(id);
  if (to === 'CONFIRMED') mail.appointmentMail('CONFIRMED', fresh);
  if (to === 'REJECTED') mail.appointmentMail('REJECTED', fresh);
  if (to === 'CANCELLED') {
    mail.appointmentMail('CANCELLED', fresh);
    if (user.role === 'PATIENT') {
      await notify('DOCTOR', fresh.doctor_id, fresh.hospital_id, 'Appointment cancelled', `${fresh.patient_name} cancelled ${fresh.appointment_no}`, '/appointments');
      await notifyHospital(fresh.hospital_id, 'Appointment cancelled by patient', `${fresh.patient_name} cancelled ${fresh.appointment_no}`, '/appointments');
    }
  }
  if (to === 'IN_WAITING') await notify('DOCTOR', fresh.doctor_id, fresh.hospital_id, 'Patient checked in', `${fresh.patient_name} is waiting (${to12h(fresh.appointment_time)})`, '/appointments');
  return decorate(fresh, user);
}

async function reschedule(id, { appointment_date, appointment_time }, user) {
  const a = await getDetail(id);
  assertAccess(a, user);
  if (!['PENDING', 'CONFIRMED'].includes(a.appointment_status)) throw bad('Only Pending or Confirmed appointments can be rescheduled');
  if (!canReschedule(a, user)) {
    const h = user.role === 'PATIENT' ? H('PATIENT_RESCHEDULE_HOURS', 10) : H('STAFF_RESCHEDULE_HOURS', 4);
    if (user.role === 'DOCTOR' || (user.role === 'STAFF' && !isReceptionist(user.designation))) throw forbidden('You are not allowed to reschedule appointments');
    throw bad(`Rescheduling is allowed only up to ${h} hours before the scheduled appointment time`);
  }
  const time = await validateSlot(a.doctor_id, appointment_date, appointment_time, { excludeAppointmentId: a.appointment_id });
  if (appointment_date === a.appointment_date && time === String(a.appointment_time).slice(0, 5)) throw bad('Please choose a different date or time');
  const oldSlot = `${prettyDate(a.appointment_date)} ${to12h(a.appointment_time)}`;
  await tx(async ({ q }) => {
    const r = await q(`UPDATE tbl_appointments SET appointment_date=?, appointment_time=?, reschedule_count=reschedule_count+1, reminder_sent=0, updated_by=?, updated_by_role=?
      WHERE appointment_id=? AND appointment_status IN ('PENDING','CONFIRMED')`, [appointment_date, time, user.id, user.role, id]);
    if (!r.affectedRows) throw conflict('Appointment was updated by someone else. Please refresh.');
    await history(q, id, a.appointment_status, a.appointment_status, 'RESCHEDULED', user, `From ${oldSlot} to ${prettyDate(appointment_date)} ${to12h(time)}`);
  });
  const fresh = await getDetail(id);
  mail.appointmentMail('RESCHEDULED', { ...fresh, old_slot: oldSlot });
  await notify('DOCTOR', fresh.doctor_id, fresh.hospital_id, 'Appointment rescheduled', `${fresh.appointment_no} moved to ${prettyDate(fresh.appointment_date)} ${to12h(fresh.appointment_time)}`, '/appointments');
  if (user.role === 'PATIENT') await notifyHospital(fresh.hospital_id, 'Appointment rescheduled', `${fresh.patient_name}: ${fresh.appointment_no} moved to ${prettyDate(fresh.appointment_date)} ${to12h(fresh.appointment_time)}`, '/appointments');
  return decorate(fresh, user);
}

// ---------------- Scheduled jobs ----------------
async function autoCancelUnconfirmed() {
  const rows = await query(`SELECT appointment_id FROM tbl_appointments WHERE appointment_status='PENDING' AND created_at <= ?`, [fmtDateTime(addHours(new Date(), -CONFIRM_WINDOW()))]);
  for (const { appointment_id: id } of rows) {
    const done = await tx(async ({ q }) => {
      const r = await q(`UPDATE tbl_appointments SET appointment_status='CANCELLED', auto_cancelled=1, cancelled_by_role='SYSTEM', cancel_reason='Not confirmed by doctor within the confirmation window', updated_by_role='SYSTEM'
        WHERE appointment_id=? AND appointment_status='PENDING'`, [id]);
      if (!r.affectedRows) return false;
      await q("UPDATE tbl_consultation_bills SET payment_status='CANCELLED' WHERE appointment_id=? AND payment_status='PENDING'", [id]);
      await history(q, id, 'PENDING', 'CANCELLED', 'AUTO_CANCELLED', null, `Not confirmed within ${CONFIRM_WINDOW()} hours`);
      return true;
    });
    if (done) {
      const a = await getDetail(id);
      mail.appointmentMail('AUTO_CANCELLED', a);
      await notify('DOCTOR', a.doctor_id, a.hospital_id, 'Appointment auto-cancelled', `${a.appointment_no} (${a.patient_name}) was not confirmed in time and has been cancelled`, '/appointments');
    }
  }
  return rows.length;
}

/** Reminder exactly 24h before (job runs every minute). Only CONFIRMED appointments. */
async function sendReminders() {
  const now = new Date();
  const rows = await query(`SELECT appointment_id FROM tbl_appointments WHERE appointment_status='CONFIRMED' AND reminder_sent=0
    AND TIMESTAMP(appointment_date, appointment_time) <= ? AND TIMESTAMP(appointment_date, appointment_time) > ?`, [fmtDateTime(addHours(now, 24)), fmtDateTime(now)]);
  for (const { appointment_id: id } of rows) {
    const r = await query('UPDATE tbl_appointments SET reminder_sent=1 WHERE appointment_id=? AND reminder_sent=0', [id]);
    if (r.affectedRows) mail.appointmentMail('REMINDER', await getDetail(id));
  }
  return rows.length;
}

/** Patients checked in (IN_WAITING) move to IN_PROGRESS once the scheduled time is reached. */
async function autoStartWaiting() {
  const rows = await query(`SELECT appointment_id FROM tbl_appointments WHERE appointment_status='IN_WAITING' AND TIMESTAMP(appointment_date, appointment_time) <= ?`, [fmtDateTime()]);
  for (const { appointment_id: id } of rows) {
    await tx(async ({ q }) => {
      const r = await q("UPDATE tbl_appointments SET appointment_status='IN_PROGRESS', updated_by_role='SYSTEM' WHERE appointment_id=? AND appointment_status='IN_WAITING'", [id]);
      if (r.affectedRows) await history(q, id, 'IN_WAITING', 'IN_PROGRESS', 'AUTO_START', null, 'Scheduled time reached');
    });
  }
  return rows.length;
}

module.exports = { DETAIL_SELECT, getDetail, availableSlots, validateSlot, book, allowedNext, canReschedule, decorate, assertAccess, changeStatus, reschedule, history, billDetail, feeFor, autoCancelUnconfirmed, sendReminders, autoStartWaiting, hoursUntil };
