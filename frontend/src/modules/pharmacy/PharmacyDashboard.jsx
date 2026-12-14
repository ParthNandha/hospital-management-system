import { useNavigate } from 'react-router-dom';
import { Button, Card, Col, Row, Table, Tag } from 'antd';
import { AlertOutlined, CheckCircleOutlined, ClockCircleOutlined, DollarOutlined, FileTextOutlined, ReloadOutlined, StopOutlined, WalletOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { EmptyState, PageHeader, StatCard, useFetch } from '../../shared/components/common';
import { money } from '../../shared/format';

/** Pharmacy summary. basePath: route prefix of the pharmacy pages in the host panel (e.g. '/pharmacy'). */
export default function PharmacyDashboard({ basePath = '/pharmacy' }) {
  const navigate = useNavigate();
  const { data: d, loading, reload } = useFetch(() => api.get('/pharmacy/dashboard'), [], null);
  const go = (p) => () => navigate(`${basePath}${p}`);
  const s = d || {};
  const cards = [
    { title: 'Total prescriptions', value: s.total_prescriptions, icon: <FileTextOutlined />, color: '#2563eb', bg: '#e8f0fe', onClick: go('/prescriptions') },
    { title: 'Pending dispensing', value: s.pending_dispensing, icon: <ClockCircleOutlined />, color: '#d97706', bg: '#fef3c7', onClick: go('/prescriptions?status=ACTIVE,PARTIALLY_DISPENSED') },
    { title: 'Completed bills', value: s.completed_bills, icon: <CheckCircleOutlined />, color: '#059669', bg: '#d1fae5', onClick: go('/transactions') },
    { title: 'Pending payments', value: s.pending_payments, icon: <WalletOutlined />, color: '#7c3aed', bg: '#ede9fe', onClick: go('/transactions?payment_status=PENDING') },
    { title: 'Low-stock medicines', value: s.low_stock, icon: <AlertOutlined />, color: '#dc2626', bg: '#fee2e2', onClick: go('/medicines?stock=low') },
    { title: 'Expired medicines', value: s.expired, icon: <StopOutlined />, color: '#9f1239', bg: '#ffe4e6', onClick: go('/medicines?stock=expired') },
    { title: "Today's revenue", value: money(s.today_revenue), icon: <DollarOutlined />, color: '#0e9f9a', bg: '#e6f6f5' },
  ];
  return (
    <div className="page">
      <PageHeader title="Pharmacy Dashboard" subtitle="Prescriptions, billing and inventory at a glance" extra={<Button icon={<ReloadOutlined />} onClick={reload} loading={loading}>Refresh</Button>} />
      <Row gutter={[16, 16]}>
        {cards.map((c) => <Col key={c.title} xs={24} sm={12} lg={8} xl={6}><StatCard {...c} /></Col>)}
      </Row>
      <Card title="Low-stock medicines" style={{ marginTop: 16 }} extra={<Button type="link" onClick={go('/medicines?stock=low')}>View all</Button>}>
        <Table size="small" rowKey="medicine_id" loading={loading} dataSource={s.lowStock || []} pagination={false} scroll={{ x: 480 }}
          locale={{ emptyText: <EmptyState text="All medicines are above their minimum stock level" /> }}
          columns={[
            { title: 'Medicine', dataIndex: 'medicine_name' },
            { title: 'SKU', dataIndex: 'sku_code', render: (v) => <span className="mono">{v}</span> },
            { title: 'Available', dataIndex: 'available_quantity', align: 'right', render: (v) => <Tag color={v <= 0 ? 'red' : 'orange'}>{v}</Tag> },
            { title: 'Min alert', dataIndex: 'min_stock_alert', align: 'right' },
          ]} />
      </Card>
    </div>
  );
}
