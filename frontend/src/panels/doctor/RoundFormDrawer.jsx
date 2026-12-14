import { useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { Alert, App, Button, Card, Col, DatePicker, Drawer, Form, Input, Row, Select, Space } from 'antd';
import api from '../../shared/api';
import VitalsFields from './VitalsFields';
import PrescriptionEditor from './PrescriptionEditor';
import LabTestSelect from './LabTestSelect';
import { rxPayload, useClinicalMasters } from './clinicalData';

export const ROUND_TYPES = [
  { value: 'MORNING_ROUND', label: 'Morning Round' },
  { value: 'EVENING_VISIT', label: 'Evening Visit' },
  { value: 'EMERGENCY_REVIEW', label: 'Emergency Review' },
  { value: 'SPECIALIST_REVIEW', label: 'Specialist Review' },
  { value: 'OTHER', label: 'Other' },
];
export const CONDITIONS = [
  { value: 'STABLE', label: 'Stable' },
  { value: 'CRITICAL', label: 'Critical' },
  { value: 'IMPROVING', label: 'Improving' },
  { value: 'READY_FOR_DISCHARGE', label: 'Ready for Discharge' },
];
const REQ = [{ required: true, message: 'This field is required' }];

/** In-patient daily consultation / round (separate from the admission flow). */
export default function RoundFormDrawer({ admission, open, onClose, onSaved }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const { medicines, labTests, loading } = useClinicalMasters();

  useEffect(() => {
    if (open) {
      form.resetFields();
      form.setFieldsValue({ visit_datetime: dayjs(), consultation_type: dayjs().hour() < 14 ? 'MORNING_ROUND' : 'EVENING_VISIT', prescriptions: [], lab_test_ids: [] });
    }
  }, [open, form]);

  const save = async () => {
    let v;
    try { v = await form.validateFields(); } catch (e) {
      form.scrollToField(e.errorFields?.[0]?.name, { behavior: 'smooth', block: 'center' });
      return;
    }
    setSaving(true);
    try {
      const r = await api.post(`/consultations/admission/${admission.admission_id}`, {
        consultation_type: v.consultation_type, visit_datetime: v.visit_datetime.format('YYYY-MM-DD HH:mm:ss'),
        blood_pressure: String(v.blood_pressure).trim(), temperature: v.temperature, spo2: v.spo2, heart_rate: v.heart_rate,
        clinical_description: v.clinical_description, patient_condition: v.patient_condition, diagnosis: v.diagnosis || undefined, advice: v.advice || undefined,
        lab_test_ids: v.lab_test_ids || [], prescriptions: rxPayload(v.prescriptions), prescription_notes: v.prescription_notes || undefined,
      });
      message.success(r.message || 'Daily consultation recorded');
      onSaved?.();
      onClose();
    } catch (e) { message.error(e.message); } finally { setSaving(false); }
  };

  return (
    <Drawer open={open} onClose={onClose} size={880} destroyOnHidden mask={{ closable: false }}
      title={admission ? `Daily round · ${admission.patient_name} (${admission.admission_no})` : 'Daily round'}
      extra={<Space><Button onClick={onClose}>Cancel</Button><Button type="primary" loading={saving} onClick={save}>Save round</Button></Space>}>
      <Form form={form} layout="vertical" requiredMark>
        <Card size="small" title="Visit & clinical details" style={{ marginBottom: 14 }}>
          <Row gutter={12}>
            <Col xs={24} sm={12}>
              <Form.Item name="consultation_type" label="Consultation type" rules={REQ}><Select options={ROUND_TYPES} /></Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="visit_datetime" label="Visit date / time"
                rules={[...REQ, { validator: (_, v) => (v && v.isAfter(dayjs().add(5, 'minute')) ? Promise.reject(new Error('Visit time cannot be in the future')) : Promise.resolve()) }]}>
                <DatePicker showTime={{ format: 'hh:mm A', use12Hours: true }} format="DD MMM YYYY, hh:mm A" style={{ width: '100%' }}
                  disabledDate={(d) => d && (d.isAfter(dayjs(), 'day') || (admission?.admission_datetime && d.isBefore(dayjs(String(admission.admission_datetime).replace(' ', 'T')), 'day')))} />
              </Form.Item>
            </Col>
          </Row>
          <VitalsFields />
          <Row gutter={12}>
            <Col xs={24} sm={12}>
              <Form.Item name="patient_condition" label="Patient condition" rules={REQ}><Select options={CONDITIONS} placeholder="Select condition" /></Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="diagnosis" label="Diagnosis / impression (optional)"><Input maxLength={500} /></Form.Item>
            </Col>
            <Col xs={24}>
              <Form.Item name="clinical_description" label="Clinical description" rules={REQ}><Input.TextArea rows={4} /></Form.Item>
            </Col>
            <Col xs={24}>
              <Form.Item name="advice" label="Advice / instructions for nursing (optional)" style={{ marginBottom: 0 }}><Input.TextArea rows={2} /></Form.Item>
            </Col>
          </Row>
        </Card>
        <Card size="small" title="Lab / investigation (optional)" style={{ marginBottom: 14 }}>
          <LabTestSelect form={form} labTests={labTests} loading={loading} />
        </Card>
        <Card size="small" title="Daily prescription (optional)">
          <Alert type="info" showIcon style={{ marginBottom: 12 }} title="Only active, in-stock and non-expired medicines from the hospital inventory can be prescribed." />
          <PrescriptionEditor form={form} medicines={medicines} loading={loading} />
          <Form.Item name="prescription_notes" label="Prescription notes" style={{ marginTop: 14, marginBottom: 0 }}><Input.TextArea rows={2} /></Form.Item>
        </Card>
      </Form>
    </Drawer>
  );
}
