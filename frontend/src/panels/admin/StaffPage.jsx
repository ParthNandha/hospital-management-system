import { useEffect, useState } from 'react';
import { Alert, App, AutoComplete, Avatar, Button, Card, Col, DatePicker, Descriptions, Divider, Drawer, Form, Input, Row, Select, Space, Table, Tag } from 'antd';
import { CheckCircleOutlined, EditOutlined, EyeOutlined, MailOutlined, PlusOutlined, ReloadOutlined, StopOutlined, UserOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api, { toFormData } from '../../shared/api';
import { fileUrl } from '../../shared/config';
import { EmptyState, IconAction, LocationFields, PageHeader, StatusTag, useAction, useFetch } from '../../shared/components/common';
import { BLOOD_GROUPS, fmtDate } from '../../shared/format';
import { GENDERS, ImagePicker, imageSizeRule, MOBILE_RULE, useDeptAndDesignations } from './formBits';

const SHIFTS = ['Morning (07:00-15:00)', 'Evening (15:00-23:00)', 'Night (23:00-07:00)', 'General (09:00-18:00)', '09:00-21:00'].map((s) => ({ value: s }));
const EMPLOYMENT = ['Full-Time', 'Part-Time'].map((e) => ({ value: e, label: e }));

function StaffFormDrawer({ open, staff, onClose, onSaved }) {
  const { modal } = App.useApp();
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  const { departments, designations } = useDeptAndDesignations('STAFF', open);
  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue(staff ? { ...staff, date_of_birth: staff.date_of_birth ? dayjs(staff.date_of_birth) : undefined, profile_image: undefined } : { employment_type: 'Full-Time' });
  }, [open, staff, form]);

  const save = async () => {
    const v = await form.validateFields();
    const body = { ...v, date_of_birth: v.date_of_birth ? v.date_of_birth.format('YYYY-MM-DD') : '' };
    Object.keys(body).forEach((k) => { if (body[k] === undefined || body[k] === null) body[k] = k === 'profile_image' ? undefined : ''; });
    const r = await run(() => (staff ? api.put(`/hospital/staff/${staff.staff_id}`, toFormData(body)) : api.post('/hospital/staff', toFormData(body))), staff ? undefined : false);
    if (!r) return;
    if (!staff) modal.success({ title: 'Staff member created', content: `Login credentials (login URL, email and a temporary password) have been emailed to ${v.email}. A password change is required on first login.` });
    onSaved?.();
    onClose();
  };

  return (
    <Drawer open={open} onClose={onClose} size={760} destroyOnHidden title={staff ? `Edit ${staff.full_name}` : 'Add staff member'}
      extra={<Space><Button onClick={onClose}>Cancel</Button><Button type="primary" loading={busy} onClick={save}>{staff ? 'Save changes' : 'Create staff'}</Button></Space>}>
      {!staff && <Alert type="info" showIcon style={{ marginBottom: 16 }} title="A temporary password is generated automatically and emailed with the Staff panel login link." />}
      <Form form={form} layout="vertical" scrollToFirstError>
        <Form.Item name="profile_image" label="Profile image" rules={[imageSizeRule]}><ImagePicker current={staff?.profile_image} /></Form.Item>
        <Divider titlePlacement="start" plain>Basic & job details</Divider>
        <Row gutter={12}>
          <Col xs={24} md={12}><Form.Item name="full_name" label="Full name" rules={[{ required: true, whitespace: true, message: 'Enter the name' }]}><Input maxLength={150} /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Enter a valid email' }]}><Input maxLength={150} /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="mobile_number" label="Mobile" rules={[{ required: true, message: 'Enter the mobile number' }, MOBILE_RULE]}><Input maxLength={17} /></Form.Item></Col>
          <Col xs={24} md={12}>
            <Form.Item name="department_id" label="Department" rules={[{ required: true, message: 'Select a department' }]}>
              <Select showSearch optionFilterProp="label" placeholder="Select department" options={departments.map((d) => ({ value: d.department_id, label: d.department_name }))} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="designation_id" label="Designation" rules={[{ required: true, message: 'Select a designation' }]} extra="Designation controls Staff panel access (Receptionist, Nurse, Pharmacist, Lab…)">
              <Select showSearch optionFilterProp="label" placeholder="Select designation" options={designations.map((d) => ({ value: d.designation_master_id, label: d.designation_name }))} />
            </Form.Item>
          </Col>
          <Col xs={24} md={6}><Form.Item name="employment_type" label="Employment type"><Select options={EMPLOYMENT} /></Form.Item></Col>
          <Col xs={24} md={6}><Form.Item name="shift_timing" label="Shift timing"><AutoComplete options={SHIFTS} placeholder="e.g. 09:00-18:00" maxLength={50} /></Form.Item></Col>
        </Row>
        <Divider titlePlacement="start" plain>Personal details</Divider>
        <Row gutter={12}>
          <Col xs={24} md={8}><Form.Item name="gender" label="Gender"><Select allowClear options={GENDERS} /></Form.Item></Col>
          <Col xs={24} md={8}><Form.Item name="date_of_birth" label="Date of birth"><DatePicker format="DD MMM YYYY" style={{ width: '100%' }} disabledDate={(d) => d && d.isAfter(dayjs().subtract(16, 'year'))} defaultPickerValue={dayjs().subtract(30, 'year')} /></Form.Item></Col>
          <Col xs={24} md={8}><Form.Item name="blood_group" label="Blood group"><Select allowClear options={BLOOD_GROUPS.map((b) => ({ value: b, label: b }))} /></Form.Item></Col>
          <Col span={24}><Form.Item name="address" label="Address"><Input.TextArea rows={2} maxLength={500} /></Form.Item></Col>
        </Row>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', columnGap: 12 }}>
          <LocationFields form={form} required={false} />
          <Form.Item name="pincode" label="Pincode" rules={[{ pattern: /^[0-9]{4,10}$/, message: 'Invalid pincode' }]}><Input maxLength={10} /></Form.Item>
        </div>
      </Form>
    </Drawer>
  );
}

