import { useEffect, useState } from 'react';
import { Alert, Button, Card, Col, DatePicker, Input, Row, Select, Table, Tag, Tooltip } from 'antd';
import { CheckCircleOutlined, CloseCircleOutlined, InboxOutlined, MessageOutlined, ReloadOutlined, StopOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { PageHeader, StatCard, useFetch } from '../../shared/components/common';
import { fmtDateTime, label } from '../../shared/format';

/** SMS sent to patients for this hospital's appointments, bills and lab tests. */
const STATUS = {
  SENT: { color: 'green', text: 'Sent', icon: <CheckCircleOutlined /> },
  OUTBOX: { color: 'cyan', text: 'Dev outbox', icon: <InboxOutlined /> },
  FAILED: { color: 'red', text: 'Failed', icon: <CloseCircleOutlined /> },
  SKIPPED: { color: 'default', text: 'Skipped', icon: <StopOutlined /> },
};
const TEMPLATES = [
  'APPT_BOOKED', 'APPT_CONFIRMED', 'APPT_REJECTED', 'APPT_CANCELLED', 'APPT_AUTO_CANCELLED', 'APPT_RESCHEDULED', 'APPT_REMINDER',
  'APPT_COMPLETED', 'APPT_FOLLOW_UP', 'CONSULTATION_BILL', 'PHARMACY_INVOICE', 'PHARMACY_REFUND', 'LAB_PAYMENT', 'LAB_REPORT',
];
const typeLabel = (t) => label(String(t || '').replace(/^APPT_/, 'Appointment ')) || '—';

export default function SmsLogsPage() {
  const [status, setStatus] = useState();
  const [template, setTemplate] = useState();
  const [range, setRange] = useState(null);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState({ current: 1, pageSize: 20 });

  useEffect(() => { const t = setTimeout(() => setQ(search.trim()), 350); return () => clearTimeout(t); }, [search]);
  useEffect(() => { setPage((p) => ({ ...p, current: 1 })); }, [status, template, range, q]);

  const { data, loading, reload } = useFetch(() => api.get('/sms-logs', {
    params: {
      status, template, search: q || undefined,
      from: range?.[0]?.format('YYYY-MM-DD'), to: range?.[1]?.format('YYYY-MM-DD'),
      page: page.current, pageSize: page.pageSize,
    },
  }), [status, template, range, q, page.current, page.pageSize], null);

  const s = data?.summary || { SENT: 0, OUTBOX: 0, FAILED: 0, SKIPPED: 0 };
  const delivered = s.SENT + s.OUTBOX;
  const filterBy = (st) => setStatus((cur) => (cur === st ? undefined : st));

  const columns = [
    { title: 'Time', dataIndex: 'created_at', width: 150, render: (v) => <span className="nowrap">{fmtDateTime(v)}</span> },
    {
      title: 'Patient', dataIndex: 'patient_name', render: (v, r) => (
        <div><div style={{ fontWeight: 500 }}>{v || '—'}</div><div className="muted mono" style={{ fontSize: 12 }}>{r.to_mobile || r.patient_mobile || 'No number'}</div></div>
      ),
    },
    { title: 'Type', dataIndex: 'template', responsive: ['md'], render: (t) => <Tag>{typeLabel(t)}</Tag> },
    { title: 'Message', dataIndex: 'message', render: (m) => <div style={{ maxWidth: 460, whiteSpace: 'normal', fontSize: 13 }}>{m}</div> },
    {
      title: 'Status', dataIndex: 'status', width: 170, render: (st, r) => {
        const m = STATUS[st] || { color: 'default', text: st };
        return (
          <div>
            <Tag color={m.color} icon={m.icon}>{m.text}</Tag>
            {r.error && <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{r.error}</div>}
            {r.provider_ref && <Tooltip title="Provider message ID"><div className="muted mono" style={{ fontSize: 11 }}>{r.provider_ref}</div></Tooltip>}
          </div>
        );
      },
    },
  ];

  return (
    <div className="page">
      <PageHeader title="SMS Logs" subtitle="Text messages sent to patients for this hospital's appointments, bills and lab tests"
        extra={<Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>} />

      {data?.mode === 'DEV_OUTBOX' && (
        <Alert type="info" showIcon style={{ marginBottom: 16 }} title="SMS provider not configured"
          description="Messages are recorded here with status “Dev outbox” but are not delivered to phones. Add Twilio settings in backend/.env to send real SMS." />
      )}

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} md={6}><StatCard title={data?.mode === 'TWILIO' ? 'Sent' : 'Sent / dev outbox'} value={delivered} icon={<MessageOutlined />} onClick={() => filterBy(data?.mode === 'TWILIO' ? 'SENT' : 'OUTBOX')} /></Col>
        <Col xs={12} md={6}><StatCard title="Failed" value={s.FAILED} icon={<CloseCircleOutlined />} color="#b91c1c" bg="#fef2f2" onClick={() => filterBy('FAILED')} /></Col>
        <Col xs={12} md={6}><StatCard title="Skipped (opted out / no number)" value={s.SKIPPED} icon={<StopOutlined />} color="#64748b" bg="#f1f5f9" onClick={() => filterBy('SKIPPED')} /></Col>
        <Col xs={12} md={6}><StatCard title="Total attempts" value={delivered + s.FAILED + s.SKIPPED} icon={<InboxOutlined />} color="#2563eb" bg="#eef6ff" onClick={() => setStatus(undefined)} /></Col>
      </Row>

      <Card>
        <div className="toolbar" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          <Input.Search allowClear placeholder="Search patient, mobile or message" style={{ width: 260 }} value={search} onChange={(e) => setSearch(e.target.value)} />
          <Select allowClear placeholder="Status" style={{ width: 150 }} value={status} onChange={setStatus}
            options={Object.entries(STATUS).map(([value, m]) => ({ value, label: m.text }))} />
          <Select allowClear showSearch placeholder="Message type" style={{ width: 220 }} value={template} onChange={setTemplate}
            options={TEMPLATES.map((t) => ({ value: t, label: typeLabel(t) }))} optionFilterProp="label" />
          <DatePicker.RangePicker value={range} onChange={setRange} allowClear />
        </div>
        <Table rowKey="sms_log_id" loading={loading} dataSource={data?.items || []} columns={columns} size="middle" scroll={{ x: 'max-content' }}
          locale={{ emptyText: 'No SMS yet. Messages appear here once patients who turned on SMS have appointments, bills or lab updates.' }}
          pagination={{
            current: page.current, pageSize: page.pageSize, total: data?.total || 0, showSizeChanger: true, pageSizeOptions: [20, 50, 100],
            showTotal: (t) => `${t} messages`, onChange: (current, pageSize) => setPage({ current, pageSize }),
          }} />
      </Card>
    </div>
  );
}
