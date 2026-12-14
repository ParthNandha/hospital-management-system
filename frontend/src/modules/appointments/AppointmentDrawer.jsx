import { Button, Descriptions, Divider, Drawer, Empty, Skeleton, Table, Tag, Timeline, Tooltip } from 'antd';
import { FilePdfOutlined } from '@ant-design/icons';
import { useFetch, StatusTag } from '../../shared/components/common';
import api, { getToken } from '../../shared/api';
import { API_URL } from '../../shared/config';
import { fmtDate, fmtDateTime, fmtTime, label, money } from '../../shared/format';
import AppointmentActions from './AppointmentActions';

export const labReportUrl = (labTestId) => `${API_URL}/api/lab/reports/${labTestId}/file?token=${encodeURIComponent(getToken() || '')}`;

/** Full appointment details: patient, doctor, status history, consultation, prescriptions, lab tests, bill. */
export default function AppointmentDrawer({ id, open, onClose, onChanged, onComplete, showActions = true }) {
  const { data: a, loading, reload } = useFetch(() => (id ? api.get(`/appointments/${id}`) : Promise.resolve({ data: null })), [id]);
  const changed = () => { reload(); onChanged?.(); };
  return (
    <Drawer open={open} onClose={onClose} size={720} title={a ? `Appointment ${a.appointment_no}` : 'Appointment'} destroyOnHidden
      extra={a && showActions && <AppointmentActions appointment={a} onChanged={changed} onComplete={onComplete} size="middle" />}>
      {loading || !a ? <Skeleton active /> : (
        <>
          <Descriptions size="small" column={{ xs: 1, sm: 2 }} bordered>
            <Descriptions.Item label="Status"><StatusTag status={a.appointment_status} />{a.is_follow_up ? <Tag color="geekblue" style={{ marginLeft: 6 }}>Follow-up</Tag> : null}</Descriptions.Item>
            <Descriptions.Item label="Date & time">{fmtDate(a.appointment_date)} · {fmtTime(a.appointment_time)}</Descriptions.Item>
            <Descriptions.Item label="Patient">{a.patient_name}</Descriptions.Item>
            <Descriptions.Item label="Patient contact">{a.patient_mobile || '—'}</Descriptions.Item>
            <Descriptions.Item label="Doctor">{a.doctor_name}</Descriptions.Item>
            <Descriptions.Item label="Department">{a.department_name}</Descriptions.Item>
            <Descriptions.Item label="Type">{label(a.appointment_type)}</Descriptions.Item>
            <Descriptions.Item label="Payment">{a.payment_mode} · {a.consultation_payment_status ? <StatusTag status={a.consultation_payment_status} /> : '—'} {a.consultation_fee ? money(a.consultation_fee) : ''}</Descriptions.Item>
            <Descriptions.Item label="Reason" span={2}>{a.appointment_reason || '—'}</Descriptions.Item>
            {a.cancel_reason && <Descriptions.Item label="Cancel / reject reason" span={2}>{a.cancel_reason}</Descriptions.Item>}
          </Descriptions>

          {a.consultation && (
            <>
              <Divider titlePlacement="start">Consultation</Divider>
              <Descriptions size="small" column={{ xs: 1, sm: 4 }} bordered>
                <Descriptions.Item label="BP">{a.consultation.blood_pressure}</Descriptions.Item>
                <Descriptions.Item label="Temp">{a.consultation.temperature}</Descriptions.Item>
                <Descriptions.Item label="SpO2">{a.consultation.spo2}%</Descriptions.Item>
                <Descriptions.Item label="Heart rate">{a.consultation.heart_rate}</Descriptions.Item>
                <Descriptions.Item label="Complaint" span={4}>{a.consultation.chief_complaint || '—'}</Descriptions.Item>
                <Descriptions.Item label="Diagnosis" span={4}>{a.consultation.diagnosis || '—'}</Descriptions.Item>
                <Descriptions.Item label="Clinical notes" span={4}>{a.consultation.clinical_description}</Descriptions.Item>
                {a.consultation.advice && <Descriptions.Item label="Advice" span={4}>{a.consultation.advice}</Descriptions.Item>}
              </Descriptions>
            </>
          )}

          {a.prescriptions?.length > 0 && (
            <>
              <Divider titlePlacement="start">Prescription {a.prescriptions[0].prescription_no} <StatusTag status={a.prescriptions[0].prescription_status} /></Divider>
              <Table size="small" pagination={false} rowKey="prescription_item_id" dataSource={a.prescriptions} scroll={{ x: 600 }}
                columns={[
                  { title: 'Medicine', dataIndex: 'medicine_name' },
                  { title: 'Dosage', dataIndex: 'dosage' },
                  { title: 'Frequency', dataIndex: 'frequency' },
                  { title: 'Duration', dataIndex: 'duration_days', render: (d) => `${d} day(s)` },
                  { title: 'Meal', dataIndex: 'meal_timing', render: label },
                  { title: 'Qty', dataIndex: 'quantity' },
                  { title: 'Dispensed', dataIndex: 'dispensed_quantity' },
                ]} />
            </>
          )}

          {a.lab_tests?.length > 0 && (
            <>
              <Divider titlePlacement="start">Lab / Investigations</Divider>
              <Table size="small" pagination={false} rowKey="lab_test_id" dataSource={a.lab_tests}
                columns={[
                  { title: 'Test', dataIndex: 'test_name' },
                  { title: 'Status', dataIndex: 'test_status', render: (s) => <StatusTag status={s} /> },
                  { title: 'Payment', dataIndex: 'payment_status', render: (s) => <StatusTag status={s} /> },
                  { title: 'Report', render: (_, t) => (t.lab_report_id ? <Tooltip title="Open report"><Button size="small" icon={<FilePdfOutlined />} href={labReportUrl(t.lab_test_id)} target="_blank">View</Button></Tooltip> : '—') },
                ]} />
            </>
          )}

          {a.follow_up && (
            <>
              <Divider titlePlacement="start">Follow-up</Divider>
              <div>{fmtDate(a.follow_up.follow_up_date)} at {fmtTime(a.follow_up.follow_up_time)} · {a.follow_up.follow_up_appointment_no} <StatusTag status={a.follow_up.follow_up_status} /></div>
            </>
          )}

          <Divider titlePlacement="start">Status history</Divider>
          {a.history?.length ? (
            <Timeline items={a.history.map((h) => ({
              color: h.to_status === 'CANCELLED' || h.to_status === 'REJECTED' ? 'red' : h.to_status === 'COMPLETED' ? 'green' : 'blue',
              title: fmtDateTime(h.created_at),
              content: <div><strong>{label(h.action)}</strong>{h.from_status && h.from_status !== h.to_status ? ` · ${label(h.from_status)} → ${label(h.to_status)}` : ''} <span className="muted">by {label(h.changed_by_role)}</span>{h.note && <div className="muted">{h.note}</div>}</div>,
            }))} />
          ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />}
        </>
      )}
    </Drawer>
  );
}
