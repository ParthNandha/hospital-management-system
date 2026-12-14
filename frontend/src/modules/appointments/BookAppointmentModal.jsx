import { useEffect, useState } from 'react';
import { Alert, App, DatePicker, Form, Input, Modal, Radio, Select, Space } from 'antd';
import api from '../../shared/api';
import { APPOINTMENT_TYPES, disableOutsideBookingWindow, money, parseJSON } from '../../shared/format';
import SlotPicker from './SlotPicker';

/**
 * Receptionist / Admin books on behalf of a patient: Patient → Department → Doctor → Date → Time → Type → Reason → Payment.
 * presetPatient: { patient_id, full_name } to skip patient search.
 */
export default function BookAppointmentModal({ open, onClose, onBooked, presetPatient }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [patients, setPatients] = useState(presetPatient ? [presetPatient] : []);
  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [busy, setBusy] = useState(false);
  const departmentId = Form.useWatch('department_id', form);
  const doctorId = Form.useWatch('doctor_id', form);
  const date = Form.useWatch('date', form);
  const type = Form.useWatch('appointment_type', form);
  const payment = Form.useWatch('payment_mode', form);

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    if (presetPatient) { setPatients([presetPatient]); form.setFieldsValue({ patient_id: presetPatient.patient_id }); }
    api.get('/hospital/departments', { params: { active: 1 } }).then((r) => setDepartments(r.data));
  }, [open, presetPatient, form]);
  useEffect(() => {
    if (departmentId) api.get('/hospital/doctors', { params: { department_id: departmentId, active: 1 } }).then((r) => setDoctors(r.data));
    else setDoctors([]);
  }, [departmentId]);

  const searchPatients = (q) => {
    if (!q || q.length < 2) return;
    Promise.all([
      api.get('/patients', { params: { search: q } }),
      api.get('/patients', { params: { search: q, lookup: 1 } }),
    ]).then(([a, b]) => {
      const map = new Map();
      [...a.data, ...b.data].forEach((p) => map.set(p.patient_id, p));
      setPatients([...map.values()]);
    });
  };

  const doctor = doctors.find((d) => d.doctor_id === doctorId);
  const fee = doctor ? Number(parseJSON(doctor.consultation_charges, {})[type || 'VISIT_HOSPITAL']) || null : null;

  const submit = async () => {
    const v = await form.validateFields();
    setBusy(true);
    try {
      const r = await api.post('/appointments', {
        patient_id: v.patient_id, doctor_id: v.doctor_id, department_id: v.department_id, appointment_type: v.appointment_type,
        appointment_date: v.date.format('YYYY-MM-DD'), appointment_time: v.time, appointment_reason: v.reason, payment_mode: v.payment_mode, payment_reference: v.payment_reference,
      });
      message.success(`${r.message} (${r.data.appointment_no})`);
      onBooked?.(r.data);
      onClose();
    } catch (e) { message.error(e.message); } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onCancel={onClose} title="Book appointment for a patient" okText="Book appointment" onOk={submit} confirmLoading={busy} width={680} destroyOnHidden>
      <Form form={form} layout="vertical" initialValues={{ appointment_type: 'VISIT_HOSPITAL', payment_mode: 'CASH' }} preserve={false}>
        <Form.Item name="patient_id" label="Patient" rules={[{ required: true }]} extra="Search by name, mobile, email or patient ID. Register new walk-in patients from the Patients page.">
          <Select showSearch filterOption={false} onSearch={searchPatients} placeholder="Type at least 2 characters" disabled={!!presetPatient}
            options={patients.map((p) => ({ value: p.patient_id, label: `${p.full_name} · ${p.mobile_number || p.email} · #${p.patient_id}` }))} />
        </Form.Item>
        <Space.Compact block style={{ gap: 12, display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
          <Form.Item name="department_id" label="Department" rules={[{ required: true }]}>
            <Select placeholder="Select department" options={departments.map((d) => ({ value: d.department_id, label: d.department_name }))} onChange={() => form.setFieldsValue({ doctor_id: undefined, time: undefined })} />
          </Form.Item>
          <Form.Item name="doctor_id" label="Doctor" rules={[{ required: true }]}>
            <Select placeholder="Select doctor" disabled={!departmentId} options={doctors.map((d) => ({ value: d.doctor_id, label: `${d.doctor_name} (${d.designation_name})` }))} onChange={() => form.setFieldsValue({ time: undefined })} />
          </Form.Item>
        </Space.Compact>
        <Form.Item name="date" label="Date" rules={[{ required: true }]}>
          <DatePicker style={{ width: '100%' }} disabledDate={disableOutsideBookingWindow} format="DD MMM YYYY" onChange={() => form.setFieldsValue({ time: undefined })} />
        </Form.Item>
        <Form.Item name="time" label="Available time" rules={[{ required: true, message: 'Select a time slot' }]}>
          <SlotPicker doctorId={doctorId} date={date?.format('YYYY-MM-DD')} />
        </Form.Item>
        <Form.Item name="appointment_type" label="Appointment type" rules={[{ required: true }]}><Radio.Group options={APPOINTMENT_TYPES} optionType="button" /></Form.Item>
        <Form.Item name="reason" label="Reason for visit"><Input.TextArea rows={2} /></Form.Item>
        <Form.Item name="payment_mode" label="Payment mode" rules={[{ required: true }]}>
          <Radio.Group options={[{ value: 'CASH', label: 'Cash (pay at hospital)' }, { value: 'UPI', label: 'UPI / GPay' }]} />
        </Form.Item>
        {payment === 'UPI' && (
          <Form.Item name="payment_reference" label="UPI transaction reference (UTR)" rules={[{ required: true }, { pattern: /^[A-Za-z0-9]{8,35}$/, message: '8–35 letters/digits' }]}><Input /></Form.Item>
        )}
        {fee && <Alert type="info" showIcon title={`Consultation fee: ${money(fee)}`} description="The appointment will be Pending until the doctor confirms it (within 4 hours)." />}
      </Form>
    </Modal>
  );
}
