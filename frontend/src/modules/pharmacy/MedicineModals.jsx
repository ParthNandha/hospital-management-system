import { useEffect, useState } from 'react';
import { Alert, Col, DatePicker, Form, Input, InputNumber, Modal, Radio, Row, Select } from 'antd';
import dayjs from 'dayjs';
import api from '../../shared/api';
import { useAction } from '../../shared/components/common';

/** Add / edit medicine. Category list = active categories only. */
export function MedicineFormModal({ open, medicine, onClose, onSaved }) {
  const [form] = Form.useForm();
  const [cats, setCats] = useState([]);
  const { run, busy } = useAction();
  const editing = !!medicine?.medicine_id;

  useEffect(() => {
    if (!open) return;
    api.get('/medicines/categories', { params: { active: 1 } }).then((r) => setCats(r.data)).catch(() => setCats([]));
    form.setFieldsValue(editing
      ? { ...medicine, expiry_date: medicine.expiry_date ? dayjs(String(medicine.expiry_date).slice(0, 10)) : undefined }
      : { discount_percent: 0, min_stock_alert: 10, available_quantity: 0 });
  }, [open, medicine, editing, form]);

  const catOptions = cats.map((c) => ({ value: c.category_id, label: `${c.category_name}${c.scope === 'GLOBAL' ? ' (global)' : ''}` }));
  if (editing && medicine.category_id && !cats.some((c) => c.category_id === medicine.category_id)) {
    catOptions.push({ value: medicine.category_id, label: `${medicine.category_name} (inactive)`, disabled: true });
  }

  const submit = async (v) => {
    const body = { ...v, expiry_date: v.expiry_date.format('YYYY-MM-DD'), sku_code: v.sku_code.trim().toUpperCase() };
    if (editing) delete body.available_quantity;
    const r = await run(() => (editing ? api.put(`/medicines/${medicine.medicine_id}`, body) : api.post('/medicines', body)), editing ? 'Medicine updated' : 'Medicine added');
    if (r) { onSaved?.(); onClose(); }
  };

  const req = { required: true, message: 'Required' };
  return (
    <Modal title={editing ? `Edit ${medicine.medicine_name}` : 'Add medicine'} open={open} onCancel={onClose} onOk={() => form.submit()} okText="Save" confirmLoading={busy} width={720} destroyOnHidden>
      <Form form={form} layout="vertical" onFinish={submit} preserve={false}>
        <Row gutter={14}>
          <Col xs={24} md={12}><Form.Item name="medicine_name" label="Medicine name" rules={[req, { whitespace: true, message: 'Required' }, { max: 150 }]}><Input placeholder="e.g. Paracetamol 500mg" /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="category_id" label="Category" rules={[req]}><Select showSearch optionFilterProp="label" placeholder="Active categories" options={catOptions} /></Form.Item></Col>
          <Col xs={24} md={8}><Form.Item name="generic_name" label="Generic name" rules={[{ max: 150 }]}><Input /></Form.Item></Col>
          <Col xs={24} md={8}><Form.Item name="dosage" label="Dosage / strength" rules={[{ max: 60 }]}><Input placeholder="e.g. 500 mg" /></Form.Item></Col>
          <Col xs={24} md={8}><Form.Item name="sku_code" label="SKU code" rules={[req, { pattern: /^[A-Za-z0-9\-_]{3,60}$/, message: '3–60 letters, numbers, - or _' }]}><Input className="mono" /></Form.Item></Col>
          <Col xs={12} md={6}><Form.Item name="purchase_price" label="Purchase price (₹)" rules={[req]}><InputNumber min={0} precision={2} style={{ width: '100%' }} /></Form.Item></Col>
          <Col xs={12} md={6}><Form.Item name="sale_price" label="Sale price (₹)" rules={[req, { validator: (_, v) => (v == null || v > 0 ? Promise.resolve() : Promise.reject(new Error('Must be greater than 0'))) }]}><InputNumber min={0} precision={2} style={{ width: '100%' }} /></Form.Item></Col>
          <Col xs={12} md={6}><Form.Item name="discount_percent" label="Discount %"><InputNumber min={0} max={100} precision={2} style={{ width: '100%' }} /></Form.Item></Col>
          <Col xs={12} md={6}><Form.Item name="expiry_date" label="Expiry date" rules={[req]}><DatePicker style={{ width: '100%' }} format="DD MMM YYYY" disabledDate={(d) => d && d.isBefore(dayjs().add(1, 'day').startOf('day'))} /></Form.Item></Col>
          {!editing && <Col xs={12} md={6}><Form.Item name="available_quantity" label="Opening quantity"><InputNumber min={0} precision={0} style={{ width: '100%' }} /></Form.Item></Col>}
          <Col xs={12} md={6}><Form.Item name="min_stock_alert" label="Min stock alert" rules={[req]}><InputNumber min={0} precision={0} style={{ width: '100%' }} /></Form.Item></Col>
        </Row>
        {editing && <Alert type="info" showIcon title="Stock quantity is changed only through Stock in / Adjustment so every change is recorded in the stock movement history." />}
      </Form>
    </Modal>
  );
}

