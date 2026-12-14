import { useCallback, useEffect, useRef, useState } from 'react';
import { App, Button, Card, Empty, Form, Select, Tag, Tooltip } from 'antd';
import api from '../api';
import { STATUS_COLORS, label } from '../format';

/** Page title bar */
export function PageHeader({ title, subtitle, extra }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <div className="sub">{subtitle}</div>}
      </div>
      {extra && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{extra}</div>}
    </div>
  );
}

export function StatusTag({ status, children }) {
  if (!status) return null;
  return <Tag color={STATUS_COLORS[status] || 'default'} style={{ marginInlineEnd: 0 }}>{children || label(status)}</Tag>;
}

/** Icon-only action button with tooltip — used for every View / Edit / Delete etc. action for a consistent UI. */
export function IconAction({ title, icon, onClick, danger, disabled, type = 'text', href, loading }) {
  return (
    <Tooltip title={title}>
      <Button type={type} size="small" shape="circle" icon={icon} onClick={onClick} danger={danger} disabled={disabled} href={href} target={href ? '_blank' : undefined} loading={loading} aria-label={title} />
    </Tooltip>
  );
}

export function StatCard({ title, value, icon, color = '#0e9f9a', bg = '#e6f6f5', suffix, onClick }) {
  return (
    <Card className="stat-card" hoverable={!!onClick} onClick={onClick} variant="outlined">
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div className="stat-icon" style={{ background: bg, color }}>{icon}</div>
        <div style={{ minWidth: 0 }}>
          <div className="stat-value">{value ?? 0}{suffix && <span style={{ fontSize: 14, color: '#64748b', marginLeft: 4 }}>{suffix}</span>}</div>
          <div className="stat-title">{title}</div>
        </div>
      </div>
    </Card>
  );
}

export const EmptyState = ({ text = 'No records found' }) => <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={text} />;

/**
 * Data loader hook: const { data, loading, reload } = useFetch(() => api.get('/x'), [deps], initial)
 * Shows an error toast on failure.
 */
export function useFetch(fn, deps = [], initial = null) {
  const { message } = App.useApp();
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fnRef.current();
      // API responses (and placeholder Promise.resolve({ data })) are { data }: unwrap even when data is null
      const value = r && typeof r === 'object' && 'data' in r ? r.data : r;
      setData(value ?? initial);
      return value;
    } catch (e) {
      message.error(e.message);
      return null;
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  return { data, setData, loading, reload };
}

/** Run an async action with success/error toasts. Returns the result or null. */
export function useAction() {
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn, successMsg) => {
    setBusy(true);
    try {
      const r = await fn();
      if (successMsg !== false) message.success(successMsg || r?.message || 'Saved');
      return r || true;
    } catch (e) {
      message.error(e.message);
      return null;
    } finally {
      setBusy(false);
    }
  }, [message]);
  return { run, busy };
}

/**
 * Country → State → City cascading selects inside an antd Form.
 * Field names default to country_id / state_id / city_id. Fills pincode when the city has one.
 */
export function LocationFields({ form, required = true, names = { country: 'country_id', state: 'state_id', city: 'city_id', pincode: 'pincode' }, span }) {
  const countryId = Form.useWatch(names.country, form);
  const stateId = Form.useWatch(names.state, form);
  const [countries, setCountries] = useState([]);
  const [states, setStates] = useState([]);
  const [cities, setCities] = useState([]);
  useEffect(() => { api.get('/masters/countries').then((r) => setCountries(r.data)).catch(() => {}); }, []);
  useEffect(() => { if (countryId) api.get('/masters/states', { params: { country_id: countryId } }).then((r) => setStates(r.data)); else setStates([]); }, [countryId]);
  useEffect(() => { if (stateId) api.get('/masters/cities', { params: { state_id: stateId } }).then((r) => setCities(r.data)); else setCities([]); }, [stateId]);
  const rules = required ? [{ required: true, message: 'Required' }] : [];
  const wrap = (node) => (span ? <div style={{ gridColumn: `span ${span}` }}>{node}</div> : node);
  return (
    <>
      {wrap(<Form.Item name={names.country} label="Country" rules={rules}>
        <Select showSearch optionFilterProp="label" placeholder="Select country" options={countries.map((c) => ({ value: c.country_id, label: c.country_name }))}
          onChange={() => form.setFieldsValue({ [names.state]: undefined, [names.city]: undefined })} />
      </Form.Item>)}
      {wrap(<Form.Item name={names.state} label="State" rules={rules}>
        <Select showSearch optionFilterProp="label" placeholder="Select state" disabled={!countryId} options={states.map((s) => ({ value: s.state_id, label: s.state_name }))}
          onChange={() => form.setFieldsValue({ [names.city]: undefined })} />
      </Form.Item>)}
      {wrap(<Form.Item name={names.city} label="City" rules={rules}>
        <Select showSearch optionFilterProp="label" placeholder="Select city" disabled={!stateId} options={cities.map((c) => ({ value: c.city_id, label: c.city_name }))}
          onChange={(v) => { const c = cities.find((x) => x.city_id === v); if (c?.pincode && names.pincode && !form.getFieldValue(names.pincode)) form.setFieldsValue({ [names.pincode]: c.pincode }); }} />
      </Form.Item>)}
    </>
  );
}

/** Print a section of the page (element with class print-area). */
export const PrintButton = ({ children = 'Print' }) => <Button className="no-print" onClick={() => window.print()}>{children}</Button>;
