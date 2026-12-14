import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert, App, Button, Checkbox, Form, Input, Steps, Typography } from 'antd';
import { LockOutlined, MailOutlined, PhoneOutlined, SafetyOutlined, UserOutlined } from '@ant-design/icons';
import api from '../../../shared/api';
import { API_URL } from '../../../shared/config';
import { useAuth } from '../../../shared/auth';
import { ForgotPasswordModal, PASSWORD_RULES } from '../../../shared/components/AuthPages';

/** Where to go after a fresh session: forced password change → complete profile → original target. */
export const afterLoginPath = (session, from) => {
  if (session.mustChangePassword) return '/change-password';
  if (!session.user?.profile_completed) return `/profile?complete=1${from && from !== '/' ? `&next=${encodeURIComponent(from)}` : ''}`;
  return from || '/dashboard';
};

let gsiPromise = null;
const loadGsi = () => {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!gsiPromise) {
    gsiPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = resolve;
      s.onerror = () => { gsiPromise = null; reject(new Error('Could not load Google Sign-In')); };
      document.head.appendChild(s);
    });
  }
  return gsiPromise;
};

/** "Continue with Google" — rendered only when the API exposes a Google client id. */
export function GoogleButton({ from }) {
  const { acceptSession } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const ref = useRef(null);
  const [clientId, setClientId] = useState(null);
  useEffect(() => { api.get('/auth/config').then((r) => setClientId(r.data?.googleClientId || null)).catch(() => {}); }, []);
  useEffect(() => {
    if (!clientId) return;
    let alive = true;
    loadGsi().then(() => {
      if (!alive || !ref.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (resp) => {
          try {
            const r = await api.post('/auth/patient/google', { credential: resp.credential });
            acceptSession(r.data);
            message.success(`Welcome, ${r.data.user?.name || ''}`);
            navigate(afterLoginPath(r.data, from), { replace: true });
          } catch (e) { message.error(e.message); }
        },
      });
      window.google.accounts.id.renderButton(ref.current, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', width: Math.min(ref.current.offsetWidth || 360, 400) });
    }).catch((e) => message.error(e.message));
    return () => { alive = false; };
  }, [clientId, acceptSession, message, navigate, from]);
  if (!clientId) return null;
  return (
    <>
      <div className="or-line">or</div>
      <div ref={ref} style={{ display: 'flex', justifyContent: 'center', minHeight: 44 }} />
    </>
  );
}

export function LoginPage() {
  const { user, login } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from;
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [unverified, setUnverified] = useState(null);
  const [form] = Form.useForm();
  if (user && !user.mustChangePassword) return <Navigate to={from || '/dashboard'} replace />;
  const submit = async (v) => {
    setBusy(true);
    setUnverified(null);
    try {
      const s = await login(v.email.trim(), v.password);
      if (s.mustChangePassword) message.info('Please set a new password to continue');
      navigate(afterLoginPath(s, from), { replace: true });
    } catch (e) {
      if (/verify your email/i.test(e.message)) setUnverified(v.email.trim());
      else message.error(e.message);
    } finally { setBusy(false); }
  };
  return (
    <div className="auth-page">
      <div className="auth-box">
        <h2>Welcome back</h2>
        <Typography.Text type="secondary">Sign in to book appointments and view your health records.</Typography.Text>
        {unverified && (
          <Alert type="warning" showIcon style={{ marginTop: 16 }} title="Your email is not verified yet"
            description={<span>Complete registration by entering the OTP sent to <strong>{unverified}</strong>. <Link to="/register" state={{ verifyEmail: unverified }}>Verify now</Link></span>} />
        )}
        <Form form={form} layout="vertical" onFinish={submit} style={{ marginTop: 20 }} requiredMark={false}>
          <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Enter a valid email' }]}><Input size="large" prefix={<MailOutlined />} placeholder="you@example.com" autoComplete="username" /></Form.Item>
          <Form.Item name="password" label="Password" rules={[{ required: true, message: 'Enter your password' }]}><Input.Password size="large" prefix={<LockOutlined />} autoComplete="current-password" /></Form.Item>
          <div style={{ textAlign: 'right', marginTop: -8, marginBottom: 14 }}><Button type="link" style={{ padding: 0 }} onClick={() => setForgot(true)}>Forgot password?</Button></div>
          <Button type="primary" size="large" htmlType="submit" block loading={busy}>Sign in</Button>
        </Form>
        <GoogleButton from={from} />
        <div style={{ textAlign: 'center', marginTop: 18 }}>New here? <Link to="/register" state={{ from }}>Create an account</Link></div>
        {import.meta.env.DEV && (
          <Alert style={{ marginTop: 16 }} type="info" title="Demo patient" description={<a onClick={() => form.setFieldsValue({ email: 'patient@demo.local', password: 'Patient@123' })}>patient@demo.local / Patient@123</a>} />
        )}
      </div>
      <ForgotPasswordModal open={forgot} onClose={() => setForgot(false)} defaultEmail={form.getFieldValue('email')} />
    </div>
  );
}

const COOLDOWN = 60;

