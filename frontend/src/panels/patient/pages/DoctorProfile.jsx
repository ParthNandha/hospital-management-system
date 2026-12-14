import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Breadcrumb, Button, DatePicker, Result, Skeleton, Tag, Timeline } from 'antd';
import { BankOutlined, CalendarOutlined, ClockCircleOutlined, GlobalOutlined, ManOutlined, TrophyOutlined, WomanOutlined } from '@ant-design/icons';
import api from '../../../shared/api';
import { APPOINTMENT_TYPES, DAYS, disableOutsideBookingWindow, fmtTime, money, parseJSON } from '../../../shared/format';
import { EmptyState, useFetch } from '../../../shared/components/common';
import { SlotPicker } from '../../../modules/appointments';
import { DoctorAvatar } from '../components';

/** DatePicker disabledDate: booking window + doctor's working days only. */
export const doctorDateFilter = (schedules) => {
  const days = new Set((schedules || []).map((s) => Number(s.day_of_week)));
  return (d) => disableOutsideBookingWindow(d) || (days.size > 0 && !days.has(d.day()));
};

export default function DoctorProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [date, setDate] = useState(null);
  const [time, setTime] = useState(null);
  const { data: d, loading } = useFetch(() => api.get(`/public/doctors/${id}`), [id]);

  if (loading) return <div className="container" style={{ padding: 30 }}><Skeleton active avatar paragraph={{ rows: 10 }} /></div>;
  if (!d) return <Result status="404" title="Doctor not found" extra={<Button type="primary" onClick={() => navigate('/doctors')}>Browse doctors</Button>} />;

  const langs = parseJSON(d.languages_spoken, []) || [];
  const edu = parseJSON(d.education, []) || [];
  const fees = parseJSON(d.consultation_charges, {}) || {};
  const byDay = DAYS.map((name, i) => ({ name, slots: (d.schedules || []).filter((s) => Number(s.day_of_week) === i) }));
  const bookUrl = `/book?hospital=${d.hospital_id}&department=${d.department_id}&doctor=${d.doctor_id}${date ? `&date=${date.format('YYYY-MM-DD')}` : ''}${time ? `&time=${time}` : ''}`;

  return (
    <>
      <div className="detail-hero">
        <div className="container">
          <Breadcrumb style={{ marginBottom: 14 }} items={[{ title: <Link to="/">Home</Link> }, { title: <Link to="/doctors">Doctors</Link> }, { title: d.doctor_name }]} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'center' }}>
            <DoctorAvatar doctor={d} size={96} />
            <div style={{ flex: '1 1 300px', minWidth: 0 }}>
              <h1>{d.doctor_name}</h1>
              <div className="muted">{d.designation_name} · <Tag color="cyan">{d.department_name}</Tag></div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 18px', marginTop: 8, color: '#475569', fontSize: 13.5 }}>
                <Link to={`/hospitals/${d.hospital_id}`}><BankOutlined /> {d.hospital_name}</Link>
                {d.years_of_experience != null && <span><TrophyOutlined /> {d.years_of_experience} years experience</span>}
                {langs.length > 0 && <span><GlobalOutlined /> {langs.join(', ')}</span>}
                {d.gender && <span>{d.gender === 'Female' ? <WomanOutlined /> : <ManOutlined />} {d.gender}</span>}
              </div>
            </div>
            <Button type="primary" size="large" icon={<CalendarOutlined />} onClick={() => navigate(bookUrl)}>Book appointment</Button>
          </div>
        </div>
      </div>

      <div className="container" style={{ padding: '22px 20px 40px' }}>
        <div className="layout-2">
          <div style={{ minWidth: 0 }}>
            {d.bio && <div className="panel"><h3>About</h3><p style={{ margin: 0, color: '#334155', lineHeight: 1.65 }}>{d.bio}</p></div>}

            <div className="panel">
              <h3><CalendarOutlined /> Check availability</h3>
              <DatePicker style={{ width: '100%', maxWidth: 280, marginBottom: 14 }} value={date} onChange={(v) => { setDate(v); setTime(null); }}
                disabledDate={doctorDateFilter(d.schedules)} format="ddd, DD MMM YYYY" placeholder="Select a date" />
              <SlotPicker publicApi doctorId={d.doctor_id} date={date?.format('YYYY-MM-DD')} value={time} onChange={setTime} />
              {date && (
                <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
                  <Button type="primary" disabled={!time} onClick={() => navigate(bookUrl)}>{time ? `Continue booking · ${fmtTime(time)}` : 'Select a time slot'}</Button>
                </div>
              )}
              <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>Appointments can be booked for upcoming dates within the next 3 months.</div>
            </div>

            <div className="panel">
              <h3>Education</h3>
              {edu.length ? (
                <Timeline items={edu.map((e) => ({ color: 'green', title: e.year ? String(e.year) : undefined, content: <div><strong>{e.degree}</strong>{e.institute ? <div className="muted">{e.institute}</div> : null}</div> }))} />
              ) : <EmptyState text="Not provided" />}
            </div>
          </div>

          <aside>
            <div className="panel">
              <h3>Consultation fees</h3>
              {APPOINTMENT_TYPES.filter((t) => Number(fees[t.value]) > 0).map((t) => (
                <div className="fee-box" key={t.value}><span>{t.label}</span><strong>{money(fees[t.value])}</strong></div>
              ))}
              {!Object.values(fees).some((v) => Number(v) > 0) && <div className="muted">Fees not published.</div>}
              <div className="muted" style={{ fontSize: 12 }}>Doctor's consultation fee only. Medicines and lab tests are billed separately.</div>
            </div>
            <div className="panel">
              <h3><ClockCircleOutlined /> Weekly schedule</h3>
              {byDay.map((day) => (
                <div className="hours-row" key={day.name}>
                  <span>{day.name}</span>
                  <span style={{ textAlign: 'right' }}>{day.slots.length ? day.slots.map((s) => `${fmtTime(s.start_time)} – ${fmtTime(s.end_time)}`).join(', ') : <span className="muted">Not available</span>}</span>
                </div>
              ))}
              {d.slot_duration_minutes && <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>Each slot is {d.slot_duration_minutes} minutes.</div>}
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}
