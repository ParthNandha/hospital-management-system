import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { Alert, App, Button, Card, Col, DatePicker, Divider, Form, Input, Result, Row, Select, Skeleton, Space, Tag } from 'antd';
import { ArrowLeftOutlined, CheckCircleOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { PageHeader, StatusTag, useFetch } from '../../shared/components/common';
import { APPOINTMENT_TYPES, disableOutsideBookingWindow, fmtDate, fmtTime, label } from '../../shared/format';
import { SlotPicker } from '../../modules/appointments';
import { PatientDrawer } from '../../modules/patients';
import PatientSummary from './PatientSummary';
import VitalsFields from './VitalsFields';
import PrescriptionEditor from './PrescriptionEditor';
import LabTestSelect from './LabTestSelect';
import { rxPayload, useClinicalMasters } from './clinicalData';

const REQ = [{ required: true, message: 'This field is required' }];
const followUpDisabled = (d) => disableOutsideBookingWindow(d) || (d && !d.isAfter(dayjs(), 'day'));

/** OPD daily consultation for an In-Progress appointment. Submitting completes the appointment. */
export default function ConsultationPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const [form] = Form.useForm();
  const [history, setHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(null);
  const { data: a, loading } = useFetch(() => api.get(`/appointments/${id}`), [id]);
  const { medicines, labTests, loading: mastersLoading } = useClinicalMasters();
  const fuDate = Form.useWatch('follow_up_date', form);

  useEffect(() => {
    if (a) form.setFieldsValue({ chief_complaint: a.appointment_reason || undefined, follow_up_type: a.appointment_type });
  }, [a, form]);

  const submit = async () => {
    let v;
    try { v = await form.validateFields(); } catch (e) {
      form.scrollToField(e.errorFields?.[0]?.name, { behavior: 'smooth', block: 'center' });
      message.error('Please fill all mandatory fields');
      return;
    }
    const payload = {
      blood_pressure: String(v.blood_pressure).trim(), temperature: v.temperature, spo2: v.spo2, heart_rate: v.heart_rate,
      chief_complaint: v.chief_complaint, diagnosis: v.diagnosis, clinical_description: v.clinical_description, advice: v.advice || undefined,
      lab_test_ids: v.lab_test_ids || [], prescriptions: rxPayload(v.prescriptions), prescription_notes: v.prescription_notes || undefined,
      follow_up: v.follow_up_date ? { date: v.follow_up_date.format('YYYY-MM-DD'), time: v.follow_up_time, notes: v.follow_up_notes || undefined, appointment_type: v.follow_up_type } : undefined,
    };
    modal.confirm({
      title: 'Submit consultation?',
      content: `This saves the consultation${payload.prescriptions.length ? `, ${payload.prescriptions.length} medicine(s)` : ''}${payload.lab_test_ids.length ? `, ${payload.lab_test_ids.length} lab test(s)` : ''}${payload.follow_up ? ' and a confirmed follow-up appointment' : ''}, and marks the appointment as Completed.`,
      okText: 'Submit & complete',
      onOk: async () => {
        setSaving(true);
        try {
          const r = await api.post(`/consultations/appointment/${id}`, payload);
          message.success(r.message || 'Consultation saved');
          setDone({ ...r.data, follow_up: payload.follow_up });
        } catch (e) { message.error(e.message); } finally { setSaving(false); }
      },
    });
  };

  const back = <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/appointments')}>Back to appointments</Button>;
  if (loading) return <div className="page"><Card><Skeleton active /></Card></div>;
  if (!a) return <div className="page"><Result status="404" title="Appointment not found" extra={back} /></div>;

  if (done) {
    return (
      <div className="page">
        <Result status="success" title="Consultation saved & appointment completed"
          subTitle={<>
            {a.appointment_no} · {a.patient_name}
            {done.follow_up && <div style={{ marginTop: 6 }}>Follow-up booked (Confirmed) on {fmtDate(done.follow_up.date)} at {fmtTime(done.follow_up.time)}. The patient has been notified by email.</div>}
          </>}
          extra={[<Button type="primary" key="a" onClick={() => navigate('/appointments')}>Back to appointments</Button>, <Button key="d" onClick={() => navigate('/')}>Dashboard</Button>]} />
      </div>
    );
  }

  const editable = a.appointment_status === 'IN_PROGRESS';
  return (
    <div className="page">
      <PageHeader title="Consultation" subtitle={<span>{a.appointment_no} · {fmtDate(a.appointment_date)} {fmtTime(a.appointment_time)} · {label(a.appointment_type)} <StatusTag status={a.appointment_status} />{a.is_follow_up ? <Tag color="geekblue" style={{ marginLeft: 6 }}>Follow-up</Tag> : null}</span>} extra={back} />
      <PatientSummary patientId={a.patient_id} onHistory={() => setHistory(true)} />
      {!editable ? (
        <Card>
          <Alert type={a.appointment_status === 'COMPLETED' ? 'success' : 'warning'} showIcon
            title={a.appointment_status === 'COMPLETED' ? 'Consultation already submitted for this appointment.' : 'The consultation form is available only when the appointment is In Progress.'}
            description={a.appointment_status === 'CONFIRMED' || a.appointment_status === 'IN_WAITING' ? 'Start the consultation from the Action menu on the appointment (Start consultation), then complete it here.' : undefined} />
        </Card>
      ) : (
        <Form form={form} layout="vertical" scrollToFirstError requiredMark initialValues={{ lab_test_ids: [], prescriptions: [] }}>
          <Card title="1. Clinical details" style={{ marginBottom: 16 }}>
            <VitalsFields />
            <Row gutter={12}>
              <Col xs={24} md={12}>
                <Form.Item name="chief_complaint" label="Chief complaint" rules={REQ}><Input.TextArea rows={2} maxLength={1000} placeholder="Presenting complaint" /></Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="diagnosis" label="Diagnosis" rules={REQ}><Input.TextArea rows={2} maxLength={1000} /></Form.Item>
              </Col>
              <Col xs={24}>
                <Form.Item name="clinical_description" label="Clinical description / examination notes" rules={REQ}><Input.TextArea rows={4} /></Form.Item>
              </Col>
              <Col xs={24}>
                <Form.Item name="advice" label="Advice (optional)"><Input.TextArea rows={2} placeholder="Diet, rest, precautions…" /></Form.Item>
              </Col>
            </Row>
          </Card>

          <Card title="2. Lab / investigation reports" style={{ marginBottom: 16 }}>
            <LabTestSelect form={form} labTests={labTests} loading={mastersLoading} />
          </Card>

          <Card title="3. Medicines / prescription" style={{ marginBottom: 16 }}>
            <PrescriptionEditor form={form} medicines={medicines} loading={mastersLoading} />
            <Form.Item name="prescription_notes" label="Prescription notes (optional)" style={{ marginTop: 14, marginBottom: 0 }}><Input.TextArea rows={2} /></Form.Item>
          </Card>

          <Card title="4. Follow-up (optional)" style={{ marginBottom: 16 }}>
            <Alert type="info" showIcon style={{ marginBottom: 14 }} title="A follow-up is booked as a Confirmed appointment with you. The patient can still reschedule or cancel it." />
            <Row gutter={12}>
              <Col xs={24} md={8}>
                <Form.Item name="follow_up_date" label="Follow-up date" extra="Within the next 3 months">
                  <DatePicker style={{ width: '100%' }} format="DD MMM YYYY" disabledDate={followUpDisabled} onChange={() => form.setFieldValue('follow_up_time', undefined)} />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item name="follow_up_type" label="Follow-up type">
                  <Select options={APPOINTMENT_TYPES} disabled={!fuDate} />
                </Form.Item>
              </Col>
              <Col xs={24}>
                <Form.Item name="follow_up_time" label="Time slot" required={!!fuDate}
                  rules={[{ validator: (_, v) => (form.getFieldValue('follow_up_date') && !v ? Promise.reject(new Error('Select a time slot for the follow-up')) : Promise.resolve()) }]}>
                  <SlotPicker doctorId={a.doctor_id} date={fuDate?.format('YYYY-MM-DD')} />
                </Form.Item>
              </Col>
              <Col xs={24}>
                <Form.Item name="follow_up_notes" label="Follow-up notes"><Input.TextArea rows={2} disabled={!fuDate} placeholder="What to review at the follow-up" /></Form.Item>
              </Col>
            </Row>
          </Card>

          <Divider />
          <Space wrap style={{ justifyContent: 'flex-end', width: '100%' }}>
            <Button onClick={() => navigate('/appointments')}>Cancel</Button>
            <Button type="primary" size="large" icon={<CheckCircleOutlined />} loading={saving} onClick={submit}>Submit consultation & complete</Button>
          </Space>
        </Form>
      )}
      <PatientDrawer id={a.patient_id} open={history} onClose={() => setHistory(false)} />
    </div>
  );
}
