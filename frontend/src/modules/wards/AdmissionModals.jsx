import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, App, Button, Col, DatePicker, Form, Input, Modal, Row, Select, Space } from 'antd';
import { UserAddOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '../../shared/api';
import { useAuth, isReceptionist } from '../../shared/auth';
import { useAction } from '../../shared/components/common';
import { PatientFormModal } from '../patients';
import { ADMISSION_TYPES, useAvailableBeds } from './wardsCommon';

/** Patient search: hospital patients by name/mobile/email/ID + exact email/mobile lookup across the platform. */
export function PatientSearchSelect({ value, onChange, extraOption }) {
  const [opts, setOpts] = useState([]);
  const [loading, setLoading] = useState(false);
  const timer = useRef();
  const seq = useRef(0);
  const search = (q) => {
    clearTimeout(timer.current);
    const s = q.trim();
    if (s.length < 2) return;
    timer.current = setTimeout(async () => {
      const my = ++seq.current;
      setLoading(true);
      try {
        const [a, b] = await Promise.all([
          api.get('/patients', { params: { search: s } }).catch(() => ({ data: [] })),
          /@|^\+?\d{8,}$/.test(s) ? api.get('/patients', { params: { search: s, lookup: 1 } }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
        ]);
        if (my !== seq.current) return;
        const m = new Map();
        [...(a.data || []), ...(b.data || [])].forEach((p) => m.set(p.patient_id, p));
        setOpts([...m.values()]);
      } finally { if (my === seq.current) setLoading(false); }
    }, 300);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const options = useMemo(() => {
    const list = opts.map((p) => ({ value: p.patient_id, label: `${p.full_name} · ${p.mobile_number || p.email} (#${p.patient_id})` }));
    if (extraOption && !list.some((o) => o.value === extraOption.value)) list.unshift(extraOption);
    return list;
  }, [opts, extraOption]);
  return (
    <Select showSearch={{ filterOption: false, onSearch: search }} value={value} onChange={onChange} loading={loading} options={options} allowClear
      placeholder="Type name, mobile, email or patient ID" notFoundContent={loading ? 'Searching…' : 'Type at least 2 characters'} />
  );
}

/** Direct admission (emergency / planned) by admin or ward staff. */
export function AdmitPatientModal({ open, onClose, onDone }) {
  const { user } = useAuth();
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  const [doctors, setDoctors] = useState([]);
  const [register, setRegister] = useState(false);
  const [newPatient, setNewPatient] = useState(null);
  const doctorId = Form.useWatch('doctor_id', form);
  const doctor = doctors.find((d) => d.doctor_id === doctorId);
  const { options: bedOptions, loading: bedsLoading } = useAvailableBeds(open, doctor?.department_id);
  const canRegister = user?.role === 'ADMIN' || isReceptionist(user);

  useEffect(() => { if (open) api.get('/hospital/doctors', { params: { active: 1 } }).then((r) => setDoctors(r.data)).catch(() => setDoctors([])); }, [open]);

  const save = async () => {
    const v = await form.validateFields();
    const body = { ...v, admission_datetime: v.admission_datetime ? v.admission_datetime.format('YYYY-MM-DD HH:mm:ss') : undefined };
    const r = await run(() => api.post('/hospital/admissions', body), false);
    if (r) { message.success(`Patient admitted (${r.data?.admission_no || ''})`); onDone?.(r.data); onClose(); }
  };

  return (
    <Modal open={open} onCancel={onClose} onOk={save} confirmLoading={busy} okText="Admit patient" title="Admit patient" width={720} destroyOnHidden>
      <Form form={form} layout="vertical" preserve={false} initialValues={{ admission_type: 'EMERGENCY', admission_datetime: dayjs() }}>
        <Form.Item label="Patient" required extra={canRegister ? <Button type="link" size="small" style={{ padding: 0 }} icon={<UserAddOutlined />} onClick={() => setRegister(true)}>Patient not found? Register a new patient</Button> : 'Search the hospital patient list, or enter an exact mobile/email'}>
          <Form.Item name="patient_id" noStyle rules={[{ required: true, message: 'Select a patient' }]}>
            <PatientSearchSelect extraOption={newPatient} />
          </Form.Item>
        </Form.Item>
        <Row gutter={12}>
          <Col xs={24} sm={14}>
            <Form.Item name="doctor_id" label="Treating doctor" rules={[{ required: true, message: 'Select the treating doctor' }]} extra={doctor ? `Department: ${doctor.department_name}` : null}>
              <Select showSearch optionFilterProp="label" placeholder="Select doctor" onChange={() => form.setFieldsValue({ bed_id: undefined })}
                options={doctors.map((d) => ({ value: d.doctor_id, label: `${d.doctor_name} · ${d.department_name}` }))} />
            </Form.Item>
          </Col>
          <Col xs={24} sm={10}>
            <Form.Item name="admission_type" label="Admission type" rules={[{ required: true }]}><Select options={ADMISSION_TYPES} /></Form.Item>
          </Col>
        </Row>
        <Row gutter={12}>
          <Col xs={24} sm={12}>
            <Form.Item name="admission_datetime" label="Admission date & time" rules={[{ required: true, message: 'Select date & time' }]}>
              <DatePicker showTime={{ format: 'hh:mm A' }} format="DD MMM YYYY, hh:mm A" style={{ width: '100%' }} disabledDate={(d) => d && d.isAfter(dayjs().endOf('day'))} />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item name="bed_id" label="Bed (optional)" extra="Only available beds in active wards are listed">
              <Select allowClear showSearch optionFilterProp="label" loading={bedsLoading} placeholder="Assign later" options={bedOptions} />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="admission_reason" label="Admission reason" rules={[{ required: true, whitespace: true, message: 'Enter the reason for admission' }]}>
          <Input.TextArea rows={3} maxLength={1000} />
        </Form.Item>
        <Form.Item name="notes" label="Notes"><Input.TextArea rows={2} maxLength={1000} /></Form.Item>
      </Form>
      {canRegister && (
        <PatientFormModal open={register} onClose={() => setRegister(false)}
          onSaved={(d) => { if (d?.patient_id) { setNewPatient({ value: d.patient_id, label: `Newly registered patient (#${d.patient_id})` }); form.setFieldsValue({ patient_id: d.patient_id }); } }} />
      )}
    </Modal>
  );
}

/** Assign (no bed yet) or transfer (has bed) an admitted patient to another available bed. */
export function BedAssignModal({ admission, onClose, onDone }) {
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  const { options, loading } = useAvailableBeds(!!admission, admission?.department_id);
  const save = async () => {
    const v = await form.validateFields();
    const r = await run(() => api.patch(`/hospital/admissions/${admission.admission_id}/bed`, v), admission.bed_id ? 'Patient transferred to the new bed' : 'Bed assigned');
    if (r) { onDone?.(); onClose(); }
  };
  const transfer = !!admission?.bed_id;
  return (
    <Modal open={!!admission} onCancel={onClose} onOk={save} confirmLoading={busy} okText={transfer ? 'Transfer' : 'Assign bed'} destroyOnHidden
      title={admission ? `${transfer ? 'Transfer bed' : 'Assign bed'} · ${admission.patient_name}` : ''}>
      {transfer && <Alert type="info" showIcon style={{ marginBottom: 12 }} title={`Currently on ${admission.ward_name} · ${admission.bed_number}. The current bed will be released and become available.`} />}
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item name="bed_id" label="Available bed" rules={[{ required: true, message: 'Select a bed' }]}>
          <Select showSearch optionFilterProp="label" loading={loading} placeholder="Select an available bed" options={options} notFoundContent="No available beds" />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export function DischargeModal({ admission, onClose, onDone }) {
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  const save = async () => {
    const v = await form.validateFields();
    const r = await run(() => api.post(`/hospital/admissions/${admission.admission_id}/discharge`, v));
    if (r) { onDone?.(); onClose(); }
  };
  return (
    <Modal open={!!admission} onCancel={onClose} onOk={save} confirmLoading={busy} okText="Discharge patient" okButtonProps={{ danger: true }} destroyOnHidden
      title={admission ? `Discharge ${admission.patient_name}` : ''}>
      <Space orientation="vertical" style={{ width: '100%' }}>
        <div className="muted">{admission?.admission_no}{admission?.bed_number ? ` · ${admission.ward_name} · ${admission.bed_number} will be released` : ''}</div>
        <Form form={form} layout="vertical" preserve={false}>
          <Form.Item name="discharge_summary" label="Discharge summary" rules={[{ required: true, whitespace: true, message: 'Enter the discharge summary' }]}>
            <Input.TextArea rows={5} maxLength={4000} placeholder="Condition at discharge, treatment given, advice and follow-up" />
          </Form.Item>
        </Form>
      </Space>
    </Modal>
  );
}
