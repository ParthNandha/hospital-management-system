import { Input, Skeleton, Table, Tag } from 'antd';
import { useState } from 'react';
import { SearchOutlined } from '@ant-design/icons';
import api from '../../../shared/api';
import { EmptyState, StatusTag, useFetch } from '../../../shared/components/common';
import { fmtDateTime, label, money } from '../../../shared/format';
import { AccTitle } from '../components';

const PHARMACY_TEXT = { NOT_ARRIVED: 'Not purchased yet', OUTSIDE_PHARMACY: 'Bought outside', COMPLETED: 'Purchased at hospital' };

export default function Prescriptions() {
  const [q, setQ] = useState('');
  const { data, loading } = useFetch(() => api.get('/patients/me/prescriptions'), [], []);
  const list = (data || []).filter((r) => !q || `${r.prescription_no} ${r.doctor_name} ${r.hospital_name} ${(r.items || []).map((i) => i.medicine_name).join(' ')}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <AccTitle title="Medicine records" subtitle="Prescribed medicines, quantities dispensed, and purchase / refund status."
        extra={<Input prefix={<SearchOutlined />} placeholder="Search medicine, doctor or Rx no." allowClear value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 280, maxWidth: '100%' }} />} />
      {loading ? <Skeleton active paragraph={{ rows: 8 }} /> : !list.length ? <div className="record-card"><EmptyState text="No prescriptions found" /></div> : list.map((r) => (
        <div className="record-card" key={r.prescription_id}>
          <div className="hd">
            <div style={{ minWidth: 0 }}>
              <div className="t">Prescription <span className="mono">{r.prescription_no}</span></div>
              <div className="s">{r.doctor_name} · {r.hospital_name}</div>
              <div className="s">{fmtDateTime(r.created_at)} · {r.appointment_no ? `Appointment ${r.appointment_no}` : r.admission_no ? `Admission ${r.admission_no}` : ''}</div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <StatusTag status={r.prescription_status} />
              {r.pharmacy_status && <Tag color={r.pharmacy_status === 'COMPLETED' ? 'green' : r.pharmacy_status === 'OUTSIDE_PHARMACY' ? 'purple' : 'default'} style={{ marginInlineEnd: 0 }}>{PHARMACY_TEXT[r.pharmacy_status] || label(r.pharmacy_status)}</Tag>}
            </div>
          </div>
          <Table size="small" pagination={false} rowKey="prescription_item_id" dataSource={r.items} scroll={{ x: 720 }}
            columns={[
              { title: 'Medicine', dataIndex: 'medicine_name', render: (v, i) => <div><div style={{ fontWeight: 500 }}>{v}</div>{i.generic_name && <div className="muted" style={{ fontSize: 12 }}>{i.generic_name}</div>}</div> },
              { title: 'Dosage', dataIndex: 'dosage' },
              { title: 'Frequency', dataIndex: 'frequency' },
              { title: 'Duration', dataIndex: 'duration_days', render: (d) => (d ? `${d} day(s)` : '—') },
              { title: 'When', dataIndex: 'meal_timing', render: (v) => label(v) || '—' },
              { title: 'Prescribed', dataIndex: 'quantity', align: 'right' },
              { title: 'Dispensed', dataIndex: 'dispensed_quantity', align: 'right', render: (v, i) => <span style={{ color: Number(v) >= Number(i.quantity) ? '#16a34a' : Number(v) > 0 ? '#d97706' : undefined }}>{v || 0}</span> },
              { title: 'Instructions', dataIndex: 'instructions', render: (v) => v || '—' },
            ]} />
          {(r.bills || []).length > 0 && (
            <div style={{ marginTop: 12, display: 'grid', gap: 6 }}>
              {r.bills.map((b) => (
                <div key={b.bill_id} style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', alignItems: 'center', fontSize: 13, background: '#f8fafc', borderRadius: 10, padding: '8px 12px' }}>
                  <span>Bill <span className="mono">{b.bill_no}</span></span>
                  <strong>{money(b.total_amount)}</strong>
                  {b.payment_status === 'REFUNDED' ? <Tag color="volcano" style={{ marginInlineEnd: 0 }}>Refunded {b.refunded_at ? `on ${fmtDateTime(b.refunded_at)}` : ''}</Tag> : <Tag color="green" style={{ marginInlineEnd: 0 }}>Purchased {b.paid_at ? `on ${fmtDateTime(b.paid_at)}` : ''}</Tag>}
                  {b.dispense_status && <StatusTag status={b.dispense_status} />}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </>
  );
}