export function RegisterPage() {
  const { user, acceptSession } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from;
  const [step, setStep] = useState(location.state?.verifyEmail ? 1 : 0);
  const [email, setEmail] = useState(location.state?.verifyEmail || '');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(location.state?.verifyEmail ? 0 : COOLDOWN);
  const [otpForm] = Form.useForm();
  const [devOutbox, setDevOutbox] = useState(false);
  useEffect(() => { api.get('/auth/config').then((r) => setDevOutbox(!!r.data?.emailDevOutbox)).catch(() => {}); }, []);

  useEffect(() => {
    if (step !== 1 || wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [step, wait]);

  if (user && step !== 1) return <Navigate to="/dashboard" replace />;

  const register = async (v) => {
    setBusy(true);
    try {
      const r = await api.post('/auth/patient/register', { fullName: v.fullName.trim(), email: v.email.trim(), mobileNumber: v.mobileNumber || undefined, password: v.password });
      message.success(r.message);
      setEmail(v.email.trim().toLowerCase());
      setWait(COOLDOWN);
      setStep(1);
    } catch (e) { message.error(e.message); } finally { setBusy(false); }
  };
  const verify = async (v) => {
    setBusy(true);
    try {
      const r = await api.post('/auth/patient/verify-otp', { email, otp: v.otp.trim() });
      acceptSession(r.data);
      message.success(r.message);
      navigate(afterLoginPath(r.data, from), { replace: true });
    } catch (e) { message.error(e.message); } finally { setBusy(false); }
  };
  const resend = async () => {
    setBusy(true);
    try { const r = await api.post('/auth/patient/resend-otp', { email }); message.success(r.message); setWait(COOLDOWN); otpForm.resetFields(); } catch (e) { message.error(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="auth-page">
      <div className="auth-box" style={{ maxWidth: 500 }}>
        <h2>{step === 0 ? 'Create your account' : 'Verify your email'}</h2>
        <Typography.Text type="secondary">{step === 0 ? 'Register once to book appointments at any hospital on our network.' : 'Enter the 6-digit code we emailed you.'}</Typography.Text>
        <Steps size="small" current={step} style={{ margin: '18px 0 20px' }} items={[{ title: 'Account' }, { title: 'Verify OTP' }, { title: 'Profile' }]} />
        {step === 0 ? (
          <Form layout="vertical" onFinish={register}>
            <Form.Item name="fullName" label="Full name" rules={[{ required: true, whitespace: true, message: 'Enter your full name' }, { max: 150 }]}><Input size="large" prefix={<UserOutlined />} autoComplete="name" /></Form.Item>
            <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Enter a valid email' }]}><Input size="large" prefix={<MailOutlined />} autoComplete="email" /></Form.Item>
            <Form.Item name="mobileNumber" label="Mobile number" rules={[{ required: true, message: 'Enter your mobile number' }, { pattern: /^[+]?[0-9]{10,15}$/, message: 'Enter a valid mobile number (10–15 digits)' }]}>
              <Input size="large" prefix={<PhoneOutlined />} maxLength={16} inputMode="tel" autoComplete="tel" />
            </Form.Item>
            <Form.Item name="password" label="Password" rules={PASSWORD_RULES} extra="At least 8 characters with upper case, lower case, a number and a symbol."><Input.Password size="large" prefix={<LockOutlined />} autoComplete="new-password" /></Form.Item>
            <Form.Item name="confirm" label="Confirm password" dependencies={['password']} rules={[{ required: true, message: 'Confirm your password' }, ({ getFieldValue }) => ({ validator: (_, v) => (!v || v === getFieldValue('password') ? Promise.resolve() : Promise.reject(new Error('Passwords do not match'))) })]}>
              <Input.Password size="large" prefix={<LockOutlined />} autoComplete="new-password" />
            </Form.Item>
            <Form.Item name="agree" valuePropName="checked" rules={[{ validator: (_, v) => (v ? Promise.resolve() : Promise.reject(new Error('Please accept to continue'))) }]}>
              <Checkbox>I agree to share my details with the hospitals I book with.</Checkbox>
            </Form.Item>
            <Button type="primary" size="large" htmlType="submit" block loading={busy}>Send OTP</Button>
            <GoogleButton from={from} />
            <div style={{ textAlign: 'center', marginTop: 18 }}>Already registered? <Link to="/login" state={{ from }}>Sign in</Link></div>
          </Form>
        ) : (
          <Form form={otpForm} layout="vertical" onFinish={verify}>
            <Alert type="info" showIcon style={{ marginBottom: 16 }} title={<span>OTP sent to <strong>{email}</strong>. It is valid for 10 minutes.</span>} />
            {devOutbox && (
              <Alert type="warning" showIcon style={{ marginBottom: 16 }} title="Email delivery is not set up on this server yet"
                description={<span>The OTP email was saved to the development outbox instead of your inbox. <a href={`${API_URL}/dev/outbox`} target="_blank" rel="noreferrer">Open the outbox</a> to see the OTP.</span>} />
            )}
            <Form.Item name="otp" label="OTP" rules={[{ required: true, message: 'Enter the OTP' }, { pattern: /^[0-9]{6}$/, message: 'Enter the 6-digit OTP' }]}>
              <Input.OTP length={6} size="large" formatter={(s) => s.replace(/\D/g, '')} />
            </Form.Item>
            <Button type="primary" size="large" htmlType="submit" block loading={busy} icon={<SafetyOutlined />}>Verify & create account</Button>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 12, flexWrap: 'wrap', gap: 8 }}>
              <Button type="link" style={{ padding: 0 }} onClick={() => setStep(0)}>Change email</Button>
              <Button type="link" style={{ padding: 0 }} disabled={wait > 0 || busy} onClick={resend}>{wait > 0 ? `Resend OTP in ${wait}s` : 'Resend OTP'}</Button>
            </div>
          </Form>
        )}
      </div>
    </div>
  );
}
