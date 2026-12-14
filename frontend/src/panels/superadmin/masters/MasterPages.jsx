import { useEffect, useState } from 'react';
import { AutoComplete, Avatar, Button, Form, Image, Input, Select, Tag, Upload } from 'antd';
import { UploadOutlined, ApartmentOutlined } from '@ant-design/icons';
import api, { toFormData } from '../../../shared/api';
import { fileUrl } from '../../../shared/config';
import { fmtDate } from '../../../shared/format';
import MasterPage from './MasterPage';

const req = (msg = 'Required') => [{ required: true, whitespace: true, message: msg }];
const inactiveSuffix = (r) => (Number(r.status_flag) ? '' : ' (inactive)');

/** Loads options for a select; pass null url to skip. */
function useOptions(url, params, map) {
  const [opts, setOpts] = useState([]);
  const key = JSON.stringify(params);
  useEffect(() => {
    if (!url) { setOpts([]); return; }
    let alive = true;
    api.get(url, { params: { all: 1, ...params } }).then((r) => alive && setOpts((r.data || []).map(map))).catch(() => alive && setOpts([]));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, key]);
  return opts;
}
const countryOpt = (c) => ({ value: c.country_id, label: c.country_name + inactiveSuffix(c) });
const stateOpt = (s) => ({ value: s.state_id, label: s.state_name + inactiveSuffix(s) });
const useCountries = () => useOptions('/masters/countries', {}, countryOpt);
const useStates = (countryId) => useOptions(countryId ? '/masters/states' : null, { country_id: countryId }, stateOpt);

const createdCol = { title: 'Created', dataIndex: 'created_at', width: 130, render: fmtDate, responsive: ['md'] };

/* ---------------- Department Master ---------------- */
function DepartmentFields({ editing }) {
  return (
    <>
      <Form.Item name="department_name" label="Department Name" rules={req()}><Input maxLength={150} placeholder="e.g. Cardiology" /></Form.Item>
      <Form.Item name="description" label="Description"><Input.TextArea rows={3} maxLength={1000} showCount /></Form.Item>
      {editing?.department_image && (
        <Form.Item label="Current Image"><Image src={fileUrl(editing.department_image)} width={88} height={88} style={{ objectFit: 'cover', borderRadius: 8 }} /></Form.Item>
      )}
      <Form.Item name="image" label={editing?.department_image ? 'Replace Image' : 'Department Image'} valuePropName="fileList" getValueFromEvent={(e) => e?.fileList}
        extra="JPG / PNG / WEBP">
        <Upload beforeUpload={() => false} maxCount={1} accept=".jpg,.jpeg,.png,.webp" listType="picture">
          <Button icon={<UploadOutlined />}>Choose image</Button>
        </Upload>
      </Form.Item>
    </>
  );
}
const departmentsCfg = {
  title: 'Department Master', entity: 'Department', subtitle: 'Global list of departments that hospitals can choose from',
  url: '/masters/departments', rowKey: 'department_master_id', nameField: 'department_name', searchFields: ['department_name', 'description'],
  columns: [
    {
      title: 'Department', dataIndex: 'department_name', render: (v, r) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          {r.department_image
            ? <Image src={fileUrl(r.department_image)} width={36} height={36} style={{ objectFit: 'cover', borderRadius: 8 }} />
            : <Avatar shape="square" icon={<ApartmentOutlined />} style={{ background: '#e6f6f5', color: '#0e9f9a', flexShrink: 0 }} />}
          <strong>{v}</strong>
        </div>
      ),
    },
    { title: 'Description', dataIndex: 'description', ellipsis: true, render: (v) => v || <span className="muted">—</span>, responsive: ['sm'] },
    createdCol,
  ],
  FormFields: DepartmentFields,
  toInitial: (r) => ({ department_name: r.department_name, description: r.description }),
  toPayload: (v) => toFormData({ department_name: v.department_name.trim(), description: v.description || '', department_image: v.image?.[0]?.originFileObj }),
  statusUrl: (r) => `/masters/departments/${r.department_master_id}/status`,
};

