import { useMemo } from 'react';
import { App, Alert, Divider, Form, Input, Modal, Upload } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import api, { toFormData } from '../../../shared/api';
import { fileUrl, API_URL } from '../../../shared/config';
import { parseJSON } from '../../../shared/format';
import { LocationFields, useAction } from '../../../shared/components/common';
import WorkingHoursField, { DEFAULT_HOURS, workingHoursRule } from './WorkingHoursField';

const MAX_IMAGES = 8;
const ACCEPT = '.jpg,.jpeg,.png,.webp';
const grid = (min = 220) => ({ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`, columnGap: 16 });
const req = [{ required: true, whitespace: true, message: 'Required' }];
const MOBILE = { pattern: /^[+]?[0-9\s-]{10,18}$/, message: 'Enter a valid 10–15 digit number' };

const existingFile = (p, i) => ({ uid: `existing-${i}`, name: p.split('/').pop(), status: 'done', url: fileUrl(p), path: p });
const normFiles = (e) => e?.fileList;

/** Create / edit hospital. hospital = null → create */
export default function HospitalFormModal({ open, hospital, onClose, onSaved }) {
  const { message, modal } = App.useApp();
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  const isEdit = !!hospital?.hospital_id;

  const initialValues = useMemo(() => {
    if (!hospital) return { working_hours: DEFAULT_HOURS, hospital_images: [], qr_code: [] };
    return {
      hospital_name: hospital.hospital_name,
      hospital_address: hospital.hospital_address,
      country_id: hospital.country_id,
      state_id: hospital.state_id,
      city_id: hospital.city_id,
      pincode: hospital.pincode,
      contact_number: hospital.contact_number,
      upi_id: hospital.upi_id,
      description: hospital.description,
      // days missing from stored JSON are shown (and saved) as Closed
      working_hours: Object.fromEntries(Object.keys(DEFAULT_HOURS).map((k) => [k, parseJSON(hospital.working_hours, {})[k] || 'Closed'])),
      hospital_images: parseJSON(hospital.hospital_images, []).map(existingFile),
      qr_code: hospital.qr_code ? [existingFile(hospital.qr_code, 'qr')] : [],
    };
  }, [hospital]);

  const beforeUpload = (file) => {
    if (file.size > 5 * 1024 * 1024) { message.error(`${file.name} is larger than 5 MB`); return Upload.LIST_IGNORE; }
    return false; // keep locally, upload with the form
  };

  const submit = async () => {
    const v = await form.validateFields();
    const images = v.hospital_images || [];
    const newImages = images.filter((f) => f.originFileObj).map((f) => f.originFileObj);
    const qrFile = (v.qr_code || []).find((f) => f.originFileObj)?.originFileObj;
    const payload = {
      hospital_name: v.hospital_name.trim(),
      hospital_address: v.hospital_address.trim(),
      country_id: v.country_id,
      state_id: v.state_id,
      city_id: v.city_id,
      pincode: v.pincode.trim(),
      contact_number: v.contact_number.trim(),
      working_hours: v.working_hours,
      upi_id: v.upi_id?.trim() || '',
      description: v.description?.trim() || '',
      hospital_images: newImages.length ? newImages : undefined,
      qr_code: qrFile,
    };
    if (isEdit) payload.existing_images = images.filter((f) => f.path).map((f) => f.path);
    else Object.assign(payload, { admin_name: v.admin_name.trim(), admin_email: v.admin_email.trim().toLowerCase(), admin_mobile: v.admin_mobile.trim() });

    const fd = toFormData(payload);
    const r = await run(() => (isEdit ? api.put(`/hospitals/${hospital.hospital_id}`, fd) : api.post('/hospitals', fd)), isEdit ? 'Hospital updated' : false);
    if (!r) return;
    if (!isEdit) {
      modal.success({
        title: 'Hospital created',
        content: (
          <div>
            <p style={{ marginTop: 0 }}>{r.message || 'Hospital created.'}</p>
            <p>A Hospital Admin account was created for <strong>{payload.admin_email}</strong>. The login URL, email and a temporary password have been emailed. The admin must change the password on first login.</p>
            {import.meta.env.DEV && (
              <p className="muted" style={{ marginBottom: 0 }}>
                Development: view the email in the <a href={`${API_URL}/dev/outbox`} target="_blank" rel="noreferrer">dev outbox</a> ({API_URL}/dev/outbox).
              </p>
            )}
          </div>
        ),
      });
    }
    onSaved?.();
  };

  const imageCount = Form.useWatch('hospital_images', form)?.length || 0;
  const qrCount = Form.useWatch('qr_code', form)?.length || 0;
  const uploadBtn = (text) => <div><PlusOutlined /><div style={{ marginTop: 6, fontSize: 12 }}>{text}</div></div>;

  return (
    <Modal open={open} title={isEdit ? `Edit Hospital – ${hospital.hospital_name}` : 'Create Hospital'} onCancel={onClose} onOk={submit}
      okText={isEdit ? 'Save changes' : 'Create Hospital'} confirmLoading={busy} destroyOnHidden mask={{ closable: false }} width={900}
      styles={{ body: { maxHeight: 'calc(100vh - 220px)', overflowY: 'auto', paddingRight: 6 } }}>
      <Form form={form} layout="vertical" initialValues={initialValues} preserve={false} style={{ marginTop: 12 }}>
        <Divider titlePlacement="start" style={{ marginTop: 0 }}>Hospital details</Divider>
        <div style={grid(260)}>
          <Form.Item name="hospital_name" label="Hospital Name" rules={req}><Input maxLength={200} /></Form.Item>
          <Form.Item name="contact_number" label="Contact Number" rules={[...req, MOBILE]}><Input maxLength={18} inputMode="tel" /></Form.Item>
        </div>
        <Form.Item name="hospital_address" label="Hospital Address" rules={req}><Input.TextArea rows={2} maxLength={500} /></Form.Item>
        <div style={grid(180)}>
          <LocationFields form={form} />
          <Form.Item name="pincode" label="Pincode" rules={[...req, { pattern: /^[0-9]{4,10}$/, message: '4–10 digits' }]}><Input maxLength={10} inputMode="numeric" /></Form.Item>
        </div>
        <Form.Item name="working_hours" label="Working Hours" rules={[workingHoursRule]} required>
          <WorkingHoursField />
        </Form.Item>
        <Form.Item name="description" label="Description"><Input.TextArea rows={2} maxLength={2000} placeholder="Short description shown to patients" /></Form.Item>

        <Divider titlePlacement="start">Images & payment</Divider>
        <Form.Item name="hospital_images" label={`Hospital Images (up to ${MAX_IMAGES})`} valuePropName="fileList" getValueFromEvent={normFiles}
          extra={isEdit ? 'Remove an image with its delete icon; new images are added on save. JPG / PNG / WEBP, max 5 MB each.' : 'JPG / PNG / WEBP, max 5 MB each.'}>
          <Upload listType="picture-card" multiple accept={ACCEPT} beforeUpload={beforeUpload} maxCount={MAX_IMAGES}>
            {imageCount < MAX_IMAGES && uploadBtn('Add images')}
          </Upload>
        </Form.Item>
        <div style={grid(260)}>
          <Form.Item name="qr_code" label="Payment QR Code" valuePropName="fileList" getValueFromEvent={normFiles}
            extra={isEdit && hospital.qr_code ? 'Upload a new image to replace the current QR code.' : 'Single image'}>
            <Upload listType="picture-card" maxCount={1} accept={ACCEPT} beforeUpload={beforeUpload}>
              {qrCount < 1 && uploadBtn('Upload QR')}
            </Upload>
          </Form.Item>
          <Form.Item name="upi_id" label="UPI ID" rules={[{ pattern: /^[\w.-]{2,}@[a-zA-Z]{2,}$/, message: 'Invalid UPI ID (example: hospital@okaxis)' }]}>
            <Input maxLength={100} placeholder="hospital@okaxis" />
          </Form.Item>
        </div>

        {!isEdit && (
          <>
            <Divider titlePlacement="start">Hospital Admin</Divider>
            <Alert type="info" showIcon style={{ marginBottom: 16 }}
              title="An admin account is created automatically. A temporary password and the login URL are emailed to this address; the admin must change the password on first login." />
            <div style={grid(220)}>
              <Form.Item name="admin_name" label="Admin Name" rules={req}><Input maxLength={150} /></Form.Item>
              <Form.Item name="admin_email" label="Admin Email" rules={[...req, { type: 'email', message: 'Invalid email' }]}><Input maxLength={150} /></Form.Item>
              <Form.Item name="admin_mobile" label="Admin Mobile Number" rules={[...req, MOBILE]}><Input maxLength={18} inputMode="tel" /></Form.Item>
            </div>
          </>
        )}
      </Form>
    </Modal>
  );
}
