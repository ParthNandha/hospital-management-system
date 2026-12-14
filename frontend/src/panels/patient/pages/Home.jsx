import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input, Select, Skeleton } from 'antd';
import {
  CalendarOutlined, CheckCircleOutlined, MedicineBoxOutlined, SafetyCertificateOutlined, SearchOutlined, ThunderboltOutlined,
} from '@ant-design/icons';
import api from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { useFetch, EmptyState } from '../../../shared/components/common';
import { HospitalCard } from '../components';
import { DepartmentTile } from './Departments';

const HOW = [
  ['Find a hospital', 'Search by hospital name, city or speciality and compare departments and doctors.'],
  ['Pick a doctor & slot', 'See the doctor’s profile, fees and live available time slots for the next 3 months.'],
  ['Choose payment', 'Pay cash at the hospital, or pay instantly by UPI / GPay and enter the transaction reference.'],
  ['Get confirmed', 'The doctor confirms within 4 hours. Arrive 30 minutes early for check-in.'],
];

export default function Home() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [dept, setDept] = useState();
  const stats = useFetch(() => api.get('/public/stats'), [], {});
  const depts = useFetch(() => api.get('/public/departments'), [], []);
  const hospitals = useFetch(() => api.get('/public/hospitals'), [], []);

  const search = () => {
    const p = new URLSearchParams();
    if (q.trim()) p.set('search', q.trim());
    if (dept) p.set('department', dept);
    navigate(`/hospitals${p.toString() ? `?${p}` : ''}`);
  };
  const popular = [...(depts.data || [])].sort((a, b) => (b.hospital_count || 0) - (a.hospital_count || 0)).slice(0, 12);
  const s = stats.data || {};

  return (
    <>
      <section className="hero">
        <div className="container">
          <h1>Book trusted doctors at <span>hospitals near you</span></h1>
          <p className="lead">Search hospitals, explore departments, check live slot availability and book your appointment in a few clicks — with all your records in one place.</p>
          <div className="hero-search">
            <Input size="large" prefix={<SearchOutlined style={{ color: '#94a3b8' }} />} placeholder="Hospital name, city or area" value={q} onChange={(e) => setQ(e.target.value)} onPressEnter={search} allowClear variant="filled" />
            <Select size="large" allowClear showSearch optionFilterProp="label" placeholder="Speciality" value={dept} onChange={setDept} variant="filled"
              options={(depts.data || []).map((d) => ({ value: d.department_master_id, label: d.department_name }))} />
            <Button size="large" type="primary" icon={<SearchOutlined />} onClick={search}>Search</Button>
          </div>
          <div className="hero-badges">
            <span><SafetyCertificateOutlined style={{ color: '#0e9f9a' }} /> Verified hospitals</span>
            <span><ThunderboltOutlined style={{ color: '#0e9f9a' }} /> Real-time slots</span>
            <span><CheckCircleOutlined style={{ color: '#0e9f9a' }} /> Email confirmations & reminders</span>
          </div>
        </div>
      </section>

      <div className="container">
        <div className="stats-strip">
          {[['Hospitals', s.hospitals], ['Doctors', s.doctors], ['Specialities', s.departments], ['Consultations completed', s.consultations]].map(([l, v]) => (
            <div className="stat" key={l}><div className="num">{stats.loading ? '—' : Number(v || 0).toLocaleString('en-IN')}</div><div className="lbl">{l}</div></div>
          ))}
        </div>
      </div>

      <section className="section">
        <div className="container">
          <div className="section-head">
            <div><h2>Browse by speciality</h2><p>Find the right department for your health concern.</p></div>
            <Button onClick={() => navigate('/departments')}>All specialities</Button>
          </div>
          {depts.loading ? <Skeleton active /> : popular.length ? (
            <div className="grid grid-dept">{popular.map((d) => <DepartmentTile key={d.department_master_id} d={d} />)}</div>
          ) : <EmptyState text="No departments yet" />}
        </div>
      </section>

      <section className="section alt">
        <div className="container">
          <div className="section-head">
            <div><h2>Featured hospitals</h2><p>Multispeciality and community hospitals on our network.</p></div>
            <Button onClick={() => navigate('/hospitals')}>View all hospitals</Button>
          </div>
          {hospitals.loading ? <Skeleton active /> : (hospitals.data || []).length ? (
            <div className="grid grid-3">{[...hospitals.data].sort((a, b) => (b.doctor_count || 0) - (a.doctor_count || 0)).slice(0, 6).map((h) => <HospitalCard key={h.hospital_id} h={h} />)}</div>
          ) : <EmptyState text="No hospitals listed yet" />}
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-head"><div><h2>How booking works</h2><p>Simple, transparent and fully online.</p></div></div>
          <div className="steps-how">
            {HOW.map(([t, p], i) => <div className="s" key={t}><div className="n">{i + 1}</div><h4>{t}</h4><p>{p}</p></div>)}
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="container">
          <div className="cta-band">
            <div>
              <h3><MedicineBoxOutlined /> Your health records, together</h3>
              <p>Appointments, prescriptions, lab reports and bills — available any time in your account.</p>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Button size="large" icon={<CalendarOutlined />} onClick={() => navigate('/book')}>Book appointment</Button>
              {!user && <Button size="large" ghost onClick={() => navigate('/register')}>Create free account</Button>}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