/* ---------------- Designation Master ---------------- */
const APPLIES = [{ value: 'DOCTOR', label: 'Doctor' }, { value: 'STAFF', label: 'Staff' }, { value: 'BOTH', label: 'Both' }];
const APPLIES_COLOR = { DOCTOR: 'blue', STAFF: 'purple', BOTH: 'cyan' };
const designationsCfg = {
  title: 'Designation Master', entity: 'Designation', subtitle: 'Designations assignable to doctors and hospital staff',
  url: '/masters/designations', rowKey: 'designation_master_id', nameField: 'designation_name', searchFields: ['designation_name', 'applies_to'],
  columns: [
    { title: 'Designation', dataIndex: 'designation_name', render: (v) => <strong>{v}</strong> },
    { title: 'Applies To', dataIndex: 'applies_to', width: 130, render: (v) => <Tag color={APPLIES_COLOR[v]}>{APPLIES.find((a) => a.value === v)?.label || v}</Tag> },
    createdCol,
  ],
  FormFields: () => (
    <>
      <Form.Item name="designation_name" label="Designation Name" rules={req()}><Input maxLength={150} placeholder="e.g. Senior Doctor, Pharmacist" /></Form.Item>
      <Form.Item name="applies_to" label="Applies To" rules={req()}><Select options={APPLIES} /></Form.Item>
    </>
  ),
  newInitial: () => ({ applies_to: 'BOTH' }),
  toInitial: (r) => ({ designation_name: r.designation_name, applies_to: r.applies_to }),
  toPayload: (v) => ({ designation_name: v.designation_name.trim(), applies_to: v.applies_to }),
  statusUrl: (r) => `/masters/designations/${r.designation_master_id}/status`,
};

/* ---------------- Countries ---------------- */
const countriesCfg = {
  title: 'Countries', entity: 'Country', subtitle: 'Country master used in addresses',
  url: '/masters/countries', rowKey: 'country_id', nameField: 'country_name', searchFields: ['country_name'],
  columns: [{ title: 'Country', dataIndex: 'country_name', render: (v) => <strong>{v}</strong> }, createdCol],
  FormFields: () => <Form.Item name="country_name" label="Country Name" rules={req()}><Input maxLength={100} /></Form.Item>,
  toInitial: (r) => ({ country_name: r.country_name }),
  toPayload: (v) => ({ country_name: v.country_name.trim() }),
  statusUrl: (r) => `/masters/countries/${r.country_id}/status`,
};

/* ---------------- States ---------------- */
function StateFilters({ filters, setFilters }) {
  const countries = useCountries();
  return <Select allowClear showSearch optionFilterProp="label" placeholder="All countries" value={filters.country_id} options={countries}
    onChange={(v) => setFilters({ country_id: v })} style={{ width: 200 }} />;
}
function StateFields() {
  const countries = useCountries();
  return (
    <>
      <Form.Item name="country_id" label="Country" rules={[{ required: true, message: 'Required' }]}>
        <Select showSearch optionFilterProp="label" placeholder="Select country" options={countries} />
      </Form.Item>
      <Form.Item name="state_name" label="State Name" rules={req()}><Input maxLength={100} /></Form.Item>
    </>
  );
}
const statesCfg = {
  title: 'States', entity: 'State', subtitle: 'States grouped by country',
  url: '/masters/states', rowKey: 'state_id', nameField: 'state_name', searchFields: ['state_name', 'country_name'],
  params: (f) => ({ all: 1, country_id: f.country_id || undefined }),
  Filters: StateFilters,
  columns: [
    { title: 'State', dataIndex: 'state_name', render: (v) => <strong>{v}</strong> },
    { title: 'Country', dataIndex: 'country_name' },
    createdCol,
  ],
  FormFields: StateFields,
  newInitial: (f) => ({ country_id: f.country_id }),
  toInitial: (r) => ({ country_id: r.country_id, state_name: r.state_name }),
  toPayload: (v) => ({ country_id: v.country_id, state_name: v.state_name.trim() }),
  statusUrl: (r) => `/masters/states/${r.state_id}/status`,
};

