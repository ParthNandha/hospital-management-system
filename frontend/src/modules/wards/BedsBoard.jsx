import { useMemo, useState } from 'react';
import { Alert, Button, Card, Descriptions, Drawer, Form, Input, Modal, Segmented, Select, Space, Spin, Table, Tag, Tooltip } from 'antd';
import { CheckCircleOutlined, ReloadOutlined, ToolOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { EmptyState, PageHeader, StatusTag, useAction, useFetch } from '../../shared/components/common';
import { fmtDateTime, label } from '../../shared/format';
import { BED_META, useWardPerms } from './wardsCommon';

function BedTile({ bed, onClick }) {
  const key = bed.ward_status === 0 && bed.bed_status !== 'OCCUPIED' ? 'INACTIVE' : bed.bed_status;
  const m = BED_META[key];
  return (
    <Tooltip title={bed.bed_status === 'OCCUPIED' ? `${bed.patient_name} · ${bed.admission_no}` : bed.maintenance_note || m.label}>
      <button type="button" className="bed-tile" onClick={onClick}
        style={{ background: m.bg, border: `1px solid ${m.border}`, borderRadius: 10, padding: '10px 10px 8px', textAlign: 'left', cursor: 'pointer', minHeight: 84, width: '100%', font: 'inherit' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
          <strong style={{ fontSize: 14, color: '#0f172a' }}>{bed.bed_number}</strong>
          <span style={{ color: m.color }}>{m.icon}</span>
        </div>
        <div style={{ fontSize: 12, color: m.color, fontWeight: 600, marginTop: 4 }}>{m.label}</div>
        <div style={{ fontSize: 12, color: '#475569', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {bed.bed_status === 'OCCUPIED' ? bed.patient_name : bed.bed_status === 'MAINTENANCE' ? (bed.maintenance_note || '') : ' '}
        </div>
      </button>
    </Tooltip>
  );
}

function BedHistory({ bedId }) {
  const { data, loading } = useFetch(() => api.get(`/hospital/beds/${bedId}/history`), [bedId], { assignments: [], maintenance: [] });
  if (loading) return <Spin />;
  return (
    <>
      <div className="section-title">Occupancy history</div>
      <Table size="small" rowKey="assignment_id" dataSource={data.assignments} pagination={{ pageSize: 8, hideOnSinglePage: true }} scroll={{ x: 560 }}
        locale={{ emptyText: 'No patient has been assigned to this bed yet' }}
        columns={[
          { title: 'Patient', dataIndex: 'patient_name', render: (v, a) => <div><div>{v}</div><div className="muted mono" style={{ fontSize: 11 }}>{a.admission_no}</div></div> },
          { title: 'Assigned', dataIndex: 'assigned_at', render: (v, a) => <div className="nowrap">{fmtDateTime(v)}<div className="muted" style={{ fontSize: 11 }}>by {label(a.assigned_by_role)}</div></div> },
          { title: 'Released', dataIndex: 'released_at', render: (v, a) => (v ? <div className="nowrap">{fmtDateTime(v)}<div className="muted" style={{ fontSize: 11 }}>{label(a.release_reason)}</div></div> : <Tag color="red">Current</Tag>) },
        ]} />
      <div className="section-title" style={{ marginTop: 16 }}>Maintenance log</div>
      <Table size="small" rowKey="log_id" dataSource={data.maintenance} pagination={{ pageSize: 8, hideOnSinglePage: true }} scroll={{ x: 560 }}
        locale={{ emptyText: 'No maintenance changes recorded' }}
        columns={[
          { title: 'When', dataIndex: 'created_at', render: (v, l) => <span className="nowrap">{fmtDateTime(v || l.changed_at)}</span> },
          { title: 'Change', key: 'c', render: (_, l) => <Space size={4}><StatusTag status={l.from_status} />→<StatusTag status={l.to_status} /></Space> },
          { title: 'Note', dataIndex: 'note', render: (v) => v || '—' },
          { title: 'By', dataIndex: 'changed_by_role', render: label },
        ]} />
    </>
  );
}

function BedDrawer({ bed, onClose, onChanged }) {
  const { canOperate } = useWardPerms();
  const { run, busy } = useAction();
  const [noteOpen, setNoteOpen] = useState(false);
  const [form] = Form.useForm();
  const [key, setKey] = useState(0);
  const setStatus = async (bed_status, note) => {
    const r = await run(() => api.patch(`/hospital/beds/${bed.bed_id}/status`, { bed_status, note }));
    if (r) { setNoteOpen(false); onChanged(); setKey((k) => k + 1); }
  };
  return (
    <Drawer open={!!bed} onClose={onClose} size={640} destroyOnHidden title={bed ? `Bed ${bed.bed_number}` : ''}
      extra={bed && canOperate && (
        bed.bed_status === 'AVAILABLE' ? <Button icon={<ToolOutlined />} onClick={() => { form.resetFields(); setNoteOpen(true); }}>Mark maintenance</Button>
          : bed.bed_status === 'MAINTENANCE' ? <Button type="primary" icon={<CheckCircleOutlined />} loading={busy} onClick={() => setStatus('AVAILABLE')}>Mark available</Button> : null
      )}>
      {bed && (
        <>
          {bed.bed_status === 'OCCUPIED' && canOperate && <Alert type="info" showIcon style={{ marginBottom: 12 }} title="This bed is occupied. Transfer or discharge the patient (Admissions) before putting it under maintenance." />}
          <Descriptions size="small" bordered column={{ xs: 1, sm: 2 }} style={{ marginBottom: 16 }}
            items={[
              { key: 'w', label: 'Ward', children: bed.ward_name },
              { key: 'd', label: 'Department', children: bed.department_name },
              { key: 's', label: 'Status', children: <StatusTag status={bed.bed_status} /> },
              { key: 'ws', label: 'Ward status', children: bed.ward_status ? 'Active' : 'Inactive' },
              ...(bed.bed_status === 'OCCUPIED' ? [
                { key: 'p', label: 'Patient', children: bed.patient_name },
                { key: 'a', label: 'Admission', children: <span className="mono">{bed.admission_no}</span> },
                { key: 'at', label: 'Occupied since', children: fmtDateTime(bed.assigned_at), span: 2 },
              ] : []),
              ...(bed.bed_status === 'MAINTENANCE' ? [{ key: 'n', label: 'Maintenance note', children: bed.maintenance_note || '—', span: 2 }] : []),
            ]} />
          <BedHistory key={key} bedId={bed.bed_id} />
          <Modal open={noteOpen} title={`Put ${bed.bed_number} under maintenance`} okText="Mark maintenance" okButtonProps={{ loading: busy }} onCancel={() => setNoteOpen(false)}
            onOk={async () => { const v = await form.validateFields(); await setStatus('MAINTENANCE', v.note); }} destroyOnHidden>
            <Form form={form} layout="vertical" preserve={false}>
              <Form.Item name="note" label="Maintenance note" rules={[{ required: true, whitespace: true, message: 'Please add a maintenance note' }]}>
                <Input.TextArea rows={3} maxLength={500} placeholder="e.g. Mattress replacement, oxygen line repair" />
              </Form.Item>
            </Form>
          </Modal>
        </>
      )}
    </Drawer>
  );
}

/**
 * Visual bed board. Props: embedded (no page chrome, used inside the ward drawer), wardId (fixed ward).
 */
export default function BedsBoard({ title = 'Bed Board', embedded = false, wardId }) {
  const [dept, setDept] = useState();
  const [ward, setWard] = useState(wardId);
  const [status, setStatus] = useState('ALL');
  const [selected, setSelected] = useState(null);
  const depts = useFetch(() => (embedded ? Promise.resolve({ data: [] }) : api.get('/hospital/departments')), [embedded], []);
  const wards = useFetch(() => (embedded ? Promise.resolve({ data: [] }) : api.get('/hospital/wards')), [embedded], []);
  const { data: beds, loading, reload } = useFetch(() => api.get('/hospital/beds', { params: { ward_id: ward, department_id: dept } }), [ward, dept], []);

  const counts = useMemo(() => beds.reduce((c, b) => ({ ...c, [b.bed_status]: (c[b.bed_status] || 0) + 1 }), {}), [beds]);
  const grouped = useMemo(() => {
    const m = new Map();
    beds.filter((b) => status === 'ALL' || b.bed_status === status).forEach((b) => {
      if (!m.has(b.ward_id)) m.set(b.ward_id, { ward_name: b.ward_name, department_name: b.department_name, ward_status: b.ward_status, beds: [] });
      m.get(b.ward_id).beds.push(b);
    });
    return [...m.values()].sort((a, b) => a.department_name.localeCompare(b.department_name) || a.ward_name.localeCompare(b.ward_name));
  }, [beds, status]);

  const onChanged = async () => {
    const list = await reload();
    if (list && selected) setSelected(list.find((b) => b.bed_id === selected.bed_id) || null);
  };

  const body = (
    <>
      <div className="toolbar">
        {!embedded && (
          <>
            <Select allowClear showSearch optionFilterProp="label" placeholder="Department" style={{ width: 200 }} value={dept}
              onChange={(v) => { setDept(v); setWard(undefined); }} options={(depts.data || []).map((d) => ({ value: d.department_id, label: d.department_name }))} />
            <Select allowClear showSearch optionFilterProp="label" placeholder="Ward" style={{ width: 220 }} value={ward} onChange={setWard}
              options={(wards.data || []).filter((w) => !dept || w.department_id === dept).map((w) => ({ value: w.ward_id, label: `${w.ward_name}${w.status_flag ? '' : ' (inactive)'}` }))} />
          </>
        )}
        <Segmented value={status} onChange={setStatus} options={[
          { value: 'ALL', label: `All (${beds.length})` },
          { value: 'AVAILABLE', label: `Available (${counts.AVAILABLE || 0})` },
          { value: 'OCCUPIED', label: `Occupied (${counts.OCCUPIED || 0})` },
          { value: 'MAINTENANCE', label: `Maintenance (${counts.MAINTENANCE || 0})` },
        ]} />
      </div>
      <Spin spinning={loading}>
        {!loading && !grouped.length && <EmptyState text="No beds match the filters" />}
        <Space orientation="vertical" size={14} style={{ width: '100%' }}>
          {grouped.map((g) => (
            <div key={`${g.ward_name}-${g.department_name}`}>
              {!embedded && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                  <strong>{g.ward_name}</strong><span className="muted">· {g.department_name}</span>
                  {!g.ward_status && <Tag>Ward inactive</Tag>}
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))', gap: 10 }}>
                {g.beds.map((b) => <BedTile key={b.bed_id} bed={b} onClick={() => setSelected(b)} />)}
              </div>
            </div>
          ))}
        </Space>
      </Spin>
      <BedDrawer bed={selected} onClose={() => setSelected(null)} onChanged={onChanged} />
    </>
  );

  if (embedded) return body;
  return (
    <div className="page">
      <PageHeader title={title} subtitle="Click a bed to see its details, history and maintenance options"
        extra={<Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>} />
      <Card>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 12, fontSize: 12 }}>
          {['AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'INACTIVE'].map((k) => (
            <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 14, height: 14, borderRadius: 4, background: BED_META[k].bg, border: `1px solid ${BED_META[k].border}` }} />
              <span style={{ color: BED_META[k].color }}>{BED_META[k].icon}</span>{BED_META[k].label}
            </span>
          ))}
        </div>
        {body}
      </Card>
    </div>
  );
}
