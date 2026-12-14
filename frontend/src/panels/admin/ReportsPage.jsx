import { useState } from 'react';
import { Button, Card, Col, DatePicker, Row, Segmented, Spin, Table } from 'antd';
import { DollarOutlined, ExperimentOutlined, MedicineBoxOutlined, ReloadOutlined, UserAddOutlined, WalletOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '../../shared/api';
import { EmptyState, PageHeader, PrintButton, StatCard, StatusTag, useFetch } from '../../shared/components/common';
import { fmtDate, label, money } from '../../shared/format';
import { SimpleBarChart } from './charts';

const PRESETS = [
  { label: 'Today', value: [dayjs().startOf('day'), dayjs()] },
  { label: 'Last 7 days', value: [dayjs().subtract(6, 'day'), dayjs()] },
  { label: 'Last 30 days', value: [dayjs().subtract(29, 'day'), dayjs()] },
  { label: 'This month', value: [dayjs().startOf('month'), dayjs()] },
  { label: 'Last month', value: [dayjs().subtract(1, 'month').startOf('month'), dayjs().subtract(1, 'month').endOf('month')] },
];

export default function ReportsPage() {
  const [range, setRange] = useState([dayjs().subtract(29, 'day'), dayjs()]);
  const [dailyView, setDailyView] = useState('chart');
  const from = range?.[0]?.format('YYYY-MM-DD');
  const to = range?.[1]?.format('YYYY-MM-DD');
  const { data, loading, reload } = useFetch(() => api.get('/reports', { params: { from, to } }), [from, to], null);
  const r = data || {};
  const rev = r.revenue || {};
  const total = Number(rev.consultation || 0) + Number(rev.pharmacy || 0) + Number(rev.lab || 0);

  // fill every day in range so gaps read as zero, not as missing
  const days = [];
  if (range?.[0] && range?.[1] && range[1].diff(range[0], 'day') <= 120) {
    for (let d = range[0].startOf('day'); !d.isAfter(range[1], 'day'); d = d.add(1, 'day')) {
      const k = d.format('YYYY-MM-DD');
      const row = (r.daily || []).find((x) => String(x.date).slice(0, 10) === k);
      days.push({ date: k, total: Number(row?.total || 0), completed: Number(row?.completed || 0) });
    }
  } else (r.daily || []).forEach((x) => days.push({ date: String(x.date).slice(0, 10), total: Number(x.total || 0), completed: Number(x.completed || 0) }));

  const statusRows = (r.byStatus || []).map((s) => ({ ...s, name: label(s.status), count: Number(s.count) }));
  const deptRows = (r.byDepartment || []).map((d) => ({ ...d, total: Number(d.total || 0) }));
  const totalAppts = statusRows.reduce((n, s) => n + s.count, 0);

  return (
    <div className="page">
      <PageHeader title="Reports" subtitle={`${fmtDate(from)} – ${fmtDate(to)}`}
        extra={<>
          <DatePicker.RangePicker value={range} onChange={(v) => v && setRange(v)} presets={PRESETS} format="DD MMM YYYY" allowClear={false} disabledDate={(d) => d && d.isAfter(dayjs().endOf('day'))} />
          <Button icon={<ReloadOutlined />} onClick={reload}>Refresh</Button>
          <PrintButton />
        </>} />
      <Spin spinning={loading}>
        <div className="print-area">
          <Row gutter={[14, 14]}>
            <Col xs={12} lg={8} xl={4}><StatCard title="Total revenue" value={money(total)} icon={<WalletOutlined />} color="#0e9f9a" bg="#e6f6f5" /></Col>
            <Col xs={12} lg={8} xl={5}><StatCard title="Consultation (paid)" value={money(rev.consultation)} icon={<DollarOutlined />} color="#2563eb" bg="#eff6ff" /></Col>
            <Col xs={12} lg={8} xl={5}><StatCard title={`Pharmacy incl. GST ${money(rev.pharmacy_gst)}`} value={money(rev.pharmacy)} icon={<MedicineBoxOutlined />} color="#be185d" bg="#fdf2f8" /></Col>
            <Col xs={12} lg={8} xl={5}><StatCard title="Lab tests (paid)" value={money(rev.lab)} icon={<ExperimentOutlined />} color="#0369a1" bg="#f0f9ff" /></Col>
            <Col xs={12} lg={8} xl={5}><StatCard title="Admissions" value={Number(rev.admissions || 0)} icon={<UserAddOutlined />} color="#b45309" bg="#fffbeb" /></Col>
          </Row>

          <Card title={`Daily appointments (${totalAppts} in range)`} style={{ marginTop: 14 }}
            extra={<Segmented size="small" value={dailyView} onChange={setDailyView} options={[{ value: 'chart', label: 'Chart' }, { value: 'table', label: 'Table' }]} />}>
            {!days.length ? <EmptyState text="No appointments in this range" /> : dailyView === 'chart' ? (
              <SimpleBarChart data={days} xKey="date" xFormatter={(d) => dayjs(d).format('DD MMM')} height={280}
                series={[{ key: 'total', name: 'Total' }, { key: 'completed', name: 'Completed' }]} />
            ) : (
              <Table size="small" rowKey="date" dataSource={days.filter((d) => d.total)} pagination={{ pageSize: 10, hideOnSinglePage: true }}
                columns={[{ title: 'Date', dataIndex: 'date', render: fmtDate }, { title: 'Total', dataIndex: 'total', align: 'right' }, { title: 'Completed', dataIndex: 'completed', align: 'right' }]} />
            )}
          </Card>

          <Row gutter={[14, 14]} style={{ marginTop: 14 }}>
            <Col xs={24} lg={12}>
              <Card title="Appointments by status" style={{ height: '100%' }}>
                {!statusRows.length ? <EmptyState text="No appointments" /> : (
                  <>
                    <SimpleBarChart data={statusRows} xKey="name" horizontal height={Math.max(160, statusRows.length * 38)} series={[{ key: 'count', name: 'Appointments' }]} />
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                      {statusRows.map((s) => <StatusTag key={s.status} status={s.status}>{s.name}: {s.count}</StatusTag>)}
                    </div>
                  </>
                )}
              </Card>
            </Col>
            <Col xs={24} lg={12}>
              <Card title="Appointments by department" style={{ height: '100%' }}>
                {!deptRows.length ? <EmptyState text="No departments" /> : (
                  <SimpleBarChart data={deptRows} xKey="department_name" horizontal height={Math.max(160, deptRows.length * 38)} series={[{ key: 'total', name: 'Appointments' }]} />
                )}
              </Card>
            </Col>
          </Row>

          <Card title="Appointments by doctor" style={{ marginTop: 14 }}>
            <Table size="small" rowKey="doctor_name" dataSource={r.byDoctor || []} pagination={false} scroll={{ x: 520 }}
              columns={[
                { title: 'Doctor', dataIndex: 'doctor_name' },
                { title: 'Total', dataIndex: 'total', align: 'right', render: (n) => Number(n || 0) },
                { title: 'Completed', dataIndex: 'completed', align: 'right', render: (n) => Number(n || 0) },
                { title: 'Cancelled / rejected', dataIndex: 'cancelled', align: 'right', render: (n) => Number(n || 0) },
                { title: 'Completion rate', key: 'rate', align: 'right', render: (_, d) => (Number(d.total) ? `${Math.round((Number(d.completed || 0) / Number(d.total)) * 100)}%` : '—') },
              ]} />
          </Card>
        </div>
      </Spin>
    </div>
  );
}
