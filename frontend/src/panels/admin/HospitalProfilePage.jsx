import { useEffect, useState } from 'react';
import { Button, Card, Col, Descriptions, Empty, Form, Image, Input, InputNumber, Row, Select, Space, Spin, TimePicker, Upload } from 'antd';
import { CloseOutlined, EditOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api, { toFormData } from '../../shared/api';
import { fileUrl } from '../../shared/config';
import { PageHeader, useAction, useFetch } from '../../shared/components/common';
import { parseJSON } from '../../shared/format';
import { ImagePicker, imageSizeRule, MOBILE_RULE } from './formBits';

const WEEK = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];
const RANGE_RE = /^(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/;
const MODES = [{ value: 'open', label: 'Open' }, { value: '24h', label: 'Open 24 hours' }, { value: 'closed', label: 'Closed' }, { value: 'custom', label: 'Custom note' }];
const t = (s) => dayjs(`2000-01-01T${s}`);

function parseDay(v) {
  if (!v) return { mode: 'closed' };
  const m = RANGE_RE.exec(String(v).trim());
  if (m) return { mode: 'open', range: [t(m[1]), t(m[2])] };
  if (/^closed$/i.test(v)) return { mode: 'closed' };
  if (/24\s*(hours|hrs|x\s*7)/i.test(v)) return { mode: '24h' };
  return { mode: 'custom', text: v };
}
function encodeDay(d) {
  if (d.mode === 'open') return d.range?.[0] && d.range?.[1] ? `${d.range[0].format('HH:mm')}-${d.range[1].format('HH:mm')}` : '';
  if (d.mode === '24h') return 'Open 24 hours';
  if (d.mode === 'closed') return 'Closed';
  return (d.text || '').trim();
}

/** Form control: value = { mon: '09:00-21:00', sun: 'Emergency only', ... } */
function WorkingHoursEditor({ value, onChange }) {
  const [days, setDays] = useState(() => Object.fromEntries(WEEK.map(([k]) => [k, parseDay(value?.[k])])));
  const set = (k, patch) => {
    const next = { ...days, [k]: { ...days[k], ...patch } };
    setDays(next);
    onChange?.(Object.fromEntries(WEEK.map(([key]) => [key, encodeDay(next[key])])));
  };
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {WEEK.map(([k, name]) => (
        <div key={k} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 96, fontWeight: 500 }}>{name}</span>
          <Select value={days[k].mode} onChange={(mode) => set(k, { mode, range: mode === 'open' && !days[k].range ? [t('09:00'), t('18:00')] : days[k].range })} options={MODES} style={{ width: 160 }} />
          {days[k].mode === 'open' && <TimePicker.RangePicker value={days[k].range} onChange={(range) => set(k, { range })} format="hh:mm A" use12Hours minuteStep={15} needConfirm={false} allowClear={false} />}
          {days[k].mode === 'custom' && <Input value={days[k].text} onChange={(e) => set(k, { text: e.target.value })} placeholder="e.g. Emergency only" maxLength={60} style={{ width: 240 }} />}
        </div>
      ))}
    </div>
  );
}

function fmtHours(v) {
  const m = RANGE_RE.exec(String(v || '').trim());
  return m ? `${t(m[1]).format('hh:mm A')} – ${t(m[2]).format('hh:mm A')}` : v || '—';
}

