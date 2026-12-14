import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { Alert, Button, Card, Col, Row, Space, Table, Tag, Tooltip } from 'antd';
import {
  CalendarOutlined, CheckCircleOutlined, ClockCircleOutlined, EyeOutlined, HomeOutlined, HourglassOutlined, ReloadOutlined, ScheduleOutlined, TeamOutlined,
} from '@ant-design/icons';
import api from '../../shared/api';
import { useAuth } from '../../shared/auth';
import { EmptyState, IconAction, PageHeader, StatCard, StatusTag, useFetch } from '../../shared/components/common';
import { fmtDate, fmtDateTime, fmtTime, label } from '../../shared/format';
import { AppointmentActions, AppointmentDrawer, appointmentColumns } from '../../modules/appointments';
import { useDoctorRowActions } from './DoctorAppointments';

const CONFIRM_HOURS = 4;
const parseTs = (s) => dayjs(String(s).replace(' ', 'T'));

function Deadline({ createdAt }) {
  const deadline = parseTs(createdAt).add(CONFIRM_HOURS, 'hour');
  const mins = deadline.diff(dayjs(), 'minute');
  if (mins <= 0) return <Tag color="red">Window expired</Tag>;
  const text = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m left` : `${mins}m left`;
  return (
    <Tooltip title={`Confirm before ${fmtDateTime(deadline.format('YYYY-MM-DD HH:mm:ss'))}`}>
      <Tag color={mins < 60 ? 'volcano' : 'gold'} icon={<HourglassOutlined />}>{text}</Tag>
    </Tooltip>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [viewId, setViewId] = useState(null);
  const { extra, drawer, openConsultation } = useDoctorRowActions();
  const stats = useFetch(() => api.get('/dashboard'), [], {});
  const today = useFetch(() => api.get('/appointments', { params: { scope: 'today' } }), [], []);
  const upcoming = useFetch(() => api.get('/appointments', { params: { scope: 'upcoming' } }), [], []);
  const pending = useFetch(() => api.get('/appointments', { params: { status: 'PENDING' } }), [], []);
  const admitted = useFetch(() => api.get('/hospital/admissions', { params: { status: 'ADMITTED' } }), [], []);
  const reloadAll = () => { stats.reload(); today.reload(); upcoming.reload(); pending.reload(); admitted.reload(); };

  const s = stats.data || {};
  const cols = appointmentColumns({ showDoctor: false, onView: (a) => setViewId(a.appointment_id), onChanged: reloadAll, onComplete: openConsultation, extra });
  const inProgress = (today.data || []).filter((a) => a.appointment_status === 'IN_PROGRESS');

  const pendingCols = [
    { title: 'Appointment', dataIndex: 'appointment_no', render: (v) => <span className="mono" style={{ fontSize: 12 }}>{v}</span> },
    { title: 'Patient', dataIndex: 'patient_name', render: (v, a) => <div><div style={{ fontWeight: 500 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{a.patient_mobile}</div></div> },
    { title: 'Date & time', dataIndex: 'appointment_date', render: (d, a) => <div className="nowrap">{fmtDate(d)}<div className="muted">{fmtTime(a.appointment_time)}</div></div> },
    { title: 'Requested', dataIndex: 'created_at', responsive: ['md'], render: (v) => <span className="nowrap">{fmtDateTime(v)}</span> },
    { title: 'Confirm within', key: 'deadline', render: (_, a) => <Deadline createdAt={a.created_at} /> },
    {
      title: 'Actions', key: 'act', width: 150, render: (_, a) => (
        <Space size={4}>
          <IconAction title="View details" icon={<EyeOutlined />} onClick={() => setViewId(a.appointment_id)} />
          <AppointmentActions appointment={a} onChanged={reloadAll} onComplete={openConsultation} />
        </Space>
      ),
    },
  ];

  const tableProps = { rowKey: 'appointment_id', size: 'middle', scroll: { x: 900 }, pagination: { pageSize: 8, hideOnSinglePage: true, showSizeChanger: false } };

  return (
    <div className="page">
      <PageHeader title={`Welcome, ${user?.name || 'Doctor'}`} subtitle={`${user?.hospital_name || ''} · ${dayjs().format('dddd, DD MMM YYYY')}`}
        extra={<Button icon={<ReloadOutlined />} onClick={reloadAll}>Refresh</Button>} />

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} md={8} xl={4}><StatCard title="Today's appointments" value={s.today_total} icon={<CalendarOutlined />} onClick={() => navigate('/appointments')} /></Col>
        <Col xs={12} md={8} xl={4}><StatCard title="Pending confirmation" value={s.pending_total} icon={<ClockCircleOutlined />} color="#b45309" bg="#fef3c7" /></Col>
        <Col xs={12} md={8} xl={4}><StatCard title="Active today" value={s.today_active} icon={<ScheduleOutlined />} color="#0891b2" bg="#e0f2fe" /></Col>
        <Col xs={12} md={8} xl={4}><StatCard title="In waiting" value={s.today_waiting} icon={<TeamOutlined />} color="#7c3aed" bg="#ede9fe" /></Col>
        <Col xs={12} md={8} xl={4}><StatCard title="Completed today" value={s.today_completed} icon={<CheckCircleOutlined />} color="#16a34a" bg="#dcfce7" /></Col>
        <Col xs={12} md={8} xl={4}><StatCard title="Admitted patients" value={s.admitted} icon={<HomeOutlined />} color="#c026d3" bg="#fae8ff" onClick={() => navigate('/inpatients')} /></Col>
      </Row>

      {inProgress.length > 0 && (
        <Alert type="info" showIcon style={{ marginBottom: 16 }} title={`${inProgress.length} consultation(s) in progress`}
          description={<Space wrap>{inProgress.map((a) => <Button key={a.appointment_id} size="small" type="primary" ghost onClick={() => openConsultation(a)}>{a.patient_name} · {fmtTime(a.appointment_time)}</Button>)}</Space>} />
      )}

      <Card title={<span>Pending confirmation <Tag color="gold">{pending.data?.length || 0}</Tag></span>} style={{ marginBottom: 16 }}
        extra={<span className="muted" style={{ fontSize: 12 }}>Confirm within {CONFIRM_HOURS} hours of booking, otherwise the request is auto-cancelled</span>}>
        <Table {...tableProps} scroll={{ x: 760 }} columns={pendingCols} dataSource={pending.data} loading={pending.loading} locale={{ emptyText: <EmptyState text="No appointments waiting for confirmation" /> }} />
      </Card>

      <Card title="Today's appointments" style={{ marginBottom: 16 }} extra={<Button type="link" onClick={() => navigate('/appointments')}>View all</Button>}>
        <Table {...tableProps} columns={cols} dataSource={today.data} loading={today.loading} locale={{ emptyText: <EmptyState text="No appointments today" /> }} />
      </Card>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={15}>
          <Card title="Upcoming appointments" extra={<Button type="link" onClick={() => navigate('/appointments?scope=upcoming')}>View all</Button>}>
            <Table {...tableProps} scroll={{ x: 640 }} dataSource={upcoming.data} loading={upcoming.loading} locale={{ emptyText: <EmptyState text="No upcoming appointments" /> }}
              columns={[
                { title: 'Date & time', dataIndex: 'appointment_date', render: (d, a) => <div className="nowrap">{fmtDate(d)}<div className="muted">{fmtTime(a.appointment_time)}</div></div> },
                { title: 'Patient', dataIndex: 'patient_name', render: (v, a) => <div>{v}{a.is_follow_up ? <Tag color="geekblue" style={{ marginLeft: 6 }}>Follow-up</Tag> : null}</div> },
                { title: 'Type', dataIndex: 'appointment_type', render: label, responsive: ['md'] },
                { title: 'Status', dataIndex: 'appointment_status', render: (st) => <StatusTag status={st} /> },
                { title: '', key: 'v', width: 90, render: (_, a) => <Space size={4}><IconAction title="View details" icon={<EyeOutlined />} onClick={() => setViewId(a.appointment_id)} />{extra(a)}</Space> },
              ]} />
          </Card>
        </Col>
        <Col xs={24} xl={9}>
          <Card title="My admitted patients" extra={<Button type="link" onClick={() => navigate('/inpatients')}>Open</Button>}>
            <Table rowKey="admission_id" size="small" pagination={{ pageSize: 6, hideOnSinglePage: true }} dataSource={admitted.data} loading={admitted.loading}
              locale={{ emptyText: <EmptyState text="No admitted patients" /> }}
              onRow={(r) => ({ onClick: () => navigate(`/inpatients/${r.admission_id}`), style: { cursor: 'pointer' } })}
              columns={[
                { title: 'Patient', dataIndex: 'patient_name', render: (v, r) => <div><div style={{ fontWeight: 500 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{r.admission_no}</div></div> },
                { title: 'Bed', dataIndex: 'bed_number', render: (b, r) => (b ? <span className="nowrap">{r.ward_name} · {b}</span> : <Tag>Not assigned</Tag>) },
                { title: 'Condition', dataIndex: 'latest_condition', render: (c) => (c ? <StatusTag status={c} /> : <span className="muted">—</span>) },
              ]} />
          </Card>
        </Col>
      </Row>

      <AppointmentDrawer id={viewId} open={!!viewId} onClose={() => setViewId(null)} onChanged={reloadAll} onComplete={openConsultation} />
      {drawer}
    </div>
  );
}
