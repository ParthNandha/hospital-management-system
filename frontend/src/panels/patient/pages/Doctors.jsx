import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Input, Select, Skeleton } from 'antd';
import { ClearOutlined, SearchOutlined } from '@ant-design/icons';
import api from '../../../shared/api';
import { EmptyState, useFetch } from '../../../shared/components/common';
import { DoctorCard, PageBanner } from '../components';

const num = (v) => (v ? Number(v) : undefined);

export default function Doctors() {
  const [params, setParams] = useSearchParams();
  const f = { search: params.get('search') || '', department: num(params.get('department')), hospital: num(params.get('hospital')) };
  const [search, setSearch] = useState(f.search);
  const [depts, setDepts] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  useEffect(() => {
    api.get('/public/departments').then((r) => setDepts(r.data)).catch(() => {});
    api.get('/public/hospitals').then((r) => setHospitals(r.data)).catch(() => {});
  }, []);
  const update = (patch) => {
    const n = { ...f, ...patch };
    const p = {};
    if (n.search) p.search = n.search;
    if (n.department) p.department = n.department;
    if (n.hospital) p.hospital = n.hospital;
    setParams(p, { replace: true });
  };
  const { data, loading } = useFetch(() => api.get('/public/doctors', {
    params: { search: f.search || undefined, department_master_id: f.department, hospital_id: f.hospital },
  }), [f.search, f.department, f.hospital], []);

  return (
    <>
      <PageBanner title="Find a doctor" subtitle="Browse specialists, check their experience and fees, and book an available slot." />
      <div className="container" style={{ paddingBottom: 40 }}>
        <div className="filter-bar f4">
          <Input size="large" prefix={<SearchOutlined />} placeholder="Doctor name or speciality" value={search} allowClear
            onChange={(e) => { setSearch(e.target.value); if (!e.target.value) update({ search: '' }); }} onPressEnter={() => update({ search: search.trim() })} />
          <Select size="large" allowClear showSearch optionFilterProp="label" placeholder="Speciality" value={f.department}
            onChange={(v) => update({ department: v })} options={depts.map((d) => ({ value: d.department_master_id, label: d.department_name }))} />
          <Select size="large" allowClear showSearch optionFilterProp="label" placeholder="Hospital" value={f.hospital}
            onChange={(v) => update({ hospital: v })} options={hospitals.map((h) => ({ value: h.hospital_id, label: `${h.hospital_name} · ${h.city_name}` }))} />
          <div style={{ display: 'flex', gap: 8 }}>
            <Button size="large" type="primary" icon={<SearchOutlined />} onClick={() => update({ search: search.trim() })}>Search</Button>
            <Button size="large" icon={<ClearOutlined />} aria-label="Clear filters" title="Clear filters" onClick={() => { setSearch(''); setParams({}, { replace: true }); }} />
          </div>
        </div>
        {!loading && <div className="muted" style={{ marginBottom: 12 }}>{data.length} doctor{data.length === 1 ? '' : 's'} found</div>}
        {loading ? <Skeleton active paragraph={{ rows: 6 }} /> : data.length ? (
          <div className="grid grid-3">{data.map((d) => <DoctorCard key={d.doctor_id} d={d} />)}</div>
        ) : <div className="panel"><EmptyState text="No doctors match your search" /></div>}
      </div>
    </>
  );
}
