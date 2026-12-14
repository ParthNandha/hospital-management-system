const jwt = require('jsonwebtoken');
const { one } = require('../config/db');
const { ApiError, forbidden } = require('../utils/http');

const ROLE_TABLES = {
  SUPER_ADMIN: { table: 'tbl_super_admin', id: 'super_admin_id', name: 'full_name' },
  ADMIN: { table: 'tbl_admin', id: 'admin_id', name: 'full_name' },
  DOCTOR: { table: 'tbl_doctors', id: 'doctor_id', name: 'doctor_name' },
  STAFF: { table: 'tbl_staffs', id: 'staff_id', name: 'full_name' },
  PATIENT: { table: 'tbl_patients', id: 'patient_id', name: 'full_name' },
};

const isReceptionist = (d) => /recept|front\s*desk/i.test(d || '');
const isPharmacist = (d) => /pharmac/i.test(d || '');
const isLabStaff = (d) => /lab/i.test(d || '');

function sign(user) {
  return jwt.sign(user, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '12h' });
}

async function loadUser(role, id) {
  switch (role) {
    case 'SUPER_ADMIN':
      return one('SELECT super_admin_id AS id, full_name AS name, email, is_temporary_password, status_flag FROM tbl_super_admin WHERE super_admin_id=?', [id]);
    case 'ADMIN':
      return one(`SELECT a.admin_id AS id, a.full_name AS name, a.email, a.is_temporary_password, a.status_flag,
                  h.hospital_id, h.hospital_name, h.status_flag AS hospital_status
                  FROM tbl_admin a LEFT JOIN tbl_hospitals h ON h.admin_id=a.admin_id WHERE a.admin_id=?`, [id]);
    case 'DOCTOR':
      return one(`SELECT d.doctor_id AS id, d.doctor_name AS name, d.email, d.is_temporary_password, d.status_flag,
                  d.hospital_id, d.department_id, h.hospital_name, h.status_flag AS hospital_status
                  FROM tbl_doctors d JOIN tbl_hospitals h ON h.hospital_id=d.hospital_id WHERE d.doctor_id=?`, [id]);
    case 'STAFF':
      return one(`SELECT s.staff_id AS id, s.full_name AS name, s.email, s.is_temporary_password, s.status_flag,
                  s.hospital_id, s.department_id, dm.designation_name AS designation, h.hospital_name, h.status_flag AS hospital_status
                  FROM tbl_staffs s JOIN tbl_hospitals h ON h.hospital_id=s.hospital_id
                  JOIN tbl_designation_master dm ON dm.designation_master_id=s.designation_id WHERE s.staff_id=?`, [id]);
    case 'PATIENT':
      return one('SELECT patient_id AS id, full_name AS name, email, is_temporary_password, status_flag, profile_completed FROM tbl_patients WHERE patient_id=?', [id]);
    default:
      return null;
  }
}

function auth(roles = [], { allowTemp = false } = {}) {
  return async (req, _res, next) => {
    try {
      const h = req.headers.authorization || '';
      const token = h.startsWith('Bearer ') ? h.slice(7) : req.query.token;
      if (!token) throw new ApiError(401, 'Please log in to continue');
      let payload;
      try { payload = jwt.verify(token, process.env.JWT_SECRET); } catch { throw new ApiError(401, 'Session expired. Please log in again.'); }
      if (roles.length && !roles.includes(payload.role)) throw forbidden();
      const u = await loadUser(payload.role, payload.id);
      if (!u || !u.status_flag) throw new ApiError(401, 'Account is inactive or no longer exists');
      if (u.hospital_status === 0) throw new ApiError(403, 'Your hospital is currently deactivated. Please contact the platform administrator.');
      if (u.is_temporary_password && !allowTemp) throw new ApiError(403, 'Please change your temporary password to continue', { mustChangePassword: true });
      req.user = { ...u, role: payload.role, hospitalId: u.hospital_id || null };
      next();
    } catch (e) { next(e); }
  };
}
function staffDesignation(check, label) {
  return (req, _res, next) => {
    if (req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN') return next();
    if (req.user.role === 'STAFF' && check(req.user.designation)) return next();
    next(forbidden(`Only ${label} staff can perform this action`));
  };
}

module.exports = { auth, sign, ROLE_TABLES, loadUser, staffDesignation, isReceptionist, isPharmacist, isLabStaff };