function StaffView({ staff, onClose, onEdit }) {
  const s = staff;
  return (
    <Drawer open={!!s} onClose={onClose} size={620} destroyOnHidden title="Staff details" extra={s && <Button icon={<EditOutlined />} onClick={() => onEdit(s)}>Edit</Button>}>
      {s && (
        <>
          <Space size={14} style={{ marginBottom: 16 }}>
            <Avatar size={64} src={fileUrl(s.profile_image)} icon={<UserOutlined />} style={{ background: '#e6f6f5', color: '#0e9f9a' }} />
            <div>
              <div style={{ fontSize: 18, fontWeight: 650 }}>{s.full_name}</div>
              <div className="muted">{s.designation_name} · {s.department_name}</div>
              <Space size={4} style={{ marginTop: 4 }}><StatusTag status={s.status_flag ? 'ACTIVE' : 'CANCELLED'}>{s.status_flag ? 'Active' : 'Inactive'}</StatusTag>{s.is_temporary_password ? <Tag color="gold">Temporary password</Tag> : null}</Space>
            </div>
          </Space>
          <Descriptions size="small" bordered column={1}
            items={[
              { key: 'e', label: 'Email', children: s.email },
              { key: 'm', label: 'Mobile', children: s.mobile_number },
              { key: 'sh', label: 'Shift timing', children: s.shift_timing || '—' },
              { key: 'et', label: 'Employment', children: s.employment_type || '—' },
              { key: 'g', label: 'Gender', children: s.gender || '—' },
              { key: 'dob', label: 'Date of birth', children: fmtDate(s.date_of_birth) },
              { key: 'b', label: 'Blood group', children: s.blood_group || '—' },
              { key: 'a', label: 'Address', children: [s.address, s.city_name, s.pincode].filter(Boolean).join(', ') || '—' },
              { key: 'c', label: 'Created on', children: fmtDate(s.created_at) },
            ]} />
        </>
      )}
    </Drawer>
  );
}

