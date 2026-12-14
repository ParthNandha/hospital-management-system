import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Card, Col, Descriptions, Result, Row, Skeleton, Table, Tag, Timeline } from 'antd';
import { ArrowLeftOutlined, FileAddOutlined, LogoutOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { EmptyState, PageHeader, StatusTag, useFetch } from '../../shared/components/common';
import { fmtDateTime, label } from '../../shared/format';
import { PatientDrawer } from '../../modules/patients';
import PatientSummary from './PatientSummary';
import RoundFormDrawer from './RoundFormDrawer';
import DischargeModal from './DischargeModal';

function RoundDetails({ c }) {
  return (
    <div style={{ fontSize: 13 }}>
      <div className="muted">BP {c.blood_pressure} · Temp {c.temperature} · SpO2 {c.spo2}% · HR {c.heart_rate} · by {c.doctor_name}</div>
      {c.diagnosis && <div style={{ marginTop: 4 }}><strong>Diagnosis:</strong> {c.diagnosis}</div>}
      <div style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>{c.clinical_description}</div>
      {c.advice && <div style={{ marginTop: 4 }}><strong>Advice:</strong> {c.advice}</div>}
      {c.medicines?.length > 0 && (
        <div style={{ marginTop: 6 }}><strong>Medicines:</strong>{' '}
          {c.medicines.map((m) => <Tag key={m.prescription_item_id} style={{ marginBottom: 4 }}>{m.medicine_name} · {m.frequency} · {m.duration_days}d · {label(m.meal_timing)} · qty {m.quantity}</Tag>)}
        </div>
      )}
      {c.lab_tests?.length > 0 && (
        <div style={{ marginTop: 6 }}><strong>Lab tests:</strong>{' '}
          {c.lab_tests.map((t) => <Tag key={t.lab_test_id} color={t.test_status === 'REPORTED' ? 'green' : 'default'}>{t.test_name} · {label(t.test_status)}</Tag>)}
        </div>
      )}
    </div>
  );
}

/** Admission detail: bed, admission info, daily round history, add round, discharge. */
export default function AdmissionDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [round, setRound] = useState(false);
  const [discharge, setDischarge] = useState(false);
  const [history, setHistory] = useState(false);
  const { data: ad, loading, reload } = useFetch(() => api.get(`/hospital/admissions/${id}`), [id]);
  const rounds = useFetch(() => api.get('/consultations', { params: { admission_id: id } }), [id], []);
  const reloadAll = () => { reload(); rounds.reload(); };

  const back = <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/inpatients')}>Back</Button>;
  if (loading && !ad) return <div className="page"><Card><Skeleton active /></Card></div>;
  if (!ad) return <div className="page"><Result status="404" title="Admission not found" extra={back} /></div>;
  const active = ad.admission_status === 'ADMITTED';
  const canAct = active && !ad.read_only;

  return (
    <div className="page">
      <PageHeader title={`Admission ${ad.admission_no}`} subtitle={<span>{ad.patient_name} · <StatusTag status={ad.admission_status} /> {ad.latest_condition && <StatusTag status={ad.latest_condition} />}</span>}
        extra={<>
          {back}
          {canAct && <Button icon={<LogoutOutlined />} danger onClick={() => setDischarge(true)}>Discharge</Button>}
          {canAct && <Button type="primary" icon={<FileAddOutlined />} onClick={() => setRound(true)}>Add daily round</Button>}
        </>} />
      {ad.read_only && <Alert type="info" showIcon style={{ marginBottom: 16 }} title={`View only – the treating doctor is ${ad.doctor_name}.`} />}
      <PatientSummary patientId={ad.patient_id} onHistory={() => setHistory(true)} />

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={10}>
          <Card title="Admission details" style={{ marginBottom: 16 }}>
            <Descriptions size="small" bordered column={1}>
              <Descriptions.Item label="Type">{label(ad.admission_type)}</Descriptions.Item>
              <Descriptions.Item label="Admitted on">{fmtDateTime(ad.admission_datetime)}</Descriptions.Item>
              <Descriptions.Item label="Department">{ad.department_name}</Descriptions.Item>
              <Descriptions.Item label="Treating doctor">{ad.doctor_name}</Descriptions.Item>
              <Descriptions.Item label="Current bed">{ad.bed_number ? `${ad.ward_name} · Bed ${ad.bed_number}` : <Tag color="orange">Not assigned (nursing / reception assigns beds)</Tag>}</Descriptions.Item>
              <Descriptions.Item label="Reason">{ad.admission_reason}</Descriptions.Item>
              {ad.notes && <Descriptions.Item label="Notes">{ad.notes}</Descriptions.Item>}
              {ad.discharge_datetime && <Descriptions.Item label="Discharged on">{fmtDateTime(ad.discharge_datetime)}</Descriptions.Item>}
              {ad.discharge_summary && <Descriptions.Item label="Discharge summary"><div style={{ whiteSpace: 'pre-wrap' }}>{ad.discharge_summary}</div></Descriptions.Item>}
            </Descriptions>
          </Card>
          <Card title="Bed history">
            <Table size="small" rowKey="assignment_id" pagination={false} dataSource={ad.bed_history || []} locale={{ emptyText: <EmptyState text="No bed assigned yet" /> }}
              columns={[
                { title: 'Bed', render: (_, b) => `${b.ward_name} · ${b.bed_number}` },
                { title: 'From', dataIndex: 'assigned_at', render: (v) => <span className="nowrap">{fmtDateTime(v)}</span> },
                { title: 'To', dataIndex: 'released_at', render: (v, b) => (v ? <span className="nowrap">{fmtDateTime(v)}<div className="muted" style={{ fontSize: 12 }}>{label(b.release_reason)}</div></span> : <Tag color="green">Current</Tag>) },
              ]} />
          </Card>
        </Col>
        <Col xs={24} xl={14}>
          <Card title={`Daily consultation history (${rounds.data?.length || 0})`} loading={rounds.loading}>
            {!rounds.data?.length ? <EmptyState text="No rounds recorded yet" /> : (
              <Timeline items={rounds.data.map((c) => ({
                key: c.consultation_id,
                color: { CRITICAL: 'red', STABLE: 'green', IMPROVING: 'blue', READY_FOR_DISCHARGE: 'cyan' }[c.patient_condition] || 'gray',
                title: <span><strong>{label(c.consultation_type)}</strong> · {fmtDateTime(c.visit_datetime)} {c.patient_condition && <StatusTag status={c.patient_condition} />}</span>,
                content: <RoundDetails c={c} />,
              }))} />
            )}
          </Card>
        </Col>
      </Row>

      <RoundFormDrawer admission={ad} open={round} onClose={() => setRound(false)} onSaved={reloadAll} />
      <DischargeModal admission={ad} open={discharge} onClose={() => setDischarge(false)} onDone={reloadAll} />
      <PatientDrawer id={ad.patient_id} open={history} onClose={() => setHistory(false)} />
    </div>
  );
}
