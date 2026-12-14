import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { App, Alert, Button, Skeleton, Tabs, Tag } from 'antd';
import { CalendarOutlined, EyeOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '../../../shared/api';
import { EmptyState, IconAction, StatusTag } from '../../../shared/components/common';
import { fmtTime, label, money } from '../../../shared/format';
import { AppointmentActions, AppointmentDrawer } from '../../../modules/appointments';
import { AccTitle } from '../components';

const ACTIVE = ['PENDING', 'CONFIRMED', 'IN_WAITING', 'IN_PROGRESS'];

/**
 * Upcoming = today's still-active appointments + future ones.
 * (API scope=upcoming only returns dates after today, so today's active ones are merged in from scope=today.)
 */
export function useAppointments(scope) {
  const { message } = App.useApp();
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (scope === 'upcoming') {
        const [t, u] = await Promise.all([api.get('/appointments', { params: { scope: 'today' } }), api.get('/appointments', { params: { scope: 'upcoming' } })]);
        const today = t.data.filter((a) => ACTIVE.includes(a.appointment_status));
        setData([...today.sort((a, b) => String(a.appointment_time).localeCompare(String(b.appointment_time))), ...u.data]);
      } else {
        const r = await api.get('/appointments', { params: { scope: 'past' } });
        setData(r.data);
      }
    } catch (e) { message.error(e.message); } finally { setLoading(false); }
  }, [scope, message]);
  useEffect(() => { load(); }, [load]);
  return { data, loading, reload: load };
}

export function AppointmentCard({ a, onView, onChanged }) {
  const d = dayjs(a.appointment_date);
  return (
    <div className="appt-card">
      <div className="appt-date">
        <div className="d">{d.format('DD')}</div>
        <div className="m">{d.format('MMM YYYY')}</div>
        <div className="t">{fmtTime(a.appointment_time)}</div>
      </div>
      <div className="info" style={{ minWidth: 0 }}>
        <div className="n">{a.doctor_name} <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>· {a.department_name}</span></div>
        <div className="s">{a.hospital_name}</div>
        <div className="s mono" style={{ fontSize: 12 }}>{a.appointment_no}</div>
        <div className="tags">
          <StatusTag status={a.appointment_status} />
          {a.is_follow_up ? <Tag color="geekblue" style={{ marginInlineEnd: 0 }}>Follow-up</Tag> : null}
          <Tag style={{ marginInlineEnd: 0 }}>{label(a.appointment_type)}</Tag>
          <Tag style={{ marginInlineEnd: 0 }}>{a.payment_mode === 'UPI' ? 'UPI' : 'Cash'}{a.consultation_fee ? ` · ${money(a.consultation_fee)}` : ''}</Tag>
          {a.consultation_payment_status === 'COMPLETED' && <Tag color="green" style={{ marginInlineEnd: 0 }}>Paid</Tag>}
        </div>
      </div>
      <div className="acts">
        <IconAction title="View details" icon={<EyeOutlined />} onClick={() => onView(a)} />
        <AppointmentActions appointment={a} onChanged={onChanged} size="middle" />
      </div>
    </div>
  );
}

function List({ scope, onView, refreshKey }) {
  const { data, loading, reload } = useAppointments(scope);
  useEffect(() => { if (refreshKey) reload(); }, [refreshKey, reload]);
  if (loading) return <Skeleton active paragraph={{ rows: 6 }} />;
  if (!data.length) return <div className="record-card"><EmptyState text={scope === 'upcoming' ? 'No upcoming appointments' : 'No past appointments'} /></div>;
  return data.map((a) => <AppointmentCard key={a.appointment_id} a={a} onView={onView} onChanged={reload} />);
}

export default function MyAppointments() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'past' ? 'past' : 'upcoming';
  const [viewId, setViewId] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  return (
    <>
      <AccTitle title="My appointments" subtitle="Track, reschedule or cancel your appointments."
        extra={[
          <Button key="r" icon={<ReloadOutlined />} onClick={() => setRefreshKey((k) => k + 1)}>Refresh</Button>,
          <Button key="b" type="primary" icon={<CalendarOutlined />} onClick={() => navigate('/book')}>Book appointment</Button>,
        ]} />
      <Alert type="info" showIcon style={{ marginBottom: 14 }}
        title="Appointment policy"
        description="Pending or Confirmed appointments (including follow-ups) can be rescheduled up to 10 hours before and cancelled up to 4 hours before the scheduled time. Please arrive 30 minutes early." />
      <Tabs activeKey={tab} onChange={(k) => setParams(k === 'past' ? { tab: 'past' } : {}, { replace: true })}
        items={[
          { key: 'upcoming', label: 'Upcoming', children: <List scope="upcoming" onView={(a) => setViewId(a.appointment_id)} refreshKey={refreshKey} /> },
          { key: 'past', label: 'Past', children: <List scope="past" onView={(a) => setViewId(a.appointment_id)} refreshKey={refreshKey} /> },
        ]} />
      <AppointmentDrawer id={viewId} open={!!viewId} onClose={() => setViewId(null)} onChanged={() => setRefreshKey((k) => k + 1)} showActions />
    </>
  );
}
