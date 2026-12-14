import { useState } from 'react';
import { App, Avatar, Button, Card, Descriptions, Drawer, Input, Select, Space, Spin, Table, Tag } from 'antd';
import { CalendarOutlined, CheckCircleOutlined, EditOutlined, EyeOutlined, MailOutlined, PlusOutlined, ReloadOutlined, StopOutlined, UserOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { fileUrl } from '../../shared/config';
import { EmptyState, IconAction, PageHeader, StatusTag, useAction, useFetch } from '../../shared/components/common';
import { APPOINTMENT_TYPES, DAYS, fmtDate, fmtTime, money, parseJSON } from '../../shared/format';
import DoctorFormDrawer from './DoctorFormDrawer';
import ScheduleModal from './ScheduleModal';
import { useDeptAndDesignations } from './formBits';

function DoctorView({ id, onClose, onEdit }) {
  const { data: d, loading } = useFetch(() => (id ? api.get(`/hospital/doctors/${id}`) : Promise.resolve({ data: null })), [id], null);
  const charges = parseJSON(d?.consultation_charges, {});
  const edu = parseJSON(d?.education, []);
  const langs = parseJSON(d?.languages_spoken, []);
  const byDay = [1, 2, 3, 4, 5, 6, 0].map((day) => ({ day, blocks: (d?.schedules || []).filter((s) => s.day_of_week === day) }));
  return (
    <Drawer open={!!id} onClose={onClose} size={720} destroyOnHidden title="Doctor details" extra={d && <Button icon={<EditOutlined />} onClick={() => onEdit(d)}>Edit</Button>}>
      {loading || !d ? <Spin /> : (
        <>
          <Space size={14} style={{ marginBottom: 16 }}>
            <Avatar size={64} src={fileUrl(d.profile_image)} icon={<UserOutlined />} style={{ background: '#e6f6f5', color: '#0e9f9a' }} />
            <div>
              <div style={{ fontSize: 18, fontWeight: 650 }}>{d.doctor_name}</div>
              <div className="muted">{d.designation_name} · {d.department_name}</div>
              <Space size={4} style={{ marginTop: 4 }}><StatusTag status={d.status_flag ? 'ACTIVE' : 'CANCELLED'}>{d.status_flag ? 'Active' : 'Inactive'}</StatusTag>{d.is_temporary_password ? <Tag color="gold">Temporary password</Tag> : null}</Space>
            </div>
          </Space>
          <Descriptions size="small" bordered column={{ xs: 1, sm: 2 }}
            items={[
              { key: 'e', label: 'Email', children: d.email },
              { key: 'm', label: 'Mobile', children: d.mobile_number },
              { key: 'l', label: 'Licence no.', children: d.medical_licence_number },
              { key: 'x', label: 'Experience', children: `${d.years_of_experience || 0} years` },
              { key: 's', label: 'Slot duration', children: `${d.slot_duration_minutes} min` },
              { key: 'g', label: 'Gender', children: d.gender || '—' },
              { key: 'dob', label: 'Date of birth', children: fmtDate(d.date_of_birth) },
              { key: 'b', label: 'Blood group', children: d.blood_group || '—' },
              { key: 'lang', label: 'Languages', children: langs.length ? langs.map((l) => <Tag key={l}>{l}</Tag>) : '—', span: 2 },
              { key: 'c', label: 'Consultation charges', span: 2, children: <Space wrap>{APPOINTMENT_TYPES.map((t) => <Tag key={t.value} color={charges[t.value] ? 'blue' : 'default'}>{t.label}: {charges[t.value] ? money(charges[t.value]) : 'Not offered'}</Tag>)}</Space> },
              { key: 'ed', label: 'Education', span: 2, children: edu.length ? edu.map((e, i) => <div key={i}>{e.degree} — {e.institute}{e.year ? ` (${e.year})` : ''}</div>) : '—' },
              { key: 'a', label: 'Address', span: 2, children: [d.address_line1, d.address_line2, d.city_name, d.state_name, d.pincode].filter(Boolean).join(', ') || '—' },
              { key: 'bio', label: 'Bio', span: 2, children: d.bio || '—' },
            ]} />
          <div className="section-title" style={{ marginTop: 18 }}>Weekly schedule</div>
          <div style={{ display: 'grid', gap: 6 }}>
            {byDay.map(({ day, blocks }) => (
              <div key={day} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ width: 96, fontWeight: 500 }}>{DAYS[day]}</span>
                {blocks.length ? blocks.map((b) => <Tag key={b.schedule_id} color="cyan">{fmtTime(b.start_time)} – {fmtTime(b.end_time)}</Tag>) : <span className="muted">Day off</span>}
              </div>
            ))}
          </div>
        </>
      )}
    </Drawer>
  );
}

