import { Descriptions, Skeleton, Tabs, Tag, Timeline } from 'antd';
import api from '../../../shared/api';
import { EmptyState, StatusTag, useFetch } from '../../../shared/components/common';
import { fmtDateTime, label } from '../../../shared/format';
import { AccTitle } from '../components';

function Consultations() {
  const { data, loading } = useFetch(() => api.get('/consultations'), [], []);
  if (loading) return <Skeleton active paragraph={{ rows: 8 }} />;
  if (!(data || []).length) return <div className="record-card"><EmptyState text="No consultations recorded yet" /></div>;
  return (
    <Timeline style={{ marginTop: 8 }} items={data.map((c) => ({
      color: c.admission_id ? 'purple' : 'green',
      title: fmtDateTime(c.visit_datetime),
      content: (
        <div className="record-card" style={{ marginTop: 4 }}>
          <div className="hd">
            <div style={{ minWidth: 0 }}>
              <div className="t">{c.diagnosis || c.chief_complaint || label(c.consultation_type)}</div>
              <div className="s">{c.doctor_name} · {c.hospital_name}</div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <Tag color={c.admission_id ? 'purple' : 'cyan'} style={{ marginInlineEnd: 0 }}>{label(c.consultation_type)}</Tag>
              {c.appointment_no && <Tag style={{ marginInlineEnd: 0 }} className="mono">{c.appointment_no}</Tag>}
              {c.admission_no && <Tag style={{ marginInlineEnd: 0 }} className="mono">{c.admission_no}</Tag>}
              {c.patient_condition && <StatusTag status={c.patient_condition} />}
              {c.follow_up_required ? <Tag color="geekblue" style={{ marginInlineEnd: 0 }}>Follow-up advised</Tag> : null}
            </div>
          </div>
          <Descriptions size="small" column={{ xs: 2, sm: 4 }} bordered>
            <Descriptions.Item label="BP">{c.blood_pressure || '—'}</Descriptions.Item>
            <Descriptions.Item label="Temp">{c.temperature || '—'}</Descriptions.Item>
            <Descriptions.Item label="SpO2">{c.spo2 ? `${c.spo2}%` : '—'}</Descriptions.Item>
            <Descriptions.Item label="Pulse">{c.heart_rate || '—'}</Descriptions.Item>
            {c.chief_complaint && <Descriptions.Item label="Complaint" span={4}>{c.chief_complaint}</Descriptions.Item>}
            {c.diagnosis && <Descriptions.Item label="Diagnosis" span={4}>{c.diagnosis}</Descriptions.Item>}
            {c.clinical_description && <Descriptions.Item label="Notes" span={4}>{c.clinical_description}</Descriptions.Item>}
            {c.advice && <Descriptions.Item label="Advice" span={4}>{c.advice}</Descriptions.Item>}
          </Descriptions>
          {(c.medicines || []).length > 0 && (
            <div style={{ marginTop: 10, fontSize: 13 }}>
              <strong>Medicines:</strong>{' '}
              {c.medicines.map((m) => <Tag key={m.prescription_item_id} style={{ marginBottom: 4 }}>{m.medicine_name} · {m.dosage} · {m.frequency}{m.duration_days ? ` · ${m.duration_days}d` : ''}</Tag>)}
            </div>
          )}
          {(c.lab_tests || []).length > 0 && (
            <div style={{ marginTop: 6, fontSize: 13 }}>
              <strong>Lab tests:</strong>{' '}
              {c.lab_tests.map((l) => <span key={l.lab_test_id} style={{ marginRight: 8 }}>{l.test_name} <StatusTag status={l.test_status} /></span>)}
            </div>
          )}
        </div>
      ),
    }))} />
  );
}

function Admissions() {
  const { data, loading } = useFetch(() => api.get('/patients/me/admissions'), [], []);
  if (loading) return <Skeleton active paragraph={{ rows: 6 }} />;
  if (!(data || []).length) return <div className="record-card"><EmptyState text="No hospital admissions" /></div>;
  return data.map((a) => (
    <div className="record-card" key={a.admission_id}>
      <div className="hd">
        <div style={{ minWidth: 0 }}>
          <div className="t">Admission <span className="mono">{a.admission_no}</span></div>
          <div className="s">{a.hospital_name} · {a.department_name} · {a.doctor_name}</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}><StatusTag status={a.admission_status} />{a.admission_type && <Tag style={{ marginInlineEnd: 0 }}>{label(a.admission_type)}</Tag>}</div>
      </div>
      <Descriptions size="small" column={{ xs: 1, sm: 2 }} bordered>
        <Descriptions.Item label="Admitted on">{fmtDateTime(a.admission_datetime)}</Descriptions.Item>
        <Descriptions.Item label="Discharged on">{a.discharge_datetime ? fmtDateTime(a.discharge_datetime) : '—'}</Descriptions.Item>
        <Descriptions.Item label="Reason" span={2}>{a.admission_reason || '—'}</Descriptions.Item>
        {a.discharge_summary && <Descriptions.Item label="Discharge summary" span={2}>{a.discharge_summary}</Descriptions.Item>}
      </Descriptions>
    </div>
  ));
}

export default function History() {
  return (
    <>
      <AccTitle title="Treatment history" subtitle="Your consultations, in-patient rounds and admissions." />
      <Tabs items={[
        { key: 'c', label: 'Consultations', children: <Consultations /> },
        { key: 'a', label: 'Admissions', children: <Admissions /> },
      ]} />
    </>
  );
}
