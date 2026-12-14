import { useState } from 'react';
import { Alert, App, Button, Card, Form, Input, Modal, Radio, Select, Space, Table, Upload } from 'antd';
import { CloseCircleOutlined, DollarOutlined, ExperimentOutlined, FileSearchOutlined, InboxOutlined, ReloadOutlined, SyncOutlined, UploadOutlined } from '@ant-design/icons';
import api, { toFormData } from '../../shared/api';
import { useAuth, isLabStaff, isReceptionist } from '../../shared/auth';
import { EmptyState, IconAction, PageHeader, StatusTag, useAction, useFetch } from '../../shared/components/common';
import { fmtDateTime, label, money } from '../../shared/format';
import { labReportUrl } from '../appointments';

const TEST_STATUSES = ['PENDING', 'SAMPLE_COLLECTED', 'REPORTED', 'CANCELLED'];
const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED_EXT = ['.pdf', '.jpg', '.jpeg', '.png'];
const ALLOWED_MIME = ['application/pdf', 'image/jpeg', 'image/png'];

function PaymentModal({ test, onClose, onDone }) {
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  const submit = async (v) => { if (await run(() => api.patch(`/lab/tests/${test.lab_test_id}/payment`, v))) { onDone(); onClose(); } };
  return (
    <Modal title="Record lab payment" open={!!test} onCancel={onClose} onOk={() => form.submit()} okText="Mark as paid" confirmLoading={busy} destroyOnHidden width={440}>
      {test && (
        <>
          <div style={{ background: '#f1f5f9', borderRadius: 8, padding: '10px 14px', marginBottom: 14 }}>
            <div style={{ fontWeight: 500 }}>{test.test_name} — {test.patient_name}</div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span className="muted">Amount</span><b>{money(test.price)}</b></div>
          </div>
          <Form form={form} layout="vertical" onFinish={submit} initialValues={{ payment_mode: 'CASH' }} preserve={false}>
            <Form.Item name="payment_mode" label="Payment mode" rules={[{ required: true }]}>
              <Radio.Group optionType="button" buttonStyle="solid" options={['CASH', 'UPI', 'CARD'].map((m) => ({ value: m, label: m }))} />
            </Form.Item>
          </Form>
        </>
      )}
    </Modal>
  );
}

function ReportModal({ test, onClose, onDone }) {
  const [form] = Form.useForm();
  const { message } = App.useApp();
  const [file, setFile] = useState(null);
  const { run, busy } = useAction();
  const replace = !!test?.lab_report_id;

  const beforeUpload = (f) => {
    const ext = f.name.slice(f.name.lastIndexOf('.')).toLowerCase();
    if (!ALLOWED_EXT.includes(ext) || (f.type && !ALLOWED_MIME.includes(f.type))) { message.error('Report must be a PDF, JPG or PNG file'); return Upload.LIST_IGNORE; }
    if (f.size > MAX_SIZE) { message.error('File is larger than 5 MB'); return Upload.LIST_IGNORE; }
    setFile(f);
    return false;
  };

  const submit = async (v) => {
    if (!file) { message.error('Please attach the report file'); return; }
    const r = await run(() => api.post(`/lab/tests/${test.lab_test_id}/report${replace ? '?replace=1' : ''}`, toFormData({ report: file, result_summary: v.result_summary })), replace ? 'Report replaced' : 'Report uploaded');
    if (r) { onDone(); onClose(); }
  };

  return (
    <Modal title={replace ? 'Replace lab report' : 'Upload lab report'} open={!!test} onCancel={onClose} onOk={() => form.submit()} okText={replace ? 'Replace report' : 'Upload'} confirmLoading={busy} destroyOnHidden width={520}
      afterClose={() => setFile(null)}>
      {test && (
        <>
          <div style={{ marginBottom: 12 }}><b>{test.test_name}</b> <span className="muted">· {test.patient_name} · {test.doctor_name}</span></div>
          {replace && <Alert type="warning" showIcon style={{ marginBottom: 12 }} title={`The existing report (${test.original_name || 'file'}) will be replaced.`} />}
          <Form form={form} layout="vertical" onFinish={submit} initialValues={{ result_summary: test.result_summary || '' }} preserve={false}>
            <Form.Item label="Report file" required extra="PDF, JPG or PNG — max 5 MB">
              <Upload.Dragger accept=".pdf,.jpg,.jpeg,.png" maxCount={1} beforeUpload={beforeUpload} onRemove={() => setFile(null)} fileList={file ? [{ uid: '1', name: file.name, status: 'done' }] : []}>
                <p className="ant-upload-drag-icon"><InboxOutlined /></p>
                <p className="ant-upload-text">Click or drag the report file here</p>
              </Upload.Dragger>
            </Form.Item>
            <Form.Item name="result_summary" label="Result summary" rules={[{ max: 1000 }]}>
              <Input.TextArea rows={3} placeholder="Key findings (visible to the doctor and patient)" />
            </Form.Item>
          </Form>
        </>
      )}
    </Modal>
  );
}

/**
 * Laboratory tests ordered by doctors. Lab staff / Admin: collect sample, cancel, upload report, record payment.
 * Receptionist: record payment and view reports.
 */
