import { useMemo, useState } from 'react';
import { App, Button, Card, Col, Drawer, Form, Input, InputNumber, Modal, Row, Select, Space, Table, Tag } from 'antd';
import { AppstoreOutlined, CheckCircleOutlined, EditOutlined, PlusOutlined, PlusSquareOutlined, ReloadOutlined, StopOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { EmptyState, IconAction, PageHeader, StatusTag, useAction, useFetch } from '../../shared/components/common';
import { useWardPerms } from './wardsCommon';
import BedsBoard from './BedsBoard';

function WardFormModal({ open, ward, departments, wards, defaultDepartment, onClose, onSaved }) {
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  const save = async () => {
    const v = await form.validateFields();
    const r = await run(() => (ward ? api.put(`/hospital/wards/${ward.ward_id}`, v) : api.post('/hospital/wards', v)), ward ? 'Ward updated' : undefined);
    if (r) { onSaved(); onClose(); }
  };
  const uniqueName = { validator: (_, v) => (v && wards.some((w) => w.ward_id !== ward?.ward_id && w.ward_name.trim().toLowerCase() === v.trim().toLowerCase()) ? Promise.reject(new Error('A ward with this name already exists in your hospital')) : Promise.resolve()) };
  return (
    <Modal open={open} title={ward ? `Edit ${ward.ward_name}` : 'Create ward'} onCancel={onClose} onOk={save} confirmLoading={busy} okText={ward ? 'Save' : 'Create ward'} destroyOnHidden>
      <Form form={form} layout="vertical" preserve={false} initialValues={ward || { department_id: defaultDepartment, bed_count: 10 }}>
        <Form.Item name="department_id" label="Department" rules={[{ required: true, message: 'Select a department' }]} extra={ward ? 'The department of an existing ward cannot be changed' : 'Only departments selected for your hospital'}>
          <Select disabled={!!ward} showSearch optionFilterProp="label" placeholder="Select department" options={departments.map((d) => ({ value: d.department_id, label: d.department_name }))} />
        </Form.Item>
        <Row gutter={12}>
          <Col xs={24} sm={15}><Form.Item name="ward_name" label="Ward name" rules={[{ required: true, whitespace: true, message: 'Enter the ward name' }, uniqueName]}><Input maxLength={100} placeholder="e.g. CCU Ward" /></Form.Item></Col>
          <Col xs={24} sm={9}><Form.Item name="ward_code" label="Ward code" extra="Used as bed number prefix"><Input maxLength={20} placeholder="e.g. CCU" /></Form.Item></Col>
        </Row>
        {!ward && (
          <Form.Item name="bed_count" label="Number of beds" rules={[{ required: true, message: 'Enter the number of beds' }]}>
            <InputNumber min={1} max={500} precision={0} style={{ width: '100%' }} />
          </Form.Item>
        )}
        <Form.Item name="description" label="Description"><Input.TextArea rows={2} maxLength={500} /></Form.Item>
      </Form>
    </Modal>
  );
}

function AddBedsModal({ ward, onClose, onSaved }) {
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  const save = async () => {
    const v = await form.validateFields();
    const r = await run(() => api.post(`/hospital/wards/${ward.ward_id}/beds`, v));
    if (r) { onSaved(); onClose(); }
  };
  return (
    <Modal open={!!ward} title={`Add beds to ${ward?.ward_name || ''}`} onCancel={onClose} onOk={save} confirmLoading={busy} okText="Add beds" destroyOnHidden>
      <p className="muted">Currently {ward?.total_beds || 0} bed(s). New beds are numbered automatically.</p>
      <Form form={form} layout="vertical" preserve={false} initialValues={{ count: 1 }}>
        <Form.Item name="count" label="Number of beds to add" rules={[{ required: true }]}><InputNumber min={1} max={200} precision={0} style={{ width: '100%' }} /></Form.Item>
      </Form>
    </Modal>
  );
}

/** Wards grouped by department with bed counts. Admin manages; others view. */
export default function WardsPage({ title = 'Wards' }) {
  const { isAdmin } = useWardPerms();
  const { modal } = App.useApp();
  const { run } = useAction();
  const [deptFilter, setDeptFilter] = useState();
  const [form, setForm] = useState(null); // { ward?, department_id? }
  const [addBeds, setAddBeds] = useState(null);
  const [bedsOf, setBedsOf] = useState(null);
  const depts = useFetch(() => api.get('/hospital/departments'), [], []);
  const { data: wards, loading, reload } = useFetch(() => api.get('/hospital/wards'), [], []);
  const activeDepts = (depts.data || []).filter((d) => d.status_flag);

  const groups = useMemo(() => {
    const list = (depts.data || []).filter((d) => d.status_flag || wards.some((w) => w.department_id === d.department_id));
    return list
      .filter((d) => !deptFilter || d.department_id === deptFilter)
      .map((d) => ({ dept: d, wards: wards.filter((w) => w.department_id === d.department_id) }))
      .filter((g) => isAdmin || g.wards.length);
  }, [depts.data, wards, deptFilter, isAdmin]);

  const toggle = (w) => {
    const to = w.status_flag ? 0 : 1;
    modal.confirm({
      title: `${to ? 'Activate' : 'Deactivate'} ${w.ward_name}?`,
      content: to ? 'Beds in this ward become assignable again.' : 'Beds in an inactive ward cannot be assigned. Wards with occupied beds cannot be deactivated.',
      okButtonProps: { danger: !to },
      onOk: async () => { if (await run(() => api.patch(`/hospital/wards/${w.ward_id}/status`, { status_flag: to }), `Ward ${to ? 'activated' : 'deactivated'}`)) reload(); },
    });
  };

  const columns = [
    { title: 'Ward', dataIndex: 'ward_name', render: (v, w) => <div><div style={{ fontWeight: 500 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{w.ward_code || '—'}{w.description ? ` · ${w.description}` : ''}</div></div> },
    { title: 'Total beds', dataIndex: 'total_beds', width: 100, align: 'center' },
    {
      title: 'Bed status', key: 'beds', render: (_, w) => (
        <Space size={4} wrap>
          <Tag color="green">{Number(w.available_beds || 0)} available</Tag>
          <Tag color="red">{Number(w.occupied_beds || 0)} occupied</Tag>
          {Number(w.maintenance_beds) > 0 && <Tag color="orange">{Number(w.maintenance_beds)} maintenance</Tag>}
        </Space>
      ),
    },
    { title: 'Status', dataIndex: 'status_flag', width: 100, render: (s) => <StatusTag status={s ? 'ACTIVE' : 'CANCELLED'}>{s ? 'Active' : 'Inactive'}</StatusTag> },
    {
      title: 'Actions', key: 'a', width: isAdmin ? 170 : 70, render: (_, w) => (
        <Space size={4}>
          <IconAction title="View beds" icon={<AppstoreOutlined />} onClick={() => setBedsOf(w)} />
          {isAdmin && <IconAction title="Edit ward" icon={<EditOutlined />} onClick={() => setForm({ ward: w })} />}
          {isAdmin && <IconAction title="Add beds" icon={<PlusSquareOutlined />} onClick={() => setAddBeds(w)} />}
          {isAdmin && (w.status_flag
            ? <IconAction title="Deactivate ward" danger icon={<StopOutlined />} onClick={() => toggle(w)} />
            : <IconAction title="Activate ward" icon={<CheckCircleOutlined style={{ color: '#16a34a' }} />} onClick={() => toggle(w)} />)}
        </Space>
      ),
    },
  ];

  const totals = wards.reduce((t, w) => ({ beds: t.beds + Number(w.total_beds || 0), avail: t.avail + Number(w.available_beds || 0), occ: t.occ + Number(w.occupied_beds || 0) }), { beds: 0, avail: 0, occ: 0 });

  return (
    <div className="page">
      <PageHeader title={title} subtitle={`${wards.length} ward(s) · ${totals.beds} beds · ${totals.avail} available · ${totals.occ} occupied`}
        extra={<>
          <Button icon={<ReloadOutlined />} onClick={() => { reload(); depts.reload(); }}>Refresh</Button>
          {isAdmin && <Button type="primary" icon={<PlusOutlined />} onClick={() => setForm({})} disabled={!activeDepts.length}>Create ward</Button>}
        </>} />
      <Card>
        <div className="toolbar">
          <Select allowClear showSearch optionFilterProp="label" placeholder="Filter by department" style={{ width: 240 }} value={deptFilter} onChange={setDeptFilter}
            options={(depts.data || []).map((d) => ({ value: d.department_id, label: d.department_name }))} />
        </div>
        {!loading && !depts.loading && !groups.length && <EmptyState text={isAdmin && !activeDepts.length ? 'Select departments for your hospital first, then create wards under them.' : 'No wards found'} />}
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
          {groups.map(({ dept, wards: list }) => (
            <Card key={dept.department_id} size="small" type="inner"
              title={<span>{dept.department_name} <Tag style={{ marginLeft: 6 }}>{list.length} ward(s)</Tag>{!dept.status_flag && <Tag color="default">Department inactive</Tag>}</span>}
              extra={isAdmin && dept.status_flag ? <Button size="small" icon={<PlusOutlined />} onClick={() => setForm({ department_id: dept.department_id })}>Add ward</Button> : null}>
              <Table rowKey="ward_id" size="small" columns={columns} dataSource={list} loading={loading} pagination={false} scroll={{ x: 760 }} locale={{ emptyText: 'No wards in this department yet' }} />
            </Card>
          ))}
        </Space>
      </Card>
      {isAdmin && (
        <WardFormModal open={!!form} ward={form?.ward} defaultDepartment={form?.department_id} departments={activeDepts} wards={wards} onClose={() => setForm(null)} onSaved={reload} />
      )}
      {isAdmin && <AddBedsModal ward={addBeds} onClose={() => setAddBeds(null)} onSaved={reload} />}
      <Drawer open={!!bedsOf} onClose={() => { setBedsOf(null); reload(); }} size={900} destroyOnHidden title={bedsOf ? `${bedsOf.ward_name} · ${bedsOf.department_name}` : ''}>
        {bedsOf && <BedsBoard embedded wardId={bedsOf.ward_id} />}
      </Drawer>
    </div>
  );
}
