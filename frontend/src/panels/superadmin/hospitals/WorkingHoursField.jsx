import { useState } from 'react';
import { Button, Input, Segmented, TimePicker } from 'antd';
import dayjs from 'dayjs';

export const WEEK = [
  ['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday'],
];
export const DEFAULT_HOURS = { mon: '09:00-21:00', tue: '09:00-21:00', wed: '09:00-21:00', thu: '09:00-21:00', fri: '09:00-21:00', sat: '09:00-18:00', sun: 'Closed' };

const RANGE = /^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/;
const t = (s) => dayjs(`2000-01-01T${s.padStart(5, '0')}`);

function parse(v) {
  const s = String(v ?? '').trim();
  if (!s || /^closed$/i.test(s)) return { mode: 'closed', range: null, text: '' };
  const m = s.match(RANGE);
  if (m) return { mode: 'open', range: [t(m[1]), t(m[2])], text: '' };
  return { mode: 'custom', range: null, text: s };
}
function serialize(r) {
  if (r.mode === 'closed') return 'Closed';
  if (r.mode === 'custom') return r.text.trim();
  return r.range?.[0] && r.range?.[1] ? `${r.range[0].format('HH:mm')}-${r.range[1].format('HH:mm')}` : '';
}

/** Validator for Form.Item rules */
export const workingHoursRule = {
  validator: (_, v) => {
    const bad = WEEK.find(([k]) => !v?.[k]);
    return bad ? Promise.reject(new Error(`Set the hours for ${bad[1]} (or mark it Closed)`)) : Promise.resolve();
  },
};

/** Form control: value = { mon: '09:00-21:00', ..., sun: 'Closed' } */
export default function WorkingHoursField({ value, onChange }) {
  const [rows, setRows] = useState(() => Object.fromEntries(WEEK.map(([k]) => [k, parse(value?.[k])])));

  const emit = (next) => {
    setRows(next);
    onChange?.(Object.fromEntries(WEEK.map(([k]) => [k, serialize(next[k])])));
  };
  const set = (k, patch) => emit({ ...rows, [k]: { ...rows[k], ...patch } });
  const copyMonday = () => emit(Object.fromEntries(WEEK.map(([k]) => [k, { ...rows.mon }])));

  return (
    <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '6px 12px' }}>
      {WEEK.map(([k, name]) => {
        const r = rows[k];
        return (
          <div key={k} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '6px 0', borderBottom: k === 'sun' ? 0 : '1px dashed #eef2f7' }}>
            <span style={{ width: 92, fontWeight: 500 }}>{name}</span>
            <Segmented size="small" value={r.mode} onChange={(mode) => set(k, { mode, range: mode === 'open' && !r.range ? [t('09:00'), t('21:00')] : r.range })}
              options={[{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }, { value: 'custom', label: 'Custom' }]} />
            <div style={{ flex: '1 1 200px', minWidth: 200 }}>
              {r.mode === 'open' && (
                <TimePicker.RangePicker size="small" format="HH:mm" minuteStep={15} value={r.range} allowClear={false} order={false}
                  onChange={(range) => set(k, { range })} style={{ width: '100%', maxWidth: 240 }} needConfirm={false} />
              )}
              {r.mode === 'custom' && (
                <Input size="small" value={r.text} maxLength={60} placeholder="e.g. 24 Hours / Emergency only" onChange={(e) => set(k, { text: e.target.value })} style={{ maxWidth: 240 }} />
              )}
              {r.mode === 'closed' && <span className="muted">Closed</span>}
            </div>
          </div>
        );
      })}
      <div style={{ paddingTop: 6 }}>
        <Button size="small" type="link" style={{ paddingInline: 0 }} onClick={copyMonday}>Apply Monday's hours to all days</Button>
      </div>
    </div>
  );
}
