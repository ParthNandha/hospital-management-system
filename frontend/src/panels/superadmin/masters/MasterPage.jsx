import { useMemo, useState } from 'react';
import { App, Button, Card, Form, Input, Modal, Select, Space, Table, Tag } from 'antd';
import { PlusOutlined, EditOutlined, CheckCircleOutlined, StopOutlined, SearchOutlined } from '@ant-design/icons';
import api from '../../../shared/api';
import { PageHeader, IconAction, EmptyState, useFetch, useAction } from '../../../shared/components/common';

export const StatusFlag = ({ value }) => (Number(value) ? <Tag color="green" style={{ marginInlineEnd: 0 }}>Active</Tag> : <Tag style={{ marginInlineEnd: 0 }}>Inactive</Tag>);

const STATUS_OPTIONS = [{ value: '', label: 'All statuses' }, { value: '1', label: 'Active' }, { value: '0', label: 'Inactive' }];

/**
 * Generic master CRUD page (list + search + status filter + add/edit modal + activate/deactivate).
 * cfg: {
 *   title, subtitle, entity, url, rowKey, nameField, columns, searchFields,
 *   params?(filters) -> query params, Filters?({ filters, setFilters }), initialFilters?,
 *   FormFields({ form, editing }), toInitial?(row), toPayload(values, editing),
 *   statusUrl(row), modalWidth?
 * }
 */
export default function MasterPage({ cfg }) {
  const { modal } = App.useApp();
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  const [filters, setFilters] = useState(cfg.initialFilters || {});
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState(null); // null closed, {} new, row edit

  const { data, loading, reload } = useFetch(() => api.get(cfg.url, { params: cfg.params ? cfg.params(filters) : { all: 1 } }), [JSON.stringify(filters)], []);

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (data || []).filter((r) => (!cfg.rowFilter || cfg.rowFilter(r, filters)) && (status === '' || String(Number(r.status_flag)) === status)
      && (!s || cfg.searchFields.some((f) => String(r[f] ?? '').toLowerCase().includes(s))));
  }, [data, search, status, filters, cfg]);

  const [initial, setInitial] = useState({});
  const open = (row) => {
    setInitial(row ? (cfg.toInitial ? cfg.toInitial(row) : row) : (cfg.newInitial ? cfg.newInitial(filters) : {}));
    setEditing(row || {});
  };

  const save = async () => {
    const v = await form.validateFields();
    const isEdit = !!editing?.[cfg.rowKey];
    const body = cfg.toPayload ? cfg.toPayload(v, editing) : v;
    const r = await run(() => (isEdit ? api.put(`${cfg.url}/${editing[cfg.rowKey]}`, body) : api.post(cfg.url, body)), `${cfg.entity} ${isEdit ? 'updated' : 'created'}`);
    if (r) { setEditing(null); reload(); }
  };

  const toggle = (row) => {
    const active = Number(row.status_flag) === 1;
    modal.confirm({
      title: `${active ? 'Deactivate' : 'Activate'} ${cfg.entity.toLowerCase()}?`,
      content: <>“{row[cfg.nameField]}” will be {active ? 'hidden from selection lists in all panels' : 'available for selection again'}.</>,
      okText: active ? 'Deactivate' : 'Activate',
      okButtonProps: { danger: active },
      onOk: async () => {
        const r = await run(() => api.patch(cfg.statusUrl(row), { status_flag: active ? 0 : 1 }), `${cfg.entity} ${active ? 'deactivated' : 'activated'}`);
        if (r) reload();
      },
    });
  };

  const columns = [
    ...cfg.columns,
    { title: 'Status', dataIndex: 'status_flag', width: 100, render: (v) => <StatusFlag value={v} /> },
    {
      title: 'Actions', key: 'actions', width: 100, fixed: 'right',
      render: (_, r) => (
        <Space size={4}>
          <IconAction title="Edit" icon={<EditOutlined />} onClick={() => open(r)} />
          {Number(r.status_flag)
            ? <IconAction title="Deactivate" danger icon={<StopOutlined />} onClick={() => toggle(r)} />
            : <IconAction title="Activate" icon={<CheckCircleOutlined style={{ color: '#16a34a' }} />} onClick={() => toggle(r)} />}
        </Space>
      ),
    },
  ];

  const { Filters, FormFields } = cfg;
  const isEdit = !!editing?.[cfg.rowKey];

  return (
    <div className="page">
      <PageHeader title={cfg.title} subtitle={cfg.subtitle}
        extra={<Button type="primary" icon={<PlusOutlined />} onClick={() => open(null)}>Add {cfg.entity}</Button>} />
      <Card variant="outlined">
        <div className="toolbar">
          <Input allowClear prefix={<SearchOutlined className="muted" />} placeholder={`Search ${cfg.title.toLowerCase()}`} value={search}
            onChange={(e) => setSearch(e.target.value)} style={{ width: 260, maxWidth: '100%' }} />
          {Filters && <Filters filters={filters} setFilters={setFilters} />}
          <Select value={status} onChange={setStatus} options={STATUS_OPTIONS} style={{ width: 150 }} />
          <span className="muted" style={{ marginLeft: 'auto' }}>{rows.length} record{rows.length === 1 ? '' : 's'}</span>
        </div>
        <Table rowKey={cfg.rowKey} size="middle" loading={loading} columns={columns} dataSource={rows} scroll={{ x: cfg.scrollX || 640 }}
          pagination={{ defaultPageSize: 10, showSizeChanger: true, pageSizeOptions: [10, 20, 50, 100], hideOnSinglePage: false, showTotal: (t, r) => `${r[0]}–${r[1]} of ${t}` }}
          locale={{ emptyText: <EmptyState /> }} />
      </Card>

      <Modal open={!!editing} title={`${isEdit ? 'Edit' : 'Add'} ${cfg.entity}`} onCancel={() => setEditing(null)} onOk={save} okText={isEdit ? 'Save changes' : 'Create'}
        confirmLoading={busy} destroyOnHidden mask={{ closable: false }} width={cfg.modalWidth || 520}>
        <Form form={form} layout="vertical" initialValues={initial} preserve={false} style={{ marginTop: 12 }} onFinish={save}>
          <FormFields form={form} editing={editing} />
        </Form>
      </Modal>
    </div>
  );
}
