import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, Col, Row, Spin, Table, Tag } from 'antd';
import {
  BankOutlined, UserOutlined, TeamOutlined, SmileOutlined, CalendarOutlined, ClockCircleOutlined,
  ApartmentOutlined, WalletOutlined, MedicineBoxOutlined,
} from '@ant-design/icons';
import { ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import dayjs from 'dayjs';
import api from '../../shared/api';
import { PageHeader, StatCard, EmptyState, useFetch } from '../../shared/components/common';
import { money, label } from '../../shared/format';

const INK = '#0e9f9a';
const AXIS = { fontSize: 12, fill: '#475569' };
const TT = { contentStyle: { borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 13 }, cursor: { fill: 'rgba(14,159,154,0.06)' } };
const STATUS_ORDER = ['PENDING', 'CONFIRMED', 'IN_WAITING', 'IN_PROGRESS', 'COMPLETED', 'ADMITTED', 'REJECTED', 'CANCELLED'];

export default function Dashboard() {
  const navigate = useNavigate();
  const { data, loading } = useFetch(() => api.get('/hospitals/stats'), [], null);
  const t = data?.totals || {};

  // Last 6 months incl. current, zero-filled
  const trend = useMemo(() => {
    const map = Object.fromEntries((data?.trend || []).map((r) => [r.month, Number(r.count)]));
    return Array.from({ length: 6 }, (_, i) => {
      const m = dayjs().subtract(5 - i, 'month');
      return { month: m.format('MMM YY'), Appointments: map[m.format('YYYY-MM')] || 0 };
    });
  }, [data]);

  const byStatus = useMemo(() => {
    const rows = (data?.byStatus || []).map((r) => ({ status: r.status, name: label(r.status), Appointments: Number(r.count) }));
    return rows.sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));
  }, [data]);

  if (loading && !data) return <div style={{ display: 'grid', placeItems: 'center', height: 300 }}><Spin /></div>;

  const tiles = [
    { title: 'Hospitals', value: t.hospitals, suffix: `${t.active_hospitals ?? 0} active`, icon: <BankOutlined />, color: '#0e9f9a', bg: '#e6f6f5', onClick: () => navigate('/hospitals') },
    { title: 'Doctors', value: t.doctors, icon: <UserOutlined />, color: '#2563eb', bg: '#eaf1fe' },
    { title: 'Staff', value: t.staff, icon: <TeamOutlined />, color: '#7c3aed', bg: '#f1ebfe' },
    { title: 'Patients', value: t.patients, icon: <SmileOutlined />, color: '#0891b2', bg: '#e6f6fb' },
    { title: 'Total Appointments', value: t.appointments, icon: <CalendarOutlined />, color: '#ea580c', bg: '#fdf0e7' },
    { title: "Today's Appointments", value: t.today_appointments, icon: <ClockCircleOutlined />, color: '#d97706', bg: '#fdf6e3' },
    { title: 'Master Departments', value: t.departments, icon: <ApartmentOutlined />, color: '#475569', bg: '#f1f5f9', onClick: () => navigate('/masters/departments') },
    { title: 'Consultation Revenue', value: money(t.consultation_revenue), icon: <WalletOutlined />, color: '#16a34a', bg: '#eaf7ee' },
    { title: 'Pharmacy Revenue', value: money(t.pharmacy_revenue), icon: <MedicineBoxOutlined />, color: '#16a34a', bg: '#eaf7ee' },
  ];

  const cols = [
    { title: 'Hospital', dataIndex: 'hospital_name', ellipsis: true },
    { title: 'Status', dataIndex: 'status_flag', width: 110, render: (v) => (v ? <Tag color="green">Active</Tag> : <Tag>Inactive</Tag>) },
    { title: 'Appointments', dataIndex: 'appointments', width: 130, align: 'right' },
    { title: 'Completed', dataIndex: 'completed', width: 120, align: 'right', render: (v) => Number(v || 0) },
  ];

  return (
    <div className="page">
      <PageHeader title="Platform Overview" subtitle="Statistics across all hospitals on the platform" />
      <Row gutter={[16, 16]}>
        {tiles.map((x) => (
          <Col key={x.title} xs={24} sm={12} lg={8} xxl={8}>
            <StatCard {...x} />
          </Col>
        ))}
      </Row>

      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} lg={12}>
          <Card title="Appointments – last 6 months" variant="outlined">
            <div style={{ height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trend} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke="#eef2f7" vertical={false} />
                  <XAxis dataKey="month" tick={AXIS} axisLine={{ stroke: '#cbd5e1' }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
                  <Tooltip {...TT} cursor={{ stroke: '#cbd5e1' }} />
                  <Line type="monotone" dataKey="Appointments" stroke={INK} strokeWidth={2} dot={{ r: 4, fill: INK, stroke: '#fff', strokeWidth: 2 }} activeDot={{ r: 6 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="Appointments by status" variant="outlined">
            <div style={{ height: 260 }}>
              {byStatus.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={byStatus} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                    <CartesianGrid stroke="#eef2f7" vertical={false} />
                    <XAxis dataKey="name" tick={AXIS} axisLine={{ stroke: '#cbd5e1' }} tickLine={false} interval={0} />
                    <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
                    <Tooltip {...TT} />
                    <Bar dataKey="Appointments" fill={INK} radius={[4, 4, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              ) : <EmptyState text="No appointments yet" />}
            </div>
          </Card>
        </Col>
      </Row>

      <Card title="Hospital-wise appointments" variant="outlined" style={{ marginTop: 16 }}>
        <Table rowKey="hospital_id" size="middle" columns={cols} dataSource={data?.perHospital || []} pagination={{ pageSize: 10, hideOnSinglePage: true }}
          scroll={{ x: 560 }} locale={{ emptyText: <EmptyState text="No hospitals yet" /> }} />
      </Card>
    </div>
  );
}