/** Stock in / adjustment for a medicine. */
export function StockModal({ open, medicine, onClose, onSaved }) {
  const [form] = Form.useForm();
  const type = Form.useWatch('movement_type', form);
  const qty = Form.useWatch('quantity', form);
  const { run, busy } = useAction();
  const current = Number(medicine?.available_quantity || 0);
  const next = current + (Number(qty) || 0);

  const submit = async (v) => {
    const r = await run(() => api.post(`/medicines/${medicine.medicine_id}/stock`, v));
    if (r) { onSaved?.(); onClose(); }
  };

  return (
    <Modal title={`Update stock — ${medicine?.medicine_name || ''}`} open={open} onCancel={onClose} onOk={() => form.submit()} okText="Update stock" confirmLoading={busy} destroyOnHidden width={480}>
      <Form form={form} layout="vertical" onFinish={submit} initialValues={{ movement_type: 'STOCK_IN' }} preserve={false}>
        <Form.Item name="movement_type" label="Type" rules={[{ required: true }]}>
          <Radio.Group optionType="button" buttonStyle="solid" options={[{ value: 'STOCK_IN', label: 'Stock in' }, { value: 'ADJUSTMENT', label: 'Adjustment (±)' }]} onChange={() => form.setFieldsValue({ quantity: undefined })} />
        </Form.Item>
        <Form.Item name="quantity" label={type === 'ADJUSTMENT' ? 'Quantity change (use negative to reduce)' : 'Quantity received'}
          rules={[{ required: true, message: 'Required' }, { validator: (_, v) => {
            if (v == null) return Promise.resolve();
            if (v === 0) return Promise.reject(new Error('Quantity cannot be 0'));
            if (type === 'STOCK_IN' && v < 0) return Promise.reject(new Error('Must be greater than 0'));
            if (current + v < 0) return Promise.reject(new Error(`Stock cannot go below zero (current ${current})`));
            return Promise.resolve();
          } }]}>
          <InputNumber precision={0} min={type === 'STOCK_IN' ? 1 : -current} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="note" label="Note" rules={[{ required: type === 'ADJUSTMENT', whitespace: true, message: 'A note is required for adjustments' }, { max: 255 }]}>
          <Input.TextArea rows={2} placeholder={type === 'ADJUSTMENT' ? 'Reason (damaged, count correction…)' : 'Supplier invoice / batch (optional)'} />
        </Form.Item>
        <div style={{ display: 'flex', justifyContent: 'space-between', background: '#f1f5f9', borderRadius: 8, padding: '8px 12px' }}>
          <span>Current: <b>{current}</b></span>
          <span>After update: <b style={{ color: next < 0 ? '#cf1322' : undefined }}>{qty ? next : '—'}</b></span>
        </div>
      </Form>
    </Modal>
  );
}
