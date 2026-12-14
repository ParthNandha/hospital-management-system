import { useEffect, useState } from 'react';
import { App, Button, Card, Form, Input, InputNumber, Modal, Select, Space, Table, Tag } from 'antd';
import { CheckCircleOutlined, EditOutlined, PlusOutlined, ReloadOutlined, StopOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { EmptyState, IconAction, PageHeader, StatusTag, useAction, useFetch } from '../../shared/components/common';
import { money } from '../../shared/format';

function LabTestModal({ open, test, assigned, onClose, onSaved }) {
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  const [master, setMaster] = useState([]);
  useEffect(() => { if (open && !test) api.get('/masters/lab-tests').then((r) => setMaster(r.data)).catch(() => setMaster([])); }, [open, test]);
  const taken = new Set(assigned.map((a) => a.master_lab_test_id));
  const save = async () => {
    const v = await form.validateFields();
    const r = await run(() => (test ? api.put(`/hospital/lab-tests/${test.hospital_lab_test_id}`, v) : api.post('/hospital/lab-tests', v)), test ? 'Price updated' : 'Lab test added to your hospital');
    if (r) { onSaved(); onClose(); }
  };
  return (
    <Modal open={open} onCancel={onClose} onOk={save} confirmLoading={busy} destroyOnHidden okText={test ? 'Save' : 'Add test'} title={test ? `Edit ${test.test_name}` : 'Add lab test from master'}>
      <Form form={form} layout="vertical" preserve={false} initialValues={test || { turnaround_hours: 24 }}>
        {!test && (
          <Form.Item name="master_lab_test_id" label="Lab test" rules={[{ required: true, message: 'Select a lab test' }]} extra="Tests are maintained by the Super Admin in the Lab Test Master">
            <Select showSearch optionFilterProp="label" placeholder="Select test"
              options={master.filter((m) => !taken.has(m.master_lab_test_id)).map((m) => ({ value: m.master_lab_test_id, label: `${m.test_name}${m.test_code ? ` (${m.test_code})` : ''}${m.sample_type ? ` · ${m.sample_type}` : ''}` }))} />
          </Form.Item>
        )}
        <Space size={12} wrap style={{ width: '100%' }}>
          <Form.Item name="price" label="Price" rules={[{ required: true, message: 'Enter the price' }]}>
            <InputNumber min={1} max={1000000} precision={2} prefix="₹" style={{ width: 200 }} />
          </Form.Item>
          <Form.Item name="turnaround_hours" label="Turnaround (hours)" rules={[{ required: true }]}>
            <InputNumber min={1} max={720} precision={0} style={{ width: 180 }} />
          </Form.Item>
        </Space>
      </Form>
    </Modal>
  );
}

/** Hospital lab test catalogue: master tests assigned to this hospital with own price & turnaround. */
export default function LabPricingPage() {
  const { modal } = App.useApp();
  const { run } = useAction();
  const [q, setQ] = useState('');
  const [modalState, setModalState] = useState({ open: false, test: null });
  const { data, loading, reload } = useFetch(() => api.get('/hospital/lab-tests'), [], []);
  const rows = data.filter((t) => `${t.test_name} ${t.test_code} ${t.sample_type}`.toLowerCase().includes(q.toLowerCase()));

  const toggle = (t) => {
    const to = t.status_flag ? 0 : 1;
    modal.confirm({
      title: `${to ? 'Activate' : 'Deactivate'} ${t.test_name}?`,
      content: to ? 'Doctors can order this test again.' : 'Doctors will not be able to order this test. Existing orders are unaffected.',
      okButtonProps: { danger: !to },
      onOk: async () => { if (await run(() => api.patch(`/hospital/lab-tests/${t.hospital_lab_test_id}/status`, { status_flag: to }), `Lab test ${to ? 'activated' : 'deactivated'}`)) reload(); },
    });
  };

  const columns = [
    { title: 'Test', dataIndex: 'test_name', render: (v, t) => <div><div style={{ fontWeight: 500 }}>{v}</div>{t.description && <div className="muted" style={{ fontSize: 12 }}>{t.description}</div>}</div> },
    { title: 'Code', dataIndex: 'test_code', width: 100, render: (v) => <span className="mono">{v || '—'}</span> },
    { title: 'Sample', dataIndex: 'sample_type', responsive: ['md'], render: (v) => v || '—' },
    { title: 'Price', dataIndex: 'price', width: 120, align: 'right', render: money },
    { title: 'Turnaround', dataIndex: 'turnaround_hours', width: 120, render: (h) => `${h} hrs` },
    {
      title: 'Status', dataIndex: 'status_flag', width: 150, render: (s, t) => (
        <Space size={4} wrap>
          <StatusTag status={s ? 'ACTIVE' : 'CANCELLED'}>{s ? 'Active' : 'Inactive'}</StatusTag>
          {!t.master_status && <Tag color="orange">Master inactive</Tag>}
        </Space>
      ),
    },
    {
      title: 'Actions', key: 'a', width: 100, render: (_, t) => (
        <Space size={4}>
          <IconAction title="Edit price" icon={<EditOutlined />} onClick={() => setModalState({ open: true, test: t })} />
          {t.status_flag
            ? <IconAction title="Deactivate" danger icon={<StopOutlined />} onClick={() => toggle(t)} />
            : <IconAction title="Activate" icon={<CheckCircleOutlined style={{ color: '#16a34a' }} />} onClick={() => toggle(t)} />}
        </Space>
      ),
    },
  ];

  return (
    <div className="page">
      <PageHeader title="Lab Tests & Pricing" subtitle="Lab tests offered by your hospital, selected from the master list with your own price"
        extra={<>
          <Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalState({ open: true, test: null })}>Add lab test</Button>
        </>} />
      <Card>
        <div className="toolbar">
          <Input.Search allowClear placeholder="Search test name, code or sample" style={{ width: 300 }} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Table rowKey="hospital_lab_test_id" columns={columns} dataSource={rows} loading={loading} scroll={{ x: 860 }} pagination={{ pageSize: 20, hideOnSinglePage: true }}
          locale={{ emptyText: <EmptyState text="No lab tests assigned yet" /> }} />
      </Card>
      <LabTestModal open={modalState.open} test={modalState.test} assigned={data} onClose={() => setModalState({ open: false, test: null })} onSaved={reload} />
    </div>
  );
}
