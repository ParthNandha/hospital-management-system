import { Col, Form, Input, InputNumber, Row } from 'antd';

const req = (msg) => ({ required: true, message: msg });

/** Mandatory vitals (BP, temperature, SpO2, heart rate) with the same validation rules as the API. */
export default function VitalsFields() {
  return (
    <Row gutter={12}>
      <Col xs={24} sm={12} lg={6}>
        <Form.Item name="blood_pressure" label="Blood pressure (mmHg)" validateFirst
          rules={[req('Enter blood pressure'), { pattern: /^\s*\d{2,3}\/\d{2,3}\s*$/, message: 'Use the format 120/80' }]}>
          <Input placeholder="120/80" inputMode="numeric" />
        </Form.Item>
      </Col>
      <Col xs={24} sm={12} lg={6}>
        <Form.Item name="temperature" label="Temperature (°F / °C)" validateFirst
          rules={[req('Enter temperature'), { validator: (_, v) => (v == null || (v >= 90 && v <= 110) || (v >= 32 && v <= 43) ? Promise.resolve() : Promise.reject(new Error('°F 90–110 or °C 32–43'))) }]}>
          <InputNumber style={{ width: '100%' }} step={0.1} placeholder="98.6" />
        </Form.Item>
      </Col>
      <Col xs={24} sm={12} lg={6}>
        <Form.Item name="spo2" label="SpO2 (%)" rules={[req('Enter SpO2'), { type: 'number', min: 50, max: 100, message: 'SpO2 must be 50–100' }]}>
          <InputNumber style={{ width: '100%' }} placeholder="98" />
        </Form.Item>
      </Col>
      <Col xs={24} sm={12} lg={6}>
        <Form.Item name="heart_rate" label="Heart rate (bpm)" rules={[req('Enter heart rate'), { type: 'number', min: 20, max: 250, message: 'Heart rate must be 20–250' }]}>
          <InputNumber style={{ width: '100%' }} precision={0} placeholder="72" />
        </Form.Item>
      </Col>
    </Row>
  );
}
