import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { App, Button, Card, Input, Select, Space, Table, Tag, Tooltip } from 'antd';
import { CheckCircleOutlined, EditOutlined, PlusOutlined, ReloadOutlined, StopOutlined, SwapOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { useAuth, isPharmacist } from '../../shared/auth';
import { EmptyState, IconAction, PageHeader, useAction, useFetch } from '../../shared/components/common';
import { fmtDate, money } from '../../shared/format';
import { isExpired } from './common';
import { MedicineFormModal, StockModal } from './MedicineModals';

/** Medicine inventory. Admin and PHARMACIST staff manage medicines, prices and stock. */
export default function MedicinesPage() {
  const { user } = useAuth();
  const { modal } = App.useApp();
  const canManage = user?.role === 'ADMIN' || isPharmacist(user);
  const [params] = useSearchParams();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState();
  const [stock, setStock] = useState(params.get('stock') || undefined);
  const [cats, setCats] = useState([]);
  const [edit, setEdit] = useState(null);
  const [stockFor, setStockFor] = useState(null);
  const { run } = useAction();

  useEffect(() => { api.get('/medicines/categories').then((r) => setCats(r.data)).catch(() => {}); }, []);
  const { data, loading, reload } = useFetch(() => api.get('/medicines', { params: { search: q || undefined, category_id: category, stock } }), [q, category, stock], []);

  const toggle = (m) => modal.confirm({
    title: `${m.status_flag ? 'Deactivate' : 'Activate'} ${m.medicine_name}?`,
    content: m.status_flag ? 'Inactive medicines cannot be prescribed, billed or dispensed.' : 'The medicine becomes available for prescriptions again.',
    okText: m.status_flag ? 'Deactivate' : 'Activate', okButtonProps: { danger: !!m.status_flag },
    onOk: async () => { if (await run(() => api.patch(`/medicines/${m.medicine_id}/status`, { status_flag: m.status_flag ? 0 : 1 }), 'Status updated')) reload(); },
  });

  const columns = [
    { title: 'Medicine', dataIndex: 'medicine_name', render: (v, m) => (
      <div style={{ minWidth: 160 }}>
        <div style={{ fontWeight: 500 }}>{v} {!m.status_flag && <Tag>Inactive</Tag>}</div>
        <div className="muted" style={{ fontSize: 12 }}>{[m.generic_name, m.dosage].filter(Boolean).join(' · ')}</div>
      </div>
    ) },
    { title: 'SKU', dataIndex: 'sku_code', responsive: ['md'], render: (v) => <span className="mono" style={{ fontSize: 12 }}>{v}</span> },
    { title: 'Category', dataIndex: 'category_name', responsive: ['md'], render: (v, m) => <span>{v}{m.category_status === 0 && <Tag color="red" style={{ marginInlineStart: 4 }}>Inactive</Tag>}</span> },
    { title: 'Purchase', dataIndex: 'purchase_price', align: 'right', responsive: ['lg'], render: money },
    { title: 'Sale price', dataIndex: 'sale_price', align: 'right', render: (v, m) => <div className="nowrap">{money(v)}{Number(m.discount_percent) > 0 && <div className="muted" style={{ fontSize: 12 }}>−{Number(m.discount_percent)}% disc.</div>}</div> },
    { title: 'Stock', dataIndex: 'available_quantity', align: 'right', render: (v, m) => (
      <Tooltip title={`Minimum stock alert: ${m.min_stock_alert}`}>
        <Tag color={v <= 0 ? 'red' : m.is_low_stock ? 'orange' : 'green'} style={{ marginInlineEnd: 0 }}>{v}{m.is_low_stock ? ' · Low' : ''}</Tag>
      </Tooltip>
    ) },
    { title: 'Expiry', dataIndex: 'expiry_date', render: (d) => (isExpired(d) ? <Tag color="red">Expired {fmtDate(d)}</Tag> : <span className="nowrap">{fmtDate(d)}</span>) },
    { title: 'Availability', dataIndex: 'availability_issue', responsive: ['xl'], render: (v) => (v ? <span style={{ color: '#cf1322', fontSize: 12 }}>{v}</span> : <Tag color="green">Available</Tag>) },
    canManage && { title: 'Actions', key: 'a', fixed: 'right', width: 130, render: (_, m) => (
      <Space size={4}>
        <IconAction title="Edit" icon={<EditOutlined />} onClick={() => setEdit(m)} />
        <IconAction title="Stock in / adjustment" icon={<SwapOutlined />} onClick={() => setStockFor(m)} />
        {m.status_flag
          ? <IconAction title="Deactivate" icon={<StopOutlined />} danger onClick={() => toggle(m)} />
          : <IconAction title="Activate" icon={<CheckCircleOutlined />} onClick={() => toggle(m)} />}
      </Space>
    ) },
  ].filter(Boolean);

  const rowStyle = (m) => {
    if (isExpired(m.expiry_date)) return { background: '#fff1f0' };
    if (m.is_low_stock) return { background: '#fff7e6' };
    if (!m.status_flag) return { opacity: 0.65 };
    return undefined;
  };

  return (
    <div className="page">
      <PageHeader title="Medicines" subtitle="Medicine master, prices, expiry and stock levels"
        extra={<>
          <Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>
          {canManage && <Button type="primary" icon={<PlusOutlined />} onClick={() => setEdit({})}>Add medicine</Button>}
        </>} />
      <Card>
        <div className="toolbar">
          <Input.Search allowClear placeholder="Name / generic name / SKU" style={{ width: 280, maxWidth: '100%' }} value={search}
            onChange={(e) => { setSearch(e.target.value); if (!e.target.value) setQ(''); }} onSearch={(v) => setQ(v.trim())} />
          <Select allowClear showSearch optionFilterProp="label" placeholder="Category" style={{ width: 200 }} value={category} onChange={setCategory}
            options={cats.map((c) => ({ value: c.category_id, label: c.category_name }))} />
          <Select allowClear placeholder="Stock filter" style={{ width: 170 }} value={stock} onChange={setStock}
            options={[{ value: 'low', label: 'Low stock' }, { value: 'expired', label: 'Expired' }]} />
          <Space size={6} wrap style={{ fontSize: 12 }}>
            <span style={{ display: 'inline-block', width: 12, height: 12, background: '#fff7e6', border: '1px solid #ffd591' }} /> <span className="muted">Low stock</span>
            <span style={{ display: 'inline-block', width: 12, height: 12, background: '#fff1f0', border: '1px solid #ffa39e', marginInlineStart: 8 }} /> <span className="muted">Expired</span>
          </Space>
        </div>
        <Table rowKey="medicine_id" loading={loading} dataSource={data} columns={columns} scroll={{ x: 1000 }} pagination={{ pageSize: 20, showSizeChanger: false }}
          onRow={(m) => ({ style: rowStyle(m) })} locale={{ emptyText: <EmptyState text="No medicines found" /> }} />
      </Card>
      <MedicineFormModal open={!!edit} medicine={edit} onClose={() => setEdit(null)} onSaved={reload} />
      <StockModal open={!!stockFor} medicine={stockFor} onClose={() => setStockFor(null)} onSaved={reload} />
    </div>
  );
}
