import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Card, DatePicker, Input, Select, Table } from 'antd';
import { EyeOutlined, ReloadOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { EmptyState, IconAction, PageHeader, StatusTag, useFetch } from '../../shared/components/common';
import { fmtDateTime, label } from '../../shared/format';
import { PHARMACY_STATUSES, RX_STATUSES, rangeParams } from './common';
import PrescriptionDrawer from './PrescriptionDrawer';
import BillDrawer from './BillDrawer';

/** Pharmacy prescription queue: search, filters, validation, billing. */
export default function PrescriptionQueuePage() {
  const [params] = useSearchParams();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(params.get('status') ? params.get('status').split(',') : []);
  const [pharmacyStatus, setPharmacyStatus] = useState();
  const [range, setRange] = useState(null);
  const [rxId, setRxId] = useState(null);
  const [billId, setBillId] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const { data, loading, reload } = useFetch(() => api.get('/pharmacy/prescriptions', {
    params: { search: q || undefined, status: status.length ? status.join(',') : undefined, pharmacy_status: pharmacyStatus, ...rangeParams(range) },
  }), [q, status, pharmacyStatus, range], []);

  const columns = [
    { title: 'Prescription', dataIndex: 'prescription_no', render: (v, r) => <div><div className="mono" style={{ fontSize: 12 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{fmtDateTime(r.created_at)}</div></div> },
    { title: 'Patient', dataIndex: 'patient_name', render: (v, r) => <div><div style={{ fontWeight: 500 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>ID {r.patient_id} · {r.patient_mobile}</div></div> },
    { title: 'Doctor', dataIndex: 'doctor_name', responsive: ['md'] },
    { title: 'Medicines', dataIndex: 'medicines', responsive: ['lg'], render: (v, r) => <div style={{ maxWidth: 280 }}><span className="muted">{r.item_count} item(s): </span>{v}</div> },
    { title: 'Prescription status', dataIndex: 'prescription_status', render: (s) => <StatusTag status={s} /> },
    { title: 'Pharmacy status', dataIndex: 'pharmacy_status', render: (s) => <StatusTag status={s} /> },
    { title: 'Actions', key: 'a', fixed: 'right', width: 80, render: (_, r) => <IconAction title="View & process" icon={<EyeOutlined />} onClick={() => setRxId(r.prescription_id)} /> },
  ];

  const changed = () => { reload(); setRefreshKey((k) => k + 1); };

  return (
    <div className="page">
      <PageHeader title="Prescriptions" subtitle="Validate prescriptions, generate bills (12% GST), collect payment and dispense" extra={<Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>} />
      <Card>
        <div className="toolbar">
          <Input.Search allowClear placeholder="Prescription no. / patient name / patient ID" style={{ width: 300, maxWidth: '100%' }} value={search}
            onChange={(e) => { setSearch(e.target.value); if (!e.target.value) setQ(''); }} onSearch={(v) => setQ(v.trim())} />
          <Select mode="multiple" allowClear placeholder="Prescription status" style={{ minWidth: 200 }} value={status} onChange={setStatus} maxTagCount="responsive"
            options={RX_STATUSES.filter((s) => s !== 'DRAFT').map((s) => ({ value: s, label: label(s) }))} />
          <Select allowClear placeholder="Pharmacy status" style={{ width: 180 }} value={pharmacyStatus} onChange={setPharmacyStatus}
            options={PHARMACY_STATUSES.map((s) => ({ value: s, label: label(s) }))} />
          <DatePicker.RangePicker value={range} onChange={setRange} />
        </div>
        <Table rowKey="prescription_id" loading={loading} dataSource={data} columns={columns} scroll={{ x: 900 }} pagination={{ pageSize: 20, showSizeChanger: false }}
          locale={{ emptyText: <EmptyState text="No prescriptions found" /> }}
          onRow={(r) => ({ onDoubleClick: () => setRxId(r.prescription_id) })} />
      </Card>
      <PrescriptionDrawer id={rxId} open={!!rxId} onClose={() => setRxId(null)} onChanged={reload} onOpenBill={setBillId} refreshKey={refreshKey} />
      <BillDrawer billId={billId} open={!!billId} onClose={() => setBillId(null)} onChanged={changed} />
    </div>
  );
}