function ProfileEditor({ profile, onCancel, onSaved }) {
  const [form] = Form.useForm();
  const { run, busy } = useAction();
  const [existing, setExisting] = useState(parseJSON(profile.hospital_images, []));
  const [newFiles, setNewFiles] = useState([]);
  const save = async () => {
    const v = await form.validateFields();
    const body = {
      contact_number: v.contact_number, hospital_address: v.hospital_address, upi_id: v.upi_id || '', description: v.description || '',
      cancellation_hours: v.cancellation_hours ?? '', working_hours: v.working_hours || {}, existing_images: existing,
      qr_code: v.qr_code instanceof File ? v.qr_code : undefined, hospital_images: newFiles.length ? newFiles : undefined,
    };
    const r = await run(() => api.put('/hospital/profile', toFormData(body)));
    if (r) onSaved();
  };
  const tooMany = existing.length + newFiles.length >= 8;
  return (
    <Card title="Edit hospital information" extra={<Space><Button onClick={onCancel}>Cancel</Button><Button type="primary" loading={busy} onClick={save}>Save changes</Button></Space>}>
      <Form form={form} layout="vertical" scrollToFirstError
        initialValues={{ contact_number: profile.contact_number, hospital_address: profile.hospital_address, upi_id: profile.upi_id, description: profile.description, cancellation_hours: profile.cancellation_hours, working_hours: parseJSON(profile.working_hours, {}) }}>
        <Row gutter={16}>
          <Col xs={24} md={12}><Form.Item name="contact_number" label="Contact number" rules={[{ required: true, message: 'Enter the contact number' }, MOBILE_RULE]}><Input maxLength={17} /></Form.Item></Col>
          <Col xs={24} md={12}>
            <Form.Item name="cancellation_hours" label="Free cancellation window (hours before appointment)" rules={[{ required: true, message: 'Enter 0–72 hours' }]}>
              <InputNumber min={0} max={72} precision={0} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col span={24}><Form.Item name="hospital_address" label="Address" rules={[{ required: true, whitespace: true, message: 'Enter the address' }]} extra="Hospital name, city and admin details are managed by the Super Admin"><Input.TextArea rows={2} maxLength={500} /></Form.Item></Col>
          <Col span={24}><Form.Item name="description" label="Description"><Input.TextArea rows={3} maxLength={2000} showCount /></Form.Item></Col>
          <Col xs={24} md={12}>
            <Form.Item name="upi_id" label="UPI ID" rules={[{ pattern: /^[\w.-]{2,}@[a-zA-Z]{2,}$/, message: 'Enter a valid UPI ID, e.g. hospital@okaxis' }]}><Input placeholder="hospital@bank" maxLength={100} /></Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="qr_code" label="Payment QR code" rules={[imageSizeRule]}><ImagePicker current={profile.qr_code} shape="square" size={84} /></Form.Item>
          </Col>
          <Col span={24}><Form.Item name="working_hours" label="Working hours"><WorkingHoursEditor /></Form.Item></Col>
          <Col span={24}>
            <Form.Item label="Hospital images" extra="Up to 8 images (JPG / PNG / WEBP, 5 MB each). Removed images are deleted when you save.">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {existing.map((p) => (
                  <div key={p} style={{ position: 'relative' }}>
                    <Image src={fileUrl(p)} width={110} height={80} style={{ objectFit: 'cover', borderRadius: 8 }} />
                    <Button size="small" shape="circle" danger icon={<CloseOutlined />} aria-label="Remove image" style={{ position: 'absolute', top: 4, right: 4 }} onClick={() => setExisting((x) => x.filter((y) => y !== p))} />
                  </div>
                ))}
                <Upload listType="picture-card" multiple accept="image/png,image/jpeg,image/webp" fileList={newFiles.map((f) => ({ uid: f.uid, name: f.name, status: 'done', originFileObj: f }))}
                  beforeUpload={(f) => { if (f.size <= 5 * 1024 * 1024) setNewFiles((x) => (x.length + existing.length < 8 ? [...x, f] : x)); return false; }}
                  onRemove={(file) => setNewFiles((x) => x.filter((f) => f.uid !== file.uid))}>
                  {!tooMany && <div><PlusOutlined /><div style={{ marginTop: 6, fontSize: 12 }}>Add</div></div>}
                </Upload>
              </div>
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Card>
  );
}

export default function HospitalProfilePage() {
  const [editing, setEditing] = useState(false);
  const { data: h, loading, reload } = useFetch(() => api.get('/hospital/profile'), [], null);
  useEffect(() => { window.scrollTo?.(0, 0); }, [editing]);
  const hours = parseJSON(h?.working_hours, {});
  const images = parseJSON(h?.hospital_images, []);
  return (
    <div className="page">
      <PageHeader title="Hospital Profile" subtitle={h?.hospital_name}
        extra={!editing && <>
          <Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>
          <Button type="primary" icon={<EditOutlined />} onClick={() => setEditing(true)} disabled={!h}>Edit information</Button>
        </>} />
      {loading && !h ? <Spin /> : h && (editing ? (
        <ProfileEditor profile={h} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />
      ) : (
        <Row gutter={[14, 14]}>
          <Col xs={24} xl={15}>
            <Card title="Hospital information">
              <Descriptions size="small" bordered column={{ xs: 1, md: 2 }}
                items={[
                  { key: 'n', label: 'Hospital name', children: h.hospital_name, span: 2 },
                  { key: 'a', label: 'Address', children: `${h.hospital_address}, ${h.city_name}, ${h.state_name}, ${h.country_name} ${h.pincode || ''}`, span: 2 },
                  { key: 'c', label: 'Contact number', children: h.contact_number },
                  { key: 'ch', label: 'Free cancellation window', children: `${h.cancellation_hours} hour(s) before appointment` },
                  { key: 'an', label: 'Hospital admin', children: h.admin_name },
                  { key: 'ae', label: 'Admin email', children: h.admin_email },
                  { key: 'u', label: 'UPI ID', children: h.upi_id || '—' },
                  { key: 'q', label: 'Payment QR', children: h.qr_code ? <Image src={fileUrl(h.qr_code)} width={90} /> : '—' },
                  { key: 'd', label: 'Description', children: h.description || '—', span: 2 },
                ]} />
            </Card>
          </Col>
          <Col xs={24} xl={9}>
            <Card title="Working hours" style={{ marginBottom: 14 }}>
              {WEEK.map(([k, name]) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
                  <span style={{ fontWeight: 500 }}>{name}</span><span className="muted" style={{ textAlign: 'right' }}>{fmtHours(hours[k])}</span>
                </div>
              ))}
            </Card>
            <Card title="Hospital images">
              {images.length ? (
                <Image.PreviewGroup>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {images.map((p) => <Image key={p} src={fileUrl(p)} width={110} height={80} style={{ objectFit: 'cover', borderRadius: 8 }} />)}
                  </div>
                </Image.PreviewGroup>
              ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No images uploaded" />}
            </Card>
          </Col>
        </Row>
      ))}
    </div>
  );
}