/* ---------------- Cities ---------------- */
function CityFilters({ filters, setFilters }) {
  const countries = useCountries();
  const states = useStates(filters.country_id);
  return (
    <>
      <Select allowClear showSearch optionFilterProp="label" placeholder="All countries" value={filters.country_id} options={countries}
        onChange={(v) => setFilters({ country_id: v, state_id: undefined })} style={{ width: 180 }} />
      <Select allowClear showSearch optionFilterProp="label" placeholder="All states" value={filters.state_id} options={states} disabled={!filters.country_id}
        onChange={(v) => setFilters({ ...filters, state_id: v })} style={{ width: 180 }} />
    </>
  );
}
function CityFields({ form }) {
  const countries = useCountries();
  const countryId = Form.useWatch('country_id', form);
  const states = useStates(countryId);
  return (
    <>
      <Form.Item name="country_id" label="Country" rules={[{ required: true, message: 'Required' }]}>
        <Select showSearch optionFilterProp="label" placeholder="Select country" options={countries} onChange={() => form.setFieldsValue({ state_id: undefined })} />
      </Form.Item>
      <Form.Item name="state_id" label="State" rules={[{ required: true, message: 'Required' }]}>
        <Select showSearch optionFilterProp="label" placeholder="Select state" options={states} disabled={!countryId} />
      </Form.Item>
      <Form.Item name="city_name" label="City Name" rules={req()}><Input maxLength={100} /></Form.Item>
      <Form.Item name="pincode" label="Pincode" rules={[{ pattern: /^[0-9]{4,10}$/, message: '4–10 digits' }]}><Input maxLength={10} inputMode="numeric" /></Form.Item>
    </>
  );
}
const citiesCfg = {
  title: 'Cities', entity: 'City', subtitle: 'Cities grouped by state, with default pincode',
  url: '/masters/cities', rowKey: 'city_id', nameField: 'city_name', searchFields: ['city_name', 'state_name', 'country_name', 'pincode'],
  // API filters by state only; country filter is applied client-side
  params: (f) => ({ all: 1, state_id: f.state_id || undefined }),
  Filters: CityFilters,
  columns: [
    { title: 'City', dataIndex: 'city_name', render: (v) => <strong>{v}</strong> },
    { title: 'Pincode', dataIndex: 'pincode', width: 110, render: (v) => v || <span className="muted">—</span> },
    { title: 'State', dataIndex: 'state_name' },
    { title: 'Country', dataIndex: 'country_name', responsive: ['md'] },
  ],
  rowFilter: (r, f) => !f.country_id || r.country_id === f.country_id,
  FormFields: CityFields,
  newInitial: (f) => ({ country_id: f.country_id, state_id: f.state_id }),
  toInitial: (r) => ({ country_id: r.country_id, state_id: r.state_id, city_name: r.city_name, pincode: r.pincode }),
  toPayload: (v) => ({ state_id: v.state_id, city_name: v.city_name.trim(), pincode: v.pincode || '' }),
  statusUrl: (r) => `/masters/cities/${r.city_id}/status`,
};

/* ---------------- Master Lab Tests ---------------- */
const SAMPLE_TYPES = ['Blood', 'Serum', 'Plasma', 'Urine', 'Stool', 'Sputum', 'Swab', 'CSF', 'Tissue', 'Saliva', 'Other'];
const labTestsCfg = {
  title: 'Master Lab Tests', entity: 'Lab Test', subtitle: 'Global catalogue of laboratory tests that hospitals can offer',
  url: '/masters/lab-tests', rowKey: 'master_lab_test_id', nameField: 'test_name', searchFields: ['test_name', 'test_code', 'sample_type', 'description'],
  columns: [
    { title: 'Test Name', dataIndex: 'test_name', render: (v) => <strong>{v}</strong> },
    { title: 'Code', dataIndex: 'test_code', width: 110, render: (v) => (v ? <span className="mono">{v}</span> : <span className="muted">—</span>) },
    { title: 'Sample Type', dataIndex: 'sample_type', width: 130, render: (v) => v || <span className="muted">—</span> },
    { title: 'Description', dataIndex: 'description', ellipsis: true, responsive: ['lg'], render: (v) => v || <span className="muted">—</span> },
  ],
  scrollX: 720,
  FormFields: () => (
    <>
      <Form.Item name="test_name" label="Test Name" rules={req()}><Input maxLength={150} placeholder="e.g. Complete Blood Count" /></Form.Item>
      <Form.Item name="test_code" label="Test Code"><Input maxLength={50} placeholder="e.g. CBC" /></Form.Item>
      <Form.Item name="sample_type" label="Sample Type">
        <AutoComplete allowClear placeholder="Select or type" options={SAMPLE_TYPES.map((s) => ({ value: s }))} filterOption={(i, o) => o.value.toLowerCase().includes(i.toLowerCase())} />
      </Form.Item>
      <Form.Item name="description" label="Description"><Input.TextArea rows={3} maxLength={1000} showCount /></Form.Item>
    </>
  ),
  toInitial: (r) => ({ test_name: r.test_name, test_code: r.test_code, sample_type: r.sample_type, description: r.description }),
  toPayload: (v) => ({ test_name: v.test_name.trim(), test_code: v.test_code?.trim() || '', sample_type: v.sample_type || '', description: v.description || '' }),
  statusUrl: (r) => `/masters/lab-tests/${r.master_lab_test_id}/status`,
};

