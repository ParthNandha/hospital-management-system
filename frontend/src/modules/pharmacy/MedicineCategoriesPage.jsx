import { useEffect, useState } from 'react';
import { Alert, App, Button, Card, Col, Form, Input, Modal, Row, Segmented, Space, Table, Tag } from 'antd';
import { CheckCircleOutlined, EditOutlined, PlusOutlined, ReloadOutlined, StopOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { useAuth } from '../../shared/auth';
import { EmptyState, IconAction, PageHeader, StatusTag, useAction, useFetch } from '../../shared/components/common';

function CategoryModal({ open, category, onClose, onSaved }) {
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  const editing = !!category?.category_id;
  useEffect(() => { if (open) form.setFieldsValue(editing ? category : {}); }, [open, category, editing, form]);
  const submit = async (v) => {
    const r = await run(() => (editing ? api.put(`/medicines/categories/${category.category_id}`, v) : api.post('/medicines/categories', v)), editing ? 'Category updated' : 'Category added');
    if (r) { onSaved?.(); onClose(); }
  };
  return (
    <Modal title={editing ? `Edit ${category.category_name}` : 'Add medicine category'} open={open} onCancel={onClose} onOk={() => form.submit()} okText="Save" confirmLoading={busy} width={640} destroyOnHidden>
      <Form form={form} layout="vertical" onFinish={submit} preserve={false}>
        <Form.Item name="category_name" label="Category name" rules={[{ required: true, whitespace: true, message: 'Required' }, { max: 100 }]}><Input /></Form.Item>
        <Form.Item name="description" label="Description" rules={[{ max: 255 }]}><Input.TextArea rows={2} /></Form.Item>
        <Row gutter={14}>
          <Col xs={24} md={12}><Form.Item name="supplier_name" label="Supplier name" rules={[{ max: 150 }]}><Input /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="supplier_email" label="Supplier email" rules={[{ type: 'email', message: 'Invalid email' }]}><Input /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="supplier_phone" label="Supplier phone" rules={[{ pattern: /^[+]?[0-9\s-]{7,20}$/, message: 'Invalid phone number' }]}><Input /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="supplier_address" label="Supplier address" rules={[{ max: 255 }]}><Input /></Form.Item></Col>
        </Row>
      </Form>
    </Modal>
  );
}

/**
 * Medicine categories. Global categories are managed by the Super Admin, hospital categories by the Hospital Admin.
 * Pharmacist staff: read only.
 */
export default function MedicineCategoriesPage() {
  const { user } = useAuth();
  const { modal } = App.useApp();
  const role = user?.role;
  const canAdd = role === 'ADMIN' || role === 'SUPER_ADMIN';
  const canEdit = (c) => (role === 'ADMIN' && c.scope === 'HOSPITAL') || (role === 'SUPER_ADMIN' && c.scope === 'GLOBAL');
  const [scope, setScope] = useState('ALL');
  const [search, setSearch] = useState('');
  const [edit, setEdit] = useState(null);
  const { run } = useAction();
  const { data, loading, reload } = useFetch(() => api.get('/medicines/categories'), [], []);

  const rows = (data || []).filter((c) => (scope === 'ALL' || c.scope === scope) && (!search || `${c.category_name} ${c.supplier_name || ''}`.toLowerCase().includes(search.toLowerCase())));

  const toggle = (c) => modal.confirm({
    title: `${c.status_flag ? 'Deactivate' : 'Activate'} ${c.category_name}?`,
    content: c.status_flag ? 'Medicines in an inactive category cannot be billed or dispensed, and the category cannot be used for new medicines.' : undefined,
    okText: c.status_flag ? 'Deactivate' : 'Activate', okButtonProps: { danger: !!c.status_flag },
    onOk: async () => { if (await run(() => api.patch(`/medicines/categories/${c.category_id}/status`, { status_flag: c.status_flag ? 0 : 1 }), 'Status updated')) reload(); },
  });

  const columns = [
    { title: 'Category', dataIndex: 'category_name', render: (v, c) => <div><div style={{ fontWeight: 500 }}>{v}</div>{c.description && <div className="muted" style={{ fontSize: 12 }}>{c.description}</div>}</div> },
    { title: 'Scope', dataIndex: 'scope', render: (s) => <Tag color={s === 'GLOBAL' ? 'geekblue' : 'cyan'}>{s === 'GLOBAL' ? 'Global' : 'Hospital'}</Tag> },
    { title: 'Supplier', dataIndex: 'supplier_name', responsive: ['md'], render: (v, c) => (v ? <div><div>{v}</div><div className="muted" style={{ fontSize: 12 }}>{[c.supplier_phone, c.supplier_email].filter(Boolean).join(' · ')}</div></div> : '—') },
    { title: 'Medicines', dataIndex: 'medicine_count', align: 'right' },
    { title: 'Status', dataIndex: 'status_flag', render: (s) => <StatusTag status={s ? 'ACTIVE' : 'CANCELLED'}>{s ? 'Active' : 'Inactive'}</StatusTag> },
    canAdd && { title: 'Actions', key: 'a', fixed: 'right', width: 100, render: (_, c) => (canEdit(c) ? (
      <Space size={4}>
        <IconAction title="Edit" icon={<EditOutlined />} onClick={() => setEdit(c)} />
        {c.status_flag
          ? <IconAction title="Deactivate" icon={<StopOutlined />} danger onClick={() => toggle(c)} />
          : <IconAction title="Activate" icon={<CheckCircleOutlined />} onClick={() => toggle(c)} />}
      </Space>
    ) : <span className="muted" style={{ fontSize: 12 }}>{c.scope === 'GLOBAL' ? 'Managed by Super Admin' : '—'}</span>) },
  ].filter(Boolean);

  return (
    <div className="page">
      <PageHeader title="Medicine Categories" subtitle={canAdd ? 'Global categories are managed by the Super Admin; add your own hospital categories here' : 'Read-only list of medicine categories'}
        extra={<>
          <Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>
          {canAdd && <Button type="primary" icon={<PlusOutlined />} onClick={() => setEdit({})}>Add category</Button>}
        </>} />
      <Card>
        {!canAdd && <Alert type="info" showIcon style={{ marginBottom: 14 }} title="Categories are managed by the Hospital Admin / Super Admin. Contact your admin to add or change a category." />}
        <div className="toolbar">
          <Input.Search allowClear placeholder="Search category / supplier" style={{ width: 260, maxWidth: '100%' }} onSearch={setSearch} onChange={(e) => !e.target.value && setSearch('')} />
          {role !== 'SUPER_ADMIN' && <Segmented value={scope} onChange={setScope} options={[{ value: 'ALL', label: 'All' }, { value: 'GLOBAL', label: 'Global' }, { value: 'HOSPITAL', label: 'Hospital' }]} />}
        </div>
        <Table rowKey="category_id" loading={loading} dataSource={rows} columns={columns} scroll={{ x: 700 }} pagination={{ pageSize: 20, showSizeChanger: false }}
          locale={{ emptyText: <EmptyState text="No categories found" /> }} />
      </Card>
      <CategoryModal open={!!edit} category={edit} onClose={() => setEdit(null)} onSaved={reload} />
    </div>
  );
}
