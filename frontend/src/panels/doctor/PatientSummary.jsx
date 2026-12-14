import { Alert, Button, Card, Descriptions, Skeleton } from 'antd';
import { HistoryOutlined, WarningOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { useFetch } from '../../shared/components/common';
import { age, fmtDateTime } from '../../shared/format';

/** Compact patient header for consultation / round forms. Allergies are highlighted. */
export default function PatientSummary({ patientId, onHistory, extra }) {
  const { data: p, loading } = useFetch(() => (patientId ? api.get(`/patients/${patientId}`) : Promise.resolve({ data: null })), [patientId]);
  if (loading || !p) return <Card style={{ marginBottom: 16 }}><Skeleton active paragraph={{ rows: 2 }} /></Card>;
  return (
    <Card style={{ marginBottom: 16 }} title={<span>{p.full_name} <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>#{p.patient_id}</span></span>}
      extra={<>{extra}{onHistory && <Button icon={<HistoryOutlined />} onClick={onHistory}>Patient history</Button>}</>}>
      {p.allergies ? (
        <Alert type="error" showIcon icon={<WarningOutlined />} style={{ marginBottom: 12 }} title={<span><strong>Allergies:</strong> {p.allergies}</span>} />
      ) : (
        <Alert type="success" showIcon style={{ marginBottom: 12 }} title="No known allergies recorded" />
      )}
      <Descriptions size="small" column={{ xs: 1, sm: 2, lg: 4 }}>
        <Descriptions.Item label="Gender / Age">{p.gender || '—'}{p.date_of_birth ? ` · ${age(p.date_of_birth)} yrs` : ''}</Descriptions.Item>
        <Descriptions.Item label="Blood group">{p.blood_group || '—'}</Descriptions.Item>
        <Descriptions.Item label="Mobile">{p.mobile_number || '—'}</Descriptions.Item>
        <Descriptions.Item label="Last visit">{fmtDateTime(p.last_visit)}</Descriptions.Item>
        <Descriptions.Item label="Chronic conditions" span={2}>{p.chronic_conditions || '—'}</Descriptions.Item>
        <Descriptions.Item label="Current medicines" span={2}>{p.current_medicines || '—'}</Descriptions.Item>
        <Descriptions.Item label="Last vitals" span={4}>
          BP {p.blood_pressure || '—'} · Temp {p.temperature || '—'} · SpO2 {p.oxygen_saturation || '—'} · HR {p.heart_rate || '—'}
        </Descriptions.Item>
      </Descriptions>
    </Card>
  );
}
