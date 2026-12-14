import { useMemo, useState } from 'react';
import { App, Avatar, Button, Card, Checkbox, Input, Modal, Segmented, Space, Table, Tag } from 'antd';
import { AppstoreOutlined, CheckCircleOutlined, PlusOutlined, ReloadOutlined, StopOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { fileUrl } from '../../shared/config';
import { EmptyState, IconAction, PageHeader, StatusTag, useAction, useFetch } from '../../shared/components/common';
import { fmtDate } from '../../shared/format';

function AddDepartmentsModal({ open, selected, onClose, onSaved }) {
  const { run, busy } = useAction();
  const [ids, setIds] = useState([]);
  const [q, setQ] = useState('');
  const master = useFetch(() => (open ? api.get('/masters/departments') : Promise.resolve({ data: [] })), [open], []);
  const taken = new Set(selected.map((d) => d.department_master_id));
  const list = (master.data || []).filter((m) => !taken.has(m.department_master_id) && m.department_name.toLowerCase().includes(q.toLowerCase()));
  const save = async () => {
    const r = await run(() => api.post('/hospital/departments', { department_master_ids: ids }));
    if (r) { setIds([]); onSaved(); onClose(); }
  };
  return (
    <Modal open={open} onCancel={() => { setIds([]); onClose(); }} onOk={save} okText={`Add ${ids.length || ''} department(s)`} okButtonProps={{ disabled: !ids.length }} confirmLoading={busy}
      title="Add departments from the Department Master" width={640} destroyOnHidden>
      <p className="muted" style={{ marginTop: 0 }}>Departments are maintained by the Super Admin. Select the ones your hospital needs — new department names cannot be created here.</p>
      <Input.Search allowClear placeholder="Search departments" onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 12 }} />
      {!master.loading && !list.length ? <EmptyState text="All available departments are already selected" /> : (
        <Checkbox.Group value={ids} onChange={setIds} style={{ width: '100%' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8, maxHeight: 380, overflow: 'auto', paddingRight: 4 }}>
            {list.map((m) => (
              <Checkbox key={m.department_master_id} value={m.department_master_id} style={{ border: '1px solid #e8edf3', borderRadius: 8, padding: '8px 10px', margin: 0 }}>
                <div style={{ fontWeight: 500 }}>{m.department_name}</div>
                {m.description && <div className="muted" style={{ fontSize: 12 }}>{m.description}</div>}
              </Checkbox>
            ))}
          </div>
        </Checkbox.Group>
      )}
    </Modal>
  );
}

export default function DepartmentsPage() {
  const { modal } = App.useApp();
  const { run } = useAction();
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState('all');
  const { data, loading, reload } = useFetch(() => api.get('/hospital/departments'), [], []);
  const rows = useMemo(() => data.filter((d) => filter === 'all' || (filter === 'active' ? d.status_flag : !d.status_flag)), [data, filter]);

  const toggle = (d) => {
    const to = d.status_flag ? 0 : 1;
    modal.confirm({
      title: `${to ? 'Activate' : 'Deactivate'} ${d.department_name}?`,
      content: to ? 'Doctors, staff and wards can be assigned to this department again.' : 'Deactivating prevents new doctor, staff and ward assignments under this department. Existing records are kept.',
      okButtonProps: { danger: !to },
      onOk: async () => { if (await run(() => api.patch(`/hospital/departments/${d.department_id}/status`, { status_flag: to }), `Department ${to ? 'activated' : 'deactivated'}`)) reload(); },
    });
  };

  const columns = [
    {
      title: 'Department', dataIndex: 'department_name', render: (v, d) => (
        <Space>
          <Avatar shape="square" src={fileUrl(d.department_image)} icon={<AppstoreOutlined />} style={{ background: '#e6f6f5', color: '#0e9f9a' }} />
          <div><div style={{ fontWeight: 500 }}>{v}</div>{d.description && <div className="muted" style={{ fontSize: 12 }}>{d.description}</div>}</div>
        </Space>
      ),
    },
    { title: 'Doctors', dataIndex: 'doctor_count', width: 90, align: 'center', render: (n) => <Tag color="blue">{n}</Tag> },
    { title: 'Staff', dataIndex: 'staff_count', width: 90, align: 'center', render: (n) => <Tag color="cyan">{n}</Tag> },
    { title: 'Wards', dataIndex: 'ward_count', width: 90, align: 'center', render: (n) => <Tag color="purple">{n}</Tag> },
    { title: 'Added on', dataIndex: 'created_at', width: 130, responsive: ['md'], render: fmtDate },
    { title: 'Status', dataIndex: 'status_flag', width: 100, render: (s) => <StatusTag status={s ? 'ACTIVE' : 'CANCELLED'}>{s ? 'Active' : 'Inactive'}</StatusTag> },
    {
      title: 'Actions', key: 'a', width: 80, render: (_, d) => (d.status_flag
        ? <IconAction title="Deactivate" danger icon={<StopOutlined />} onClick={() => toggle(d)} />
        : <IconAction title="Activate" icon={<CheckCircleOutlined style={{ color: '#16a34a' }} />} onClick={() => toggle(d)} />),
    },
  ];

  return (
    <div className="page">
      <PageHeader title="Departments" subtitle="Departments selected for your hospital from the Super Admin's Department Master"
        extra={<>
          <Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdding(true)}>Add departments</Button>
        </>} />
      <Card>
        <div className="toolbar">
          <Segmented value={filter} onChange={setFilter} options={[{ value: 'all', label: `All (${data.length})` }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
        </div>
        <Table rowKey="department_id" columns={columns} dataSource={rows} loading={loading} scroll={{ x: 760 }} pagination={{ pageSize: 20, hideOnSinglePage: true }}
          locale={{ emptyText: <EmptyState text="No departments selected yet. Click “Add departments”." /> }} />
      </Card>
      <AddDepartmentsModal open={adding} selected={data} onClose={() => setAdding(false)} onSaved={reload} />
    </div>
  );
}
