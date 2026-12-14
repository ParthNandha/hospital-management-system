import { useEffect, useState } from 'react';
import { Alert, App, Button, Card, Col, DatePicker, Input, Modal, Row, Select, Spin, Table, Tag, Tooltip } from 'antd';
import { CheckCircleOutlined, CloseCircleOutlined, EyeOutlined, InboxOutlined, LockOutlined, MailOutlined, ReloadOutlined, StopOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { IconAction, PageHeader, StatCard, useFetch } from '../../shared/components/common';
import { fmtDateTime, label } from '../../shared/format';

/** Emails sent for this hospital: patient updates, bills, lab, and staff/doctor account emails. */
const STATUS = {
  SENT: { color: 'green', text: 'Sent', icon: <CheckCircleOutlined /> },
  OUTBOX: { color: 'cyan', text: 'Dev outbox', icon: <InboxOutlined /> },
  FAILED: { color: 'red', text: 'Failed', icon: <CloseCircleOutlined /> },
  SKIPPED: { color: 'default', text: 'Skipped', icon: <StopOutlined /> },
};
const TEMPLATES = [
  'APPT_BOOKED', 'APPT_CONFIRMED', 'APPT_REJECTED', 'APPT_CANCELLED', 'APPT_AUTO_CANCELLED', 'APPT_RESCHEDULED', 'APPT_REMINDER',
  'APPT_COMPLETED', 'APPT_FOLLOW_UP', 'CONSULTATION_BILL', 'PHARMACY_INVOICE', 'PHARMACY_REFUND', 'LAB_PAYMENT', 'LAB_REPORT',
  'CREDENTIALS', 'PASSWORD_CHANGED', 'HOSPITAL_CREATED',
];
const typeLabel = (t) => (t === 'CREDENTIALS' ? 'Login credentials' : label(String(t || '').replace(/^APPT_/, 'Appointment ')) || '—');

export default function EmailLogsPage() {
  const { message } = App.useApp();
  const [status, setStatus] = useState();
  const [template, setTemplate] = useState();
  const [range, setRange] = useState(null);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState({ current: 1, pageSize: 20 });
  const [preview, setPreview] = useState(null); // { row, html, loading }

  useEffect(() => { const t = setTimeout(() => setQ(search.trim()), 350); return () => clearTimeout(t); }, [search]);
  useEffect(() => { setPage((p) => ({ ...p, current: 1 })); }, [status, template, range, q]);

  const { data, loading, reload } = useFetch(() => api.get('/email-logs', {
    params: {
      status, template, search: q || undefined,
      from: range?.[0]?.format('YYYY-MM-DD'), to: range?.[1]?.format('YYYY-MM-DD'),
      page: page.current, pageSize: page.pageSize,
    },
  }), [status, template, range, q, page.current, page.pageSize], null);

  const openPreview = async (row) => {
    setPreview({ row, html: null, loading: true });
    try {
      const r = await api.get(`/email-logs/${row.email_log_id}/preview`);
      setPreview({ row, html: r.data.html, loading: false });
    } catch (e) {
      message.error(e.message);
      setPreview(null);
    }
  };

  const s = data?.summary || { SENT: 0, OUTBOX: 0, FAILED: 0, SKIPPED: 0 };
  const delivered = s.SENT + s.OUTBOX;
  const filterBy = (st) => setStatus((cur) => (cur === st ? undefined : st));

  const columns = [
    { title: 'Time', dataIndex: 'created_at', width: 150, render: (v) => <span className="nowrap">{fmtDateTime(v)}</span> },
    {
      title: 'Recipient', dataIndex: 'to_email', render: (v, r) => (
        <div>
          <div style={{ fontWeight: 500 }}>{r.recipient_name || v}{r.recipient_type && <Tag style={{ marginLeft: 6 }}>{r.recipient_type}</Tag>}</div>
          <div className="muted" style={{ fontSize: 12 }}>{v}</div>
        </div>
      ),
    },
    { title: 'Subject', dataIndex: 'subject', render: (v) => <div style={{ maxWidth: 380, whiteSpace: 'normal' }}>{v}</div> },
    { title: 'Type', dataIndex: 'template', responsive: ['lg'], render: (t) => <Tag>{typeLabel(t)}</Tag> },
    {
      title: 'Status', dataIndex: 'status', width: 170, render: (st, r) => {
        const m = STATUS[st] || { color: 'default', text: st };
        return (
          <div>
            <Tag color={m.color} icon={m.icon}>{m.text}</Tag>
            {r.error && <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{r.error}</div>}
          </div>
        );
      },
    },
    {
      title: '', key: 'a', width: 56, align: 'center', render: (_, r) => {
        if (r.can_preview) return <IconAction title="View email" icon={<EyeOutlined />} onClick={() => openPreview(r)} />;
        if (['CREDENTIALS', 'OTP', 'PASSWORD_RESET'].includes(r.template)) return <IconAction title="Contains login credentials – content hidden" icon={<LockOutlined />} disabled />;
        return <Tooltip title={r.status === 'SKIPPED' ? 'Not sent – no content' : 'Content not stored'}><span className="muted">—</span></Tooltip>;
      },
    },
  ];

  return (
    <div className="page">
      <PageHeader title="Email Logs" subtitle="Emails sent to patients, doctors and staff for this hospital"
        extra={<Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>} />

      {data?.mode === 'DEV_OUTBOX' && (
        <Alert type="info" showIcon style={{ marginBottom: 16 }} title="Email server not configured"
          description="Emails are stored with status “Dev outbox” and are not delivered to inboxes. Add SMTP settings in backend/.env to send real email." />
      )}

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} md={6}><StatCard title={data?.mode === 'SMTP' ? 'Sent' : 'Sent / dev outbox'} value={delivered} icon={<MailOutlined />} onClick={() => filterBy(data?.mode === 'SMTP' ? 'SENT' : 'OUTBOX')} /></Col>
        <Col xs={12} md={6}><StatCard title="Failed" value={s.FAILED} icon={<CloseCircleOutlined />} color="#b91c1c" bg="#fef2f2" onClick={() => filterBy('FAILED')} /></Col>
        <Col xs={12} md={6}><StatCard title="Skipped (patient opted out)" value={s.SKIPPED} icon={<StopOutlined />} color="#64748b" bg="#f1f5f9" onClick={() => filterBy('SKIPPED')} /></Col>
        <Col xs={12} md={6}><StatCard title="Total emails" value={delivered + s.FAILED + s.SKIPPED} icon={<InboxOutlined />} color="#2563eb" bg="#eef6ff" onClick={() => setStatus(undefined)} /></Col>
      </Row>

      <Card>
        <div className="toolbar" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          <Input.Search allowClear placeholder="Search recipient or subject" style={{ width: 260 }} value={search} onChange={(e) => setSearch(e.target.value)} />
          <Select allowClear placeholder="Status" style={{ width: 150 }} value={status} onChange={setStatus}
            options={Object.entries(STATUS).map(([value, m]) => ({ value, label: m.text }))} />
          <Select allowClear showSearch placeholder="Email type" style={{ width: 220 }} value={template} onChange={setTemplate}
            options={TEMPLATES.map((t) => ({ value: t, label: typeLabel(t) }))} optionFilterProp="label" />
          <DatePicker.RangePicker value={range} onChange={setRange} allowClear />
        </div>
        <Table rowKey="email_log_id" loading={loading} dataSource={data?.items || []} columns={columns} size="middle" scroll={{ x: 'max-content' }}
          locale={{ emptyText: 'No emails yet' }}
          pagination={{
            current: page.current, pageSize: page.pageSize, total: data?.total || 0, showSizeChanger: true, pageSizeOptions: [20, 50, 100],
            showTotal: (t) => `${t} emails`, onChange: (current, pageSize) => setPage({ current, pageSize }),
          }} />
      </Card>

      <Modal open={!!preview} onCancel={() => setPreview(null)} footer={null} width={760} destroyOnHidden
        title={preview?.row ? <div><div>{preview.row.subject}</div><div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>To {preview.row.to_email} · {fmtDateTime(preview.row.created_at)}</div></div> : 'Email'}>
        {preview?.loading ? <div style={{ textAlign: 'center', padding: 40 }}><Spin /></div> : (
          <iframe title="Email preview" sandbox="" srcDoc={preview?.html || ''} style={{ width: '100%', height: '65vh', border: '1px solid #e2e8f0', borderRadius: 8 }} />
        )}
      </Modal>
    </div>
  );
}
