import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, App, Button, Skeleton, Switch } from 'antd';
import { LockOutlined, SaveOutlined } from '@ant-design/icons';
import api from '../../../shared/api';
import { parseJSON } from '../../../shared/format';
import { AccTitle } from '../components';

const OPTIONS = [
  ['email', 'Email notifications', 'Booking confirmations, cancellations, reschedules, bills and lab report alerts.'],
  ['appointment_reminders', 'Appointment reminders', 'A reminder email 24 hours before each appointment.'],
  ['sms', 'SMS notifications', 'Text messages for bookings, confirmations, cancellations, reschedules, reminders, bills and lab reports.'],
];

export default function Settings() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [prefs, setPrefs] = useState(null);
  const [mobile, setMobile] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.get('/patients/me/profile').then((r) => {
      const p = parseJSON(r.data.notification_preferences, {}) || {};
      setMobile(r.data.mobile_number || '');
      setPrefs({ email: p.email !== false, appointment_reminders: p.appointment_reminders !== false, sms: !!p.sms });
    }).catch((e) => message.error(e.message));
  }, [message]);
  const save = async () => {
    setBusy(true);
    try { const r = await api.put('/patients/me/notification-preferences', prefs); setPrefs(r.data); message.success('Notification preferences saved'); } catch (e) { message.error(e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <AccTitle title="Notification preferences" subtitle="Choose how we keep you informed about your care." />
      <div className="record-card" style={{ padding: 20 }}>
        {!prefs ? <Skeleton active /> : (
          <>
            {OPTIONS.map(([k, t, d]) => (
              <div key={k}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'center', padding: '14px 0', borderBottom: '1px solid #f1f5f9' }}>
                <div style={{ minWidth: 0 }}><div style={{ fontWeight: 600 }}>{t}</div><div className="muted" style={{ fontSize: 13 }}>{d}</div></div>
                <Switch checked={prefs[k]} onChange={(v) => setPrefs((p) => ({ ...p, [k]: v }))} aria-label={t} />
              </div>
              {k === 'sms' && prefs.sms && (mobile
                ? <div className="muted" style={{ fontSize: 12, padding: '8px 0 0' }}>Messages will be sent to <strong>{mobile}</strong>. You can change this number in your profile.</div>
                : <Alert type="warning" showIcon style={{ marginTop: 10 }} title="Add a mobile number to your profile to receive SMS." action={<Button size="small" onClick={() => navigate('/profile')}>Go to profile</Button>} />)}
              </div>
            ))}
            <div className="muted" style={{ fontSize: 12, marginTop: 12 }}>Important account emails (OTP, password reset) are always sent. Reminder SMS also follow the Appointment reminders switch.</div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <Button type="primary" icon={<SaveOutlined />} loading={busy} onClick={save}>Save preferences</Button>
            </div>
          </>
        )}
      </div>
      <div className="record-card" style={{ padding: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div><div style={{ fontWeight: 600 }}>Password</div><div className="muted" style={{ fontSize: 13 }}>Change the password you use to sign in.</div></div>
        <Button icon={<LockOutlined />} onClick={() => navigate('/change-password')}>Change password</Button>
      </div>
    </>
  );
}
