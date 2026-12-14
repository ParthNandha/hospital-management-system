import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Input, Select, Skeleton } from 'antd';
import { ClearOutlined, SearchOutlined } from '@ant-design/icons';
import api from '../../../shared/api';
import { EmptyState, useFetch } from '../../../shared/components/common';
import { HospitalCard, PageBanner } from '../components';

const num = (v) => (v ? Number(v) : undefined);

export default function Hospitals() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') || '');
  const f = { search: params.get('search') || '', state: num(params.get('state')), city: num(params.get('city')), department: num(params.get('department')) };
  const [states, setStates] = useState([]);
  const [cities, setCities] = useState([]);
  const [depts, setDepts] = useState([]);

  useEffect(() => {
    api.get('/masters/states').then((r) => setStates(r.data)).catch(() => {});
    api.get('/public/departments').then((r) => setDepts(r.data)).catch(() => {});
  }, []);
  useEffect(() => {
    if (f.state) api.get('/masters/cities', { params: { state_id: f.state } }).then((r) => setCities(r.data)).catch(() => setCities([]));
    else setCities([]);
  }, [f.state]);

  const update = (patch) => {
    const next = { ...f, ...patch };
    const p = {};
    if (next.search) p.search = next.search;
    if (next.state) p.state = next.state;
    if (next.city) p.city = next.city;
    if (next.department) p.department = next.department;
    setParams(p, { replace: true });
  };

  const { data, loading } = useFetch(() => api.get('/public/hospitals', {
    params: { search: f.search || undefined, state_id: f.state, city_id: f.city, department_master_id: f.department },
  }), [f.search, f.state, f.city, f.department], []);

  return (
    <>
      <PageBanner title="Find a hospital" subtitle="Search by name, city or area and filter by location and speciality." />
      <div className="container" style={{ paddingBottom: 40 }}>
        <div className="filter-bar">
          <Input size="large" prefix={<SearchOutlined />} placeholder="Hospital name, city or address" value={search} allowClear
            onChange={(e) => { setSearch(e.target.value); if (!e.target.value) update({ search: '' }); }} onPressEnter={() => update({ search: search.trim() })} />
          <Select size="large" allowClear showSearch optionFilterProp="label" placeholder="State" value={f.state}
            onChange={(v) => update({ state: v, city: undefined })} options={states.map((s) => ({ value: s.state_id, label: s.state_name }))} />
          <Select size="large" allowClear showSearch optionFilterProp="label" placeholder={f.state ? 'City' : 'Select state first'} disabled={!f.state} value={f.city}
            onChange={(v) => update({ city: v })} options={cities.map((c) => ({ value: c.city_id, label: c.city_name }))} />
          <Select size="large" allowClear showSearch optionFilterProp="label" placeholder="Speciality" value={f.department}
            onChange={(v) => update({ department: v })} options={depts.map((d) => ({ value: d.department_master_id, label: d.department_name }))} />
          <div style={{ display: 'flex', gap: 8 }}>
            <Button size="large" type="primary" icon={<SearchOutlined />} onClick={() => update({ search: search.trim() })}>Search</Button>
            <Button size="large" icon={<ClearOutlined />} aria-label="Clear filters" title="Clear filters" onClick={() => { setSearch(''); setParams({}, { replace: true }); }} />
          </div>
        </div>
        {!loading && <div className="muted" style={{ marginBottom: 12 }}>{data.length} hospital{data.length === 1 ? '' : 's'} found</div>}
        {loading ? <Skeleton active paragraph={{ rows: 6 }} /> : data.length ? (
          <div className="grid grid-3">{data.map((h) => <HospitalCard key={h.hospital_id} h={h} />)}</div>
        ) : <div className="panel"><EmptyState text="No hospitals match your filters. Try clearing some filters." /></div>}
      </div>
    </>
  );
}
