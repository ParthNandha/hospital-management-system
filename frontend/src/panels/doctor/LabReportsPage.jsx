import { useState } from 'react';
import { Button, Card, Input, Select, Space, Table, Tooltip } from 'antd';
import { FileSearchOutlined, FileTextOutlined, ReloadOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { EmptyState, IconAction, PageHeader, StatusTag, useFetch } from '../../shared/components/common';
import { fmtDateTime, label, money } from '../../shared/format';
import { labReportUrl } from '../../modules/appointments';
import { PatientDrawer } from '../../modules/patients';

const STATUSES = ['PENDING', 'SAMPLE_COLLECTED', 'REPORTED', 'CANCELLED'];

/** Lab tests ordered by the logged-in doctor, with report links. */
export default function LabReportsPage() {
  const [status, setStatus] = useState([]);
  const [search, setSearch] = useState('');
  const [patientId, setPatientId] = useState(null);
  const { data, loading, reload } = useFetch(() => api.get('/lab/tests', { params: { status: status.length ? status.join(',') : undefined, search: search || undefined } }), [status.join(','), search], []);

  const columns = [
    { title: 'Test', dataIndex: 'test_name', render: (v, t) => <div><div style={{ fontWeight: 500 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{[t.test_code, t.sample_type].filter(Boolean).join(' · ')}</div></div> },
    { title: 'Patient', dataIndex: 'patient_name', render: (v, t) => <div><div>{v}</div><div className="muted" style={{ fontSize: 12 }}>{t.patient_mobile}</div></div> },
    { title: 'Source', key: 'src', responsive: ['md'], render: (_, t) => <span className="mono" style={{ fontSize: 12 }}>{t.appointment_no || t.admission_no || '—'}</span> },
    { title: 'Ordered', dataIndex: 'created_at', responsive: ['lg'], render: (v) => <span className="nowrap">{fmtDateTime(v)}</span> },
    { title: 'Price', dataIndex: 'price', responsive: ['lg'], render: (v, t) => <div className="nowrap">{money(v)} <StatusTag status={t.payment_status} /></div> },
    { title: 'Status', dataIndex: 'test_status', render: (s) => <StatusTag status={s} /> },
    { title: 'Result summary', dataIndex: 'result_summary', ellipsis: true, responsive: ['xl'], render: (v) => v || <span className="muted">—</span> },
    {
      title: 'Actions', key: 'act', width: 100, fixed: 'right', render: (_, t) => (
        <Space size={4}>
          {t.lab_report_id
            ? <IconAction title={`Open report${t.reported_at ? ` (uploaded ${fmtDateTime(t.reported_at)})` : ''}`} type="primary" icon={<FileTextOutlined />} href={labReportUrl(t.lab_test_id)} />
            : <Tooltip title="Report not uploaded yet"><Button size="small" shape="circle" icon={<FileTextOutlined />} disabled aria-label="Report not uploaded" /></Tooltip>}
          <IconAction title="Patient history" icon={<FileSearchOutlined />} onClick={() => setPatientId(t.patient_id)} />
        </Space>
      ),
    },
  ];

  return (
    <div className="page">
      <PageHeader title="Lab reports" subtitle="Investigations you have ordered and their reports" extra={<Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>} />
      <Card>
        <div className="toolbar">
          <Input.Search allowClear placeholder="Search patient, test, appointment no" style={{ width: 300 }} onSearch={setSearch} />
          <Select mode="multiple" allowClear placeholder="Status" style={{ minWidth: 220 }} value={status} onChange={setStatus} maxTagCount="responsive"
            options={STATUSES.map((s) => ({ value: s, label: label(s) }))} />
        </div>
        <Table rowKey="lab_test_id" columns={columns} dataSource={data} loading={loading} scroll={{ x: 900 }}
          pagination={{ pageSize: 20, hideOnSinglePage: true, showSizeChanger: false }} locale={{ emptyText: <EmptyState text="No lab tests found" /> }} />
      </Card>
      <PatientDrawer id={patientId} open={!!patientId} onClose={() => setPatientId(null)} />
    </div>
  );
}
