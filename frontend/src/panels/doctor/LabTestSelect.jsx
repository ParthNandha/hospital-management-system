import { Form, Select } from 'antd';
import { money } from '../../shared/format';

/** Multi-select of the hospital's active lab tests (with price) bound to form field "lab_test_ids". */
export default function LabTestSelect({ form, labTests = [], loading }) {
  const ids = Form.useWatch('lab_test_ids', form) || [];
  const total = labTests.filter((t) => ids.includes(t.hospital_lab_test_id)).reduce((s, t) => s + Number(t.price || 0), 0);
  return (
    <Form.Item name="lab_test_ids" label="Lab / investigation tests" extra={ids.length ? `${ids.length} test(s) · Total ${money(total)} (billed by the laboratory)` : 'Optional – select the tests the patient needs'}>
      <Select mode="multiple" allowClear showSearch optionFilterProp="search" placeholder="Search and select tests" loading={loading}
        notFoundContent={loading ? 'Loading…' : 'No active lab tests'}
        options={labTests.map((t) => ({
          value: t.hospital_lab_test_id,
          search: `${t.test_name} ${t.test_code || ''} ${t.sample_type || ''}`,
          label: (
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.test_name}{t.sample_type ? <span className="muted"> · {t.sample_type}</span> : null}</span>
              <span className="nowrap">{money(t.price)}</span>
            </div>
          ),
        }))}
        labelRender={({ value }) => { const t = labTests.find((x) => x.hospital_lab_test_id === value); return t ? `${t.test_name} (${money(t.price)})` : value; }} />
    </Form.Item>
  );
}
