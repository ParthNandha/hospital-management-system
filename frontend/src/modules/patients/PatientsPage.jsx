import { useState } from 'react';
import { App, Button, Card, Col, DatePicker, Descriptions, Divider, Drawer, Form, Input, Modal, Row, Select, Skeleton, Space, Table, Tabs } from 'antd';
import { CalendarOutlined, EditOutlined, EyeOutlined, UserAddOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '../../shared/api';
import { useAuth, isReceptionist } from '../../shared/auth';
import { IconAction, LocationFields, PageHeader, StatusTag, useAction, useFetch } from '../../shared/components/common';
import { BLOOD_GROUPS, age, fmtDate, fmtDateTime, fmtTime, label } from '../../shared/format';
import BookAppointmentModal from '../appointments/BookAppointmentModal';

const GENDERS = ['Male', 'Female', 'Other'];

/** Walk-in registration / contact edit (Receptionist & Admin) */
export function PatientFormModal({ open, onClose, onSaved, patient }) {
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  const save = async () => {
    const v = await form.validateFields();
    const body = { ...v, date_of_birth: v.date_of_birth?.format('YYYY-MM-DD') };
    const r = await run(() => (patient ? api.put(`/patients/${patient.patient_id}`, body) : api.post('/patients', body)));
    if (r) { onSaved?.(r.data); onClose(); }
  };
  return (
    <Modal open={open} onCancel={onClose} onOk={save} confirmLoading={busy} width={760} destroyOnHidden okText={patient ? 'Save' : 'Register patient'}
      title={patient ? `Edit ${patient.full_name}` : 'Register walk-in patient'}>
      <Form form={form} layout="vertical" preserve={false} initialValues={patient ? { ...patient, date_of_birth: patient.date_of_birth ? dayjs(patient.date_of_birth) : undefined } : {}}>
        {!patient && <div className="muted" style={{ marginBottom: 12 }}>The patient receives login credentials by email and can use the patient portal.</div>}
        <Row gutter={12}>
          <Col xs={24} md={12}><Form.Item name="full_name" label="Full name" rules={[{ required: true }]}><Input /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="email" label="Email" rules={[{ required: true, type: 'email' }]}><Input disabled={!!patient} /></Form.Item></Col>
          <Col xs={24} md={8}><Form.Item name="mobile_number" label="Mobile" rules={[{ required: true }, { pattern: /^[+]?[0-9]{10,15}$/, message: '10–15 digits' }]}><Input /></Form.Item></Col>
          <Col xs={12} md={8}><Form.Item name="gender" label="Gender" rules={[{ required: true }]}><Select options={GENDERS.map((g) => ({ value: g, label: g }))} /></Form.Item></Col>
          <Col xs={12} md={8}><Form.Item name="date_of_birth" label="Date of birth" rules={[{ required: true }]}><DatePicker style={{ width: '100%' }} disabledDate={(d) => d.isAfter(dayjs())} format="DD MMM YYYY" /></Form.Item></Col>
          <Col xs={12} md={8}><Form.Item name="blood_group" label="Blood group"><Select allowClear options={BLOOD_GROUPS.map((g) => ({ value: g, label: g }))} /></Form.Item></Col>
          <Col xs={24} md={16}><Form.Item name="address_line1" label="Address"><Input /></Form.Item></Col>
          <Col xs={24} md={8}><LocationFields form={form} required={false} /></Col>
          <Col xs={12} md={8}><Form.Item name="pincode" label="Pincode"><Input /></Form.Item></Col>
          <Col xs={12} md={8}><Form.Item name="emergency_contact_name" label="Emergency contact"><Input /></Form.Item></Col>
          <Col xs={12} md={8}><Form.Item name="emergency_contact_number" label="Emergency number"><Input /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="allergies" label="Allergies"><Input /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="chronic_conditions" label="Chronic conditions"><Input /></Form.Item></Col>
        </Row>
      </Form>
    </Modal>
  );
}

/** Patient profile + history (medical info visible to doctors/admin/clinical staff of this hospital). */
export function PatientDrawer({ id, open, onClose, onEdit }) {
  const { user } = useAuth();
  const { data: p, loading, reload } = useFetch(() => (id ? api.get(`/patients/${id}`) : Promise.resolve({ data: null })), [id]);
  const { data: history } = useFetch(() => (id ? api.get('/consultations', { params: { patient_id: id } }) : Promise.resolve({ data: [] })), [id], []);
  const [medEdit, setMedEdit] = useState(false);
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  const saveMedical = async () => { const v = await form.validateFields(); if (await run(() => api.put(`/patients/${id}`, v))) { setMedEdit(false); reload(); } };
  return (
    <Drawer open={open} onClose={onClose} size={760} title={p ? `${p.full_name} · #${p.patient_id}` : 'Patient'} destroyOnHidden
      extra={p && onEdit && <Button icon={<EditOutlined />} onClick={() => onEdit(p)}>Edit</Button>}>
      {loading || !p ? <Skeleton active /> : (
        <Tabs items={[
          { key: 'profile', label: 'Profile', children: (
            <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }}>
              <Descriptions.Item label="Email">{p.email}</Descriptions.Item>
              <Descriptions.Item label="Mobile">{p.mobile_number || '—'}</Descriptions.Item>
              <Descriptions.Item label="Gender / Age">{p.gender || '—'} {p.date_of_birth ? `· ${age(p.date_of_birth)} yrs` : ''}</Descriptions.Item>
              <Descriptions.Item label="Blood group">{p.blood_group || '—'}</Descriptions.Item>
              <Descriptions.Item label="Address" span={2}>{[p.address_line1, p.address_line2, p.city_name, p.state_name, p.pincode].filter(Boolean).join(', ') || '—'}</Descriptions.Item>
              <Descriptions.Item label="Emergency contact" span={2}>{p.emergency_contact_name ? `${p.emergency_contact_name} (${p.emergency_contact_number})` : '—'}</Descriptions.Item>
              <Descriptions.Item label="Registered">{fmtDate(p.created_at)} · {label(p.created_by_role)}</Descriptions.Item>
              <Descriptions.Item label="Last visit">{fmtDateTime(p.last_visit)}</Descriptions.Item>
            </Descriptions>
          ) },
          { key: 'medical', label: 'Medical info', children: medEdit ? (
            <Form form={form} layout="vertical" initialValues={p}>
              <Row gutter={12}>
                {['allergies', 'chronic_conditions', 'current_medicines', 'medical_conditions', 'blood_pressure', 'heart_rate', 'oxygen_saturation', 'temperature', 'treatment_period', 'therapists', 'treatment_center', 'ptd', 'therapy_notes'].map((f) => (
                  <Col xs={24} md={12} key={f}><Form.Item name={f} label={label(f === 'ptd' ? 'PTD (treatment details)' : f)}><Input /></Form.Item></Col>
                ))}
              </Row>
              <Space><Button type="primary" loading={busy} onClick={saveMedical}>Save</Button><Button onClick={() => setMedEdit(false)}>Cancel</Button></Space>
            </Form>
          ) : (
            <>
              <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }}>
                <Descriptions.Item label="Allergies" span={2}>{p.allergies || '—'}</Descriptions.Item>
                <Descriptions.Item label="Chronic conditions" span={2}>{p.chronic_conditions || '—'}</Descriptions.Item>
                <Descriptions.Item label="Current medicines" span={2}>{p.current_medicines || '—'}</Descriptions.Item>
                <Descriptions.Item label="Medical conditions" span={2}>{p.medical_conditions || '—'}</Descriptions.Item>
                <Descriptions.Item label="BP">{p.blood_pressure || '—'}</Descriptions.Item>
                <Descriptions.Item label="Heart rate">{p.heart_rate || '—'}</Descriptions.Item>
                <Descriptions.Item label="SpO2">{p.oxygen_saturation || '—'}</Descriptions.Item>
                <Descriptions.Item label="Temperature">{p.temperature || '—'}</Descriptions.Item>
                <Descriptions.Item label="Treatment period">{p.treatment_period || '—'}</Descriptions.Item>
                <Descriptions.Item label="Therapists">{p.therapists || '—'}</Descriptions.Item>
                <Descriptions.Item label="Treatment center">{p.treatment_center || '—'}</Descriptions.Item>
                <Descriptions.Item label="PTD">{p.ptd || '—'}</Descriptions.Item>
                <Descriptions.Item label="Therapy notes" span={2}>{p.therapy_notes || '—'}</Descriptions.Item>
              </Descriptions>
              {user.role === 'DOCTOR' && <Button style={{ marginTop: 12 }} icon={<EditOutlined />} onClick={() => setMedEdit(true)}>Update medical info</Button>}
            </>
          ) },
          { key: 'appointments', label: `Appointments (${p.appointments?.length || 0})`, children: (
            <Table size="small" rowKey="appointment_id" dataSource={p.appointments} pagination={{ pageSize: 8, hideOnSinglePage: true }} scroll={{ x: 560 }}
              columns={[{ title: 'No.', dataIndex: 'appointment_no', render: (v) => <span className="mono" style={{ fontSize: 12 }}>{v}</span> },
                { title: 'Date', dataIndex: 'appointment_date', render: (d, a) => `${fmtDate(d)} ${fmtTime(a.appointment_time)}` },
                { title: 'Doctor', dataIndex: 'doctor_name' }, { title: 'Status', dataIndex: 'appointment_status', render: (s) => <StatusTag status={s} /> }]} />
          ) },
          { key: 'history', label: `Medical history (${history?.length || 0})`, children: (
            <Table size="small" rowKey="consultation_id" dataSource={history} pagination={{ pageSize: 6, hideOnSinglePage: true }} scroll={{ x: 640 }}
              expandable={{ expandedRowRender: (c) => (
                <div>
                  <div><strong>Clinical notes:</strong> {c.clinical_description}</div>
                  {c.medicines?.length > 0 && <div style={{ marginTop: 6 }}><strong>Medicines:</strong> {c.medicines.map((m) => `${m.medicine_name} (${m.frequency}, ${m.duration_days}d)`).join('; ')}</div>}
                  {c.lab_tests?.length > 0 && <div style={{ marginTop: 6 }}><strong>Lab tests:</strong> {c.lab_tests.map((t) => `${t.test_name} – ${label(t.test_status)}`).join('; ')}</div>}
                </div>
              ) }}
              columns={[{ title: 'Date', dataIndex: 'visit_datetime', render: fmtDateTime }, { title: 'Type', dataIndex: 'consultation_type', render: label },
                { title: 'Doctor', dataIndex: 'doctor_name' }, { title: 'Diagnosis', dataIndex: 'diagnosis', render: (d) => d || '—' },
                { title: 'Vitals', render: (_, c) => <span className="muted" style={{ fontSize: 12 }}>BP {c.blood_pressure} · SpO2 {c.spo2} · HR {c.heart_rate}</span> }]} />
          ) },
          { key: 'admissions', label: `Admissions (${p.admissions?.length || 0})`, children: (
            <Table size="small" rowKey="admission_id" dataSource={p.admissions} pagination={false}
              columns={[{ title: 'Admission', dataIndex: 'admission_no' }, { title: 'Admitted', dataIndex: 'admission_datetime', render: fmtDateTime },
                { title: 'Doctor', dataIndex: 'doctor_name' }, { title: 'Status', dataIndex: 'admission_status', render: (s) => <StatusTag status={s} /> }, { title: 'Discharged', dataIndex: 'discharge_datetime', render: fmtDateTime }]} />
          ) },
        ]} />
      )}
      <Divider />
    </Drawer>
  );
}

