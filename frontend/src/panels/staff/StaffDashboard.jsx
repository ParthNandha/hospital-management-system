import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Col, Row, Table } from 'antd';
import {
  ApartmentOutlined, CalendarOutlined, CheckCircleOutlined, ClockCircleOutlined, DollarOutlined, ExperimentOutlined, FileTextOutlined,
  HomeOutlined, MedicineBoxOutlined, PlusOutlined, ReloadOutlined, ShopOutlined, TeamOutlined, UserAddOutlined,
} from '@ant-design/icons';
import api from '../../shared/api';
import { useAuth } from '../../shared/auth';
import { EmptyState, PageHeader, StatCard, useFetch } from '../../shared/components/common';
import { AppointmentDrawer, appointmentColumns } from '../../modules/appointments';
import { staffAccess } from './staffMenu';

const HIGHLIGHT = { IN_WAITING: '#f9f0ff', IN_PROGRESS: '#e6fffb' };

function shortcuts(a) {
  const s = [];
  if (a.reception) {
    s.push(['Book appointment', <PlusOutlined />, '/appointments?scope=today'], ['Register walk-in patient', <UserAddOutlined />, '/patients'],
      ['Consultation bills', <DollarOutlined />, '/consultation-bills'], ['Admit patient', <HomeOutlined />, '/admissions'], ['Bed board', <ApartmentOutlined />, '/beds'],
      ['Lab payments', <ExperimentOutlined />, '/lab-tests']);
  } else if (a.pharmacist) {
    s.push(['Pharmacy dashboard', <MedicineBoxOutlined />, '/pharmacy'], ['Prescription queue', <FileTextOutlined />, '/pharmacy/prescriptions'],
      ['Bills & transactions', <DollarOutlined />, '/pharmacy/transactions'], ['Medicines & stock', <ShopOutlined />, '/pharmacy/medicines']);
  } else if (a.lab) {
    s.push(['Pending lab tests', <ExperimentOutlined />, '/lab-tests']);
  } else {
    if (a.appointments) s.push(["Today's appointments", <CalendarOutlined />, '/appointments']);
    if (a.patients) s.push(['Patients', <TeamOutlined />, '/patients']);
    if (a.wards) s.push(['Admissions', <HomeOutlined />, '/admissions'], ['Bed board', <ApartmentOutlined />, '/beds']);
  }
  return s;
}

export default function StaffDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const a = staffAccess(user);
  const [viewId, setViewId] = useState(null);
  const { data: s, loading, reload } = useFetch(() => api.get('/dashboard'), [], {});
  const { data: queue, loading: qLoading, reload: qReload } = useFetch(() => api.get('/appointments', { params: { scope: 'today' } }), [], []);
  const d = s || {};
  const refresh = () => { reload(); qReload(); };

  const cards = [
    { title: "Today's appointments", value: d.today_total, icon: <CalendarOutlined />, color: '#2563eb', bg: '#e8f0fe', onClick: a.appointments ? () => navigate('/appointments') : undefined },
    { title: 'In waiting', value: d.today_waiting, icon: <ClockCircleOutlined />, color: '#7c3aed', bg: '#ede9fe' },
    { title: 'Completed today', value: d.today_completed, icon: <CheckCircleOutlined />, color: '#059669', bg: '#d1fae5' },
    a.wards && { title: 'Admitted patients', value: d.admitted, icon: <HomeOutlined />, color: '#db2777', bg: '#fce7f3', onClick: () => navigate('/admissions') },
    a.wards && { title: 'Beds available', value: d.beds_available, suffix: `/ ${d.beds ?? 0}`, icon: <ApartmentOutlined />, color: '#0e9f9a', bg: '#e6f6f5', onClick: () => navigate('/beds') },
    a.reception && { title: 'Pending cash bills', value: d.pending_cash_bills, icon: <DollarOutlined />, color: '#d97706', bg: '#fef3c7', onClick: () => navigate('/consultation-bills') },
    a.labTests && { title: 'Pending lab tests', value: d.pending_lab_tests, icon: <ExperimentOutlined />, color: '#0891b2', bg: '#cffafe', onClick: () => navigate('/lab-tests') },
  ].filter(Boolean);

  const columns = appointmentColumns({ onView: (r) => setViewId(r.appointment_id), onChanged: refresh });

  return (
    <div className="page">
      <PageHeader title={`Welcome, ${user?.name || ''}`} subtitle={`${user?.designation || 'Staff'} · ${user?.hospital_name || ''}`}
        extra={<Button icon={<ReloadOutlined />} onClick={refresh} loading={loading || qLoading}>Refresh</Button>} />
      <Row gutter={[16, 16]}>
        {cards.map((c) => <Col key={c.title} xs={24} sm={12} lg={8} xl={6}><StatCard {...c} /></Col>)}
      </Row>
      {shortcuts(a).length > 0 && (
        <Card title="Quick actions" style={{ marginTop: 16 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {shortcuts(a).map(([t, icon, path]) => <Button key={t} icon={icon} onClick={() => navigate(path)}>{t}</Button>)}
          </div>
        </Card>
      )}
      <Card title="Today's appointment queue" style={{ marginTop: 16 }} extra={a.appointments && <Button type="link" onClick={() => navigate('/appointments')}>Open appointments</Button>}>
        <Table rowKey="appointment_id" size="small" loading={qLoading} dataSource={queue || []} columns={columns} scroll={{ x: 1000 }} pagination={{ pageSize: 10, showSizeChanger: false }}
          onRow={(r) => ({ style: HIGHLIGHT[r.appointment_status] ? { background: HIGHLIGHT[r.appointment_status] } : undefined })}
          locale={{ emptyText: <EmptyState text="No appointments today" /> }} />
      </Card>
      <AppointmentDrawer id={viewId} open={!!viewId} onClose={() => setViewId(null)} onChanged={refresh} />
    </div>
  );
}
