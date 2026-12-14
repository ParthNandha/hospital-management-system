class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const bad = (msg, details) => new ApiError(400, msg, details);
const forbidden = (msg = 'You are not allowed to perform this action') => new ApiError(403, msg);
const notFound = (msg = 'Record not found') => new ApiError(404, msg);
const conflict = (msg) => new ApiError(409, msg);

/** Wrap async route handlers so thrown errors reach the error middleware. */
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Validate that required fields are present (not null/undefined/empty string). */
function required(body, fields) {
  const missing = fields.filter((f) => body[f] === undefined || body[f] === null || String(body[f]).trim() === '');
  if (missing.length) throw bad(`Required field(s) missing: ${missing.join(', ')}`, { missing });
}

function pick(body, fields) {
  const out = {};
  for (const f of fields) if (body[f] !== undefined) out[f] = body[f] === '' ? null : body[f];
  return out;
}

const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || ''));
const isMobile = (v) => /^[+]?[0-9]{10,15}$/.test(String(v || '').replace(/[\s-]/g, ''));

function errorHandler(err, req, res, _next) {
  if (err.code === 'ER_DUP_ENTRY') {
    const m = /for key '([^']+)'/.exec(err.sqlMessage || '');
    const key = m ? m[1] : '';
    const friendly = {
      uq_doctor_slot: 'This time slot is already booked for the selected doctor. Please choose another slot or contact hospital staff.',
      uq_bed_active: 'This bed is already occupied.',
      uq_admission_active: 'This admission already has a bed assigned.',
      uq_active_admission: 'Patient already has an active admission in this hospital.',
      uq_rx_bill: 'A bill already exists for this prescription.',
      uq_appt_bill: 'A consultation bill already exists for this appointment.',
      uq_appt_test: 'This lab test is already added for the appointment.',
      lab_test_id: 'A report has already been uploaded for this lab test.',
      uq_hosp_dept: 'Department already selected for this hospital.',
      uq_ward_name: 'A ward with this name already exists in your hospital.',
      uq_bed: 'A bed with this number already exists in the ward.',
      uq_cat_name: 'A medicine category with this name already exists.',
      sku_code: 'SKU code already exists.',
      email: 'Email address is already registered.',
      mobile_number: 'Mobile number is already registered.',
      medical_licence_number: 'Medical licence number already exists.',
    };
    const hit = Object.keys(friendly).find((k) => key.endsWith(k));
    return res.status(409).json({ success: false, message: hit ? friendly[hit] : 'Duplicate record already exists.' });
  }
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ success: false, message: 'File is too large.' });
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ success: false, message: status >= 500 ? 'Internal server error' : err.message, details: err.details });
}

module.exports = { ApiError, bad, forbidden, notFound, conflict, ah, required, pick, isEmail, isMobile, errorHandler };
