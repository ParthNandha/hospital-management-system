import { useState } from 'react';
import { Button, Card, Descriptions, Drawer, Input, Segmented, Space, Spin, Table, Tag, Timeline } from 'antd';
import { EyeOutlined, LogoutOutlined, PlusOutlined, ReloadOutlined, SwapOutlined, LoginOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { EmptyState, IconAction, PageHeader, StatusTag, useFetch } from '../../shared/components/common';
import { fmtDateTime, label } from '../../shared/format';
import { useWardPerms } from './wardsCommon';
import { AdmitPatientModal, BedAssignModal, DischargeModal } from './AdmissionModals';

function RoundsHistory({ admissionId }) {
  const { data, loading } = useFetch(() => api.get('/consultations', { params: { admission_id: admissionId } }), [admissionId], []);
  if (loading) return <Spin />;
  if (!data.length) return <EmptyState text="No daily rounds recorded yet" />;
  return (
    <Timeline items={data.map((c) => ({
      key: c.consultation_id,
      color: c.patient_condition === 'CRITICAL' ? 'red' : c.patient_condition === 'READY_FOR_DISCHARGE' ? 'green' : 'blue',
      title: <span><strong>{label(c.consultation_type)}</strong> · {fmtDateTime(c.visit_datetime)}</span>,
      content: (
        <div style={{ fontSize: 13 }}>
          <Space size={6} wrap style={{ marginBottom: 4 }}>
            <StatusTag status={c.patient_condition} />
            <span className="muted">{c.doctor_name}</span>
          </Space>
          <div className="muted">BP {c.blood_pressure || '—'} · Temp {c.temperature || '—'} · SpO2 {c.spo2 || '—'}% · HR {c.heart_rate || '—'}</div>
          {c.clinical_description && <div>{c.clinical_description}</div>}
          {c.diagnosis && <div><span className="muted">Diagnosis:</span> {c.diagnosis}</div>}
          {c.advice && <div><span className="muted">Advice:</span> {c.advice}</div>}
          {c.medicines?.length > 0 && <div><span className="muted">Medicines:</span> {c.medicines.map((m) => `${m.medicine_name}${m.frequency ? ` (${m.frequency})` : ''}`).join(', ')}</div>}
          {c.lab_tests?.length > 0 && <div><span className="muted">Lab tests:</span> {c.lab_tests.map((l) => l.test_name).join(', ')}</div>}
        </div>
      ),
    }))} />
  );
}

export function AdmissionDrawer({ id, open, onClose, onChanged }) {
  const { canOperate, canDischarge } = useWardPerms();
  const { data: ad, loading, reload } = useFetch(() => (id ? api.get(`/hospital/admissions/${id}`) : Promise.resolve({ data: null })), [id], null);
  const [bedFor, setBedFor] = useState(null);
  const [dischargeFor, setDischargeFor] = useState(null);
  const done = () => { reload(); onChanged?.(); };
  const active = ad?.admission_status === 'ADMITTED';
  return (
    <Drawer open={open} onClose={onClose} size={760} destroyOnHidden title={ad ? `Admission ${ad.admission_no}` : 'Admission'}
      extra={ad && active && (
        <Space wrap>
          {canOperate && <Button icon={ad.bed_id ? <SwapOutlined /> : <LoginOutlined />} onClick={() => setBedFor(ad)}>{ad.bed_id ? 'Transfer bed' : 'Assign bed'}</Button>}
          {canDischarge(ad) && <Button danger icon={<LogoutOutlined />} onClick={() => setDischargeFor(ad)}>Discharge</Button>}
        </Space>
      )}>
      {loading && !ad ? <Spin /> : ad && (
        <>
          <Descriptions size="small" bordered column={{ xs: 1, sm: 2 }} style={{ marginBottom: 18 }}
            items={[
              { key: 'p', label: 'Patient', children: <div>{ad.patient_name}<div className="muted" style={{ fontSize: 12 }}>{ad.patient_mobile} · {ad.patient_gender || '—'} · {ad.patient_blood_group || '—'}</div></div> },
              { key: 's', label: 'Status', children: <Space size={4} wrap><StatusTag status={ad.admission_status} />{ad.latest_condition && <StatusTag status={ad.latest_condition} />}</Space> },
              { key: 'd', label: 'Doctor', children: ad.doctor_name },
              { key: 'dep', label: 'Department', children: ad.department_name },
              { key: 't', label: 'Type', children: label(ad.admission_type) },
              { key: 'b', label: 'Current bed', children: ad.bed_number ? `${ad.ward_name} · ${ad.bed_number}` : <span className="muted">{active ? 'Not assigned' : '—'}</span> },
              { key: 'at', label: 'Admitted', children: fmtDateTime(ad.admission_datetime) },
              { key: 'dt', label: 'Discharged', children: fmtDateTime(ad.discharge_datetime) },
              { key: 'r', label: 'Reason', children: ad.admission_reason, span: 2 },
              ...(ad.notes ? [{ key: 'n', label: 'Notes', children: ad.notes, span: 2 }] : []),
              ...(ad.discharge_summary ? [{ key: 'ds', label: 'Discharge summary', children: <div style={{ whiteSpace: 'pre-wrap' }}>{ad.discharge_summary}</div>, span: 2 }] : []),
            ]} />
          <div className="section-title">Bed history</div>
          {ad.bed_history?.length ? (
            <Table size="small" rowKey="assignment_id" pagination={false} dataSource={ad.bed_history} style={{ marginBottom: 18 }} scroll={{ x: 520 }}
              columns={[
                { title: 'Bed', key: 'b', render: (_, h) => `${h.ward_name} · ${h.bed_number}` },
                { title: 'From', dataIndex: 'assigned_at', render: (v) => <span className="nowrap">{fmtDateTime(v)}</span> },
                { title: 'To', dataIndex: 'released_at', render: (v, h) => (v ? <span className="nowrap">{fmtDateTime(v)} <Tag>{label(h.release_reason)}</Tag></span> : <Tag color="red">Current</Tag>) },
              ]} />
          ) : <div className="muted" style={{ marginBottom: 18 }}>No bed assigned yet.</div>}
          <div className="section-title">Daily rounds</div>
          <RoundsHistory admissionId={ad.admission_id} />
        </>
      )}
      <BedAssignModal admission={bedFor} onClose={() => setBedFor(null)} onDone={done} />
      <DischargeModal admission={dischargeFor} onClose={() => setDischargeFor(null)} onDone={done} />
    </Drawer>
  );
}

/** In-patient admissions list. Admin & ward staff admit / assign / transfer / discharge; others view. */
export default function AdmissionsPage({ title = 'Admissions' }) {
  const { canOperate, canDischarge } = useWardPerms();
  const [status, setStatus] = useState('ADMITTED');
  const [search, setSearch] = useState('');
  const [viewId, setViewId] = useState(null);
  const [admit, setAdmit] = useState(false);
  const [bedFor, setBedFor] = useState(null);
  const [dischargeFor, setDischargeFor] = useState(null);
  const { data, loading, reload } = useFetch(() => api.get('/hospital/admissions', { params: { status: status === 'ALL' ? undefined : status, search: search || undefined } }), [status, search], []);

  const columns = [
    { title: 'Admission', dataIndex: 'admission_no', render: (v, a) => <div><div className="mono" style={{ fontSize: 12 }}>{v}</div><Tag style={{ marginTop: 2 }}>{label(a.admission_type)}</Tag></div> },
    { title: 'Patient', dataIndex: 'patient_name', render: (v, a) => <div><div style={{ fontWeight: 500 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{a.patient_mobile}</div></div> },
    { title: 'Doctor', dataIndex: 'doctor_name', render: (v, a) => <div><div>{v}</div><div className="muted" style={{ fontSize: 12 }}>{a.department_name}</div></div> },
    { title: 'Admitted', dataIndex: 'admission_datetime', render: (v, a) => <div className="nowrap">{fmtDateTime(v)}{a.discharge_datetime && <div className="muted" style={{ fontSize: 12 }}>Discharged {fmtDateTime(a.discharge_datetime)}</div>}</div> },
    { title: 'Bed', key: 'bed', render: (_, a) => (a.bed_number ? <div><div>{a.bed_number}</div><div className="muted" style={{ fontSize: 12 }}>{a.ward_name}</div></div> : a.admission_status === 'ADMITTED' ? <Tag color="gold">Not assigned</Tag> : '—') },
    { title: 'Condition', dataIndex: 'latest_condition', responsive: ['md'], render: (c) => (c ? <StatusTag status={c} /> : <span className="muted">—</span>) },
    { title: 'Status', dataIndex: 'admission_status', render: (s) => <StatusTag status={s} /> },
    {
      title: 'Actions', key: 'act', fixed: 'right', width: 130, render: (_, a) => (
        <Space size={4}>
          <IconAction title="View details" icon={<EyeOutlined />} onClick={() => setViewId(a.admission_id)} />
          {a.admission_status === 'ADMITTED' && canOperate && (
            <IconAction title={a.bed_id ? 'Transfer bed' : 'Assign bed'} icon={a.bed_id ? <SwapOutlined /> : <LoginOutlined />} onClick={() => setBedFor(a)} />
          )}
          {a.admission_status === 'ADMITTED' && canDischarge(a) && <IconAction title="Discharge" danger icon={<LogoutOutlined />} onClick={() => setDischargeFor(a)} />}
        </Space>
      ),
    },
  ];

  return (
    <div className="page">
      <PageHeader title={title} subtitle="In-patient admissions, bed assignments and discharges"
        extra={<>
          <Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>
          {canOperate && <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdmit(true)}>Admit patient</Button>}
        </>} />
      <Card>
        <div className="toolbar">
          <Segmented value={status} onChange={setStatus} options={[{ value: 'ADMITTED', label: 'Currently admitted' }, { value: 'DISCHARGED', label: 'Discharged' }, { value: 'ALL', label: 'All' }]} />
          <Input.Search allowClear placeholder="Search admission no or patient name" style={{ width: 300 }} onSearch={setSearch} />
        </div>
        <Table rowKey="admission_id" size="middle" columns={columns} dataSource={data} loading={loading} scroll={{ x: 1100 }}
          pagination={{ pageSize: 20, hideOnSinglePage: true, showSizeChanger: false }} locale={{ emptyText: <EmptyState text="No admissions found" /> }} />
      </Card>
      <AdmissionDrawer id={viewId} open={!!viewId} onClose={() => setViewId(null)} onChanged={reload} />
      {canOperate && <AdmitPatientModal open={admit} onClose={() => setAdmit(false)} onDone={(ad) => { reload(); if (ad?.admission_id) setViewId(ad.admission_id); }} />}
      <BedAssignModal admission={bedFor} onClose={() => setBedFor(null)} onDone={reload} />
      <DischargeModal admission={dischargeFor} onClose={() => setDischargeFor(null)} onDone={reload} />
    </div>
  );
}
