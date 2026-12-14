import dayjs from 'dayjs';

export const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const fmtDate = (d) => (d ? dayjs(d).format('DD MMM YYYY') : '—');
export const fmtDateTime = (d) => (d ? dayjs(String(d).replace(' ', 'T')).format('DD MMM YYYY, hh:mm A') : '—');
export const fmtTime = (t) => (t ? dayjs(`2000-01-01T${String(t).slice(0, 5)}`).format('hh:mm A') : '—');
export const label = (s) => String(s || '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
export const parseJSON = (v, fb) => { if (v == null || v === '') return fb; if (typeof v === 'object') return v; try { return JSON.parse(v); } catch { return fb; } };
export const age = (dob) => (dob ? dayjs().diff(dayjs(dob), 'year') : null);

/** Status → antd tag color. Covers appointment, bill, bed, prescription, admission, lab statuses. */
export const STATUS_COLORS = {
  PENDING: 'gold', CONFIRMED: 'blue', REJECTED: 'red', IN_WAITING: 'purple', IN_PROGRESS: 'cyan', COMPLETED: 'green', CANCELLED: 'default', ADMITTED: 'magenta',
  AVAILABLE: 'green', OCCUPIED: 'red', MAINTENANCE: 'orange',
  ACTIVE: 'blue', DRAFT: 'default', PARTIALLY_DISPENSED: 'orange', DISPENSED: 'green',
  NOT_ARRIVED: 'default', OUTSIDE_PHARMACY: 'purple',
  FAILED: 'red', REFUNDED: 'volcano', PAID: 'green', UNPAID: 'gold',
  DISCHARGED: 'green', SAMPLE_COLLECTED: 'cyan', REPORTED: 'green',
  STABLE: 'green', CRITICAL: 'red', IMPROVING: 'blue', READY_FOR_DISCHARGE: 'cyan',
};

export const APPOINTMENT_TYPES = [
  { value: 'VISIT_HOSPITAL', label: 'Visit Hospital' },
  { value: 'ONLINE_CONSULTATION', label: 'Online Consultation' },
  { value: 'OTHERS', label: 'Others' },
];
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** antd DatePicker: only today .. +3 months are selectable (booking & follow-up rule). */
export const disableOutsideBookingWindow = (d) => d && (d.isBefore(dayjs().startOf('day')) || d.isAfter(dayjs().add(3, 'month').endOf('day')));
