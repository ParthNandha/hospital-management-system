import { useEffect, useState } from 'react';
import { Button, Empty, Spin, Tooltip } from 'antd';
import api from '../../shared/api';

/**
 * Time-slot grid for a doctor/date. Booked slots are disabled.
 * publicApi: use the unauthenticated /public/slots endpoint (patient website before login).
 */
export default function SlotPicker({ doctorId, date, value, onChange, exclude, publicApi = false }) {
  const [slots, setSlots] = useState([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!doctorId || !date) { setSlots([]); return; }
    setLoading(true);
    api.get(publicApi ? '/public/slots' : '/appointments/slots', { params: { doctor_id: doctorId, date, exclude } })
      .then((r) => setSlots(r.data)).catch(() => setSlots([])).finally(() => setLoading(false));
  }, [doctorId, date, exclude, publicApi]);
  if (!doctorId || !date) return <div className="muted">Select a doctor and date to see available time slots.</div>;
  if (loading) return <Spin />;
  if (!slots.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No slots available on this date. Please choose another date." />;
  return (
    <div className="slot-grid">
      {slots.map((s) => (
        <Tooltip key={s.time} title={s.available ? '' : 'Already booked'}>
          <Button type={value === s.time ? 'primary' : 'default'} disabled={!s.available} onClick={() => onChange?.(s.time)}>{s.label}</Button>
        </Tooltip>
      ))}
    </div>
  );
}
