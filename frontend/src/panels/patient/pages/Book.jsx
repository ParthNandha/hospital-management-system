import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, App, Button, DatePicker, Form, Grid, Input, Progress, Result, Skeleton, Steps, Tag, Typography } from 'antd';
import {
  ArrowLeftOutlined, ArrowRightOutlined, BankOutlined, CheckCircleOutlined, CreditCardOutlined, EnvironmentOutlined, MobileOutlined, SearchOutlined, WalletOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { fileUrl } from '../../../shared/config';
import { APPOINTMENT_TYPES, fmtDate, fmtTime, label, money } from '../../../shared/format';
import { EmptyState } from '../../../shared/components/common';
import { SlotPicker } from '../../../modules/appointments';
import { DoctorAvatar, PageBanner, feeFor, minFee } from '../components';
import { doctorDateFilter } from './DoctorProfile';

const STEPS = ['Hospital', 'Department', 'Doctor', 'Date & time', 'Appointment', 'Payment', 'Review'];
const UTR_RE = /^[A-Za-z0-9]{8,35}$/;
const num = (v) => (v ? Number(v) : null);

function Choice({ on, disabled, onClick, children }) {
  return (
    <div className={`choice${on ? ' on' : ''}`} role="button" tabIndex={disabled ? -1 : 0} aria-pressed={on}
      style={disabled ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
      onClick={disabled ? undefined : onClick} onKeyDown={(e) => !disabled && e.key === 'Enter' && onClick()}>
      {children}
    </div>
  );
}

/** Protected wrapper: login → (forced password change) → complete profile → wizard. */
export default function BookPage() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="container" style={{ padding: 30 }}><Skeleton active /></div>;
  const here = location.pathname + location.search;
  if (!user) return <Navigate to="/login" replace state={{ from: here }} />;
  if (user.mustChangePassword || user.is_temporary_password) return <Navigate to="/change-password" replace />;
  if (!user.profile_completed) return <Navigate to={`/profile?complete=1&next=${encodeURIComponent(here)}`} replace />;
  return <BookWizard />;
}

function BookWizard() {
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const [params] = useSearchParams();
  const init = {
    hospital: num(params.get('hospital')), department: num(params.get('department')), doctor: num(params.get('doctor')),
    date: params.get('date') && dayjs(params.get('date')).isValid() ? dayjs(params.get('date')) : null, time: params.get('time') || null,
  };
  const [hospitalId, setHospitalId] = useState(init.hospital);
  const [departmentId, setDepartmentId] = useState(init.department);
  const [doctorId, setDoctorId] = useState(init.doctor);
  const [date, setDate] = useState(init.date);
  const [time, setTime] = useState(init.time);
  const [type, setType] = useState('VISIT_HOSPITAL');
  const [reason, setReason] = useState('');
  const [payMode, setPayMode] = useState(null);
  const [utr, setUtr] = useState('');
  const [step, setStep] = useState(init.doctor ? (init.date && init.time ? 4 : 3) : init.department ? 2 : init.hospital ? 1 : 0);
  const [hospitals, setHospitals] = useState(null);
  const [hq, setHq] = useState('');
  const [hospital, setHospital] = useState(null);
  const [doctor, setDoctor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [slotKey, setSlotKey] = useState(0);
  const [done, setDone] = useState(null);

  useEffect(() => { api.get('/public/hospitals').then((r) => setHospitals(r.data)).catch((e) => { setHospitals([]); message.error(e.message); }); }, [message]);

  // Deep link with only ?doctor= : derive hospital + department from the doctor.
  useEffect(() => {
    if (!doctorId) { setDoctor(null); return; }
    api.get(`/public/doctors/${doctorId}`).then((r) => {
      setDoctor(r.data);
      if (!hospitalId) setHospitalId(r.data.hospital_id);
      if (!departmentId) setDepartmentId(r.data.department_id);
    }).catch((e) => { message.error(e.message); setDoctorId(null); setStep((s) => Math.min(s, 2)); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doctorId]);

  useEffect(() => {
    if (!hospitalId) { setHospital(null); return; }
    setHospital(null);
    api.get(`/public/hospitals/${hospitalId}`).then((r) => setHospital(r.data)).catch((e) => { message.error(e.message); setHospitalId(null); setStep(0); });
  }, [hospitalId, message]);

  const department = hospital?.departments?.find((d) => d.department_id === departmentId) || null;
  const deptDoctors = useMemo(() => (hospital?.doctors || []).filter((d) => d.department_id === departmentId), [hospital, departmentId]);
  const fee = doctor ? feeFor(doctor, type) : null;
  const upiAvailable = !!hospital?.upi_id;

  const pickHospital = (id) => { if (id !== hospitalId) { setHospitalId(id); setDepartmentId(null); setDoctorId(null); setDate(null); setTime(null); setPayMode(null); setUtr(''); } setStep(1); };
  const pickDepartment = (id) => { if (id !== departmentId) { setDepartmentId(id); setDoctorId(null); setDate(null); setTime(null); } setStep(2); };
  const pickDoctor = (id) => { if (id !== doctorId) { setDoctorId(id); setDate(null); setTime(null); } setStep(3); };

  const canNext = [
    !!hospitalId, !!departmentId, !!doctorId, !!(date && time), !!(type && reason.trim()),
    payMode === 'CASH' || (payMode === 'UPI' && UTR_RE.test(utr.trim())), true,
  ];

  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.post('/appointments', {
        hospital_id: hospitalId, department_id: departmentId, doctor_id: doctorId, appointment_type: type,
        appointment_date: date.format('YYYY-MM-DD'), appointment_time: time, appointment_reason: reason.trim(),
        payment_mode: payMode, payment_reference: payMode === 'UPI' ? utr.trim() : undefined,
      });
      setDone(r.data);
      window.scrollTo(0, 0);
    } catch (e) {
      message.error(e.message);
      if (/slot|time|booked|past|available/i.test(e.message)) { setTime(null); setSlotKey((k) => k + 1); setStep(3); }
    } finally { setBusy(false); }
  };

  if (done) return <BookingSuccess a={done} onAnother={() => { window.location.href = '/book'; }} />;

  // Quick picks: next working days inside the booking window
  const dateFilter = doctorDateFilter(doctor?.schedules);
  const quickDates = [];
  for (let i = 0, d = dayjs(); quickDates.length < 7 && i < 30; i += 1, d = d.add(1, 'day')) if (!dateFilter(d)) quickDates.push(d);

  const body = () => {
    switch (step) {
      case 0: {
        const list = (hospitals || []).filter((h) => !hq || `${h.hospital_name} ${h.city_name} ${h.hospital_address}`.toLowerCase().includes(hq.toLowerCase()));
        return (
          <>
            <Input size="large" prefix={<SearchOutlined />} placeholder="Search hospital or city" allowClear value={hq} onChange={(e) => setHq(e.target.value)} style={{ marginBottom: 14, maxWidth: 420 }} />
            {!hospitals ? <Skeleton active /> : list.length ? (
              <div className="choice-grid">
                {list.map((h) => (
                  <Choice key={h.hospital_id} on={hospitalId === h.hospital_id} disabled={!h.doctor_count} onClick={() => pickHospital(h.hospital_id)}>
                    <div className="t"><BankOutlined /> {h.hospital_name}</div>
                    <div className="s"><EnvironmentOutlined /> {h.city_name}, {h.state_name}</div>
                    <div className="s">{h.doctor_count ? `${h.doctor_count} doctors` : 'No doctors available'}</div>
                  </Choice>
                ))}
              </div>
            ) : <EmptyState text="No hospitals found" />}
          </>
        );
      }
      case 1:
        if (!hospital) return <Skeleton active />;
        return hospital.departments.length ? (
          <div className="choice-grid">
            {hospital.departments.map((d) => (
              <Choice key={d.department_id} on={departmentId === d.department_id} disabled={!d.doctor_count} onClick={() => pickDepartment(d.department_id)}>
                <div className="t">{d.department_name}</div>
                <div className="s">{d.description || ' '}</div>
                <div className="s">{d.doctor_count ? `${d.doctor_count} doctor${d.doctor_count > 1 ? 's' : ''}` : 'No doctors available'}</div>
              </Choice>
            ))}
          </div>
        ) : <EmptyState text="This hospital has no departments listed" />;
      case 2:
        if (!hospital) return <Skeleton active />;
        return deptDoctors.length ? (
          <div className="choice-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
            {deptDoctors.map((d) => (
              <Choice key={d.doctor_id} on={doctorId === d.doctor_id} onClick={() => pickDoctor(d.doctor_id)}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  <DoctorAvatar doctor={d} size={48} />
                  <div style={{ minWidth: 0 }}>
                    <div className="t">{d.doctor_name}</div>
                    <div className="s">{d.designation_name}{d.years_of_experience != null ? ` · ${d.years_of_experience} yrs` : ''}</div>
                    {minFee(d) && <div className="s">From {money(minFee(d))}</div>}
                  </div>
                </div>
              </Choice>
            ))}
          </div>
        ) : <EmptyState text="No doctors available in this department" />;
      case 3:
        if (!doctor) return <Skeleton active />;
        return (
          <>
            <div className="section-title">Select a date</div>
            <div className="chips" style={{ marginBottom: 12 }}>
              {quickDates.map((d) => (
                <span key={d.format('YYYY-MM-DD')} className={`chip${date?.isSame(d, 'day') ? ' on' : ''}`} onClick={() => { setDate(d); setTime(null); }}>
                  {d.isSame(dayjs(), 'day') ? 'Today' : d.format('ddd, DD MMM')}
                </span>
              ))}
            </div>
            <DatePicker style={{ width: '100%', maxWidth: 280 }} value={date} onChange={(d) => { setDate(d); setTime(null); }} disabledDate={dateFilter} format="ddd, DD MMM YYYY" placeholder="Or pick another date" />
            <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Bookings are open for future dates within the next 3 months, on the doctor's working days.</div>
            <div className="section-title" style={{ marginTop: 20 }}>Select a time slot</div>
            <SlotPicker key={slotKey} publicApi doctorId={doctorId} date={date?.format('YYYY-MM-DD')} value={time} onChange={setTime} />
          </>
        );
      case 4:
        return (
          <>
            <div className="section-title">Appointment type</div>
            <div className="choice-grid">
              {APPOINTMENT_TYPES.map((t) => (
                <Choice key={t.value} on={type === t.value} onClick={() => setType(t.value)}>
                  <div className="t">{t.label}</div>
                  <div className="s">Fee: {doctor && feeFor(doctor, t.value) ? money(feeFor(doctor, t.value)) : '—'}</div>
                </Choice>
              ))}
            </div>
            <div className="section-title" style={{ marginTop: 20 }}>Reason for visit <span style={{ color: '#dc2626' }}>*</span></div>
            <Input.TextArea rows={4} maxLength={500} showCount value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Briefly describe your symptoms or the reason for this appointment" />
          </>
        );
      case 5:
        return (
          <>
            <div className="choice-grid">
              <Choice on={payMode === 'CASH'} onClick={() => setPayMode('CASH')}>
                <div className="t"><WalletOutlined /> Cash at hospital</div>
                <div className="s">Pay {fee ? money(fee) : 'the consultation fee'} at the reception after your consultation.</div>
              </Choice>
              <Choice on={payMode === 'UPI'} disabled={!upiAvailable} onClick={() => setPayMode('UPI')}>
                <div className="t"><MobileOutlined /> UPI / GPay</div>
                <div className="s">{upiAvailable ? 'Pay now and enter the UPI transaction reference (UTR).' : 'Not available at this hospital'}</div>
              </Choice>
            </div>
            {payMode === 'UPI' && hospital && (
              <div style={{ marginTop: 18 }}>
                <div className="upi-box">
                  {hospital.qr_code ? <img src={fileUrl(hospital.qr_code)} alt="Hospital UPI QR code" /> : (
                    <div style={{ width: 180, height: 180, borderRadius: 10, border: '1px dashed #cbd5e1', display: 'grid', placeItems: 'center', color: '#94a3b8', textAlign: 'center', padding: 10, fontSize: 12 }}>QR code not provided — pay to the UPI ID</div>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div className="muted">Amount to pay</div>
                    <div style={{ fontSize: 26, fontWeight: 750, color: '#0b7f7b' }}>{fee ? money(fee) : '—'}</div>
                    <div className="muted" style={{ marginTop: 8 }}>Pay to UPI ID</div>
                    <Typography.Text copyable strong style={{ fontSize: 16 }}>{hospital.upi_id}</Typography.Text>
                    <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{hospital.hospital_name}</div>
                    <Button className="show-mobile" style={{ marginTop: 10 }} href={`upi://pay?pa=${encodeURIComponent(hospital.upi_id)}&pn=${encodeURIComponent(hospital.hospital_name)}${fee ? `&am=${fee}` : ''}&cu=INR`}>Open UPI app</Button>
                  </div>
                </div>
                <Form layout="vertical" style={{ marginTop: 16 }}>
                  <Form.Item label="UPI transaction reference (UTR)" required
                    validateStatus={utr && !UTR_RE.test(utr.trim()) ? 'error' : undefined}
                    help={utr && !UTR_RE.test(utr.trim()) ? '8–35 letters or digits, as shown in your UPI app after a successful payment' : 'Find this 12-digit reference in your UPI app’s payment details.'}>
                    <Input size="large" prefix={<CreditCardOutlined />} value={utr} onChange={(e) => setUtr(e.target.value.replace(/\s/g, ''))} maxLength={35} placeholder="e.g. 412345678901" />
                  </Form.Item>
                </Form>
              </div>
            )}
          </>
        );
      default: {
        const rows = [
          ['Hospital', hospital?.hospital_name], ['Department', department?.department_name], ['Doctor', doctor?.doctor_name],
          ['Date', date ? date.format('dddd, DD MMM YYYY') : '—'], ['Time', fmtTime(time)], ['Appointment type', label(type)],
          ['Reason', reason], ['Consultation fee', fee ? money(fee) : '—'],
          ['Payment', payMode === 'UPI' ? `UPI / GPay · Ref ${utr}` : 'Cash at hospital'],
        ];
        return (
          <>
            <div className="summary-box">{rows.map(([k, v]) => <div className="r" key={k}><span>{k}</span><span>{v || '—'}</span></div>)}</div>
            <Alert style={{ marginTop: 14 }} type="info" showIcon title="Your appointment will be Pending until the doctor confirms it (within 4 hours). You will receive an email once it is confirmed." />
            <Alert style={{ marginTop: 10 }} type="warning" showIcon title={`Please arrive 30 minutes early${date && time ? ` — by ${fmtTime(dayjs(`2000-01-01T${time}`).subtract(30, 'minute').format('HH:mm'))}` : ''} for registration and check-in.`} />
          </>
        );
      }
    }
  };

  const titles = ['Choose a hospital', 'Choose a department', 'Choose your doctor', 'Pick a date and time', 'Appointment details', 'Payment mode', 'Review & confirm'];
  return (
    <>
      <PageBanner title="Book an appointment" subtitle="Hospital → Department → Doctor → Date → Time → Type → Reason → Payment" />
      <div className="container" style={{ padding: '22px 20px 40px' }}>
        <div className="wizard">
          {screens.md ? (
            <Steps size="small" current={step} style={{ marginBottom: 22 }}
              items={STEPS.map((t, i) => ({ title: t, disabled: i > step || !canNext.slice(0, i).every(Boolean) }))}
              onChange={(i) => { if (i < step || canNext.slice(0, i).every(Boolean)) setStep(i); }} />
          ) : (
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><strong>Step {step + 1} of {STEPS.length}</strong><span className="muted">{STEPS[step]}</span></div>
              <Progress percent={Math.round(((step + 1) / STEPS.length) * 100)} showInfo={false} size="small" />
            </div>
          )}
          <div className="panel" style={{ padding: screens.sm ? 24 : 16 }}>
            <h3 style={{ marginBottom: 6 }}>{titles[step]}</h3>
            {(hospital || doctor) && step > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
                {hospital && <Tag color="blue">{hospital.hospital_name}</Tag>}
                {department && step > 1 && <Tag color="cyan">{department.department_name}</Tag>}
                {doctor && step > 2 && <Tag color="geekblue">{doctor.doctor_name}</Tag>}
                {date && time && step > 3 && <Tag color="green">{fmtDate(date)} · {fmtTime(time)}</Tag>}
              </div>
            )}
            {body()}
            <div className="wizard-nav">
              <Button icon={<ArrowLeftOutlined />} disabled={step === 0 || busy} onClick={() => setStep((s) => s - 1)}>Back</Button>
              {step < STEPS.length - 1 ? (
                <Button type="primary" disabled={!canNext[step]} onClick={() => setStep((s) => s + 1)}>Continue <ArrowRightOutlined /></Button>
              ) : (
                <Button type="primary" size="large" icon={<CheckCircleOutlined />} loading={busy} disabled={!canNext.every(Boolean)} onClick={submit}>Confirm booking</Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function BookingSuccess({ a, onAnother }) {
  const navigate = useNavigate();
  const arrive = dayjs(`2000-01-01T${String(a.appointment_time).slice(0, 5)}`).subtract(30, 'minute').format('HH:mm');
  const paid = a.consultation_payment_status === 'COMPLETED';
  return (
    <div className="container" style={{ padding: '30px 20px 40px' }}>
      <div className="panel wizard">
        <Result status="success" title="Appointment booked" style={{ paddingBottom: 8 }}
          subTitle={<span>Appointment no. <strong className="mono">{a.appointment_no}</strong> · Status <Tag color="gold">Pending</Tag></span>} />
        <div className="summary-box" style={{ maxWidth: 560, margin: '0 auto' }}>
          {[['Hospital', a.hospital_name], ['Department', a.department_name], ['Doctor', a.doctor_name], ['Date', fmtDate(a.appointment_date)], ['Time', fmtTime(a.appointment_time)],
            ['Type', label(a.appointment_type)], ['Fee', a.consultation_fee ? money(a.consultation_fee) : '—'], ['Payment', paid ? 'Paid by UPI' : 'Cash — pay at the hospital']]
            .map(([k, v]) => <div className="r" key={k}><span>{k}</span><span>{v}</span></div>)}
        </div>
        <div style={{ maxWidth: 560, margin: '16px auto 0', display: 'grid', gap: 10 }}>
          <Alert type="info" showIcon title="Pending doctor confirmation" description="The doctor will confirm your appointment within 4 hours. You will get an email when it is confirmed. Unconfirmed appointments are cancelled automatically and you will be notified." />
          <Alert type="warning" showIcon title={`Please arrive 30 minutes early — by ${fmtTime(arrive)}`} description="This gives the hospital time to complete your registration and check-in." />
          {paid && <Alert type="success" showIcon title="Payment received" description={<span>Your consultation bill is available under <Link to="/bills">Bills & Payments</Link>.</span>} />}
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 22 }}>
          <Button type="primary" onClick={() => navigate('/appointments')}>View my appointments</Button>
          <Button onClick={onAnother}>Book another</Button>
          <Button type="link" onClick={() => navigate('/')}>Back to home</Button>
        </div>
      </div>
    </div>
  );
}