export default function StaffPage() {
  const { modal } = App.useApp();
  const { run } = useAction();
  const [search, setSearch] = useState('');
  const [dept, setDept] = useState();
  const [form, setForm] = useState({ open: false, staff: null });
  const [view, setView] = useState(null);
  const { allDepartments } = useDeptAndDesignations('STAFF');
  const { data, loading, reload } = useFetch(() => api.get('/hospital/staff', { params: { search: search || undefined, department_id: dept } }), [search, dept], []);

  const toggle = (s) => {
    const to = s.status_flag ? 0 : 1;
    modal.confirm({
      title: `${to ? 'Activate' : 'Deactivate'} ${s.full_name}?`,
      content: to ? 'The staff member can log in again.' : 'The staff member will no longer be able to log in.',
      okButtonProps: { danger: !to },
      onOk: async () => { if (await run(() => api.patch(`/hospital/staff/${s.staff_id}/status`, { status_flag: to }), `Staff member ${to ? 'activated' : 'deactivated'}`)) reload(); },
    });
  };
  const resend = (s) => modal.confirm({
    title: `Resend login credentials to ${s.full_name}?`,
    content: `A new temporary password will be generated and emailed to ${s.email}. The previous password stops working.`,
    onOk: () => run(() => api.post(`/hospital/staff/${s.staff_id}/resend-credentials`)),
  });

  const columns = [
    {
      title: 'Staff member', dataIndex: 'full_name', render: (v, s) => (
        <Space>
          <Avatar src={fileUrl(s.profile_image)} icon={<UserOutlined />} style={{ background: '#e6f6f5', color: '#0e9f9a' }} />
          <div><div style={{ fontWeight: 500 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{s.designation_name}</div></div>
        </Space>
      ),
    },
    { title: 'Department', dataIndex: 'department_name' },
    { title: 'Contact', dataIndex: 'email', responsive: ['md'], render: (e, s) => <div><div>{e}</div><div className="muted" style={{ fontSize: 12 }}>{s.mobile_number}</div></div> },
    { title: 'Shift', dataIndex: 'shift_timing', responsive: ['lg'], render: (v, s) => <div><div>{v || '—'}</div><div className="muted" style={{ fontSize: 12 }}>{s.employment_type}</div></div> },
    { title: 'Status', dataIndex: 'status_flag', width: 100, render: (s) => <StatusTag status={s ? 'ACTIVE' : 'CANCELLED'}>{s ? 'Active' : 'Inactive'}</StatusTag> },
    {
      title: 'Actions', key: 'a', fixed: 'right', width: 170, render: (_, s) => (
        <Space size={4}>
          <IconAction title="View" icon={<EyeOutlined />} onClick={() => setView(s)} />
          <IconAction title="Edit" icon={<EditOutlined />} onClick={() => setForm({ open: true, staff: s })} />
          <IconAction title="Resend credentials" icon={<MailOutlined />} onClick={() => resend(s)} />
          {s.status_flag
            ? <IconAction title="Deactivate" danger icon={<StopOutlined />} onClick={() => toggle(s)} />
            : <IconAction title="Activate" icon={<CheckCircleOutlined style={{ color: '#16a34a' }} />} onClick={() => toggle(s)} />}
        </Space>
      ),
    },
  ];

  return (
    <div className="page">
      <PageHeader title="Staff" subtitle="Receptionists, nurses, pharmacists, lab technicians and other hospital staff"
        extra={<>
          <Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setForm({ open: true, staff: null })}>Add staff</Button>
        </>} />
      <Card>
        <div className="toolbar">
          <Input.Search allowClear placeholder="Search name, email or mobile" style={{ width: 280 }} onSearch={setSearch} />
          <Select allowClear showSearch optionFilterProp="label" placeholder="All departments" style={{ width: 220 }} value={dept} onChange={setDept}
            options={allDepartments.map((d) => ({ value: d.department_id, label: d.department_name }))} />
        </div>
        <Table rowKey="staff_id" columns={columns} dataSource={data} loading={loading} scroll={{ x: 1000 }} pagination={{ pageSize: 20, hideOnSinglePage: true, showSizeChanger: false }}
          locale={{ emptyText: <EmptyState text="No staff found" /> }} />
      </Card>
      <StaffFormDrawer open={form.open} staff={form.staff} onClose={() => setForm({ open: false, staff: null })} onSaved={reload} />
      <StaffView staff={view} onClose={() => setView(null)} onEdit={(s) => { setView(null); setForm({ open: true, staff: s }); }} />
    </div>
  );
}
