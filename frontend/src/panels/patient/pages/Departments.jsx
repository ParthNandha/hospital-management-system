import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Input, Skeleton } from 'antd';
import { MedicineBoxOutlined, SearchOutlined } from '@ant-design/icons';
import api from '../../../shared/api';
import { fileUrl } from '../../../shared/config';
import { EmptyState, useFetch } from '../../../shared/components/common';
import { PageBanner } from '../components';

export function DepartmentTile({ d }) {
  const navigate = useNavigate();
  const img = fileUrl(d.department_image);
  return (
    <div className="dept-tile" role="button" tabIndex={0} onClick={() => navigate(`/doctors?department=${d.department_master_id}`)}
      onKeyDown={(e) => e.key === 'Enter' && navigate(`/doctors?department=${d.department_master_id}`)}>
      <div className="ic">{img ? <img src={img} alt="" /> : <MedicineBoxOutlined />}</div>
      <div className="t">{d.department_name}</div>
      <div className="s">{d.hospital_count ? `${d.hospital_count} hospital${d.hospital_count > 1 ? 's' : ''}` : 'Coming soon'}</div>
    </div>
  );
}

export default function Departments() {
  const [q, setQ] = useState('');
  const { data, loading } = useFetch(() => api.get('/public/departments'), [], []);
  const list = (data || []).filter((d) => !q || d.department_name.toLowerCase().includes(q.toLowerCase()) || (d.description || '').toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageBanner title="Specialities & departments" subtitle="Choose a speciality to see doctors who can help." />
      <div className="container" style={{ padding: '22px 20px 40px' }}>
        <Input size="large" prefix={<SearchOutlined />} placeholder="Search specialities" allowClear value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 420, marginBottom: 20 }} />
        {loading ? <Skeleton active /> : list.length ? (
          <div className="grid grid-dept">{list.map((d) => <DepartmentTile key={d.department_master_id} d={d} />)}</div>
        ) : <EmptyState text="No specialities match your search" />}
      </div>
    </>
  );
}
