import { useState } from 'react';
import { App, Alert, Descriptions, Modal, Skeleton, Table, Tabs } from 'antd';
import { EyeOutlined, PrinterOutlined } from '@ant-design/icons';
import api from '../../../shared/api';
import { EmptyState, IconAction, PrintButton, StatusTag, useFetch } from '../../../shared/components/common';
import { fmtDate, fmtDateTime, label, money } from '../../../shared/format';
import { ConsultationBillView } from '../../../modules/billing';
import { AccTitle } from '../components';

/** Printable pharmacy (medicine) bill with 12% GST breakdown. */
export function PharmacyBillView({ bill: b }) {
  return (
    <div className="print-area" style={{ padding: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
        <div><div style={{ fontSize: 18, fontWeight: 700 }}>{b.hospital_name}</div><div className="muted" style={{ fontSize: 12 }}>Hospital pharmacy</div></div>
        <div style={{ textAlign: 'right' }}><div style={{ fontWeight: 700 }}>MEDICINE BILL</div><div className="mono">{b.bill_no}</div></div>
      </div>
      <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }}>
        <Descriptions.Item label="Prescription">{b.prescription_no}</Descriptions.Item>
        <Descriptions.Item label="Bill date">{fmtDateTime(b.paid_at || b.created_at)}</Descriptions.Item>
        <Descriptions.Item label="Payment">{label(b.payment_mode)} {b.payment_reference ? <span className="muted">· {b.payment_reference}</span> : null}</Descriptions.Item>
        <Descriptions.Item label="Status"><StatusTag status={b.payment_status} /> <StatusTag status={b.dispense_status} /></Descriptions.Item>
        {b.payment_status === 'REFUNDED' && <Descriptions.Item label="Refunded" span={2}>{fmtDateTime(b.refunded_at)}{b.refund_reason ? ` · ${b.refund_reason}` : ''}</Descriptions.Item>}
      </Descriptions>
      <Table size="small" style={{ marginTop: 14 }} pagination={false} rowKey="bill_item_id" dataSource={b.items || []} scroll={{ x: 520 }}
        columns={[
          { title: '#', render: (_, __, i) => i + 1, width: 40 },
          { title: 'Medicine', dataIndex: 'medicine_name' },
          { title: 'Qty', dataIndex: 'quantity', align: 'right' },
          { title: 'Dispensed', dataIndex: 'dispensed_quantity', align: 'right' },
          { title: 'Unit price', dataIndex: 'unit_price', align: 'right', render: money },
          { title: 'Amount', dataIndex: 'line_total', align: 'right', render: money },
        ]} />
      <div className="totals">
        <div className="r"><span>Subtotal</span><span>{money(b.subtotal)}</span></div>
        {Number(b.discount_amount) > 0 && <div className="r"><span>Discount</span><span>− {money(b.discount_amount)}</span></div>}
        <div className="r"><span>GST ({Number(b.gst_rate ?? 12)}%)</span><span>{money(b.gst_amount)}</span></div>
        <div className="r big"><span>Total</span><span>{money(b.total_amount)}</span></div>
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>GST = Subtotal × {Number(b.gst_rate ?? 12)} / 100. This bill covers medicines purchased from the hospital pharmacy only.</div>
    </div>
  );
}

