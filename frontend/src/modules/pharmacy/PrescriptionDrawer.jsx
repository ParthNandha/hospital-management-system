import { useEffect, useMemo, useState } from 'react';
import { Alert, App, Button, Drawer, InputNumber, Space, Spin, Table, Tag, Tooltip } from 'antd';
import { ExportOutlined, EyeOutlined, FileAddOutlined, WarningOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { EmptyState, IconAction, StatusTag, useAction, useFetch } from '../../shared/components/common';
import { fmtDate, fmtDateTime, label, money } from '../../shared/format';
import { BillTotals, Info, isExpired, previewBill } from './common';

/** Why an item cannot be billed at all (any quantity). Partial quantity is still allowed for low stock. */
function blocker(it) {
  if (it.remaining_quantity <= 0) return 'Fully dispensed';
  if (!it.status_flag) return 'Medicine is inactive';
  if (it.category_status === 0) return 'Medicine category is inactive';
  if (isExpired(it.expiry_date)) return `Expired on ${fmtDate(it.expiry_date)}`;
  if (!(Number(it.sale_price) > 0)) return 'No valid sale price configured';
  if (Number(it.available_quantity) <= 0) return 'Out of stock';
  return null;
}
const maxQty = (it) => Math.min(it.remaining_quantity, Number(it.available_quantity) || 0);

/** Prescription details, validation, outside-pharmacy and bill creation. */
export default function PrescriptionDrawer({ id, open, onClose, onChanged, onOpenBill, refreshKey }) {
  const { modal } = App.useApp();
  const { data: rx, loading, reload } = useFetch(() => (id ? api.get(`/pharmacy/prescriptions/${id}`) : Promise.resolve({ data: null })), [id, refreshKey]);
  const [qty, setQty] = useState({});
  const { run, busy } = useAction();

  useEffect(() => {
    if (!rx) return;
    const q = {};
    rx.items.forEach((it) => { q[it.prescription_item_id] = blocker(it) ? 0 : maxQty(it); });
    setQty(q);
  }, [rx]);

  const openBill = rx?.bills.find((b) => !['FAILED', 'REFUNDED'].includes(b.payment_status) && b.bill_status !== 'CANCELLED' && b.dispense_status === 'PENDING');
  const liveBill = rx?.bills.some((b) => ['PENDING', 'COMPLETED'].includes(b.payment_status));
  const closed = rx && ['CANCELLED', 'DISPENSED', 'DRAFT'].includes(rx.prescription_status);
  const outside = rx?.pharmacy_status === 'OUTSIDE_PHARMACY';
  const canBill = rx && !closed && !outside && !openBill;
  const canOutside = rx && !['CANCELLED', 'DISPENSED'].includes(rx.prescription_status) && !outside && !liveBill;

  const selected = useMemo(() => (rx?.items || []).filter((it) => qty[it.prescription_item_id] > 0), [rx, qty]);
  const preview = useMemo(() => previewBill(selected.map((it) => ({ unit: it.sale_price, qty: qty[it.prescription_item_id], disc: it.discount_percent }))), [selected, qty]);

  const markOutside = () => modal.confirm({
    title: 'Mark as purchased from an outside pharmacy?',
    content: 'No hospital bill or invoice will be generated and no stock will be deducted.',
    okText: 'Mark outside pharmacy',
    onOk: async () => { const r = await run(() => api.post(`/pharmacy/prescriptions/${rx.prescription_id}/outside`)); if (r) { reload(); onChanged?.(); } },
  });

  const createBill = async () => {
    const items = selected.map((it) => ({ prescription_item_id: it.prescription_item_id, quantity: qty[it.prescription_item_id] }));
    const r = await run(() => api.post('/pharmacy/bills', { prescription_id: rx.prescription_id, items }));
    if (r) { reload(); onChanged?.(); onOpenBill?.(r.data.bill_id); }
  };

  const columns = [
    { title: 'Medicine', dataIndex: 'medicine_name', render: (v, it) => (
      <div style={{ minWidth: 160 }}>
        <div style={{ fontWeight: 500 }}>{v}</div>
        <div className="muted" style={{ fontSize: 12 }}>{[it.generic_name, it.category_name, it.sku_code].filter(Boolean).join(' · ')}</div>
        {it.validation_error && <Tag color="red" icon={<WarningOutlined />} style={{ marginTop: 4, whiteSpace: 'normal' }}>{it.validation_error}</Tag>}
      </div>
    ) },
    { title: 'Dosage / frequency', render: (_, it) => (
      <div style={{ fontSize: 13 }}>
        <div>{it.dosage || it.medicine_dosage || '—'} · {it.frequency || '—'}</div>
        <div className="muted">{it.duration_days ? `${it.duration_days} day(s)` : ''}{it.meal_timing ? ` · ${label(it.meal_timing)}` : ''}</div>
        {it.instructions && <div className="muted" style={{ fontSize: 12 }}>{it.instructions}</div>}
      </div>
    ) },
    { title: <Tooltip title="Prescribed / Dispensed / Remaining">Qty (P/D/R)</Tooltip>, render: (_, it) => <span className="nowrap">{it.quantity} / {it.dispensed_quantity} / <b>{it.remaining_quantity}</b></span> },
    { title: 'Stock', dataIndex: 'available_quantity', align: 'right', render: (v, it) => <span style={{ color: v < it.remaining_quantity ? '#cf1322' : undefined }}>{v}</span> },
    { title: 'Expiry', dataIndex: 'expiry_date', render: (d) => <span className="nowrap" style={{ color: isExpired(d) ? '#cf1322' : undefined }}>{fmtDate(d)}</span> },
    { title: 'Price', dataIndex: 'sale_price', align: 'right', render: (v, it) => <div className="nowrap">{money(v)}{Number(it.discount_percent) > 0 && <div className="muted" style={{ fontSize: 12 }}>−{Number(it.discount_percent)}%</div>}</div> },
    canBill && { title: 'Bill qty', width: 110, render: (_, it) => {
      const b = blocker(it);
      if (b) return <Tooltip title={b}><Tag>Skip</Tag></Tooltip>;
      return <InputNumber size="small" min={0} max={maxQty(it)} precision={0} value={qty[it.prescription_item_id]} style={{ width: 80 }}
        onChange={(v) => setQty((q) => ({ ...q, [it.prescription_item_id]: Math.max(0, Math.min(maxQty(it), Number(v) || 0)) }))} />;
    } },
  ].filter(Boolean);

  return (
    <Drawer title={rx ? `Prescription ${rx.prescription_no}` : 'Prescription'} open={open} onClose={onClose} size={960} destroyOnHidden
      footer={rx && (canBill || canOutside) && (
        <Space wrap>
          {canBill && <Button type="primary" icon={<FileAddOutlined />} disabled={!selected.length} loading={busy} onClick={createBill}>Create bill ({selected.length} item{selected.length === 1 ? '' : 's'})</Button>}
          {canOutside && <Button icon={<ExportOutlined />} onClick={markOutside}>Mark outside pharmacy</Button>}
        </Space>
      )}>
      {loading && !rx ? <div style={{ textAlign: 'center', padding: 40 }}><Spin /></div> : !rx ? <EmptyState text="Prescription not found" /> : (
        <>
          <Info items={[
            ['Prescription no.', <span className="mono">{rx.prescription_no}</span>],
            ['Date', fmtDateTime(rx.created_at)],
            ['Patient', `${rx.patient_name} (ID ${rx.patient_id})`],
            ['Mobile', rx.patient_mobile],
            ['Doctor', rx.doctor_name],
            ['Appointment', rx.appointment_no],
            ['Prescription status', <StatusTag status={rx.prescription_status} />],
            ['Pharmacy status', <StatusTag status={rx.pharmacy_status} />],
            rx.notes && ['Notes', rx.notes],
          ]} />
          {outside && <Alert type="info" showIcon style={{ marginTop: 12 }} title="Patient purchases these medicines from an outside pharmacy — no hospital bill, invoice or stock deduction." />}
          {rx.prescription_status === 'CANCELLED' && <Alert type="error" showIcon style={{ marginTop: 12 }} title="This prescription has been cancelled." />}
          {openBill && (
            <Alert type="warning" showIcon style={{ marginTop: 12 }} title={`Bill ${openBill.bill_no} is awaiting ${openBill.payment_status === 'PENDING' ? 'payment' : 'dispensing'}.`}
              action={<Button size="small" type="primary" onClick={() => onOpenBill?.(openBill.bill_id)}>Open bill</Button>} />
          )}
          <div className="section-title" style={{ marginTop: 18 }}>Medicines</div>
          <Table size="small" rowKey="prescription_item_id" pagination={false} dataSource={rx.items} columns={columns} scroll={{ x: 820 }}
            onRow={(it) => ({ style: it.validation_error ? { background: '#fff7f6' } : undefined })} />
          {canBill && (
            selected.length ? (
              <div style={{ marginTop: 6 }}>
                <BillTotals subtotal={preview.subtotal} discount={preview.discount} gstRate={preview.gstRate} gst={preview.gst} total={preview.total} />
                <div className="muted" style={{ fontSize: 12, textAlign: 'right' }}>Estimate — prices and totals are recalculated by the server when the bill is generated.</div>
              </div>
            ) : <Alert type="info" showIcon style={{ marginTop: 12 }} title="No billable medicines selected. Items with validation errors are skipped." />
          )}
          {rx.bills.length > 0 && (
            <>
              <div className="section-title" style={{ marginTop: 18 }}>Pharmacy bills</div>
              <Table size="small" rowKey="bill_id" pagination={false} dataSource={rx.bills} scroll={{ x: 600 }}
                columns={[
                  { title: 'Bill no.', dataIndex: 'bill_no', render: (v) => <span className="mono">{v}</span> },
                  { title: 'Date', dataIndex: 'created_at', render: fmtDateTime },
                  { title: 'Total', dataIndex: 'total_amount', align: 'right', render: money },
                  { title: 'Payment', dataIndex: 'payment_status', render: (s) => <StatusTag status={s} /> },
                  { title: 'Dispense', dataIndex: 'dispense_status', render: (s) => <StatusTag status={s} /> },
                  { title: 'Bill', dataIndex: 'bill_status', render: (s) => <StatusTag status={s} /> },
                  { title: '', width: 50, render: (_, b) => <IconAction title="Open bill" icon={<EyeOutlined />} onClick={() => onOpenBill?.(b.bill_id)} /> },
                ]} />
            </>
          )}
        </>
      )}
    </Drawer>
  );
}
