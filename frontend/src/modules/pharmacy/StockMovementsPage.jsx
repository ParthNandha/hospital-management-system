import { useEffect, useState } from 'react';
import { Button, Card, DatePicker, Select, Table, Tag } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { EmptyState, PageHeader, useFetch } from '../../shared/components/common';
import { fmtDateTime, label } from '../../shared/format';
import { MOVEMENT_TYPES, rangeParams } from './common';

const TYPE_COLORS = { OPENING: 'blue', STOCK_IN: 'green', ADJUSTMENT: 'gold', DISPENSE: 'purple', REFUND_RETURN: 'volcano' };

/** Stock movement history (opening, stock in, adjustments, dispensing, refund returns). */
export default function StockMovementsPage() {
  const [medicines, setMedicines] = useState([]);
  const [medicineId, setMedicineId] = useState();
  const [type, setType] = useState();
  const [range, setRange] = useState(null);

  useEffect(() => { api.get('/medicines').then((r) => setMedicines(r.data)).catch(() => {}); }, []);
  const { data, loading, reload } = useFetch(() => api.get('/medicines/movements/all', { params: { medicine_id: medicineId, type, ...rangeParams(range) } }), [medicineId, type, range], []);

  const columns = [
    { title: 'Date & time', dataIndex: 'created_at', width: 180, render: (v) => <span className="nowrap">{fmtDateTime(v)}</span> },
    { title: 'Medicine', dataIndex: 'medicine_name', render: (v, r) => <div><div style={{ fontWeight: 500 }}>{v}</div><div className="mono muted" style={{ fontSize: 12 }}>{r.sku_code}</div></div> },
    { title: 'Type', dataIndex: 'movement_type', render: (t) => <Tag color={TYPE_COLORS[t]}>{label(t)}</Tag> },
    { title: 'Quantity', dataIndex: 'quantity', align: 'right', render: (q) => <b style={{ color: q < 0 ? '#cf1322' : '#389e0d' }}>{q > 0 ? `+${q}` : q}</b> },
    { title: 'Balance after', dataIndex: 'balance_after', align: 'right' },
    { title: 'Reference / note', dataIndex: 'note', responsive: ['md'], render: (n, r) => <div style={{ maxWidth: 300 }}>{n || '—'}{r.reference_type && <div className="muted" style={{ fontSize: 12 }}>{label(r.reference_type)} #{r.reference_id}</div>}</div> },
    { title: 'By', dataIndex: 'created_by_role', responsive: ['lg'], render: (v) => label(v) },
  ];

  return (
    <div className="page">
      <PageHeader title="Stock Movements" subtitle="Complete inventory history for the hospital pharmacy" extra={<Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>} />
      <Card>
        <div className="toolbar">
          <Select allowClear showSearch optionFilterProp="label" placeholder="Medicine" style={{ width: 260, maxWidth: '100%' }} value={medicineId} onChange={setMedicineId}
            options={medicines.map((m) => ({ value: m.medicine_id, label: `${m.medicine_name} (${m.sku_code})` }))} />
          <Select allowClear placeholder="Movement type" style={{ width: 180 }} value={type} onChange={setType} options={MOVEMENT_TYPES.map((t) => ({ value: t, label: label(t) }))} />
          <DatePicker.RangePicker value={range} onChange={setRange} />
        </div>
        <Table rowKey="movement_id" loading={loading} dataSource={data} columns={columns} scroll={{ x: 800 }} pagination={{ pageSize: 25, showSizeChanger: false }}
          locale={{ emptyText: <EmptyState text="No stock movements found" /> }} />
      </Card>
    </div>
  );
}