export default function DoctorsPage() {
  const { modal } = App.useApp();
  const { run } = useAction();
  const [search, setSearch] = useState('');
  const [dept, setDept] = useState();
  const [form, setForm] = useState({ open: false, doctor: null });
  const [viewId, setViewId] = useState(null);
  const [schedule, setSchedule] = useState(null);
  const { allDepartments } = useDeptAndDesignations('DOCTOR');
  const { data, loading, reload } = useFetch(() => api.get('/hospital/doctors', { params: { search: search || undefined, department_id: dept } }), [search, dept], []);

  const toggle = (d) => {
    const to = d.status_flag ? 0 : 1;
    modal.confirm({
      title: `${to ? 'Activate' : 'Deactivate'} ${d.doctor_name}?`,
      content: to ? 'The doctor can log in and receive bookings again.' : 'The doctor will not be able to log in and will not be bookable by patients.',
      okButtonProps: { danger: !to },
      onOk: async () => { if (await run(() => api.patch(`/hospital/doctors/${d.doctor_id}/status`, { status_flag: to }), `Doctor ${to ? 'activated' : 'deactivated'}`)) reload(); },
    });
  };
  const resend = (d) => modal.confirm({
    title: `Resend login credentials to ${d.doctor_name}?`,
    content: `A new temporary password will be generated and emailed to ${d.email}. The previous password stops working.`,
    onOk: () => run(() => api.post(`/hospital/doctors/${d.doctor_id}/resend-credentials`)),
  });

  const columns = [
    {
      title: 'Doctor', dataIndex: 'doctor_name', render: (v, d) => (
        <Space>
          <Avatar src={fileUrl(d.profile_image)} icon={<UserOutlined />} style={{ background: '#e6f6f5', color: '#0e9f9a' }} />
          <div><div style={{ fontWeight: 500 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{d.designation_name}</div></div>
        </Space>
      ),
    },
    { title: 'Department', dataIndex: 'department_name' },
    { title: 'Contact', dataIndex: 'email', responsive: ['md'], render: (e, d) => <div><div>{e}</div><div className="muted" style={{ fontSize: 12 }}>{d.mobile_number}</div></div> },
    { title: 'Experience', dataIndex: 'years_of_experience', responsive: ['lg'], width: 110, render: (n) => `${n || 0} yrs` },
    {
      title: 'Fees', dataIndex: 'consultation_charges', responsive: ['lg'], render: (c) => {
        const ch = parseJSON(c, {});
        return <div style={{ fontSize: 12 }}>{APPOINTMENT_TYPES.filter((t) => ch[t.value]).map((t) => <div key={t.value} className="nowrap">{t.label}: {money(ch[t.value])}</div>)}</div>;
      },
    },
    { title: 'Status', dataIndex: 'status_flag', width: 100, render: (s) => <StatusTag status={s ? 'ACTIVE' : 'CANCELLED'}>{s ? 'Active' : 'Inactive'}</StatusTag> },
    {
      title: 'Actions', key: 'a', fixed: 'right', width: 200, render: (_, d) => (
        <Space size={4}>
          <IconAction title="View" icon={<EyeOutlined />} onClick={() => setViewId(d.doctor_id)} />
          <IconAction title="Edit" icon={<EditOutlined />} onClick={() => setForm({ open: true, doctor: d })} />
          <IconAction title="Weekly schedule" icon={<CalendarOutlined />} onClick={() => setSchedule(d)} />
          <IconAction title="Resend credentials" icon={<MailOutlined />} onClick={() => resend(d)} />
          {d.status_flag
            ? <IconAction title="Deactivate" danger icon={<StopOutlined />} onClick={() => toggle(d)} />
            : <IconAction title="Activate" icon={<CheckCircleOutlined style={{ color: '#16a34a' }} />} onClick={() => toggle(d)} />}
        </Space>
      ),
    },
  ];

  return (
    <div className="page">
      <PageHeader title="Doctors" subtitle="Doctors of your hospital, their fees and weekly schedules"
        extra={<>
          <Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setForm({ open: true, doctor: null })}>Add doctor</Button>
        </>} />
      <Card>
        <div className="toolbar">
          <Input.Search allowClear placeholder="Search name, email or mobile" style={{ width: 280 }} onSearch={setSearch} />
          <Select allowClear showSearch optionFilterProp="label" placeholder="All departments" style={{ width: 220 }} value={dept} onChange={setDept}
            options={allDepartments.map((d) => ({ value: d.department_id, label: d.department_name }))} />
        </div>
        <Table rowKey="doctor_id" columns={columns} dataSource={data} loading={loading} scroll={{ x: 1100 }} pagination={{ pageSize: 20, hideOnSinglePage: true, showSizeChanger: false }}
          locale={{ emptyText: <EmptyState text="No doctors found" /> }} />
      </Card>
      <DoctorFormDrawer open={form.open} doctor={form.doctor} onClose={() => setForm({ open: false, doctor: null })} onSaved={reload} />
      <DoctorView id={viewId} onClose={() => setViewId(null)} onEdit={(d) => { setViewId(null); setForm({ open: true, doctor: d }); }} />
      <ScheduleModal doctor={schedule} onClose={() => setSchedule(null)} />
    </div>
  );
}