/** Patients list for Admin, Staff and Doctor panels. */
export default function PatientsPage() {
  const { user } = useAuth();
  const { message } = App.useApp();
  const canRegister = user.role === 'ADMIN' || isReceptionist(user);
  const [search, setSearch] = useState('');
  const [viewId, setViewId] = useState(null);
  const [form, setForm] = useState({ open: false, patient: null });
  const [book, setBook] = useState(null);
  const { data, loading, reload } = useFetch(() => api.get('/patients', { params: { search: search || undefined } }), [search], []);
  return (
    <div className="page">
      <PageHeader title="Patients" subtitle={user.role === 'DOCTOR' ? 'Patients you have treated or who are booked with you' : 'Patients registered at or visiting your hospital'}
        extra={canRegister && <Button type="primary" icon={<UserAddOutlined />} onClick={() => setForm({ open: true, patient: null })}>Register patient</Button>} />
      <Card>
        <div className="toolbar"><Input.Search allowClear placeholder="Search name, email, mobile or patient ID" style={{ width: 340 }} onSearch={setSearch} /></div>
        <Table rowKey="patient_id" loading={loading} dataSource={data} scroll={{ x: 900 }} pagination={{ pageSize: 20, hideOnSinglePage: true }}
          columns={[
            { title: 'ID', dataIndex: 'patient_id', width: 70, render: (v) => `#${v}` },
            { title: 'Name', dataIndex: 'full_name', render: (v, p) => <div><div style={{ fontWeight: 500 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{p.email}</div></div> },
            { title: 'Mobile', dataIndex: 'mobile_number' },
            { title: 'Gender / Age', render: (_, p) => `${p.gender || '—'}${p.date_of_birth ? ` · ${age(p.date_of_birth)}` : ''}` },
            { title: 'Blood', dataIndex: 'blood_group', render: (v) => v || '—' },
            { title: 'Visits', dataIndex: 'appointment_count' },
            { title: 'Profile', dataIndex: 'profile_completed', render: (v) => (v ? <StatusTag status="COMPLETED">Complete</StatusTag> : <StatusTag status="PENDING">Incomplete</StatusTag>) },
            { title: 'Actions', fixed: 'right', width: 130, render: (_, p) => (
              <Space size={4}>
                <IconAction title="View profile & history" icon={<EyeOutlined />} onClick={() => setViewId(p.patient_id)} />
                {canRegister && <IconAction title="Edit contact details" icon={<EditOutlined />} onClick={() => setForm({ open: true, patient: p })} />}
                {canRegister && <IconAction title="Book appointment" icon={<CalendarOutlined />} onClick={() => setBook(p)} />}
              </Space>
            ) },
          ]} />
      </Card>
      <PatientDrawer id={viewId} open={!!viewId} onClose={() => setViewId(null)} onEdit={canRegister ? (p) => setForm({ open: true, patient: p }) : null} />
      <PatientFormModal open={form.open} patient={form.patient} onClose={() => setForm({ open: false, patient: null })} onSaved={() => { reload(); if (!form.patient) message.info('Credentials emailed to the patient'); }} />
      <BookAppointmentModal open={!!book} presetPatient={book} onClose={() => setBook(null)} onBooked={() => {}} />
    </div>
  );
}

