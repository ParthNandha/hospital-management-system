import { useEffect, useState } from 'react';
import { Alert, App, Button, DatePicker, Dropdown, Form, Input, Modal, Select } from 'antd';
import { CalendarOutlined, CheckCircleOutlined, CloseCircleOutlined, DownOutlined, LoginOutlined, MedicineBoxOutlined, PlayCircleOutlined, StopOutlined, HomeOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { disableOutsideBookingWindow, fmtDate, fmtTime, label } from '../../shared/format';
import SlotPicker from './SlotPicker';

const META = {
  CONFIRMED: { text: 'Confirm', icon: <CheckCircleOutlined style={{ color: '#2563eb' }} /> },
  REJECTED: { text: 'Reject', icon: <CloseCircleOutlined style={{ color: '#dc2626' }} />, reason: true },
  CANCELLED: { text: 'Cancel appointment', icon: <StopOutlined style={{ color: '#dc2626' }} />, reason: true, danger: true },
  IN_WAITING: { text: 'Mark In Waiting (patient arrived)', icon: <LoginOutlined style={{ color: '#7c3aed' }} /> },
  IN_PROGRESS: { text: 'Start consultation', icon: <PlayCircleOutlined style={{ color: '#0891b2' }} /> },
  COMPLETED: { text: 'Complete (open consultation)', icon: <MedicineBoxOutlined style={{ color: '#16a34a' }} /> },
  ADMITTED: { text: 'Admit patient', icon: <HomeOutlined style={{ color: '#c026d3' }} /> },
};

export function RescheduleModal({ appointment, open, onClose, onDone }) {
  const { message } = App.useApp();
  const [date, setDate] = useState(null);
  const [time, setTime] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setDate(null); setTime(null); } }, [open]);
  if (!appointment) return null;
  const save = async () => {
    setBusy(true);
    try {
      const r = await api.patch(`/appointments/${appointment.appointment_id}/reschedule`, { appointment_date: date.format('YYYY-MM-DD'), appointment_time: time });
      message.success(r.message);
      onDone?.(r.data);
      onClose();
    } catch (e) { message.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onCancel={onClose} title={`Reschedule ${appointment.appointment_no}`} okText="Reschedule" onOk={save} okButtonProps={{ disabled: !date || !time, loading: busy }} destroyOnHidden width={560}>
      <Alert type="info" showIcon style={{ marginBottom: 14 }} title={`Current: ${fmtDate(appointment.appointment_date)} at ${fmtTime(appointment.appointment_time)} with ${appointment.doctor_name}`} />
      <Form layout="vertical">
        <Form.Item label="New date" required>
          <DatePicker style={{ width: '100%' }} value={date} onChange={(d) => { setDate(d); setTime(null); }} disabledDate={disableOutsideBookingWindow} format="DD MMM YYYY" />
        </Form.Item>
        <Form.Item label="New time slot" required>
          <SlotPicker doctorId={appointment.doctor_id} date={date?.format('YYYY-MM-DD')} value={time} onChange={setTime} exclude={appointment.appointment_id} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

/** Admit from an In-Progress appointment: reason + optional bed (same hospital, available only). */
export function AdmitModal({ appointment, open, onClose, onDone }) {
  const { message } = App.useApp();
  const [beds, setBeds] = useState([]);
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();
  useEffect(() => { if (open) api.get('/hospital/beds', { params: { status: 'AVAILABLE' } }).then((r) => setBeds(r.data)).catch(() => setBeds([])); }, [open]);
  if (!appointment) return null;
  const save = async () => {
    const v = await form.validateFields();
    setBusy(true);
    try {
      const r = await api.post(`/hospital/admissions/from-appointment/${appointment.appointment_id}`, v);
      message.success(`${r.message} (${r.data.admission_no})`);
      onDone?.();
      onClose();
    } catch (e) { message.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onCancel={onClose} title={`Admit ${appointment.patient_name}`} okText="Admit patient" onOk={save} confirmLoading={busy} destroyOnHidden>
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item name="admission_reason" label="Admission reason" rules={[{ required: true }]}><Input.TextArea rows={3} /></Form.Item>
        <Form.Item name="bed_id" label="Assign bed (optional – can be assigned later)">
          <Select allowClear showSearch optionFilterProp="label" placeholder="Select an available bed"
            options={beds.map((b) => ({ value: b.bed_id, label: `${b.department_name} · ${b.ward_name} · ${b.bed_number}` }))} />
        </Form.Item>
        <Form.Item name="notes" label="Notes"><Input.TextArea rows={2} /></Form.Item>
      </Form>
    </Modal>
  );
}

/**
 * Single "Action" dropdown for an appointment. Shows ONLY the valid next statuses for the current
 * user (from the API's allowed_statuses) plus Reschedule when allowed.
 * onComplete(appointment): called for COMPLETED (doctor opens the consultation form).
 */
export default function AppointmentActions({ appointment: a, onChanged, onComplete, size = 'small' }) {
  const { message, modal } = App.useApp();
  const [reschedule, setReschedule] = useState(false);
  const [admit, setAdmit] = useState(false);
  const [reasonFor, setReasonFor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();
  const allowed = a.allowed_statuses || [];
  if (!allowed.length && !a.can_reschedule) return <span className="muted" style={{ fontSize: 12 }}>—</span>;

  const change = async (status, reason) => {
    setBusy(true);
    try {
      const r = await api.patch(`/appointments/${a.appointment_id}/status`, { status, reason });
      message.success(r.message);
      onChanged?.(r.data);
    } catch (e) { message.error(e.message); } finally { setBusy(false); }
  };

  const onSelect = ({ key }) => {
    if (key === 'RESCHEDULE') return setReschedule(true);
    if (key === 'COMPLETED') return onComplete ? onComplete(a) : message.info('Open the consultation to complete this appointment');
    if (key === 'ADMITTED') return setAdmit(true);
    if (META[key]?.reason) { form.resetFields(); return setReasonFor(key); }
    modal.confirm({ title: `${META[key]?.text || label(key)}?`, content: `${a.appointment_no} · ${a.patient_name} · ${fmtDate(a.appointment_date)} ${fmtTime(a.appointment_time)}`, onOk: () => change(key) });
  };

  const items = [
    ...allowed.map((s) => ({ key: s, icon: META[s]?.icon, label: META[s]?.text || label(s), danger: META[s]?.danger })),
    ...(a.can_reschedule ? [{ type: 'divider' }, { key: 'RESCHEDULE', icon: <CalendarOutlined />, label: 'Reschedule' }] : []),
  ];

  return (
    <>
      <Dropdown menu={{ items, onClick: onSelect }} trigger={['click']}>
        <Button size={size} loading={busy}>Action <DownOutlined /></Button>
      </Dropdown>
      <RescheduleModal appointment={a} open={reschedule} onClose={() => setReschedule(false)} onDone={onChanged} />
      <AdmitModal appointment={a} open={admit} onClose={() => setAdmit(false)} onDone={() => onChanged?.()} />
      <Modal open={!!reasonFor} title={META[reasonFor]?.text} onCancel={() => setReasonFor(null)} okText="Submit" okButtonProps={{ danger: true, loading: busy }}
        onOk={async () => { const v = await form.validateFields(); await change(reasonFor, v.reason); setReasonFor(null); }} destroyOnHidden>
        <Form form={form} layout="vertical" preserve={false}>
          <Form.Item name="reason" label="Reason" rules={[{ required: reasonFor === 'REJECTED', message: 'Please give a reason' }]}><Input.TextArea rows={3} /></Form.Item>
        </Form>
      </Modal>
    </>
  );
}

