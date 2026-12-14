import { useEffect, useState } from 'react';
import { CheckCircleOutlined, StopOutlined, ToolOutlined, UserOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { useAuth, isWardStaff } from '../../shared/auth';

/**
 * Role rules for the wards module (mirrors backend):
 * - Admin: manage wards/beds (create, edit, add beds, activate/deactivate) + all operations.
 * - Nursing / reception staff (isWardStaff): view, bed maintenance/available, admit, assign/transfer, discharge.
 * - Treating doctor: may discharge own patients. Everyone else: view only.
 */
export function useWardPerms() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const canOperate = isAdmin || isWardStaff(user);
  const canDischarge = (ad) => canOperate || (user?.role === 'DOCTOR' && ad?.doctor_id === user.id);
  return { user, isAdmin, canOperate, canDischarge };
}

export const BED_META = {
  AVAILABLE: { label: 'Available', color: '#15803d', bg: '#effaf3', border: '#86efac', icon: <CheckCircleOutlined /> },
  OCCUPIED: { label: 'Occupied', color: '#b91c1c', bg: '#fef2f2', border: '#fca5a5', icon: <UserOutlined /> },
  MAINTENANCE: { label: 'Maintenance', color: '#b45309', bg: '#fff7ed', border: '#fdba74', icon: <ToolOutlined /> },
  INACTIVE: { label: 'Ward inactive', color: '#64748b', bg: '#f1f5f9', border: '#cbd5e1', icon: <StopOutlined /> },
};

export const ADMISSION_TYPES = [
  { value: 'EMERGENCY', label: 'Emergency' },
  { value: 'PLANNED', label: 'Planned' },
];

/** Available beds (in active wards) as grouped Select options, preferred department first. */
export function useAvailableBeds(open, preferDepartmentId) {
  const [beds, setBeds] = useState([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!open) return;
    setLoading(true);
    api.get('/hospital/beds', { params: { status: 'AVAILABLE' } })
      .then((r) => setBeds((r.data || []).filter((b) => b.ward_status !== 0)))
      .catch(() => setBeds([]))
      .finally(() => setLoading(false));
  }, [open]);
  const groups = new Map();
  [...beds]
    .sort((a, b) => (Number(b.department_id === preferDepartmentId) - Number(a.department_id === preferDepartmentId)) || a.department_name.localeCompare(b.department_name))
    .forEach((b) => {
      const key = `${b.department_name} · ${b.ward_name}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ value: b.bed_id, label: `${b.bed_number} (${b.ward_name})` });
    });
  const options = [...groups.entries()].map(([label, opts]) => ({ label, title: label, options: opts }));
  return { beds, options, loading };
}
