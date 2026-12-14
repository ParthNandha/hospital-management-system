import { useEffect } from 'react';
import { Alert, App, Button, Col, DatePicker, Divider, Drawer, Form, Input, InputNumber, Row, Select, Space } from 'antd';
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api, { toFormData } from '../../shared/api';
import { LocationFields, useAction } from '../../shared/components/common';
import { APPOINTMENT_TYPES, BLOOD_GROUPS, parseJSON } from '../../shared/format';
import { GENDERS, ImagePicker, imageSizeRule, MOBILE_RULE, useDeptAndDesignations } from './formBits';

const SLOT_OPTIONS = [10, 15, 20, 30, 45, 60].map((m) => ({ value: m, label: `${m} minutes` }));
const LANGUAGES = ['English', 'Hindi', 'Gujarati', 'Marathi', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Bengali', 'Punjabi', 'Urdu'].map((l) => ({ value: l, label: l }));

const toInitial = (d) => (d ? {
  ...d,
  date_of_birth: d.date_of_birth ? dayjs(d.date_of_birth) : undefined,
  education: parseJSON(d.education, []),
  languages_spoken: parseJSON(d.languages_spoken, []),
  consultation_charges: parseJSON(d.consultation_charges, {}),
  profile_image: undefined,
} : { slot_duration_minutes: 15, education: [{}], languages_spoken: ['English'], consultation_charges: {} });

/** Create / edit doctor (multipart). doctor = null → create. */
export default function DoctorFormDrawer({ open, doctor, onClose, onSaved }) {
  const { modal } = App.useApp();
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  const { departments, designations } = useDeptAndDesignations('DOCTOR', open);

  useEffect(() => { if (open) { form.resetFields(); form.setFieldsValue(toInitial(doctor)); } }, [open, doctor, form]);

  const save = async () => {
    const v = await form.validateFields();
    const charges = {};
    APPOINTMENT_TYPES.forEach(({ value }) => { const n = v.consultation_charges?.[value]; if (n !== undefined && n !== null && n !== '') charges[value] = Number(n); });
    if (!Object.keys(charges).length) {
      form.setFields([{ name: ['consultation_charges', 'VISIT_HOSPITAL'], errors: ['Enter at least one consultation charge'] }]);
      form.scrollToField(['consultation_charges', 'VISIT_HOSPITAL']);
      return;
    }
    const body = {
      ...v,
      date_of_birth: v.date_of_birth ? v.date_of_birth.format('YYYY-MM-DD') : '',
      education: (v.education || []).filter((e) => e && (e.degree || e.institute)),
      consultation_charges: charges,
      languages_spoken: v.languages_spoken || [],
    };
    Object.keys(body).forEach((k) => { if (body[k] === undefined || body[k] === null) body[k] = k === 'profile_image' ? undefined : ''; });
    const r = await run(() => (doctor ? api.put(`/hospital/doctors/${doctor.doctor_id}`, toFormData(body)) : api.post('/hospital/doctors', toFormData(body))), doctor ? undefined : false);
    if (!r) return;
    if (!doctor) {
      modal.success({ title: 'Doctor created', content: `Login credentials (login URL, email and a temporary password) have been emailed to ${v.email}. The doctor must change the password on first login. A default weekly schedule was created — adjust it from the Schedule action.` });
    }
    onSaved?.();
    onClose();
  };

  return (
    <Drawer open={open} onClose={onClose} size={820} destroyOnHidden title={doctor ? `Edit ${doctor.doctor_name}` : 'Add doctor'}
      extra={<Space><Button onClick={onClose}>Cancel</Button><Button type="primary" loading={busy} onClick={save}>{doctor ? 'Save changes' : 'Create doctor'}</Button></Space>}>
      {!doctor && <Alert type="info" showIcon style={{ marginBottom: 16 }} title="A temporary password is generated automatically and emailed to the doctor with the login link." />}
      <Form form={form} layout="vertical" scrollToFirstError>
        <Form.Item name="profile_image" label="Profile image" rules={[imageSizeRule]}><ImagePicker current={doctor?.profile_image} /></Form.Item>
        <Divider titlePlacement="start" plain>Basic & professional details</Divider>
        <Row gutter={12}>
          <Col xs={24} md={12}><Form.Item name="doctor_name" label="Full name" rules={[{ required: true, whitespace: true, message: 'Enter the doctor name' }]}><Input maxLength={150} placeholder="Dr. Firstname Lastname" /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Enter a valid email' }]}><Input maxLength={150} /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="mobile_number" label="Mobile" rules={[{ required: true, message: 'Enter the mobile number' }, MOBILE_RULE]}><Input maxLength={17} /></Form.Item></Col>
          <Col xs={24} md={12}>
            <Form.Item name="department_id" label="Department" rules={[{ required: true, message: 'Select a department' }]} extra={!departments.length ? 'Add departments to your hospital first' : null}>
              <Select showSearch optionFilterProp="label" placeholder="Select department" options={departments.map((d) => ({ value: d.department_id, label: d.department_name }))} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="designation_id" label="Designation" rules={[{ required: true, message: 'Select a designation' }]}>
              <Select showSearch optionFilterProp="label" placeholder="Select designation" options={designations.map((d) => ({ value: d.designation_master_id, label: d.designation_name }))} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}><Form.Item name="medical_licence_number" label="Medical licence number" rules={[{ required: true, whitespace: true, message: 'Enter the licence number' }]}><Input maxLength={100} /></Form.Item></Col>
          <Col xs={12} md={6}><Form.Item name="years_of_experience" label="Experience (years)"><InputNumber min={0} max={70} precision={0} style={{ width: '100%' }} /></Form.Item></Col>
          <Col xs={12} md={6}><Form.Item name="slot_duration_minutes" label="Slot duration" rules={[{ required: true }]}><Select options={SLOT_OPTIONS} /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="languages_spoken" label="Languages spoken"><Select mode="tags" options={LANGUAGES} placeholder="Select or type languages" tokenSeparators={[',']} /></Form.Item></Col>
        </Row>

        <Divider titlePlacement="start" plain>Consultation charges (per appointment type)</Divider>
        <div>
          <Row gutter={12}>
            {APPOINTMENT_TYPES.map((t) => (
              <Col xs={24} md={8} key={t.value}>
                <Form.Item name={['consultation_charges', t.value]} label={t.label}>
                  <InputNumber min={1} max={1000000} precision={2} prefix="₹" style={{ width: '100%' }} placeholder="Not offered" />
                </Form.Item>
              </Col>
            ))}
          </Row>
        </div>

        <Divider titlePlacement="start" plain>Education</Divider>
        <Form.List name="education">
          {(fields, { add, remove }) => (
            <>
              {fields.map(({ key, name }) => (
                <Row gutter={8} key={key} align="top">
                  <Col xs={24} md={8}><Form.Item name={[name, 'degree']} rules={[{ required: true, message: 'Degree' }]}><Input placeholder="Degree (e.g. MBBS)" /></Form.Item></Col>
                  <Col xs={24} md={10}><Form.Item name={[name, 'institute']} rules={[{ required: true, message: 'Institute' }]}><Input placeholder="Institute / University" /></Form.Item></Col>
                  <Col xs={18} md={4}><Form.Item name={[name, 'year']}><InputNumber min={1950} max={dayjs().year()} precision={0} placeholder="Year" style={{ width: '100%' }} /></Form.Item></Col>
                  <Col xs={6} md={2}><Button type="text" danger icon={<MinusCircleOutlined />} onClick={() => remove(name)} aria-label="Remove education row" /></Col>
                </Row>
              ))}
              <Button type="dashed" icon={<PlusOutlined />} onClick={() => add({})} block>Add qualification</Button>
            </>
          )}
        </Form.List>

        <Divider titlePlacement="start" plain>Personal details</Divider>
        <Row gutter={12}>
          <Col xs={24} md={8}><Form.Item name="gender" label="Gender"><Select allowClear options={GENDERS} /></Form.Item></Col>
          <Col xs={24} md={8}><Form.Item name="date_of_birth" label="Date of birth"><DatePicker format="DD MMM YYYY" style={{ width: '100%' }} disabledDate={(d) => d && d.isAfter(dayjs().subtract(18, 'year'))} defaultPickerValue={dayjs().subtract(35, 'year')} /></Form.Item></Col>
          <Col xs={24} md={8}><Form.Item name="blood_group" label="Blood group"><Select allowClear options={BLOOD_GROUPS.map((b) => ({ value: b, label: b }))} /></Form.Item></Col>
          <Col span={24}><Form.Item name="bio" label="Bio"><Input.TextArea rows={3} maxLength={2000} showCount placeholder="Short professional summary shown to patients" /></Form.Item></Col>
        </Row>

        <Divider titlePlacement="start" plain>Address</Divider>
        <Row gutter={12}>
          <Col xs={24} md={12}><Form.Item name="address_line1" label="Address line 1"><Input maxLength={255} /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="address_line2" label="Address line 2"><Input maxLength={255} /></Form.Item></Col>
        </Row>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', columnGap: 12 }}>
          <LocationFields form={form} required={false} />
          <Form.Item name="pincode" label="Pincode" rules={[{ pattern: /^[0-9]{4,10}$/, message: 'Invalid pincode' }]}><Input maxLength={10} /></Form.Item>
        </div>
      </Form>
    </Drawer>
  );
}
