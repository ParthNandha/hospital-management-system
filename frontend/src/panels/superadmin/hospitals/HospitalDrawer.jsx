import { Descriptions, Drawer, Image, Space, Spin, Tag } from 'antd';
import api from '../../../shared/api';
import { fileUrl } from '../../../shared/config';
import { fmtDateTime, parseJSON } from '../../../shared/format';
import { EmptyState, useFetch } from '../../../shared/components/common';
import { WEEK } from './WorkingHoursField';

const Active = ({ v }) => (Number(v) ? <Tag color="green">Active</Tag> : <Tag>Inactive</Tag>);
const fmtHours = (s) => {
  const m = String(s || '').match(/^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/);
  return m ? `${m[1]} – ${m[2]}` : s || 'Closed';
};

export default function HospitalDrawer({ id, open, onClose, extra }) {
  const { data: h, loading } = useFetch(() => (id ? api.get(`/hospitals/${id}`) : Promise.resolve({ data: null })), [id], null);
  const hours = parseJSON(h?.working_hours, {});
  const images = parseJSON(h?.hospital_images, []);

  return (
    <Drawer open={open} onClose={onClose} size={760} title={h?.hospital_name || 'Hospital'} destroyOnHidden extra={extra}>
      {loading || !h ? <div style={{ display: 'grid', placeItems: 'center', height: 200 }}><Spin /></div> : (
        <Space orientation="vertical" size={22} style={{ width: '100%' }}>
          <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }} items={[
            { key: 's', label: 'Status', children: <Active v={h.status_flag} /> },
            { key: 'c', label: 'Contact', children: h.contact_number },
            { key: 'a', label: 'Address', span: 'filled', children: <>{h.hospital_address}<br />{h.city_name}, {h.state_name}, {h.country_name} – {h.pincode}</> },
            { key: 'u', label: 'UPI ID', children: h.upi_id || '—' },
            { key: 'cr', label: 'Created', children: fmtDateTime(h.created_at) },
            { key: 'd', label: 'Description', span: 'filled', children: h.description || '—' },
          ]} />

          <div>
            <div className="section-title">Hospital Admin</div>
            <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }} items={[
              { key: 'n', label: 'Name', children: h.admin_full_name || h.admin_name },
              { key: 'e', label: 'Email', children: h.admin_email },
              { key: 'm', label: 'Mobile', children: h.admin_mobile || '—' },
              { key: 's', label: 'Account', children: <Active v={h.admin_status} /> },
            ]} />
          </div>

          <div>
            <div className="section-title">Overview</div>
            <Descriptions bordered size="small" column={{ xs: 2, sm: 4 }} layout="vertical" items={[
              { key: 'd', label: 'Departments', children: h.department_count },
              { key: 'doc', label: 'Doctors', children: h.doctor_count },
              { key: 'st', label: 'Staff', children: h.staff_count },
              { key: 'ap', label: 'Appointments', children: h.appointment_count },
            ]} />
          </div>

          <div>
            <div className="section-title">Working Hours</div>
            <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }}
              items={WEEK.map(([k, name]) => ({ key: k, label: name, children: /closed/i.test(hours[k] || 'Closed') ? <span className="muted">Closed</span> : fmtHours(hours[k]) }))} />
          </div>

          <div>
            <div className="section-title">Departments</div>
            {h.departments?.length
              ? <Space wrap size={[6, 6]}>{h.departments.map((d) => <Tag key={d.department_id} color={d.status_flag ? 'cyan' : 'default'}>{d.department_name}{d.status_flag ? '' : ' (inactive)'}</Tag>)}</Space>
              : <span className="muted">The Hospital Admin has not selected any departments yet.</span>}
          </div>

          <div>
            <div className="section-title">Hospital Images</div>
            {images.length ? (
              <Image.PreviewGroup>
                <Space wrap size={10}>
                  {images.map((p) => <Image key={p} src={fileUrl(p)} width={150} height={100} style={{ objectFit: 'cover', borderRadius: 8 }} />)}
                </Space>
              </Image.PreviewGroup>
            ) : <EmptyState text="No images uploaded" />}
          </div>

          <div>
            <div className="section-title">Payment QR Code</div>
            {h.qr_code ? <Image src={fileUrl(h.qr_code)} width={160} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 6, background: '#fff' }} />
              : <EmptyState text="No QR code uploaded" />}
          </div>
        </Space>
      )}
    </Drawer>
  );
}
