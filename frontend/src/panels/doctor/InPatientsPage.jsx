import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Input, Space, Table, Tabs, Tag } from 'antd';
import { EyeOutlined, FileAddOutlined, LogoutOutlined, ReloadOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { EmptyState, IconAction, PageHeader, StatusTag, useFetch } from '../../shared/components/common';
import { fmtDateTime, label } from '../../shared/format';
import RoundFormDrawer from './RoundFormDrawer';
import DischargeModal from './DischargeModal';

/** Patients admitted under the logged-in doctor (API default for doctors). */
export default function InPatientsPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState('ADMITTED');
  const [search, setSearch] = useState('');
  const [round, setRound] = useState(null);
  const [discharge, setDischarge] = useState(null);
  const { data, loading, reload } = useFetch(() => api.get('/hospital/admissions', { params: { status, search: search || undefined } }), [status, search], []);

  const columns = [
    { title: 'Admission', dataIndex: 'admission_no', render: (v, r) => <div><div className="mono" style={{ fontSize: 12 }}>{v}</div><Tag>{label(r.admission_type)}</Tag></div> },
    { title: 'Patient', dataIndex: 'patient_name', render: (v, r) => <div><div style={{ fontWeight: 500 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{[r.patient_gender, r.patient_blood_group, r.patient_mobile].filter(Boolean).join(' · ')}</div></div> },
    { title: 'Ward / bed', dataIndex: 'bed_number', render: (b, r) => (b ? <div className="nowrap">{r.ward_name}<div className="muted">Bed {b}</div></div> : <Tag color="orange">Not assigned</Tag>) },
    { title: 'Admitted', dataIndex: 'admission_datetime', render: (v) => <span className="nowrap">{fmtDateTime(v)}</span> },
    { title: 'Reason', dataIndex: 'admission_reason', responsive: ['lg'], ellipsis: true },
    status === 'ADMITTED'
      ? { title: 'Condition', dataIndex: 'latest_condition', render: (c) => (c ? <StatusTag status={c} /> : <span className="muted">No rounds yet</span>) }
      : { title: 'Discharged', dataIndex: 'discharge_datetime', render: (v) => <span className="nowrap">{fmtDateTime(v)}</span> },
    {
      title: 'Actions', key: 'act', fixed: 'right', width: 130, render: (_, r) => (
        <Space size={4}>
          <IconAction title="View admission & rounds" icon={<EyeOutlined />} onClick={() => navigate(`/inpatients/${r.admission_id}`)} />
          {r.admission_status === 'ADMITTED' && <IconAction title="Add daily round" icon={<FileAddOutlined />} onClick={() => setRound(r)} />}
          {r.admission_status === 'ADMITTED' && <IconAction title="Discharge patient" danger icon={<LogoutOutlined />} onClick={() => setDischarge(r)} />}
        </Space>
      ),
    },
  ];

  return (
    <div className="page">
      <PageHeader title="In-patients" subtitle="Patients admitted under your care – record daily rounds, prescriptions and discharge"
        extra={<Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>} />
      <Card>
        <Tabs activeKey={status} onChange={setStatus} items={[{ key: 'ADMITTED', label: 'Currently admitted' }, { key: 'DISCHARGED', label: 'Discharged' }]} />
        <div className="toolbar">
          <Input.Search allowClear placeholder="Search admission no or patient" style={{ width: 300 }} onSearch={setSearch} />
        </div>
        <Table rowKey="admission_id" columns={columns} dataSource={data} loading={loading} scroll={{ x: 960 }}
          pagination={{ pageSize: 20, hideOnSinglePage: true, showSizeChanger: false }} locale={{ emptyText: <EmptyState text={status === 'ADMITTED' ? 'No patients currently admitted under you' : 'No discharged patients'} /> }} />
      </Card>
      <RoundFormDrawer admission={round} open={!!round} onClose={() => setRound(null)} onSaved={reload} />
      <DischargeModal admission={discharge} open={!!discharge} onClose={() => setDischarge(null)} onDone={reload} />
    </div>
  );
}
