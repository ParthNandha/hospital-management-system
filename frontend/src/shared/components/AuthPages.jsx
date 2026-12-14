import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert, App, Button, Card, Form, Input, Modal, Steps, Typography } from 'antd';
import { LockOutlined, MailOutlined, SafetyOutlined } from '@ant-design/icons';
import api from '../api';
import { useAuth } from '../auth';
import { CURRENT, ROLE } from '../config';

export const PASSWORD_RULES = [
  { required: true, message: 'Please enter a password' },
  { pattern: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/, message: 'Min 8 characters with upper case, lower case, number and symbol' },
];

const HERO = {
  SUPER_ADMIN: ['Platform administration', 'Onboard hospitals, maintain master data and monitor the whole network from one place.'],
  ADMIN: ['Run your hospital smoothly', 'Departments, doctors, staff, wards, pharmacy and appointments — all in one light, simple panel.'],
  DOCTOR: ['Your consultations, organised', "Today's appointments, patient history, prescriptions and in-patient rounds at a glance."],
  STAFF: ['Front desk to pharmacy', 'Check-in patients, manage queues, bills, lab reports and medicine dispensing.'],
  PATIENT: ['Care that fits your schedule', 'Find hospitals and doctors, book appointments and keep all your records in one place.'],
};

/** Forgot password: request OTP → enter OTP + new password */
export function ForgotPasswordModal({ open, onClose, defaultEmail }) {
  const { message } = App.useApp();
  const [step, setStep] = useState(0);
  const [email, setEmail] = useState(defaultEmail || '');
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();
  const close = () => { setStep(0); form.resetFields(); onClose(); };
  const send = async (v) => {
    setBusy(true);
    try { const r = await api.post('/auth/forgot-password', { role: ROLE, email: v.email }); setEmail(v.email); message.success(r.message); setStep(1); } catch (e) { message.error(e.message); } finally { setBusy(false); }
  };
  const reset = async (v) => {
    setBusy(true);
    try { const r = await api.post('/auth/reset-password', { role: ROLE, email, otp: v.otp, newPassword: v.password }); message.success(r.message); close(); } catch (e) { message.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onCancel={close} footer={null} title="Reset your password" destroyOnHidden>
      <Steps size="small" current={step} items={[{ title: 'Email' }, { title: 'OTP & new password' }]} style={{ margin: '8px 0 20px' }} />
      {step === 0 ? (
        <Form layout="vertical" onFinish={send} initialValues={{ email: defaultEmail }}>
          <Form.Item name="email" label="Registered email" rules={[{ required: true, type: 'email' }]}><Input prefix={<MailOutlined />} /></Form.Item>
          <Button type="primary" htmlType="submit" block loading={busy}>Send OTP</Button>
        </Form>
      ) : (
        <Form form={form} layout="vertical" onFinish={reset}>
          <Alert type="info" showIcon title={`An OTP was sent to ${email}. It is valid for 10 minutes.`} style={{ marginBottom: 14 }} />
          <Form.Item name="otp" label="OTP" rules={[{ required: true, len: 6, message: 'Enter the 6-digit OTP' }]}><Input prefix={<SafetyOutlined />} maxLength={6} /></Form.Item>
          <Form.Item name="password" label="New password" rules={PASSWORD_RULES}><Input.Password prefix={<LockOutlined />} /></Form.Item>
          <Form.Item name="confirm" label="Confirm password" dependencies={['password']} rules={[{ required: true }, ({ getFieldValue }) => ({ validator: (_, v) => (v === getFieldValue('password') ? Promise.resolve() : Promise.reject(new Error('Passwords do not match'))) })]}>
            <Input.Password prefix={<LockOutlined />} />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={busy}>Reset password</Button>
          <Button type="link" block onClick={() => setStep(0)}>Resend OTP</Button>
        </Form>
      )}
    </Modal>
  );
}

export function LoginPage({ footer, demo }) {
  const { user, login } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [form] = Form.useForm();
  if (user && !user.mustChangePassword) return <Navigate to={location.state?.from || '/'} replace />;
  const submit = async (v) => {
    setBusy(true);
    try {
      const s = await login(v.email.trim(), v.password);
      if (s.mustChangePassword) { message.info('Please set a new password to continue'); navigate('/change-password'); } else navigate(location.state?.from || '/');
    } catch (e) { message.error(e.message); } finally { setBusy(false); }
  };
  const [h, p] = HERO[ROLE];
  return (
    <div className="auth-wrap">
      <div className="auth-hero">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="brand-logo" style={{ background: 'rgba(255,255,255,.2)' }}>+</div>
          <div><div style={{ fontWeight: 700 }}>{CURRENT.title}</div><div style={{ opacity: 0.85, fontSize: 13 }}>{CURRENT.subtitle}</div></div>
        </div>
        <div><h2>{h}</h2><p>{p}</p></div>
        <div style={{ opacity: 0.75, fontSize: 13 }}>Secure role-based access · Hospital-level data isolation</div>
      </div>
      <div className="auth-form">
        <Card className="auth-card" variant="borderless">
          <Typography.Title level={3} style={{ marginBottom: 4 }}>Sign in</Typography.Title>
          <Typography.Text type="secondary">{CURRENT.subtitle} login</Typography.Text>
          <Form form={form} layout="vertical" onFinish={submit} style={{ marginTop: 22 }} requiredMark={false}>
            <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Enter a valid email' }]}><Input size="large" prefix={<MailOutlined />} placeholder="you@example.com" autoComplete="username" /></Form.Item>
            <Form.Item name="password" label="Password" rules={[{ required: true }]}><Input.Password size="large" prefix={<LockOutlined />} autoComplete="current-password" /></Form.Item>
            <div style={{ textAlign: 'right', marginTop: -8, marginBottom: 14 }}><Button type="link" style={{ padding: 0 }} onClick={() => setForgot(true)}>Forgot password?</Button></div>
            <Button type="primary" size="large" htmlType="submit" block loading={busy}>Sign in</Button>
          </Form>
          {footer}
          {demo && import.meta.env.DEV && (
            <Alert style={{ marginTop: 18 }} type="info" title="Demo accounts" description={<div style={{ fontSize: 12 }}>{demo.map(([e, pw]) => <div key={e}><a onClick={() => form.setFieldsValue({ email: e, password: pw })}>{e}</a> / <span className="mono">{pw}</span></div>)}</div>} />
          )}
        </Card>
      </div>
      <ForgotPasswordModal open={forgot} onClose={() => setForgot(false)} defaultEmail={form.getFieldValue('email')} />
    </div>
  );
}

/** Mandatory on first login (temporary password) and also reachable voluntarily. */
export function ChangePasswordPage({ homePath = '/' }) {
  const { user, loading, acceptSession, logout } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  const forced = !!(user.mustChangePassword || user.is_temporary_password);
  const submit = async (v) => {
    setBusy(true);
    try {
      const r = await api.post('/auth/change-password', { currentPassword: v.current, newPassword: v.password });
      acceptSession(r.data);
      message.success('Password updated successfully');
      navigate(homePath, { replace: true });
    } catch (e) { message.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div style={{ minHeight: forced ? '100vh' : 'auto', display: 'grid', placeItems: 'center', padding: 24 }}>
      <Card style={{ width: '100%', maxWidth: 440 }}>
        <Typography.Title level={4} style={{ marginTop: 0 }}>{forced ? 'Set a new password' : 'Change password'}</Typography.Title>
        {forced && <Alert type="warning" showIcon style={{ marginBottom: 16 }} title="You signed in with a temporary password. For security, you must set a new password before continuing." />}
        <Form layout="vertical" onFinish={submit} requiredMark={false}>
          <Form.Item name="current" label={forced ? 'Temporary password' : 'Current password'} rules={[{ required: true }]}><Input.Password prefix={<LockOutlined />} /></Form.Item>
          <Form.Item name="password" label="New password" rules={PASSWORD_RULES} extra="At least 8 characters with upper case, lower case, a number and a symbol."><Input.Password prefix={<LockOutlined />} /></Form.Item>
          <Form.Item name="confirm" label="Confirm new password" dependencies={['password']} rules={[{ required: true }, ({ getFieldValue }) => ({ validator: (_, v) => (v === getFieldValue('password') ? Promise.resolve() : Promise.reject(new Error('Passwords do not match'))) })]}>
            <Input.Password prefix={<LockOutlined />} />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={busy}>Update password</Button>
          {forced ? <Button type="link" block onClick={() => { logout(); navigate('/login'); }}>Sign out</Button> : <Link to={homePath}><Button type="link" block>Cancel</Button></Link>}
        </Form>
      </Card>
    </div>
  );
}
