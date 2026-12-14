const { query } = require('../config/db');

async function notify(role, userId, hospitalId, title, message, link = null) {
  await query('INSERT INTO tbl_notifications (user_role,user_id,hospital_id,title,message,link) VALUES (?,?,?,?,?,?)', [role, userId, hospitalId, title, message, link]);
}

/** Notify the hospital admin and all active staff (optionally filtered to a department). */
async function notifyHospital(hospitalId, title, message, link = null, { departmentId = null } = {}) {
  const admin = await query('SELECT admin_id FROM tbl_hospitals WHERE hospital_id=?', [hospitalId]);
  if (admin[0]?.admin_id) await notify('ADMIN', admin[0].admin_id, hospitalId, title, message, link);
  const staff = await query(
    `SELECT staff_id FROM tbl_staffs WHERE hospital_id=? AND status_flag=1 ${departmentId ? 'AND department_id=?' : ''}`,
    departmentId ? [hospitalId, departmentId] : [hospitalId],
  );
  for (const s of staff) await notify('STAFF', s.staff_id, hospitalId, title, message, link);
}

module.exports = { notify, notifyHospital };
