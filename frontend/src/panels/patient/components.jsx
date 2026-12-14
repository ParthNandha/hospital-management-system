import { Link, useNavigate } from 'react-router-dom';
import { Avatar, Button, Tag } from 'antd';
import { BankOutlined, CalendarOutlined, EnvironmentOutlined, GlobalOutlined, PhoneOutlined, TeamOutlined, TrophyOutlined } from '@ant-design/icons';
import { fileUrl } from '../../shared/config';
import { money, parseJSON } from '../../shared/format';

/** First hospital image (absolute URL) or null. */
export const hospitalImage = (h) => {
  const imgs = parseJSON(h?.hospital_images, []);
  return Array.isArray(imgs) && imgs.length ? fileUrl(imgs[0]) : null;
};

/** Doctor fee for an appointment type, same fallback rule as the API. */
export const feeFor = (doctor, type) => {
  const c = parseJSON(doctor?.consultation_charges, {}) || {};
  const v = Number(c[type]) || Number(c.VISIT_HOSPITAL) || Number(Object.values(c).find((x) => Number(x) > 0));
  return v > 0 ? v : null;
};
export const minFee = (doctor) => {
  const vals = Object.values(parseJSON(doctor?.consultation_charges, {}) || {}).map(Number).filter((x) => x > 0);
  return vals.length ? Math.min(...vals) : null;
};

export const initials = (name = '') => name.replace(/^Dr\.?\s*/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]).join('').toUpperCase();

export function DoctorAvatar({ doctor, size = 56 }) {
  const src = fileUrl(doctor?.profile_image);
  return (
    <Avatar size={size} src={src || undefined} style={{ background: src ? undefined : 'linear-gradient(135deg,#0e9f9a,#2563eb)', flexShrink: 0, fontWeight: 700 }}>
      {initials(doctor?.doctor_name)}
    </Avatar>
  );
}

/** Inner page banner with title + subtitle. */
export function PageBanner({ title, subtitle, children }) {
  return (
    <div className="page-banner">
      <div className="container">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
        {children}
      </div>
    </div>
  );
}

export function HospitalCard({ h }) {
  const navigate = useNavigate();
  const img = hospitalImage(h);
  const depts = (h.departments || '').split(',').map((s) => s.trim()).filter(Boolean);
  return (
    <div className="h-card">
      <div className="img" style={{ cursor: 'pointer' }} onClick={() => navigate(`/hospitals/${h.hospital_id}`)}>
        <BankOutlined />
        {img && <img src={img} alt={h.hospital_name} loading="lazy" />}
      </div>
      <div className="body">
        <Link to={`/hospitals/${h.hospital_id}`} className="title" style={{ color: '#0f172a' }}>{h.hospital_name}</Link>
        <div className="meta"><EnvironmentOutlined style={{ marginTop: 3 }} /><span>{h.hospital_address}{h.city_name ? `, ${h.city_name}` : ''}{h.state_name ? `, ${h.state_name}` : ''}</span></div>
        {h.contact_number && <div className="meta"><PhoneOutlined style={{ marginTop: 3 }} /><span>{h.contact_number}</span></div>}
        {depts.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {depts.slice(0, 4).map((d) => <Tag key={d} color="cyan" style={{ marginInlineEnd: 0 }}>{d}</Tag>)}
            {depts.length > 4 && <Tag style={{ marginInlineEnd: 0 }}>+{depts.length - 4} more</Tag>}
          </div>
        )}
      </div>
      <div className="foot">
        <span className="muted" style={{ fontSize: 13 }}><TeamOutlined /> {h.doctor_count || 0} doctor{h.doctor_count === 1 ? '' : 's'}</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button onClick={() => navigate(`/hospitals/${h.hospital_id}`)}>View</Button>
          <Button type="primary" icon={<CalendarOutlined />} disabled={!h.doctor_count} onClick={() => navigate(`/book?hospital=${h.hospital_id}`)}>Book</Button>
        </div>
      </div>
    </div>
  );
}

export function DoctorCard({ d, showHospital = true }) {
  const navigate = useNavigate();
  const langs = parseJSON(d.languages_spoken, []) || [];
  const fee = minFee(d);
  return (
    <div className="d-card">
      <div className="top">
        <DoctorAvatar doctor={d} size={60} />
        <div style={{ minWidth: 0 }}>
          <Link to={`/doctors/${d.doctor_id}`} className="name" style={{ color: '#0f172a' }}>{d.doctor_name}</Link>
          <div className="sub">{d.designation_name}</div>
          <Tag color="cyan" style={{ marginTop: 4 }}>{d.department_name}</Tag>
        </div>
      </div>
      <div className="row">
        {d.years_of_experience != null && <span><TrophyOutlined /> {d.years_of_experience} yrs exp.</span>}
        {langs.length > 0 && <span><GlobalOutlined /> {langs.join(', ')}</span>}
        {showHospital && <span style={{ width: '100%' }}><BankOutlined /> {d.hospital_name}</span>}
        {fee && <span style={{ width: '100%' }}>Consultation from <strong style={{ color: '#0f172a' }}>{money(fee)}</strong></span>}
      </div>
      <div className="actions">
        <Button onClick={() => navigate(`/doctors/${d.doctor_id}`)}>Profile</Button>
        <Button type="primary" icon={<CalendarOutlined />} onClick={() => navigate(`/book?hospital=${d.hospital_id}&department=${d.department_id}&doctor=${d.doctor_id}`)}>Book</Button>
      </div>
    </div>
  );
}

/** Account page title row. */
export function AccTitle({ title, subtitle, extra }) {
  return (
    <div className="acc-title">
      <div><h2>{title}</h2>{subtitle && <div className="sub">{subtitle}</div>}</div>
      {extra && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{extra}</div>}
    </div>
  );
}

const DAY_KEYS = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];
/** Working hours object { mon: '09:00-21:00', ... } → rows (also handles full day names). */
export function WorkingHours({ hours }) {
  const obj = parseJSON(hours, {}) || {};
  const get = (k, full) => obj[k] ?? obj[full] ?? obj[full.toLowerCase()] ?? obj[k.toUpperCase()];
  const today = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date().getDay()];
  const rows = DAY_KEYS.map(([k, full]) => [k, full, get(k, full)]);
  if (!rows.some((r) => r[2])) {
    const entries = Object.entries(obj);
    if (!entries.length) return <div className="muted">Working hours not published. Please call the hospital.</div>;
    return entries.map(([k, v]) => <div className="hours-row" key={k}><span>{k}</span><span>{String(v)}</span></div>);
  }
  return rows.map(([k, full, v]) => (
    <div className={`hours-row${k === today ? ' today' : ''}`} key={k}><span>{full}{k === today ? ' (today)' : ''}</span><span>{v || 'Closed'}</span></div>
  ));
}
