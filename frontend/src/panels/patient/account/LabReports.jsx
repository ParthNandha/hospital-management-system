import { Alert, Button, Skeleton, Table, Tooltip } from 'antd';
import { FilePdfOutlined } from '@ant-design/icons';
import api from '../../../shared/api';
import { EmptyState, StatusTag, useFetch } from '../../../shared/components/common';
import { fmtDateTime, label, money } from '../../../shared/format';
import { labReportUrl } from '../../../modules/appointments';
import { AccTitle } from '../components';

const isDue = (t) => t.payment_status !== 'PAID' && t.test_status !== 'CANCELLED';

export default function LabReports() {
  const { data, loading } = useFetch(() => api.get('/lab/tests'), [], []);
  const rows = data || [];
  const due = rows.filter(isDue);
  const dueTotal = due.reduce((s, t) => s + Number(t.price || 0), 0);

  const cols = [
    { title: 'Test', dataIndex: 'test_name', render: (v, t) => <div><div style={{ fontWeight: 500 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{t.test_code}{t.sample_type ? ` · ${t.sample_type}` : ''}</div></div> },
    { title: 'Doctor / Hospital', dataIndex: 'doctor_name', responsive: ['md'], render: (v, t) => <div><div>{v}</div><div className="muted" style={{ fontSize: 12 }}>{t.hospital_name}</div></div> },
    { title: 'Ordered', dataIndex: 'created_at', responsive: ['lg'], render: (v, t) => <div><div>{fmtDateTime(v)}</div><div className="muted mono" style={{ fontSize: 11 }}>{t.appointment_no || t.admission_no}</div></div> },
    { title: 'Status', dataIndex: 'test_status', render: (s) => <StatusTag status={s} /> },
    {
      title: 'Payment', dataIndex: 'payment_status', render: (s, t) => (
        <div style={{ fontSize: 12 }}>
          <StatusTag status={s} />
          <div><strong>{money(t.price)}</strong></div>
          {s === 'PAID'
            ? <div className="muted">{label(t.payment_mode)}{t.paid_at ? ` · ${fmtDateTime(t.paid_at)}` : ''}</div>
            : t.test_status !== 'CANCELLED' && <div style={{ color: '#b45309' }}>Pay at hospital</div>}
        </div>
      ),
    },
    {
      title: 'Result', dataIndex: 'result_summary', responsive: ['md'], render: (v, t) => {
        if (t.lab_report_id) return <div><div>{v || '—'}</div><div className="muted" style={{ fontSize: 12 }}>{fmtDateTime(t.reported_at)}</div></div>;
        if (t.test_status === 'CANCELLED') return <span className="muted">—</span>;
        return <span className="muted">{isDue(t) ? 'Awaiting payment' : 'Awaiting report'}</span>;
      },
    },
    {
      title: 'Report', key: 'r', width: 90, render: (_, t) => (t.lab_report_id ? (
        <Tooltip title="Open report"><Button size="small" type="primary" ghost icon={<FilePdfOutlined />} href={labReportUrl(t.lab_test_id)} target="_blank" rel="noopener noreferrer">View</Button></Tooltip>
      ) : '—'),
    },
  ];
  return (
    <>
      <AccTitle title="Lab reports" subtitle="Tests ordered by your doctors, their payment status and reports." />
      {!loading && due.length > 0 && (
        <Alert type="warning" showIcon style={{ marginBottom: 14 }}
          title={`${due.length} lab test${due.length > 1 ? 's' : ''} awaiting payment · ${money(dueTotal)} due`}
          description="Please pay at the hospital (cash, UPI or card). Your report is uploaded only after the payment is received." />
      )}
      {loading ? <Skeleton active paragraph={{ rows: 6 }} /> : rows.length ? (
        <div className="record-card" style={{ padding: 0, overflow: 'hidden' }}>
          <Table rowKey="lab_test_id" dataSource={rows} columns={cols} pagination={{ pageSize: 10, hideOnSinglePage: true }} scroll={{ x: 'max-content' }} />
        </div>
      ) : <div className="record-card"><EmptyState text="No lab tests yet" /></div>}
    </>
  );
}