export default function Bills() {
  const { message } = App.useApp();
  const { data, loading } = useFetch(() => api.get('/patients/me/bills'), [], { consultation: [], pharmacy: [], lab: [] });
  const [view, setView] = useState(null); // { kind, bill }
  const [busyId, setBusyId] = useState(null);
  const d = data || { consultation: [], pharmacy: [], lab: [] };

  const openConsultation = async (b) => {
    setBusyId(b.consultation_bill_id);
    try { const r = await api.get(`/billing/consultation/${b.consultation_bill_id}`); setView({ kind: 'c', bill: r.data }); } catch (e) { message.error(e.message); } finally { setBusyId(null); }
  };

  const consultationCols = [
    { title: 'Bill no.', dataIndex: 'bill_no', render: (v) => <span className="mono" style={{ fontSize: 12 }}>{v}</span> },
    { title: 'Appointment', dataIndex: 'appointment_no', responsive: ['md'], render: (v, b) => <div><div className="mono" style={{ fontSize: 12 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{fmtDate(b.appointment_date)}</div></div> },
    { title: 'Doctor / Hospital', dataIndex: 'doctor_name', render: (v, b) => <div><div>{v}</div><div className="muted" style={{ fontSize: 12 }}>{b.hospital_name}</div></div> },
    { title: 'Amount', dataIndex: 'consultation_fee', align: 'right', render: (v) => <strong>{money(v)}</strong> },
    { title: 'Method', dataIndex: 'payment_method', responsive: ['sm'] },
    { title: 'Paid on', dataIndex: 'paid_at', responsive: ['lg'], render: fmtDateTime },
    { title: '', key: 'a', width: 60, render: (_, b) => <IconAction title="View / print bill" icon={<EyeOutlined />} loading={busyId === b.consultation_bill_id} onClick={() => openConsultation(b)} /> },
  ];
  const pharmacyCols = [
    { title: 'Bill no.', dataIndex: 'bill_no', render: (v) => <span className="mono" style={{ fontSize: 12 }}>{v}</span> },
    { title: 'Prescription', dataIndex: 'prescription_no', responsive: ['md'], render: (v) => <span className="mono" style={{ fontSize: 12 }}>{v}</span> },
    { title: 'Hospital', dataIndex: 'hospital_name', responsive: ['lg'] },
    { title: 'Items', key: 'i', responsive: ['sm'], render: (_, b) => `${(b.items || []).length} medicine${(b.items || []).length === 1 ? '' : 's'}` },
    { title: 'Total (incl. GST)', dataIndex: 'total_amount', align: 'right', render: (v) => <strong>{money(v)}</strong> },
    { title: 'Status', dataIndex: 'payment_status', render: (s, b) => <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}><StatusTag status={s}>{s === 'COMPLETED' ? 'Paid' : undefined}</StatusTag>{b.dispense_status && <StatusTag status={b.dispense_status} />}</div> },
    { title: 'Date', dataIndex: 'paid_at', responsive: ['lg'], render: fmtDateTime },
    { title: '', key: 'a', width: 60, render: (_, b) => <IconAction title="View / print bill" icon={<EyeOutlined />} onClick={() => setView({ kind: 'p', bill: b })} /> },
  ];
  const labCols = [
    { title: 'Test', dataIndex: 'test_name' },
    { title: 'Hospital', dataIndex: 'hospital_name', responsive: ['md'] },
    { title: 'Amount', dataIndex: 'price', align: 'right', render: (v) => <strong>{money(v)}</strong> },
    { title: 'Mode', dataIndex: 'payment_mode', responsive: ['sm'], render: (v) => label(v) || '—' },
    { title: 'Status', dataIndex: 'payment_status', render: (s) => <StatusTag status={s} /> },
    { title: 'Paid on', dataIndex: 'paid_at', responsive: ['md'], render: (v) => (v ? fmtDateTime(v) : <span className="muted">Pending</span>) },
  ];
  const labDue = d.lab.filter((t) => t.payment_status !== 'PAID').reduce((s, t) => s + Number(t.price || 0), 0);
  const expandPharmacy = {
    expandedRowRender: (b) => (
      <Table size="small" pagination={false} rowKey="bill_item_id" dataSource={b.items}
        columns={[{ title: 'Medicine', dataIndex: 'medicine_name' }, { title: 'Qty', dataIndex: 'quantity' }, { title: 'Unit price', dataIndex: 'unit_price', render: money }, { title: 'Amount', dataIndex: 'line_total', render: money }]} />
    ),
  };

  return (
    <>
      <AccTitle title="Bills & payments" subtitle="Consultation, medicine and lab payments in one place." />
      <Alert type="info" showIcon style={{ marginBottom: 14 }} title="Consultation bills paid in cash appear here once the hospital records your payment." />
      {loading ? <Skeleton active paragraph={{ rows: 6 }} /> : (
        <Tabs items={[
          { key: 'c', label: `Consultation (${d.consultation.length})`, children: d.consultation.length ? <Table rowKey="consultation_bill_id" dataSource={d.consultation} columns={consultationCols} size="middle" pagination={{ pageSize: 10, hideOnSinglePage: true }} /> : <EmptyState text="No consultation bills yet" /> },
          { key: 'p', label: `Medicines (${d.pharmacy.length})`, children: d.pharmacy.length ? <Table rowKey="bill_id" dataSource={d.pharmacy} columns={pharmacyCols} expandable={expandPharmacy} size="middle" pagination={{ pageSize: 10, hideOnSinglePage: true }} /> : <EmptyState text="No medicine bills yet" /> },
          { key: 'l', label: `Lab tests (${d.lab.length})`, children: d.lab.length ? (
            <>
              {labDue > 0 && <Alert type="warning" showIcon style={{ marginBottom: 12 }} title={`Amount due for lab tests: ${money(labDue)}`} description="Please pay at the hospital (cash, UPI or card). Lab reports are uploaded only after payment." />}
              <Table rowKey="lab_test_id" dataSource={d.lab} columns={labCols} size="middle" pagination={{ pageSize: 10, hideOnSinglePage: true }} />
            </>
          ) : <EmptyState text="No lab tests yet" /> },
        ]} />
      )}
      <Modal open={!!view} onCancel={() => setView(null)} width={760} destroyOnHidden title={view?.kind === 'c' ? 'Consultation bill' : 'Medicine bill'}
        footer={[<PrintButton key="p"><PrinterOutlined /> Print</PrintButton>]}>
        {view?.kind === 'c' && <ConsultationBillView bill={view.bill} />}
        {view?.kind === 'p' && <PharmacyBillView bill={view.bill} />}
      </Modal>
    </>
  );
}