export default function LabTestsPage() {
  const { user } = useAuth();
  const { modal } = App.useApp();
  const isLab = user?.role === 'ADMIN' || isLabStaff(user);
  const canPay = isLab || isReceptionist(user);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState([]);
  const [payment, setPayment] = useState();
  const [payFor, setPayFor] = useState(null);
  const [reportFor, setReportFor] = useState(null);
  const { run } = useAction();

  const { data, loading, reload } = useFetch(() => api.get('/lab/tests', {
    params: { search: q || undefined, status: status.length ? status.join(',') : undefined, payment_status: payment },
  }), [q, status, payment], []);

  const setTestStatus = (t, to) => modal.confirm({
    title: to === 'CANCELLED' ? `Cancel ${t.test_name}?` : `Mark sample collected for ${t.test_name}?`,
    content: `Patient: ${t.patient_name}`,
    okText: to === 'CANCELLED' ? 'Cancel test' : 'Sample collected', okButtonProps: { danger: to === 'CANCELLED' }, cancelText: 'Close',
    onOk: async () => { if (await run(() => api.patch(`/lab/tests/${t.lab_test_id}/status`, { test_status: to }), to === 'CANCELLED' ? 'Test cancelled' : 'Sample collected')) reload(); },
  });

  const columns = [
    { title: 'Test', dataIndex: 'test_name', render: (v, t) => <div style={{ minWidth: 140 }}><div style={{ fontWeight: 500 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{[t.test_code, t.sample_type].filter(Boolean).join(' · ')}</div></div> },
    { title: 'Patient', dataIndex: 'patient_name', render: (v, t) => <div><div>{v}</div><div className="muted" style={{ fontSize: 12 }}>{t.patient_mobile}</div></div> },
    { title: 'Doctor', dataIndex: 'doctor_name', responsive: ['md'] },
    { title: 'Reference', responsive: ['lg'], render: (_, t) => <div className="mono" style={{ fontSize: 12 }}>{t.appointment_no || t.admission_no || '—'}<div className="muted" style={{ fontFamily: 'inherit' }}>{fmtDateTime(t.created_at)}</div></div> },
    { title: 'Price', dataIndex: 'price', align: 'right', render: money },
    { title: 'Status', dataIndex: 'test_status', render: (s) => <StatusTag status={s} /> },
    { title: 'Payment', dataIndex: 'payment_status', render: (s, t) => <Space orientation="vertical" size={2}><StatusTag status={s} />{t.payment_mode && <span className="muted" style={{ fontSize: 12 }}>{t.payment_mode}</span>}</Space> },
    { title: 'Report', responsive: ['md'], render: (_, t) => (t.lab_report_id ? <div style={{ maxWidth: 200, fontSize: 12 }}>{t.result_summary || <span className="muted">Uploaded</span>}<div className="muted">{fmtDateTime(t.reported_at)}</div></div> : '—') },
    { title: 'Actions', key: 'a', fixed: 'right', width: 170, render: (_, t) => {
      const open = t.test_status !== 'CANCELLED';
      return (
        <Space size={4}>
          {t.lab_report_id && <IconAction title="View report" icon={<FileSearchOutlined />} href={labReportUrl(t.lab_test_id)} />}
          {isLab && t.test_status === 'PENDING' && <IconAction title="Mark sample collected" icon={<ExperimentOutlined />} onClick={() => setTestStatus(t, 'SAMPLE_COLLECTED')} />}
          {canPay && open && t.payment_status === 'UNPAID' && <IconAction title="Record payment" icon={<DollarOutlined />} onClick={() => setPayFor(t)} />}
          {isLab && open && (t.payment_status === 'PAID'
            ? <IconAction title={t.lab_report_id ? 'Replace report' : 'Upload report'} icon={t.lab_report_id ? <SyncOutlined /> : <UploadOutlined />} onClick={() => setReportFor(t)} />
            : <IconAction title="Upload available after payment" icon={<UploadOutlined />} disabled />)}
          {isLab && ['PENDING', 'SAMPLE_COLLECTED'].includes(t.test_status) && t.payment_status !== 'PAID' && <IconAction title="Cancel test" icon={<CloseCircleOutlined />} danger onClick={() => setTestStatus(t, 'CANCELLED')} />}
        </Space>
      );
    } },
  ];

  return (
    <div className="page">
      <PageHeader title="Lab Tests" subtitle={isLab ? 'Collect samples, upload reports and record payments' : 'Record lab test payments and view reports'} extra={<Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>} />
      <Card>
        <div className="toolbar">
          <Input.Search allowClear placeholder="Patient / test / appointment no." style={{ width: 280, maxWidth: '100%' }} value={search}
            onChange={(e) => { setSearch(e.target.value); if (!e.target.value) setQ(''); }} onSearch={(v) => setQ(v.trim())} />
          <Select mode="multiple" allowClear placeholder="Test status" style={{ minWidth: 200 }} value={status} onChange={setStatus} maxTagCount="responsive"
            options={TEST_STATUSES.map((s) => ({ value: s, label: label(s) }))} />
          <Select allowClear placeholder="Payment status" style={{ width: 160 }} value={payment} onChange={setPayment} options={[{ value: 'UNPAID', label: 'Unpaid' }, { value: 'PAID', label: 'Paid' }]} />
        </div>
        <Table rowKey="lab_test_id" loading={loading} dataSource={data} columns={columns} scroll={{ x: 1050 }} pagination={{ pageSize: 20, showSizeChanger: false }}
          locale={{ emptyText: <EmptyState text="No lab tests found" /> }} />
      </Card>
      <PaymentModal test={payFor} onClose={() => setPayFor(null)} onDone={reload} />
      <ReportModal test={reportFor} onClose={() => setReportFor(null)} onDone={reload} />
    </div>
  );
}
