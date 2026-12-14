import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, App, Button, DatePicker, Divider, Form, Input, Select, Skeleton, Tag } from 'antd';
import { SaveOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { LocationFields } from '../../../shared/components/common';
import { BLOOD_GROUPS } from '../../../shared/format';
import { AccTitle } from '../components';

const MOBILE = { pattern: /^[+]?[0-9]{10,15}$/, message: 'Enter a valid mobile number (10–15 digits)' };
const req = (msg) => [{ required: true, whitespace: true, message: msg }];
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', columnGap: 16 };
const TEXT_FIELDS = ['full_name', 'mobile_number', 'address_line1', 'address_line2', 'pincode', 'emergency_contact_name', 'emergency_contact_number', 'allergies', 'chronic_conditions', 'current_medicines', 'medical_conditions'];

export default function Profile() {
  const { refresh } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');
  const [form] = Form.useForm();
  const [profile, setProfile] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => api.get('/patients/me/profile').then((r) => {
    setProfile(r.data);
    form.setFieldsValue({ ...r.data, date_of_birth: r.data.date_of_birth ? dayjs(r.data.date_of_birth) : null });
  }).catch((e) => message.error(e.message));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  const save = async (v) => {
    setBusy(true);
    try {
      const body = { ...v, date_of_birth: v.date_of_birth ? v.date_of_birth.format('YYYY-MM-DD') : null };
      if (body.blood_group == null) body.blood_group = '';
      TEXT_FIELDS.forEach((f) => { if (typeof body[f] === 'string') body[f] = body[f].trim(); if (body[f] === undefined) body[f] = ''; });
      const r = await api.put('/patients/me/profile', body);
      const u = await refresh();
      if (r.data?.profile_completed) {
        message.success(r.message || 'Profile saved');
        if (next) navigate(next, { replace: true });
        else if (params.get('complete')) navigate('/dashboard', { replace: true });
      } else message.warning(r.message);
      if (u) load();
    } catch (e) { message.error(e.message); } finally { setBusy(false); }
  };

  if (!profile) return <Skeleton active paragraph={{ rows: 12 }} />;
  const incomplete = !profile.profile_completed;

  return (
    <>
      <AccTitle title="My profile" subtitle={<span>{profile.email} {profile.login_type === 'GOOGLE' && <Tag color="blue">Google account</Tag>}</span>} />
      {(incomplete || params.get('complete')) && (
        <Alert type={incomplete ? 'warning' : 'success'} showIcon style={{ marginBottom: 16 }}
          title={incomplete ? 'Please complete your profile' : 'Your profile is complete'}
          description={incomplete ? 'Fields marked * are required before you can book an appointment.' : 'You can now book appointments.'} />
      )}
      <div className="record-card" style={{ padding: 20 }}>
        <Form form={form} layout="vertical" onFinish={save} scrollToFirstError>
          <div className="section-title">Personal details</div>
          <div style={grid}>
            <Form.Item name="full_name" label="Full name" rules={req('Enter your full name')}><Input maxLength={150} /></Form.Item>
            <Form.Item label="Email"><Input value={profile.email} disabled /></Form.Item>
            <Form.Item name="mobile_number" label="Mobile number" rules={[...req('Enter your mobile number'), MOBILE]}><Input maxLength={16} inputMode="tel" /></Form.Item>
            <Form.Item name="date_of_birth" label="Date of birth" rules={[{ required: true, message: 'Select your date of birth' }]}>
              <DatePicker style={{ width: '100%' }} format="DD MMM YYYY" disabledDate={(d) => d && (d.isAfter(dayjs(), 'day') || d.isBefore(dayjs('1900-01-01')))} />
            </Form.Item>
            <Form.Item name="gender" label="Gender" rules={[{ required: true, message: 'Select gender' }]}>
              <Select options={['Male', 'Female', 'Other'].map((g) => ({ value: g, label: g }))} placeholder="Select" />
            </Form.Item>
            <Form.Item name="blood_group" label="Blood group"><Select allowClear options={BLOOD_GROUPS.map((b) => ({ value: b, label: b }))} placeholder="Select" /></Form.Item>
          </div>

          <Divider />
          <div className="section-title">Address</div>
          <div style={grid}>
            <Form.Item name="address_line1" label="Address line 1" rules={req('Enter your address')} style={{ gridColumn: '1 / -1' }}><Input maxLength={255} placeholder="House no., street" /></Form.Item>
            <Form.Item name="address_line2" label="Address line 2" style={{ gridColumn: '1 / -1' }}><Input maxLength={255} placeholder="Area, landmark (optional)" /></Form.Item>
            <LocationFields form={form} />
            <Form.Item name="pincode" label="Pincode" rules={[...req('Enter pincode'), { pattern: /^[0-9]{4,10}$/, message: 'Enter a valid pincode' }]}><Input maxLength={10} inputMode="numeric" /></Form.Item>
          </div>

          <Divider />
          <div className="section-title">Emergency contact</div>
          <div style={grid}>
            <Form.Item name="emergency_contact_name" label="Contact name"><Input maxLength={150} /></Form.Item>
            <Form.Item name="emergency_contact_number" label="Contact number" rules={[MOBILE]}><Input maxLength={16} inputMode="tel" /></Form.Item>
          </div>

          <Divider />
          <div className="section-title">Medical information</div>
          <div className="muted" style={{ fontSize: 12, marginTop: -6, marginBottom: 12 }}>Shared only with the doctors and authorised staff of hospitals you visit.</div>
          <div style={{ ...grid, gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
            <Form.Item name="allergies" label="Allergies"><Input.TextArea rows={2} maxLength={1000} placeholder="e.g. Penicillin, peanuts" /></Form.Item>
            <Form.Item name="chronic_conditions" label="Chronic conditions"><Input.TextArea rows={2} maxLength={1000} placeholder="e.g. Diabetes, hypertension" /></Form.Item>
            <Form.Item name="current_medicines" label="Current medicines"><Input.TextArea rows={2} maxLength={1000} /></Form.Item>
            <Form.Item name="medical_conditions" label="Other medical conditions"><Input.TextArea rows={2} maxLength={1000} /></Form.Item>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
            <Button onClick={load} disabled={busy}>Reset</Button>
            <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={busy}>{next ? 'Save & continue booking' : 'Save profile'}</Button>
          </div>
        </Form>
      </div>
    </>
  );
}
