import { useState } from 'react';
import { Alert, App, Button, Drawer, Form, Image, Input, Modal, Radio, Space, Spin, Steps, Table } from 'antd';
import { CheckCircleOutlined, CloseCircleOutlined, CreditCardOutlined, MedicineBoxOutlined, PrinterOutlined, RollbackOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { fileUrl } from '../../shared/config';
import { EmptyState, StatusTag, useAction, useFetch } from '../../shared/components/common';
import { fmtDate, fmtDateTime, label, money } from '../../shared/format';
import { BillTotals, Info, PAY_MODES } from './common';

/** Printable invoice / bill body. */
export function BillInvoice({ bill: b }) {
  return (
    <div className="print-area" style={{ background: '#fff' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 17 }}>{b.hospital_name}</div>
          <div className="muted" style={{ fontSize: 12 }}>{b.hospital_address}</div>
          {b.hospital_contact && <div className="muted" style={{ fontSize: 12 }}>Phone: {b.hospital_contact}</div>}
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontWeight: 650 }}>Pharmacy Invoice</div>
          <div className="mono" style={{ fontSize: 12 }}>{b.bill_no}</div>
          <div className="muted" style={{ fontSize: 12 }}>{fmtDateTime(b.created_at)}</div>
        </div>
      </div>
      <Info items={[
        ['Patient', `${b.patient_name} (ID ${b.patient_id})`],
        ['Mobile', b.patient_mobile],
        ['Prescription', <span className="mono">{b.prescription_no}</span>],
        ['Doctor', b.doctor_name],
        ['Payment', <Space size={4} wrap><StatusTag status={b.payment_status} />{b.payment_mode && <span>{b.payment_mode}</span>}{b.payment_reference && <span className="mono muted">({b.payment_reference})</span>}</Space>],
        ['Paid at', b.paid_at ? fmtDateTime(b.paid_at) : '—'],
        ['Dispensing', <StatusTag status={b.dispense_status} />],
        ['Dispensed by', b.dispensed_at ? `${b.dispensed_by_name || 'Admin'} · ${fmtDateTime(b.dispensed_at)}` : '—'],
        b.refunded_at && ['Refunded', `${fmtDateTime(b.refunded_at)} — ${b.refund_reason || ''}`],
      ]} />
      <Table style={{ marginTop: 14 }} size="small" rowKey="bill_item_id" pagination={false} dataSource={b.items || []} scroll={{ x: 560 }}
        columns={[
          { title: '#', width: 40, render: (_, __, i) => i + 1 },
          { title: 'Medicine', dataIndex: 'medicine_name', render: (v, it) => <div><div style={{ fontWeight: 500 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{[it.generic_name, it.dosage, it.sku_code].filter(Boolean).join(' · ')}{it.expiry_date ? ` · Exp ${fmtDate(it.expiry_date)}` : ''}</div></div> },
          { title: 'Qty', dataIndex: 'quantity', width: 60, align: 'right' },
          { title: 'Unit price', dataIndex: 'unit_price', align: 'right', render: money },
          { title: 'Qty × Price', align: 'right', render: (_, it) => <span className="nowrap">{money(it.quantity * it.unit_price)}</span> },
          { title: 'Disc.', dataIndex: 'discount_percent', align: 'right', render: (v) => `${Number(v || 0)}%` },
          { title: 'Line total', dataIndex: 'line_total', align: 'right', render: (v) => <b className="nowrap">{money(v)}</b> },
        ]} />
      <BillTotals subtotal={b.subtotal} discount={b.discount_amount} gstRate={b.gst_rate} gst={b.gst_amount} total={b.total_amount} />
    </div>
  );
}

function PaymentModal({ bill, open, onClose, onDone }) {
  const [form] = Form.useForm();
  const mode = Form.useWatch('payment_mode', form);
  const outcome = Form.useWatch('outcome', form);
  const { run, busy } = useAction();
  const submit = async (v) => {
    const r = await run(() => api.post(`/pharmacy/bills/${bill.bill_id}/pay`, v));
    if (r) { onDone(r.data); onClose(); }
  };
  return (
    <Modal title={`Payment — ${bill.bill_no}`} open={open} onCancel={onClose} onOk={() => form.submit()} okText="Save payment" confirmLoading={busy} destroyOnHidden width={480}>
      <div style={{ background: '#f1f5f9', borderRadius: 8, padding: '10px 14px', marginBottom: 14, display: 'flex', justifyContent: 'space-between' }}>
        <span>Total payable (incl. {Number(bill.gst_rate)}% GST)</span><b>{money(bill.total_amount)}</b>
      </div>
      <Form form={form} layout="vertical" onFinish={submit} initialValues={{ payment_mode: 'CASH', outcome: 'COMPLETED' }} preserve={false}>
        <Form.Item name="payment_mode" label="Payment mode" rules={[{ required: true }]}>
          <Radio.Group optionType="button" buttonStyle="solid" options={PAY_MODES.map((m) => ({ value: m, label: m }))} />
        </Form.Item>
        {mode === 'UPI' && (
          <Alert type="info" showIcon style={{ marginBottom: 14 }} title={bill.upi_id ? <span>Hospital UPI ID: <b className="mono">{bill.upi_id}</b></span> : 'No hospital UPI ID configured'}
            description={bill.qr_code ? <Image src={fileUrl(bill.qr_code)} width={150} alt="UPI QR code" /> : null} />
        )}
        {mode && mode !== 'CASH' && (
          <Form.Item name="payment_reference" label={`${mode} transaction reference`} rules={[{ required: outcome === 'COMPLETED', message: 'Reference is required' }, { max: 100 }]}>
            <Input placeholder="e.g. UTR / card approval code" />
          </Form.Item>
        )}
        <Form.Item name="outcome" label="Payment outcome" rules={[{ required: true }]}>
          <Radio.Group options={[{ value: 'COMPLETED', label: 'Completed' }, { value: 'FAILED', label: 'Failed' }]} />
        </Form.Item>
        {outcome === 'FAILED' && <Alert type="warning" showIcon title="A failed bill cannot be paid again. Cancel it and create a new bill from the prescription." />}
      </Form>
    </Modal>
  );
}

function RefundModal({ bill, open, onClose, onDone }) {
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  const submit = async (v) => {
    const r = await run(() => api.post(`/pharmacy/bills/${bill.bill_id}/refund`, v));
    if (r) { onDone(r.data); onClose(); }
  };
  return (
    <Modal title={`Refund ${bill.bill_no}`} open={open} onCancel={onClose} onOk={() => form.submit()} okText="Refund" okButtonProps={{ danger: true }} confirmLoading={busy} destroyOnHidden>
      <Alert type="warning" showIcon style={{ marginBottom: 14 }} title={`${money(bill.total_amount)} will be refunded.`}
        description={bill.dispense_status !== 'PENDING' ? 'Dispensed medicines will be returned to stock and the prescription quantities restored.' : 'Medicines were not dispensed; no stock changes.'} />
      <Form form={form} layout="vertical" onFinish={submit} preserve={false}>
        <Form.Item name="reason" label="Refund reason" rules={[{ required: true, whitespace: true, message: 'Reason is required' }, { max: 255 }]}>
          <Input.TextArea rows={3} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

/** Bill details with the Payment → Dispense → (Refund / Cancel) workflow. */
export default function BillDrawer({ billId, open, onClose, onChanged }) {
  const { modal, message } = App.useApp();
  const { data: b, setData, loading } = useFetch(() => (billId ? api.get(`/pharmacy/bills/${billId}`) : Promise.resolve({ data: null })), [billId]);
  const [pay, setPay] = useState(false);
  const [refund, setRefund] = useState(false);
  const { run, busy } = useAction();

  const changed = (bill) => { if (bill) setData(bill); onChanged?.(); };

  const dispense = () => modal.confirm({
    title: 'Confirm medicine dispensing',
    icon: <MedicineBoxOutlined />,
    width: 520,
    content: (
      <div>
        <p>Hand over the following medicines to <b>{b.patient_name}</b>. Stock will be deducted and the invoice emailed to the patient.</p>
        <Table size="small" rowKey="bill_item_id" pagination={false} dataSource={b.items}
          columns={[{ title: 'Medicine', dataIndex: 'medicine_name' }, { title: 'Quantity', dataIndex: 'quantity', align: 'right' }]} />
      </div>
    ),
    okText: 'Dispense',
    onOk: async () => {
      try {
        const r = await api.post(`/pharmacy/bills/${b.bill_id}/dispense`);
        message.success(r.message || 'Dispensed');
        changed(r.data);
      } catch (e) { message.error(e.message); }
    },
  });

  const cancel = () => modal.confirm({
    title: `Cancel bill ${b.bill_no}?`, content: 'The bill will be cancelled. No stock is affected.', okText: 'Cancel bill', okButtonProps: { danger: true }, cancelText: 'Keep',
    onOk: async () => { const r = await run(() => api.post(`/pharmacy/bills/${b.bill_id}/cancel`)); if (r) { const d = await api.get(`/pharmacy/bills/${b.bill_id}`); changed(d.data); } },
  });

  const active = b && b.bill_status !== 'CANCELLED' && b.payment_status !== 'REFUNDED';
  const canPay = active && b.payment_status === 'PENDING';
  const canDispense = active && b.payment_status === 'COMPLETED' && b.dispense_status === 'PENDING';
  const canCancel = b && b.bill_status !== 'CANCELLED' && ['PENDING', 'FAILED'].includes(b.payment_status);
  const canRefund = b && b.payment_status === 'COMPLETED';

  const step = !b ? 0 : b.dispense_status !== 'PENDING' ? 3 : b.payment_status === 'COMPLETED' ? 2 : 1;
  const stepStatus = b && (b.payment_status === 'FAILED' || b.bill_status === 'CANCELLED' || b.payment_status === 'REFUNDED') ? 'error' : 'process';

  return (
    <Drawer title={b ? `Pharmacy bill ${b.bill_no}` : 'Pharmacy bill'} open={open} onClose={onClose} size={820} destroyOnHidden
      extra={b && <Button icon={<PrinterOutlined />} onClick={() => window.print()} className="no-print">Print</Button>}
      footer={b && (canPay || canDispense || canCancel || canRefund) && (
        <Space wrap className="no-print">
          {canPay && <Button type="primary" icon={<CreditCardOutlined />} onClick={() => setPay(true)}>Record payment</Button>}
          {canDispense && <Button type="primary" icon={<CheckCircleOutlined />} onClick={dispense}>Dispense medicines</Button>}
          {canCancel && <Button danger icon={<CloseCircleOutlined />} onClick={cancel} loading={busy}>Cancel bill</Button>}
          {canRefund && <Button danger icon={<RollbackOutlined />} onClick={() => setRefund(true)}>Refund</Button>}
        </Space>
      )}>
      {loading && !b ? <div style={{ textAlign: 'center', padding: 40 }}><Spin /></div> : !b ? <EmptyState text="Bill not found" /> : (
        <>
          <Steps className="no-print" size="small" current={step} status={stepStatus} style={{ marginBottom: 18 }} responsive
            items={[{ title: 'Validated' }, { title: 'Bill generated' }, { title: b.payment_status === 'FAILED' ? 'Payment failed' : b.payment_status === 'REFUNDED' ? 'Refunded' : 'Paid' }, { title: 'Dispensed' }]} />
          {b.bill_status === 'CANCELLED' && <Alert className="no-print" type="error" showIcon style={{ marginBottom: 12 }} title="This bill was cancelled." />}
          {b.payment_status === 'FAILED' && b.bill_status !== 'CANCELLED' && <Alert className="no-print" type="warning" showIcon style={{ marginBottom: 12 }} title="Payment failed. Cancel this bill and create a new one from the prescription to retry." />}
          {canDispense && <Alert className="no-print" type="success" showIcon style={{ marginBottom: 12 }} title="Payment completed — ready to dispense." />}
          <div className="no-print" style={{ marginBottom: 8 }}><Space wrap size={6}><span className="muted">Bill status:</span><StatusTag status={b.bill_status} /><span className="muted">Payment:</span><StatusTag status={b.payment_status} /><span className="muted">Dispense:</span><StatusTag status={b.dispense_status} />{b.invoice_sent ? <span className="muted">· Invoice emailed</span> : null}</Space></div>
          <BillInvoice bill={b} />
          <div className="muted no-print" style={{ fontSize: 12, marginTop: 8 }}>All amounts are calculated by the server. Prescription status: {label(b.prescription_status)}</div>
          {pay && <PaymentModal bill={b} open={pay} onClose={() => setPay(false)} onDone={changed} />}
          {refund && <RefundModal bill={b} open={refund} onClose={() => setRefund(false)} onDone={changed} />}
        </>
      )}
    </Drawer>
  );
}
