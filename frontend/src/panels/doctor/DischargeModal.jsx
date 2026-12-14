import { Alert, Form, Input, Modal } from 'antd';
import api from '../../shared/api';
import { useAction } from '../../shared/components/common';

/** Discharge an admitted patient (treating doctor only) with a mandatory discharge summary. */
export default function DischargeModal({ admission, open, onClose, onDone }) {
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  if (!admission) return null;
  const ok = async () => {
    const v = await form.validateFields();
    if (await run(() => api.post(`/hospital/admissions/${admission.admission_id}/discharge`, v))) { onDone?.(); onClose(); }
  };
  return (
    <Modal open={open} onCancel={onClose} onOk={ok} okText="Discharge patient" okButtonProps={{ loading: busy }} destroyOnHidden width={620}
      title={`Discharge ${admission.patient_name} (${admission.admission_no})`}>
      {admission.latest_condition !== 'READY_FOR_DISCHARGE' && (
        <Alert type="warning" showIcon style={{ marginBottom: 12 }} title="The latest round does not mark this patient as Ready for Discharge." />
      )}
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item name="discharge_summary" label="Discharge summary" rules={[{ required: true, message: 'Please enter the discharge summary' }]}>
          <Input.TextArea rows={6} placeholder="Final diagnosis, treatment given, condition at discharge, medicines & follow-up advice" />
        </Form.Item>
      </Form>
      <div className="muted" style={{ fontSize: 12 }}>The bed will be released automatically.</div>
    </Modal>
  );
}
