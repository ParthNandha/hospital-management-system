import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Col, Row, Skeleton } from 'antd';
import { CalendarOutlined, CheckCircleOutlined, ExperimentOutlined, FileTextOutlined, MedicineBoxOutlined, ScheduleOutlined, SearchOutlined } from '@ant-design/icons';
import api from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { EmptyState, StatCard, useFetch } from '../../../shared/components/common';
import { AppointmentDrawer } from '../../../modules/appointments';
import { AccTitle } from '../components';
import { AppointmentCard, useAppointments } from './Appointments';

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [viewId, setViewId] = useState(null);
  const stats = useFetch(() => api.get('/dashboard'), [], {});
  const upcoming = useAppointments('upcoming');
  const s = stats.data || {};
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const reloadAll = () => { stats.reload(); upcoming.reload(); };

  return (
    <>
      <AccTitle title={`${greet}, ${user.name?.split(' ')[0] || ''}`} subtitle="Here is a summary of your care."
        extra={<Button type="primary" icon={<CalendarOutlined />} onClick={() => navigate('/book')}>Book appointment</Button>} />
      {!user.profile_completed && (
        <Alert type="warning" showIcon style={{ marginBottom: 16 }} title="Complete your profile to book appointments"
          action={<Button size="small" type="primary" onClick={() => navigate('/profile?complete=1')}>Complete profile</Button>} />
      )}
      <Row gutter={[14, 14]} style={{ marginBottom: 20 }}>
        <Col xs={24} sm={8}><StatCard title="Upcoming appointments" value={stats.loading ? '—' : Number(s.upcoming || 0)} icon={<ScheduleOutlined />} onClick={() => navigate('/appointments')} /></Col>
        <Col xs={24} sm={8}><StatCard title="Completed visits" value={stats.loading ? '—' : Number(s.completed || 0)} icon={<CheckCircleOutlined />} color="#16a34a" bg="#e8f7ee" onClick={() => navigate('/appointments?tab=past')} /></Col>
        <Col xs={24} sm={8}><StatCard title="Total appointments" value={stats.loading ? '—' : Number(s.total || 0)} icon={<CalendarOutlined />} color="#2563eb" bg="#eaf1ff" onClick={() => navigate('/appointments')} /></Col>
      </Row>

      <div className="acc-title" style={{ marginBottom: 10 }}>
        <h2 style={{ fontSize: 17 }}>Upcoming appointments</h2>
        <Button type="link" onClick={() => navigate('/appointments')}>View all</Button>
      </div>
      {upcoming.loading ? <Skeleton active /> : upcoming.data.length ? (
        upcoming.data.slice(0, 3).map((a) => <AppointmentCard key={a.appointment_id} a={a} onView={(x) => setViewId(x.appointment_id)} onChanged={reloadAll} />)
      ) : (
        <div className="record-card"><EmptyState text="You have no upcoming appointments" /><div style={{ textAlign: 'center' }}><Button type="primary" onClick={() => navigate('/book')}>Book now</Button></div></div>
      )}

      <div className="acc-title" style={{ margin: '24px 0 10px' }}><h2 style={{ fontSize: 17 }}>Quick links</h2></div>
      <div className="grid grid-4">
        {[
          [<SearchOutlined />, 'Find hospitals', '/hospitals'],
          [<MedicineBoxOutlined />, 'Medicine records', '/prescriptions'],
          [<ExperimentOutlined />, 'Lab reports', '/lab-reports'],
          [<FileTextOutlined />, 'Bills & payments', '/bills'],
        ].map(([icon, t, to]) => (
          <div key={to} className="dept-tile" role="button" tabIndex={0} onClick={() => navigate(to)} onKeyDown={(e) => e.key === 'Enter' && navigate(to)}>
            <div className="ic">{icon}</div><div className="t">{t}</div>
          </div>
        ))}
      </div>
      <AppointmentDrawer id={viewId} open={!!viewId} onClose={() => setViewId(null)} onChanged={reloadAll} showActions />
    </>
  );
}
