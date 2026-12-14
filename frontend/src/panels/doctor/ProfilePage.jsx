import { useNavigate } from 'react-router-dom';
import { Avatar, Button, Card, Col, Descriptions, Row, Skeleton, Table, Tag } from 'antd';
import { LockOutlined, UserOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { useAuth } from '../../shared/auth';
import { fileUrl } from '../../shared/config';
import { EmptyState, PageHeader, useFetch } from '../../shared/components/common';
import { DAYS, fmtDate, fmtTime, label, money, parseJSON } from '../../shared/format';

/** Read-only view of the doctor's own record (managed by the hospital admin). */
export default function ProfilePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data: d, loading } = useFetch(() => api.get(`/hospital/doctors/${user.id}`), [user.id]);
  if (loading || !d) return <div className="page"><Card><Skeleton active avatar /></Card></div>;
  const education = parseJSON(d.education, []);
  const charges = parseJSON(d.consultation_charges, {});
  const languages = parseJSON(d.languages_spoken, []);
  const byDay = DAYS.map((name, i) => ({ day: i, name, blocks: (d.schedules || []).filter((s) => Number(s.day_of_week) === i) }));

  return (
    <div className="page">
      <PageHeader title="My profile" subtitle="Your details are managed by the hospital admin. Contact the admin to make changes."
        extra={<Button icon={<LockOutlined />} onClick={() => navigate('/change-password')}>Change password</Button>} />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={9}>
          <Card style={{ textAlign: 'center' }}>
            <Avatar size={96} src={fileUrl(d.profile_image)} icon={<UserOutlined />} />
            <h2 style={{ margin: '12px 0 2px' }}>{d.doctor_name}</h2>
            <div className="muted">{d.designation_name} · {d.department_name}</div>
            <div style={{ marginTop: 8 }}>{d.status_flag ? <Tag color="green">Active</Tag> : <Tag>Inactive</Tag>}</div>
            {d.bio && <p style={{ marginTop: 14, textAlign: 'left' }}>{d.bio}</p>}
          </Card>
          <Card title="Consultation charges" style={{ marginTop: 16 }}>
            <Descriptions size="small" column={1}>
              {Object.entries(charges).map(([k, v]) => <Descriptions.Item key={k} label={label(k)}>{money(v)}</Descriptions.Item>)}
              <Descriptions.Item label="Slot duration">{d.slot_duration_minutes} minutes</Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>
        <Col xs={24} lg={15}>
          <Card title="Details">
            <Descriptions size="small" bordered column={{ xs: 1, sm: 2 }}>
              <Descriptions.Item label="Email">{d.email}</Descriptions.Item>
              <Descriptions.Item label="Mobile">{d.mobile_number || '—'}</Descriptions.Item>
              <Descriptions.Item label="Gender">{d.gender || '—'}</Descriptions.Item>
              <Descriptions.Item label="Date of birth">{d.date_of_birth ? fmtDate(d.date_of_birth) : '—'}</Descriptions.Item>
              <Descriptions.Item label="Blood group">{d.blood_group || '—'}</Descriptions.Item>
              <Descriptions.Item label="Experience">{d.years_of_experience != null ? `${d.years_of_experience} years` : '—'}</Descriptions.Item>
              <Descriptions.Item label="Licence no.">{d.medical_licence_number || '—'}</Descriptions.Item>
              <Descriptions.Item label="Languages">{languages.length ? languages.map((l) => <Tag key={l}>{l}</Tag>) : '—'}</Descriptions.Item>
              <Descriptions.Item label="Hospital" span={2}>{user.hospital_name || '—'}</Descriptions.Item>
              <Descriptions.Item label="Address" span={2}>{[d.address_line1, d.address_line2, d.city_name, d.state_name, d.pincode].filter(Boolean).join(', ') || '—'}</Descriptions.Item>
            </Descriptions>
          </Card>
          <Card title="Education" style={{ marginTop: 16 }}>
            <Table size="small" rowKey={(r, i) => `${r.degree}-${i}`} pagination={false} dataSource={education} locale={{ emptyText: <EmptyState text="No education records" /> }}
              columns={[{ title: 'Degree', dataIndex: 'degree' }, { title: 'Institute', dataIndex: 'institute' }, { title: 'Year', dataIndex: 'year', width: 80 }]} />
          </Card>
          <Card title="Weekly schedule" style={{ marginTop: 16 }}>
            <Table size="small" rowKey="day" pagination={false} dataSource={byDay}
              columns={[
                { title: 'Day', dataIndex: 'name', width: 130 },
                { title: 'Consultation hours', key: 'b', render: (_, r) => (r.blocks.length
                  ? r.blocks.map((b) => <Tag color="blue" key={b.schedule_id}>{fmtTime(b.start_time)} – {fmtTime(b.end_time)}</Tag>)
                  : <span className="muted">Not available</span>) },
              ]} />
          </Card>
        </Col>
      </Row>
    </div>
  );
}
