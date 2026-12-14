export const PANEL = import.meta.env.VITE_PANEL || 'patient';
export const ROLE = import.meta.env.VITE_ROLE || 'PATIENT';
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

export const PANELS = {
  patient: { title: 'CareConnect', subtitle: 'Patient Portal', role: 'PATIENT', url: 'http://localhost:3000' },
  superadmin: { title: 'CareConnect HMS', subtitle: 'Super Admin', role: 'SUPER_ADMIN', url: 'http://localhost:3001' },
  admin: { title: 'CareConnect HMS', subtitle: 'Hospital Admin', role: 'ADMIN', url: 'http://localhost:3002' },
  doctor: { title: 'CareConnect HMS', subtitle: 'Doctor Panel', role: 'DOCTOR', url: 'http://localhost:3003' },
  staff: { title: 'CareConnect HMS', subtitle: 'Staff Panel', role: 'STAFF', url: 'http://localhost:3004' },
};

export const CURRENT = PANELS[PANEL];

/** Absolute URL for files served by the API (/uploads/...). */
export const fileUrl = (p) => (!p ? null : /^https?:/.test(p) ? p : `${API_URL}${p}`);
