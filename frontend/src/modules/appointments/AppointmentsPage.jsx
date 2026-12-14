import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Card, Collapse, DatePicker, Input, Segmented, Select, Space, Table, Tabs, Tag } from 'antd';
import { EyeOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { useAuth } from '../../shared/auth';
import { IconAction, PageHeader, StatusTag, useFetch } from '../../shared/components/common';
import { fmtDate, fmtTime, label, money } from '../../shared/format';
import AppointmentActions from './AppointmentActions';
import AppointmentDrawer from './AppointmentDrawer';
import BookAppointmentModal from './BookAppointmentModal';

const STATUSES = ['PENDING', 'CONFIRMED', 'IN_WAITING', 'IN_PROGRESS', 'COMPLETED', 'ADMITTED', 'CANCELLED', 'REJECTED'];

/** Columns shared by every appointment table. */
export function appointmentColumns({ showDoctor = true, showPatient = true, onView, onChanged, onComplete, extra } = {}) {
  return [
    { title: 'Appointment', dataIndex: 'appointment_no', width: 170, render: (v, a) => <div><div className="mono" style={{ fontSize: 12 }}>{v}</div>{a.is_follow_up ? <Tag color="geekblue">Follow-up</Tag> : null}</div> },
    showPatient && { title: 'Patient', dataIndex: 'patient_name', render: (v, a) => <div><div style={{ fontWeight: 500 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{a.patient_mobile}</div></div> },
    showDoctor && { title: 'Doctor', dataIndex: 'doctor_name', render: (v, a) => <div><div>{v}</div><div className="muted" style={{ fontSize: 12 }}>{a.department_name}</div></div> },
    { title: 'Date & time', dataIndex: 'appointment_date', width: 150, render: (d, a) => <div className="nowrap"><div>{fmtDate(d)}</div><div className="muted">{fmtTime(a.appointment_time)}</div></div> },
    { title: 'Type', dataIndex: 'appointment_type', render: label, responsive: ['lg'] },
    { title: 'Status', dataIndex: 'appointment_status', render: (s) => <StatusTag status={s} /> },
    { title: 'Payment', dataIndex: 'payment_mode', responsive: ['md'], render: (m, a) => <div className="nowrap">{m} {a.consultation_payment_status && <StatusTag status={a.consultation_payment_status} />}{a.consultation_fee ? <div className="muted" style={{ fontSize: 12 }}>{money(a.consultation_fee)}</div> : null}</div> },
    {
      title: 'Actions', key: 'actions', fixed: 'right', width: 170, render: (_, a) => (
        <Space size={4}>
          <IconAction title="View details" icon={<EyeOutlined />} onClick={() => onView?.(a)} />
          {extra?.(a)}
          <AppointmentActions appointment={a} onChanged={onChanged} onComplete={onComplete} />
        </Space>
      ),
    },
  ].filter(Boolean);
}

/**
 * Appointments page for Admin, Staff and Doctor panels.
 * Admin/Staff: all hospital appointments, filter + group by doctor / patient, book on behalf (receptionist/admin).
 * Doctor: only own appointments (enforced by API). onComplete opens the consultation form.
 */
export default function AppointmentsPage({ title = 'Appointments', canBook = false, onComplete, extraActions }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const isDoctor = user.role === 'DOCTOR';
  const [scope, setScope] = useState(params.get('scope') || 'today');
  const [status, setStatus] = useState(params.get('status') ? params.get('status').split(',') : []);
  const [doctorId, setDoctorId] = useState();
  const [range, setRange] = useState(null);
  const [search, setSearch] = useState('');
  const [groupBy, setGroupBy] = useState('none');
  const [viewId, setViewId] = useState(null);
  const [book, setBook] = useState(false);
  const [doctors, setDoctors] = useState([]);

  useEffect(() => { if (!isDoctor) api.get('/hospital/doctors').then((r) => setDoctors(r.data)).catch(() => {}); }, [isDoctor]);
  useEffect(() => { const p = {}; if (scope !== 'today') p.scope = scope; if (status.length) p.status = status.join(','); setParams(p, { replace: true }); }, [scope, status, setParams]);

  const { data, loading, reload } = useFetch(() => api.get('/appointments', {
    params: {
      scope: scope === 'all' ? undefined : scope, status: status.length ? status.join(',') : undefined, doctor_id: doctorId, search: search || undefined,
      from: range?.[0]?.format('YYYY-MM-DD'), to: range?.[1]?.format('YYYY-MM-DD'),
    },
  }), [scope, status.join(','), doctorId, search, range?.[0]?.valueOf(), range?.[1]?.valueOf()], []);

  const cols = appointmentColumns({ showDoctor: !isDoctor, onView: (a) => setViewId(a.appointment_id), onChanged: reload, onComplete, extra: extraActions });
  const groups = useMemo(() => {
    if (groupBy === 'none') return null;
    const key = groupBy === 'doctor' ? 'doctor_name' : 'patient_name';
    const m = new Map();
    (data || []).forEach((a) => { if (!m.has(a[key])) m.set(a[key], []); m.get(a[key]).push(a); });
    return [...m.entries()].sort((x, y) => x[0].localeCompare(y[0]));
  }, [data, groupBy]);

  const table = (rows) => <Table rowKey="appointment_id" size="middle" columns={cols} dataSource={rows} loading={loading} scroll={{ x: 1000 }} pagination={{ pageSize: 20, hideOnSinglePage: true, showSizeChanger: false }} />;

  return (
    <div className="page">
      <PageHeader title={title} subtitle={isDoctor ? 'Only your own appointments are shown' : 'All appointments in your hospital'}
        extra={<>
          <Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>
          {canBook && <Button type="primary" icon={<PlusOutlined />} onClick={() => setBook(true)}>Book appointment</Button>}
        </>} />
      <Card>
        <Tabs activeKey={scope} onChange={setScope} items={[{ key: 'today', label: "Today's" }, { key: 'upcoming', label: 'Upcoming' }, { key: 'past', label: 'Past / closed' }, { key: 'all', label: 'All' }]} />
        <div className="toolbar">
          <Input.Search allowClear placeholder="Search appointment no, patient, mobile, doctor" style={{ width: 300 }} onSearch={setSearch} />
          <Select mode="multiple" allowClear placeholder="Status" style={{ minWidth: 200 }} value={status} onChange={setStatus} options={STATUSES.map((s) => ({ value: s, label: label(s) }))} maxTagCount="responsive" />
          {!isDoctor && <Select allowClear showSearch optionFilterProp="label" placeholder="Doctor" style={{ width: 200 }} value={doctorId} onChange={setDoctorId} options={doctors.map((d) => ({ value: d.doctor_id, label: d.doctor_name }))} />}
          {scope === 'all' && <DatePicker.RangePicker value={range} onChange={setRange} format="DD MMM YYYY" />}
          {!isDoctor && <Segmented value={groupBy} onChange={setGroupBy} options={[{ value: 'none', label: 'List' }, { value: 'doctor', label: 'By doctor' }, { value: 'patient', label: 'By patient' }]} />}
        </div>
        {groups ? (
          <Collapse defaultActiveKey={groups.map((g) => g[0])} items={groups.map(([name, rows]) => ({ key: name, label: <span><strong>{name}</strong> <Tag>{rows.length}</Tag></span>, children: table(rows) }))} />
        ) : table(data)}
      </Card>
      <AppointmentDrawer id={viewId} open={!!viewId} onClose={() => setViewId(null)} onChanged={reload} onComplete={onComplete} />
      {canBook && <BookAppointmentModal open={book} onClose={() => setBook(false)} onBooked={reload} />}
    </div>
  );
}
