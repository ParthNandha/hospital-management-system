import { AutoComplete, Button, Card, Col, Form, Input, InputNumber, Row, Select, Tag, Tooltip } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { EmptyState } from '../../shared/components/common';
import { FREQ_RE, FREQUENCY_OPTIONS, MEAL_OPTIONS, calcQuantity } from './clinicalData';

/**
 * Dynamic prescription rows (Form.List "prescriptions") used by both the OPD consultation and in-patient rounds.
 * Medicines come from the prescribable inventory only; the same medicine cannot be added twice.
 * Quantity is auto-calculated from frequency × days but stays editable.
 */
export default function PrescriptionEditor({ form, medicines = [], loading }) {
  const rows = Form.useWatch('prescriptions', form) || [];
  const medById = new Map(medicines.map((m) => [m.medicine_id, m]));

  const recalc = (name, patch) => {
    const cur = { ...form.getFieldValue(['prescriptions', name]), ...patch };
    const q = calcQuantity(cur.frequency, cur.duration_days);
    if (q) form.setFieldValue(['prescriptions', name, 'quantity'], q);
  };

  return (
    <Form.List name="prescriptions">
      {(fields, { add, remove }) => (
        <>
          {!fields.length && <EmptyState text="No medicines added. Prescription is optional." />}
          {fields.map(({ key, name }, idx) => {
            const med = medById.get(rows[name]?.medicine_id);
            const chosen = new Set(rows.filter((r, i) => i !== name && r?.medicine_id).map((r) => r.medicine_id));
            return (
              <Card key={key} size="small" style={{ marginBottom: 10, background: '#fbfdff' }}
                title={<span>#{idx + 1} {med ? <span style={{ fontWeight: 500 }}>{med.medicine_name}</span> : <span className="muted">Select medicine</span>}</span>}
                extra={<Tooltip title="Remove medicine"><Button type="text" danger size="small" shape="circle" icon={<DeleteOutlined />} onClick={() => remove(name)} aria-label="Remove medicine" /></Tooltip>}>
                <Row gutter={12}>
                  <Col xs={24} lg={10}>
                    <Form.Item name={[name, 'medicine_id']} label="Medicine" rules={[{ required: true, message: 'Select a medicine' },
                      { validator: (_, v) => (v && chosen.has(v) ? Promise.reject(new Error('This medicine is already added')) : Promise.resolve()) }]}>
                      <Select showSearch optionFilterProp="search" placeholder="Search medicine" loading={loading}
                        options={medicines.map((m) => ({
                          value: m.medicine_id,
                          disabled: chosen.has(m.medicine_id),
                          search: `${m.medicine_name} ${m.generic_name || ''} ${m.sku_code || ''}`,
                          label: (
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.medicine_name}{m.dosage ? <span className="muted"> · {m.dosage}</span> : null}</span>
                              <span className="muted nowrap" style={{ fontSize: 12 }}>Stock {m.available_quantity}</span>
                            </div>
                          ),
                        }))}
                        labelRender={({ value }) => { const m = medById.get(value); return m ? `${m.medicine_name}${m.dosage ? ` · ${m.dosage}` : ''}` : value; }} />
                    </Form.Item>
                    {med && (
                      <div style={{ marginTop: -14, marginBottom: 10, fontSize: 12 }} className="muted">
                        {med.generic_name || '—'} · {med.category_name} · Stock <strong>{med.available_quantity}</strong>
                        {med.is_low_stock && <Tag color="orange" style={{ marginLeft: 6 }}>Low stock</Tag>}
                      </div>
                    )}
                  </Col>
                  <Col xs={12} sm={8} lg={5}>
                    <Form.Item name={[name, 'frequency']} label="Frequency" validateFirst
                      rules={[{ required: true, message: 'Required' }, { validator: (_, v) => (!v || FREQ_RE.test(String(v).trim()) ? Promise.resolve() : Promise.reject(new Error('e.g. 1-0-1, OD, BD'))) }]}>
                      <AutoComplete options={FREQUENCY_OPTIONS} placeholder="1-0-1" onChange={(v) => recalc(name, { frequency: v })}
                        filterOption={(input, o) => o.value.toLowerCase().includes(String(input).toLowerCase())} />
                    </Form.Item>
                  </Col>
                  <Col xs={12} sm={8} lg={4}>
                    <Form.Item name={[name, 'duration_days']} label="Duration (days)" rules={[{ required: true, message: 'Required' }, { type: 'number', min: 1, max: 365, message: '1–365' }]}>
                      <InputNumber style={{ width: '100%' }} precision={0} min={1} max={365} onChange={(v) => recalc(name, { duration_days: v })} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={8} lg={5}>
                    <Form.Item name={[name, 'meal_timing']} label="Meal timing" rules={[{ required: true, message: 'Required' }]}>
                      <Select options={MEAL_OPTIONS} placeholder="Select" />
                    </Form.Item>
                  </Col>
                  <Col xs={12} sm={8} lg={4}>
                    <Form.Item name={[name, 'quantity']} label="Quantity" tooltip="Auto-calculated from frequency × days; you can edit it"
                      rules={[{ required: true, message: 'Required' }, { type: 'number', min: 1, message: 'Must be > 0' },
                        { validator: (_, v) => (med && v > med.available_quantity ? Promise.reject(new Error(`Only ${med.available_quantity} in stock`)) : Promise.resolve()) }]}>
                      <InputNumber style={{ width: '100%' }} precision={0} min={1} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={16} lg={20}>
                    <Form.Item name={[name, 'instructions']} label="Instructions">
                      <Input placeholder="e.g. Take with warm water" maxLength={255} />
                    </Form.Item>
                  </Col>
                </Row>
              </Card>
            );
          })}
          <Button type="dashed" block icon={<PlusOutlined />} onClick={() => add({ meal_timing: 'AFTER_MEAL' })} disabled={!loading && !medicines.length}>
            {!loading && !medicines.length ? 'No prescribable medicines available' : 'Add medicine'}
          </Button>
        </>
      )}
    </Form.List>
  );
}
