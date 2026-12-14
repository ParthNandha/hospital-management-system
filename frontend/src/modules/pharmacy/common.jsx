import { Descriptions } from 'antd';
import dayjs from 'dayjs';
import { money } from '../../shared/format';

export const RX_STATUSES = ['ACTIVE', 'PARTIALLY_DISPENSED', 'DISPENSED', 'CANCELLED', 'DRAFT'];
export const PHARMACY_STATUSES = ['NOT_ARRIVED', 'COMPLETED', 'OUTSIDE_PHARMACY'];
export const PAYMENT_STATUSES = ['PENDING', 'COMPLETED', 'FAILED', 'REFUNDED'];
export const DISPENSE_STATUSES = ['PENDING', 'PARTIALLY_DISPENSED', 'DISPENSED'];
export const BILL_STATUSES = ['PENDING', 'COMPLETED', 'CANCELLED', 'REFUNDED'];
export const PAY_MODES = ['CASH', 'UPI', 'CARD'];
export const MOVEMENT_TYPES = ['OPENING', 'STOCK_IN', 'ADJUSTMENT', 'DISPENSE', 'REFUND_RETURN'];

/** Same rounding as the server (Math.round to 2 decimals). */
export const round2 = (n) => Math.round(Number(n) * 100) / 100;

export const isExpired = (d) => !!d && String(d).slice(0, 10) <= dayjs().format('YYYY-MM-DD');

/** Date-range picker value → { from, to } query params. */
export const rangeParams = (range) => (range?.[0] && range?.[1] ? { from: range[0].format('YYYY-MM-DD'), to: range[1].format('YYYY-MM-DD') } : {});

/** Client-side preview using the server's formula (server always recomputes the real bill). */
export function previewBill(lines, gstRate = 12) {
  let gross = 0, subtotal = 0;
  lines.forEach(({ unit, qty, disc }) => {
    const g = round2(round2(unit) * qty);
    gross += g;
    subtotal += round2(g * (1 - Number(disc || 0) / 100));
  });
  gross = round2(gross);
  subtotal = round2(subtotal);
  const gst = round2((subtotal * gstRate) / 100);
  return { gross, subtotal, discount: round2(gross - subtotal), gst, total: round2(subtotal + gst), gstRate };
}

/** Medicine Subtotal / GST (12%) / GST Amount / Total Payable block, as in the requirement's expected bill display. */
export function BillTotals({ subtotal, discount, gstRate = 12, gst, total }) {
  const row = (l, v, strong) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '4px 0', fontWeight: strong ? 700 : 400, fontSize: strong ? 16 : 14 }}>
      <span>{l}</span><span className="nowrap">{v}</span>
    </div>
  );
  return (
    <div style={{ maxWidth: 360, marginInlineStart: 'auto', marginTop: 12 }}>
      {Number(discount) > 0 && row(<span className="muted">Discount applied (included below)</span>, <span className="muted">− {money(discount)}</span>)}
      {row('Medicine Subtotal', money(subtotal))}
      {row('GST Rate', `${Number(gstRate)}%`)}
      {row(`GST (${Number(gstRate)}%) Amount`, money(gst))}
      <div style={{ borderTop: '1px dashed #cbd5e1', margin: '6px 0' }} />
      {row('Total Payable', money(total), true)}
    </div>
  );
}

export const Info = ({ items, column = { xs: 1, sm: 2 } }) => (
  <Descriptions size="small" bordered column={column} items={items.filter(Boolean).map(([l, c], i) => ({ key: i, label: l, children: c ?? '—' }))} />
);
