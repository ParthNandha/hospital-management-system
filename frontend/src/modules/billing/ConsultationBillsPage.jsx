import { useState } from 'react';
import { App, Button, Card, DatePicker, Descriptions, Input, Modal, Select, Space, Table } from 'antd';
import { CheckCircleOutlined, EyeOutlined, PrinterOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { useAuth, isReceptionist } from '../../shared/auth';
import { IconAction, PageHeader, StatusTag, useFetch } from '../../shared/components/common';
import { fmtDate, fmtDateTime, fmtTime, label, money } from '../../shared/format';

/** Printable consultation bill (doctor fee only). */
export function ConsultationBillView({ bill: b }) {
  return (
    <div className="print-area" style={{ padding: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
        <div><div style={{ fontSize: 18, fontWeight: 700 }}>{b.hospital_name}</div><div className="muted" style={{ fontSize: 12 }}>{b.hospital_address}{b.hospital_contact ? ` · ${b.hospital_contact}` : ''}</div></div>
        <div style={{ textAlign: 'right' }}><div style={{ fontWeight: 700 }}>CONSULTATION BILL</div><div className="mono">{b.bill_no}</div></div>
      </div>
      <Descriptions bordered size="small" column={2}>
        <Descriptions.Item label="Patient">{b.patient_name}</Descriptions.Item>
        <Descriptions.Item label="Mobile">{b.patient_mobile || '—'}</Descriptions.Item>
        <Descriptions.Item label="Appointment">{b.appointment_no}</Descriptions.Item>
        <Descriptions.Item label="Appointment date">{fmtDate(b.appointment_date)} {fmtTime(b.appointment_time)}</Descriptions.Item>
        <Descriptions.Item label="Doctor">{b.doctor_name}</Descriptions.Item>
        <Descriptions.Item label="Department">{b.department_name}</Descriptions.Item>
        <Descriptions.Item label="Consultation fee"><strong>{money(b.consultation_fee)}</strong></Descriptions.Item>
        <Descriptions.Item label="Payment method">{b.payment_method}</Descriptions.Item>
        <Descriptions.Item label="Payment status"><StatusTag status={b.payment_status} /></Descriptions.Item>
        <Descriptions.Item label="Bill date">{fmtDateTime(b.paid_at || b.created_at)}</Descriptions.Item>
        {b.payment_reference && <Descriptions.Item label="Reference" span={2}>{b.payment_reference}</Descriptions.Item>}
      </Descriptions>
      <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>This bill covers the doctor's consultation fee only. Medicines and lab tests are billed separately.</div>
    </div>
  );
}

/** Consultation bills for Admin / Receptionist (can collect cash) and Doctor (read-only, own). */
export default function ConsultationBillsPage() {
  const { user } = useAuth();
  const { message, modal } = App.useApp();
  const canCollect = user.role === 'ADMIN' || isReceptionist(user);
  const [filters, setFilters] = useState({ payment_status: canCollect ? 'PENDING' : undefined });
  const [view, setView] = useState(null);
  const { data, loading, reload } = useFetch(() => api.get('/billing/consultation', { params: filters }), [JSON.stringify(filters)], []);
  const collect = (b) => modal.confirm({
    title: `Confirm cash received – ${money(b.consultation_fee)}`,
    content: `${b.patient_name} · ${b.appointment_no}. The bill becomes visible to the patient and a payment email is sent.`,
    okText: 'Cash received',
    onOk: async () => { try { const r = await api.patch(`/billing/consultation/${b.consultation_bill_id}/pay`, {}); message.success(r.message); reload(); } catch (e) { message.error(e.message); } },
  });
  return (
    <div className="page">
      <PageHeader title="Consultation Bills" subtitle="Doctor consultation fees only · pending cash bills are not visible to patients" />
      <Card>
        <div className="toolbar">
          <Input.Search allowClear placeholder="Bill no, appointment no or patient" style={{ width: 300 }} onSearch={(v) => setFilters((f) => ({ ...f, search: v || undefined }))} />
          <Select allowClear placeholder="Payment status" style={{ width: 170 }} value={filters.payment_status} onChange={(v) => setFilters((f) => ({ ...f, payment_status: v }))}
            options={['PENDING', 'COMPLETED', 'CANCELLED'].map((s) => ({ value: s, label: label(s) }))} />
          <Select allowClear placeholder="Method" style={{ width: 130 }} onChange={(v) => setFilters((f) => ({ ...f, payment_method: v }))} options={[{ value: 'CASH', label: 'Cash' }, { value: 'UPI', label: 'UPI' }]} />
          <DatePicker.RangePicker format="DD MMM YYYY" onChange={(r) => setFilters((f) => ({ ...f, from: r?.[0]?.format('YYYY-MM-DD'), to: r?.[1]?.format('YYYY-MM-DD') }))} />
        </div>
        <Table rowKey="consultation_bill_id" loading={loading} dataSource={data} scroll={{ x: 1000 }} pagination={{ pageSize: 20, hideOnSinglePage: true }}
          columns={[
            { title: 'Bill no.', dataIndex: 'bill_no', render: (v) => <span className="mono" style={{ fontSize: 12 }}>{v}</span> },
            { title: 'Patient', dataIndex: 'patient_name' },
            { title: 'Doctor', dataIndex: 'doctor_name', responsive: ['md'] },
            { title: 'Appointment', dataIndex: 'appointment_no', render: (v, b) => <div><div className="mono" style={{ fontSize: 12 }}>{v}</div><StatusTag status={b.appointment_status} /></div> },
            { title: 'Fee', dataIndex: 'consultation_fee', render: money },
            { title: 'Method', dataIndex: 'payment_method' },
            { title: 'Status', dataIndex: 'payment_status', render: (s) => <StatusTag status={s} /> },
            { title: 'Date', dataIndex: 'created_at', render: fmtDateTime, responsive: ['lg'] },
            { title: 'Actions', fixed: 'right', width: 110, render: (_, b) => (
              <Space size={4}>
                <IconAction title="View bill" icon={<EyeOutlined />} onClick={() => setView(b)} />
                {canCollect && b.payment_status === 'PENDING' && <IconAction title="Mark cash received" icon={<CheckCircleOutlined style={{ color: '#16a34a' }} />} onClick={() => collect(b)} />}
              </Space>
            ) },
          ]} />
      </Card>
      <Modal open={!!view} onCancel={() => setView(null)} width={720} title="Consultation bill" footer={<Space><Button icon={<PrinterOutlined />} onClick={() => window.print()}>Print</Button><Button type="primary" onClick={() => setView(null)}>Close</Button></Space>}>
        {view && <ConsultationBillView bill={view} />}
      </Modal>
    </div>
  );
}
