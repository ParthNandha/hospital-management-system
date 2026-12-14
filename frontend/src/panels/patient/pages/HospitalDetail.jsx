import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Breadcrumb, Button, Image, Result, Skeleton, Tag } from 'antd';
import { BankOutlined, CalendarOutlined, ClockCircleOutlined, EnvironmentOutlined, PhoneOutlined, TeamOutlined } from '@ant-design/icons';
import api from '../../../shared/api';
import { fileUrl } from '../../../shared/config';
import { parseJSON } from '../../../shared/format';
import { EmptyState, useFetch } from '../../../shared/components/common';
import { DoctorCard, WorkingHours } from '../components';

export default function HospitalDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [dept, setDept] = useState(null);
  const { data: h, loading } = useFetch(() => api.get(`/public/hospitals/${id}`), [id]);

  if (loading) return <div className="container" style={{ padding: 30 }}><Skeleton active paragraph={{ rows: 10 }} /></div>;
  if (!h) return <Result status="404" title="Hospital not found" subTitle="This hospital may no longer be listed." extra={<Button type="primary" onClick={() => navigate('/hospitals')}>Browse hospitals</Button>} />;

  const imgs = (parseJSON(h.hospital_images, []) || []).map(fileUrl).filter(Boolean);
  const doctors = (h.doctors || []).filter((d) => !dept || d.department_id === dept);

  return (
    <>
      <div className="detail-hero">
        <div className="container">
          <Breadcrumb style={{ marginBottom: 12 }} items={[{ title: <Link to="/">Home</Link> }, { title: <Link to="/hospitals">Hospitals</Link> }, { title: h.hospital_name }]} />
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 14, alignItems: 'flex-start' }}>
            <div style={{ minWidth: 0, flex: '1 1 420px' }}>
              <h1>{h.hospital_name}</h1>
              <div className="muted" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 18px' }}>
                <span><EnvironmentOutlined /> {h.hospital_address}, {h.city_name}, {h.state_name} {h.pincode}</span>
                {h.contact_number && <a href={`tel:${h.contact_number}`}><PhoneOutlined /> {h.contact_number}</a>}
                <span><TeamOutlined /> {(h.doctors || []).length} doctors · {(h.departments || []).length} departments</span>
              </div>
            </div>
            <Button type="primary" size="large" icon={<CalendarOutlined />} disabled={!(h.doctors || []).length} onClick={() => navigate(`/book?hospital=${h.hospital_id}`)}>Book appointment</Button>
          </div>
        </div>
      </div>

      <div className="container" style={{ padding: '22px 20px 40px' }}>
        {imgs.length > 0 ? (
          <Image.PreviewGroup>
            <div className="gallery" style={{ marginBottom: 22, gridTemplateColumns: imgs.length > 1 ? undefined : '1fr' }}>
              <Image src={imgs[0]} height={260} width="100%" style={{ objectFit: 'cover' }} alt={h.hospital_name} />
              {imgs.length > 1 && (
                <div style={{ display: 'grid', gap: 10, gridTemplateRows: imgs.length > 2 ? '1fr 1fr' : '1fr' }}>
                  {imgs.slice(1, 3).map((src) => <Image key={src} src={src} width="100%" height={imgs.length > 2 ? 125 : 260} style={{ objectFit: 'cover' }} alt="" />)}
                </div>
              )}
              {imgs.slice(3).map((src) => <Image key={src} src={src} style={{ display: 'none' }} alt="" />)}
            </div>
          </Image.PreviewGroup>
        ) : null}

        <div className="layout-2">
          <div style={{ minWidth: 0 }}>
            {h.description && <div className="panel"><h3>About the hospital</h3><p style={{ margin: 0, color: '#334155', lineHeight: 1.65 }}>{h.description}</p></div>}

            <div className="panel">
              <h3>Departments</h3>
              {(h.departments || []).length ? (
                <div className="chips">
                  <span className={`chip${!dept ? ' on' : ''}`} onClick={() => setDept(null)}>All</span>
                  {h.departments.map((d) => (
                    <span key={d.department_id} className={`chip${dept === d.department_id ? ' on' : ''}`} onClick={() => setDept(d.department_id)} title={d.description || ''}>
                      {d.department_name} <Tag style={{ marginInlineEnd: 0 }} variant="filled">{d.doctor_count}</Tag>
                    </span>
                  ))}
                </div>
              ) : <EmptyState text="No departments listed" />}
            </div>

            <div className="panel">
              <h3>Doctors {dept ? `· ${h.departments.find((d) => d.department_id === dept)?.department_name}` : ''}</h3>
              {doctors.length ? <div className="grid grid-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>{doctors.map((d) => <DoctorCard key={d.doctor_id} d={d} showHospital={false} />)}</div>
                : <EmptyState text="No doctors available in this department yet" />}
            </div>
          </div>

          <aside>
            <div className="panel">
              <h3><ClockCircleOutlined /> Working hours</h3>
              <WorkingHours hours={h.working_hours} />
            </div>
            <div className="panel">
              <h3><BankOutlined /> Visiting information</h3>
              <ul style={{ paddingLeft: 18, margin: 0, color: '#475569', fontSize: 13.5, lineHeight: 1.7 }}>
                <li>Please arrive <strong>30 minutes before</strong> your appointment for registration and check-in.</li>
                <li>Pay by cash at the reception, or by UPI / GPay while booking.</li>
                <li>Cancellations are allowed up to 4 hours before the appointment.</li>
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}
