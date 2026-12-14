import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Col, Row, Table } from 'antd';
import {
  AppstoreOutlined, CalendarOutlined, CheckCircleOutlined, ClockCircleOutlined, ExperimentOutlined, FieldTimeOutlined, HomeOutlined,
  HourglassOutlined, IdcardOutlined, ReloadOutlined, SolutionOutlined, UserAddOutlined, WalletOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '../../shared/api';
import { useAuth } from '../../shared/auth';
import { EmptyState, PageHeader, StatCard, useFetch } from '../../shared/components/common';
import { appointmentColumns, AppointmentDrawer } from '../../modules/appointments';
import { SimpleBarChart } from './charts';

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [viewId, setViewId] = useState(null);
  const stats = useFetch(() => api.get('/dashboard'), [], {});
  const today = useFetch(() => api.get('/appointments', { params: { scope: 'today' } }), [], []);
  const s = stats.data || {};
  const reloadAll = () => { stats.reload(); today.reload(); };

  const week = Array.from({ length: 7 }, (_, i) => {
    const d = dayjs().subtract(6 - i, 'day').format('YYYY-MM-DD');
    const row = (s.week || []).find((w) => String(w.date).slice(0, 10) === d);
    return { date: d, count: Number(row?.count || 0) };
  });

  const cards = [
    { title: "Today's appointments", value: s.today_total, icon: <CalendarOutlined />, color: '#2563eb', bg: '#eff6ff', to: '/appointments' },
    { title: 'Pending today', value: s.today_pending, icon: <HourglassOutlined />, color: '#b45309', bg: '#fffbeb', to: '/appointments?status=PENDING' },
    { title: 'In waiting', value: s.today_waiting, icon: <ClockCircleOutlined />, color: '#7c3aed', bg: '#f5f3ff', to: '/appointments?status=IN_WAITING' },
    { title: 'Completed today', value: s.today_completed, icon: <CheckCircleOutlined />, color: '#15803d', bg: '#f0fdf4', to: '/appointments?status=COMPLETED' },
    { title: 'Upcoming', value: s.upcoming, icon: <FieldTimeOutlined />, color: '#0e9f9a', bg: '#e6f6f5', to: '/appointments?scope=upcoming' },
    { title: 'Active doctors', value: s.doctors, icon: <SolutionOutlined />, color: '#0e9f9a', bg: '#e6f6f5', to: '/doctors' },
    { title: 'Active staff', value: s.staff, icon: <IdcardOutlined />, color: '#0369a1', bg: '#f0f9ff', to: '/staff' },
    { title: 'Departments', value: s.departments, icon: <AppstoreOutlined />, color: '#4f46e5', bg: '#eef2ff', to: '/departments' },
    { title: 'Admitted patients', value: s.admitted, icon: <UserAddOutlined />, color: '#be185d', bg: '#fdf2f8', to: '/admissions' },
    { title: 'Beds available', value: Number(s.beds_available || 0), suffix: `/ ${Number(s.beds || 0)}`, icon: <HomeOutlined />, color: '#15803d', bg: '#f0fdf4', to: '/beds' },
    { title: 'Pending cash bills', value: s.pending_cash_bills, icon: <WalletOutlined />, color: '#b45309', bg: '#fffbeb', to: '/bills' },
    { title: 'Pending lab tests', value: s.pending_lab_tests, icon: <ExperimentOutlined />, color: '#0369a1', bg: '#f0f9ff', to: '/lab/orders' },
  ];

  const cols = appointmentColumns({ onView: (a) => setViewId(a.appointment_id), onChanged: reloadAll });

  return (
    <div className="page">
      <PageHeader title={`Welcome, ${user?.name || 'Admin'}`} subtitle={`${user?.hospital_name || ''} · ${dayjs().format('dddd, DD MMM YYYY')}`}
        extra={<Button icon={<ReloadOutlined />} onClick={reloadAll}>Refresh</Button>} />
      <Row gutter={[14, 14]}>
        {cards.map((c) => (
          <Col key={c.title} xs={12} md={8} xl={6}>
            <StatCard title={c.title} value={stats.loading ? '…' : c.value ?? 0} suffix={c.suffix} icon={c.icon} color={c.color} bg={c.bg} onClick={() => navigate(c.to)} />
          </Col>
        ))}
      </Row>
      <Row gutter={[14, 14]} style={{ marginTop: 14 }}>
        <Col xs={24} xl={9}>
          <Card title="Appointments · last 7 days" style={{ height: '100%' }}>
            <SimpleBarChart data={week} xKey="date" series={[{ key: 'count', name: 'Appointments' }]} xFormatter={(d) => dayjs(d).format('ddd DD')} height={280} />
          </Card>
        </Col>
        <Col xs={24} xl={15}>
          <Card title="Today's appointments" extra={<Button type="link" onClick={() => navigate('/appointments')}>View all</Button>} style={{ height: '100%' }}>
            <Table rowKey="appointment_id" size="small" columns={cols} dataSource={today.data} loading={today.loading} scroll={{ x: 900 }}
              pagination={{ pageSize: 8, hideOnSinglePage: true, showSizeChanger: false }} locale={{ emptyText: <EmptyState text="No appointments today" /> }} />
          </Card>
        </Col>
      </Row>
      <AppointmentDrawer id={viewId} open={!!viewId} onClose={() => setViewId(null)} onChanged={reloadAll} />
    </div>
  );
}