/* ---------------- Medicine Categories (global) ---------------- */
const categoriesCfg = {
  title: 'Medicine Categories', entity: 'Category', subtitle: 'Global medicine categories available to every hospital pharmacy',
  url: '/medicines/categories', rowKey: 'category_id', nameField: 'category_name',
  searchFields: ['category_name', 'description', 'supplier_name', 'supplier_email', 'supplier_phone'],
  params: () => ({}),
  columns: [
    { title: 'Category', dataIndex: 'category_name', render: (v, r) => <div><strong>{v}</strong>{r.description && <div className="muted" style={{ fontSize: 12 }}>{r.description}</div>}</div> },
    {
      title: 'Supplier', dataIndex: 'supplier_name', render: (v, r) => (v || r.supplier_email || r.supplier_phone ? (
        <div style={{ fontSize: 13 }}>
          {v && <div>{v}</div>}
          {(r.supplier_email || r.supplier_phone) && <div className="muted">{[r.supplier_phone, r.supplier_email].filter(Boolean).join(' · ')}</div>}
        </div>
      ) : <span className="muted">—</span>),
    },
    { title: 'Medicines', dataIndex: 'medicine_count', width: 100, align: 'right', responsive: ['md'] },
  ],
  scrollX: 760,
  modalWidth: 620,
  FormFields: () => (
    <>
      <Form.Item name="category_name" label="Category Name" rules={req()}><Input maxLength={150} placeholder="e.g. Antibiotics" /></Form.Item>
      <Form.Item name="description" label="Description"><Input.TextArea rows={2} maxLength={1000} /></Form.Item>
      <div className="section-title" style={{ marginTop: 8 }}>Supplier details</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', columnGap: 16 }}>
        <Form.Item name="supplier_name" label="Supplier Name"><Input maxLength={150} /></Form.Item>
        <Form.Item name="supplier_phone" label="Supplier Phone" rules={[{ pattern: /^[+]?[0-9\s-]{7,20}$/, message: 'Invalid phone number' }]}><Input maxLength={20} /></Form.Item>
      </div>
      <Form.Item name="supplier_email" label="Supplier Email" rules={[{ type: 'email', message: 'Invalid email' }]}><Input maxLength={150} /></Form.Item>
      <Form.Item name="supplier_address" label="Supplier Address"><Input.TextArea rows={2} maxLength={500} /></Form.Item>
    </>
  ),
  toInitial: (r) => ({
    category_name: r.category_name, description: r.description, supplier_name: r.supplier_name, supplier_email: r.supplier_email,
    supplier_phone: r.supplier_phone, supplier_address: r.supplier_address,
  }),
  toPayload: (v) => ({ ...v, category_name: v.category_name.trim() }),
  statusUrl: (r) => `/medicines/categories/${r.category_id}/status`,
};

export const DepartmentsPage = () => <MasterPage key="departments" cfg={departmentsCfg} />;
export const DesignationsPage = () => <MasterPage key="designations" cfg={designationsCfg} />;
export const CountriesPage = () => <MasterPage key="countries" cfg={countriesCfg} />;
export const StatesPage = () => <MasterPage key="states" cfg={statesCfg} />;
export const CitiesPage = () => <MasterPage key="cities" cfg={citiesCfg} />;
export const LabTestsPage = () => <MasterPage key="lab-tests" cfg={labTestsCfg} />;
export const MedicineCategoriesPage = () => <MasterPage key="categories" cfg={categoriesCfg} />;
