import { useEffect, useState } from 'react';
import { Alert, App, Button, Modal, Space, Spin, Tag, TimePicker } from 'antd';
import { CopyOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '../../shared/api';
import { DAYS } from '../../shared/format';

const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const t = (s) => dayjs(`2000-01-01T${String(s).slice(0, 5)}`);
const mins = (d) => d.hour() * 60 + d.minute();
const fromMins = (m) => t(String(Math.floor(Math.min(m, 1435) / 60)).padStart(2, '0') + ':' + String(Math.min(m, 1435) % 60).padStart(2, '0'));
const nextBlock = (arr) => { if (!arr.length) return [t('10:00'), t('13:00')]; const end = arr[arr.length - 1][1] ? mins(arr[arr.length - 1][1]) : 780; const s = Math.min(end + 60, 1380); return [fromMins(s), fromMins(s + 180)]; };
const empty = () => Object.fromEntries(ORDER.map((d) => [d, []]));

/** Weekly schedule editor: each day can have several time blocks. Saves via PUT /hospital/doctors/:id/schedules */
export default function ScheduleModal({ doctor, onClose }) {
  const { message } = App.useApp();
  const [days, setDays] = useState(empty);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!doctor) return;
    setError(null);
    setLoading(true);
    api.get(`/hospital/doctors/${doctor.doctor_id}/schedules`).then((r) => {
      const d = empty();
      (r.data || []).filter((s) => s.status_flag !== 0).forEach((s) => d[s.day_of_week]?.push([t(s.start_time), t(s.end_time)]));
      setDays(d);
    }).catch((e) => message.error(e.message)).finally(() => setLoading(false));
  }, [doctor, message]);

  const update = (day, fn) => setDays((d) => ({ ...d, [day]: fn([...d[day]]) }));
  const copyToWeekdays = (day) => setDays((d) => ({ ...d, ...Object.fromEntries([1, 2, 3, 4, 5, 6].filter((x) => x !== day).map((x) => [x, d[day].map((b) => [...b])])) }));

  const validate = () => {
    for (const day of ORDER) {
      const blocks = days[day];
      if (blocks.some((b) => !b?.[0] || !b?.[1])) return `${DAYS[day]}: choose start and end time for every block`;
      if (blocks.some((b) => mins(b[0]) >= mins(b[1]))) return `${DAYS[day]}: start time must be before end time`;
      const sorted = [...blocks].sort((a, b) => mins(a[0]) - mins(b[0]));
      for (let i = 1; i < sorted.length; i++) if (mins(sorted[i][0]) < mins(sorted[i - 1][1])) return `${DAYS[day]}: time blocks overlap`;
    }
    return null;
  };

  const save = async () => {
    const err = validate();
    setError(err);
    if (err) return;
    const schedules = ORDER.flatMap((day) => days[day].map(([a, b]) => ({ day_of_week: day, start_time: a.format('HH:mm'), end_time: b.format('HH:mm') })));
    setSaving(true);
    try {
      const r = await api.put(`/hospital/doctors/${doctor.doctor_id}/schedules`, { schedules });
      message.success(r.message || 'Schedule saved');
      onClose();
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  };

  return (
    <Modal open={!!doctor} onCancel={onClose} onOk={save} confirmLoading={saving} okText="Save schedule" width={720} destroyOnHidden
      title={doctor ? `Weekly schedule · ${doctor.doctor_name}` : ''}>
      <p className="muted" style={{ marginTop: 0 }}>Patients can book slots ({doctor?.slot_duration_minutes || 15} min each) only inside these time blocks. Leave a day empty for a day off.</p>
      {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 12 }} />}
      <Spin spinning={loading}>
        <div style={{ display: 'grid', gap: 10 }}>
          {ORDER.map((day) => (
            <div key={day} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start', padding: '10px 12px', border: '1px solid #e8edf3', borderRadius: 8, background: days[day].length ? '#fff' : '#f8fafc' }}>
              <div style={{ width: 110, fontWeight: 600, paddingTop: 5 }}>{DAYS[day]}</div>
              <Space orientation="vertical" size={6} style={{ flex: 1, minWidth: 240 }}>
                {!days[day].length && <Tag style={{ marginTop: 4 }}>Day off</Tag>}
                {days[day].map((b, i) => (
                  <Space key={i} size={6} wrap>
                    <TimePicker.RangePicker value={b} format="hh:mm A" use12Hours minuteStep={5} needConfirm={false} allowClear={false}
                      onChange={(v) => update(day, (arr) => { arr[i] = v || [null, null]; return arr; })} />
                    <Button type="text" danger icon={<DeleteOutlined />} aria-label="Remove block" onClick={() => update(day, (arr) => arr.filter((_, j) => j !== i))} />
                  </Space>
                ))}
                <Space size={4} wrap>
                  <Button size="small" type="dashed" icon={<PlusOutlined />}
                    onClick={() => update(day, (arr) => [...arr, nextBlock(arr)])}>
                    Add time block
                  </Button>
                  {day >= 1 && day <= 6 && days[day].length > 0 && <Button size="small" type="link" icon={<CopyOutlined />} onClick={() => copyToWeekdays(day)}>Copy to Mon–Sat</Button>}
                </Space>
              </Space>
            </div>
          ))}
        </div>
      </Spin>
    </Modal>
  );
}
