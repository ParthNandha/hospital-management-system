import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Card, DatePicker, Input, Select, Space, Table } from 'antd';
import { EyeOutlined, ReloadOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { EmptyState, IconAction, PageHeader, StatusTag, useFetch } from '../../shared/components/common';
import { fmtDateTime, label, money } from '../../shared/format';
import { BILL_STATUSES, DISPENSE_STATUSES, PAYMENT_STATUSES, rangeParams } from './common';
import BillDrawer from './BillDrawer';

/** Pharmacy bills & transaction history. */
export default function PharmacyTransactionsPage() {
  const [params] = useSearchParams();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [paymentStatus, setPaymentStatus] = useState(params.get('payment_status') || undefined);
  const [dispenseStatus, setDispenseStatus] = useState();
  const [billStatus, setBillStatus] = useState();
  const [range, setRange] = useState(null);
  const [billId, setBillId] = useState(null);

  const { data, loading, reload } = useFetch(() => api.get('/pharmacy/bills', {
    params: { search: q || undefined, payment_status: paymentStatus, dispense_status: dispenseStatus, bill_status: billStatus, ...rangeParams(range) },
  }), [q, paymentStatus, dispenseStatus, billStatus, range], []);

  const columns = [
    { title: 'Bill', dataIndex: 'bill_no', render: (v, b) => <div><div className="mono" style={{ fontSize: 12 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{fmtDateTime(b.created_at)}</div></div> },
    { title: 'Prescription', dataIndex: 'prescription_no', responsive: ['md'], render: (v) => <span className="mono" style={{ fontSize: 12 }}>{v}</span> },
    { title: 'Patient', dataIndex: 'patient_name', render: (v, b) => <div><div style={{ fontWeight: 500 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{b.doctor_name}</div></div> },
    { title: 'Medicines (qty @ unit price)', dataIndex: 'items_summary', responsive: ['lg'], render: (v) => <div style={{ maxWidth: 280, fontSize: 13 }}>{(v || '').split('; ').map((s, i) => <div key={i}>{s}</div>)}</div> },
    { title: 'Amount', dataIndex: 'total_amount', align: 'right', render: (v, b) => (
      <div className="nowrap" style={{ fontSize: 12 }}>
        <div className="muted">Subtotal {money(b.subtotal)}</div>
        <div className="muted">GST {Number(b.gst_rate)}% {money(b.gst_amount)}</div>
        <div style={{ fontSize: 14, fontWeight: 600 }}>{money(v)}</div>
      </div>
    ) },
    { title: 'Payment', dataIndex: 'payment_status', render: (s, b) => <Space orientation="vertical" size={2}><StatusTag status={s} /><span className="muted" style={{ fontSize: 12 }}>{b.payment_mode || '—'}</span></Space> },
    { title: 'Dispensing', dataIndex: 'dispense_status', render: (s, b) => (
      <Space orientation="vertical" size={2}>
        <StatusTag status={s} />
        {b.dispensed_at && <span className="muted" style={{ fontSize: 12 }}>{b.dispensed_by_name || 'Admin'} · {fmtDateTime(b.dispensed_at)}</span>}
      </Space>
    ) },
    { title: 'Bill status', dataIndex: 'bill_status', responsive: ['md'], render: (s) => <StatusTag status={s} /> },
    { title: 'Actions', key: 'a', fixed: 'right', width: 80, render: (_, b) => <IconAction title="View bill" icon={<EyeOutlined />} onClick={() => setBillId(b.bill_id)} /> },
  ];

  return (
    <div className="page">
      <PageHeader title="Bills & Transactions" subtitle="Pharmacy purchases, payments, dispensing and refunds" extra={<Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>} />
      <Card>
        <div className="toolbar">
          <Input.Search allowClear placeholder="Bill no. / patient / prescription no." style={{ width: 300, maxWidth: '100%' }} value={search}
            onChange={(e) => { setSearch(e.target.value); if (!e.target.value) setQ(''); }} onSearch={(v) => setQ(v.trim())} />
          <Select allowClear placeholder="Payment status" style={{ width: 160 }} value={paymentStatus} onChange={setPaymentStatus} options={PAYMENT_STATUSES.map((s) => ({ value: s, label: label(s) }))} />
          <Select allowClear placeholder="Dispense status" style={{ width: 190 }} value={dispenseStatus} onChange={setDispenseStatus} options={DISPENSE_STATUSES.map((s) => ({ value: s, label: label(s) }))} />
          <Select allowClear placeholder="Bill status" style={{ width: 150 }} value={billStatus} onChange={setBillStatus} options={BILL_STATUSES.map((s) => ({ value: s, label: label(s) }))} />
          <DatePicker.RangePicker value={range} onChange={setRange} />
        </div>
        <Table rowKey="bill_id" loading={loading} dataSource={data} columns={columns} scroll={{ x: 1000 }} pagination={{ pageSize: 20, showSizeChanger: false }}
          locale={{ emptyText: <EmptyState text="No pharmacy transactions found" /> }} />
      </Card>
      <BillDrawer billId={billId} open={!!billId} onClose={() => setBillId(null)} onChanged={reload} />
    </div>
  );
}
