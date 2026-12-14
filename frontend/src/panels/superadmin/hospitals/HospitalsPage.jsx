import { useEffect, useState } from 'react';
import { App, Button, Card, Input, Select, Space, Table, Tag, Tooltip } from 'antd';
import { PlusOutlined, EyeOutlined, EditOutlined, StopOutlined, CheckCircleOutlined, MailOutlined, SearchOutlined } from '@ant-design/icons';
import api from '../../../shared/api';
import { API_URL } from '../../../shared/config';
import { PageHeader, IconAction, EmptyState, useFetch, useAction } from '../../../shared/components/common';
import HospitalFormModal from './HospitalFormModal';
import HospitalDrawer from './HospitalDrawer';

const STATUS_OPTIONS = [{ value: '', label: 'All statuses' }, { value: '1', label: 'Active' }, { value: '0', label: 'Inactive' }];

export default function HospitalsPage() {
  const { modal } = App.useApp();
  const { run } = useAction();
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [form, setForm] = useState({ open: false, hospital: null });
  const [viewId, setViewId] = useState(null);

  // debounce server-side search
  useEffect(() => { const t = setTimeout(() => setSearch(searchText.trim()), 350); return () => clearTimeout(t); }, [searchText]);

  const { data, loading, reload } = useFetch(() => api.get('/hospitals', { params: { search: search || undefined, status: status === '' ? undefined : status } }), [search, status], []);

  const toggle = (h) => {
    const active = Number(h.status_flag) === 1;
    modal.confirm({
      title: `${active ? 'Deactivate' : 'Activate'} ${h.hospital_name}?`,
      content: active
        ? 'The hospital will be hidden from patients and its admin, doctors and staff will not be able to log in until it is activated again.'
        : 'The hospital will be visible to patients again and its users can log in.',
      okText: active ? 'Deactivate' : 'Activate',
      okButtonProps: { danger: active },
      onOk: async () => { if (await run(() => api.patch(`/hospitals/${h.hospital_id}/status`, { status_flag: active ? 0 : 1 }))) reload(); },
    });
  };

  const resend = (h) => modal.confirm({
    title: 'Resend admin credentials?',
    content: (
      <div>
        A new temporary password will be generated for <strong>{h.admin_email}</strong> and emailed with the login URL. The current password stops working immediately.
        {import.meta.env.DEV && <div className="muted" style={{ marginTop: 8 }}>Dev: emails appear in the <a href={`${API_URL}/dev/outbox`} target="_blank" rel="noreferrer">dev outbox</a>.</div>}
      </div>
    ),
    okText: 'Resend',
    onOk: () => run(() => api.post(`/hospitals/${h.hospital_id}/resend-credentials`)),
  });

  const columns = [
    {
      title: 'Hospital', dataIndex: 'hospital_name', width: 240,
      render: (v, h) => <div><a onClick={() => setViewId(h.hospital_id)} style={{ fontWeight: 600 }}>{v}</a><div className="muted" style={{ fontSize: 12 }}>{h.contact_number}</div></div>,
    },
    { title: 'City', dataIndex: 'city_name', width: 150, render: (v, h) => <div>{v}<div className="muted" style={{ fontSize: 12 }}>{h.state_name}</div></div> },
    {
      title: 'Admin', dataIndex: 'admin_full_name', width: 220,
      render: (v, h) => <div style={{ minWidth: 0 }}>{v || h.admin_name}<div className="muted" style={{ fontSize: 12, wordBreak: 'break-all' }}>{h.admin_email}</div></div>,
    },
    { title: 'Depts', dataIndex: 'department_count', width: 70, align: 'right' },
    { title: 'Doctors', dataIndex: 'doctor_count', width: 80, align: 'right' },
    { title: 'Staff', dataIndex: 'staff_count', width: 70, align: 'right' },
    { title: 'Appts', dataIndex: 'appointment_count', width: 70, align: 'right' },
    { title: 'Status', dataIndex: 'status_flag', width: 95, render: (v) => (Number(v) ? <Tag color="green">Active</Tag> : <Tag>Inactive</Tag>) },
    {
      title: 'Actions', key: 'a', width: 150, fixed: 'right',
      render: (_, h) => {
        const active = Number(h.status_flag) === 1;
        return (
          <Space size={2}>
            <IconAction title="View details" icon={<EyeOutlined />} onClick={() => setViewId(h.hospital_id)} />
            <IconAction title="Edit" icon={<EditOutlined />} onClick={() => setForm({ open: true, hospital: h })} />
            {active
              ? <IconAction title="Deactivate" danger icon={<StopOutlined />} onClick={() => toggle(h)} />
              : <IconAction title="Activate" icon={<CheckCircleOutlined style={{ color: '#16a34a' }} />} onClick={() => toggle(h)} />}
            <IconAction title="Resend admin credentials" icon={<MailOutlined />} onClick={() => resend(h)} />
          </Space>
        );
      },
    },
  ];

  const viewing = (data || []).find((h) => h.hospital_id === viewId);

  return (
    <div className="page">
      <PageHeader title="Hospitals" subtitle="Onboard hospitals, manage their status and admin access"
        extra={<Button type="primary" icon={<PlusOutlined />} onClick={() => setForm({ open: true, hospital: null })}>Create Hospital</Button>} />
      <Card variant="outlined">
        <div className="toolbar">
          <Input allowClear prefix={<SearchOutlined className="muted" />} placeholder="Search name, city or admin email" value={searchText}
            onChange={(e) => setSearchText(e.target.value)} style={{ width: 300, maxWidth: '100%' }} />
          <Select value={status} onChange={setStatus} options={STATUS_OPTIONS} style={{ width: 150 }} />
          <span className="muted" style={{ marginLeft: 'auto' }}>{(data || []).length} hospital{(data || []).length === 1 ? '' : 's'}</span>
        </div>
        <Table rowKey="hospital_id" size="middle" loading={loading} columns={columns} dataSource={data || []} scroll={{ x: 1150 }}
          pagination={{ defaultPageSize: 10, showSizeChanger: true, hideOnSinglePage: true }} locale={{ emptyText: <EmptyState text="No hospitals found" /> }} />
      </Card>

      <HospitalFormModal open={form.open} hospital={form.hospital} onClose={() => setForm({ open: false, hospital: null })}
        onSaved={() => { setForm({ open: false, hospital: null }); reload(); }} />

      <HospitalDrawer id={viewId} open={!!viewId} onClose={() => setViewId(null)}
        extra={viewing && (
          <Tooltip title="Edit hospital">
            <Button icon={<EditOutlined />} onClick={() => { setViewId(null); setForm({ open: true, hospital: viewing }); }}>Edit</Button>
          </Tooltip>
        )} />
    </div>
  );
}
