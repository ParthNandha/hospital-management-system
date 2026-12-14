import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Avatar, Badge, Button, Drawer, Dropdown, Grid, Layout, List, Menu, Popover, Spin, Typography } from 'antd';
import { BellOutlined, LockOutlined, LogoutOutlined, MenuOutlined, UserOutlined } from '@ant-design/icons';
import { useAuth } from '../auth';
import api from '../api';
import { CURRENT } from '../config';
import { fmtDateTime } from '../format';

const { Sider, Header, Content } = Layout;

export function Brand({ collapsed }) {
  return (
    <div className="brand">
      <div className="brand-logo">+</div>
      {!collapsed && (
        <div>
          <div className="brand-title">{CURRENT.title}</div>
          <div className="brand-sub">{CURRENT.subtitle}</div>
        </div>
      )}
    </div>
  );
}

export function NotificationBell() {
  const [data, setData] = useState({ items: [], unread: 0 });
  const navigate = useNavigate();
  const load = () => api.get('/notifications').then((r) => setData(r.data)).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []);
  const content = (
    <div style={{ width: 340, maxHeight: 420, overflow: 'auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <strong>Notifications</strong>
        {data.unread > 0 && <Button type="link" size="small" onClick={() => api.patch('/notifications/read-all').then(load)}>Mark all read</Button>}
      </div>
      <List
        size="small"
        dataSource={data.items}
        locale={{ emptyText: 'No notifications' }}
        renderItem={(n) => (
          <List.Item style={{ cursor: 'pointer', background: n.is_read ? undefined : '#f0fbfa', borderRadius: 6, padding: '8px 10px' }}
            onClick={() => { api.patch(`/notifications/${n.notification_id}/read`).then(load); if (n.link) navigate(n.link); }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{n.title}</div>
              <div style={{ fontSize: 12, color: '#475569' }}>{n.message}</div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>{fmtDateTime(n.created_at)}</div>
            </div>
          </List.Item>
        )}
      />
    </div>
  );
  return (
    <Popover content={content} trigger="click" placement="bottomRight">
      <Badge count={data.unread} size="small"><Button type="text" shape="circle" icon={<BellOutlined style={{ fontSize: 18 }} />} aria-label="Notifications" /></Badge>
    </Popover>
  );
}

/**
 * Sidebar layout for the management panels.
 * menu: [{ key: '/path', icon, label }] (keys are route paths)
 */
export default function PanelLayout({ menu }) {
  const { user, loading, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const screens = Grid.useBreakpoint();
  const mobile = !screens.lg;
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);

  const selected = useMemo(() => {
    const keys = menu.flatMap((m) => (m.children ? m.children.map((c) => c.key) : [m.key]));
    return [keys.filter((k) => location.pathname === k || (k !== '/' && location.pathname.startsWith(`${k}/`))).sort((a, b) => b.length - a.length)[0] || '/'];
  }, [location.pathname, menu]);

  if (loading) return <div style={{ display: 'grid', placeItems: 'center', height: '100vh' }}><Spin size="large" /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (user.mustChangePassword || user.is_temporary_password) return <Navigate to="/change-password" replace />;

  const items = menu.map((m) => ({ ...m, label: m.children ? m.label : <Link to={m.key}>{m.label}</Link>, children: m.children?.map((c) => ({ ...c, label: <Link to={c.key}>{c.label}</Link> })) }));
  const nav = <Menu mode="inline" selectedKeys={selected} defaultOpenKeys={menu.filter((m) => m.children).map((m) => m.key)} items={items} style={{ borderInlineEnd: 0, padding: 8 }} onClick={() => setDrawer(false)} />;

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {!mobile && (
        <Sider width={240} collapsible collapsed={collapsed} onCollapse={setCollapsed} theme="light" style={{ borderInlineEnd: '1px solid #eef2f7', position: 'sticky', top: 0, height: '100vh', overflow: 'auto' }}>
          <Brand collapsed={collapsed} />
          {nav}
        </Sider>
      )}
      {mobile && (
        <Drawer open={drawer} onClose={() => setDrawer(false)} placement="left" size={260} styles={{ body: { padding: 0 } }} title={null} closable={false}>
          <Brand />
          {nav}
        </Drawer>
      )}
      <Layout>
        <Header className="app-header" style={{ paddingInline: mobile ? 12 : 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            {mobile && <Button type="text" icon={<MenuOutlined />} onClick={() => setDrawer(true)} aria-label="Menu" />}
            {user.hospital_name && <span className="hospital-chip">🏥 {user.hospital_name}</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <NotificationBell />
            <Dropdown
              menu={{
                items: [
                  { key: 'pw', icon: <LockOutlined />, label: 'Change password', onClick: () => navigate('/change-password') },
                  { type: 'divider' },
                  { key: 'out', icon: <LogoutOutlined />, label: 'Logout', danger: true, onClick: () => { logout(); navigate('/login'); } },
                ],
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <Avatar style={{ background: '#0e9f9a' }} icon={<UserOutlined />} />
                {!mobile && (
                  <div style={{ lineHeight: 1.2 }}>
                    <Typography.Text strong style={{ display: 'block', fontSize: 13 }}>{user.name}</Typography.Text>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{user.designation || CURRENT.subtitle}</Typography.Text>
                  </div>
                )}
              </div>
            </Dropdown>
          </div>
        </Header>
        <Content>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
