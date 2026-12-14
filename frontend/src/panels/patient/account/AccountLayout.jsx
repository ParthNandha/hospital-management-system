import { NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { Avatar, Skeleton } from 'antd';
import {
  BellOutlined, CalendarOutlined, DashboardOutlined, ExperimentOutlined, FileTextOutlined, HistoryOutlined, LockOutlined, MedicineBoxOutlined, UserOutlined,
} from '@ant-design/icons';
import { useAuth } from '../../../shared/auth';
import { initials } from '../components';

export const ACCOUNT_MENU = [
  { to: '/dashboard', icon: <DashboardOutlined />, label: 'Dashboard' },
  { to: '/appointments', icon: <CalendarOutlined />, label: 'My appointments' },
  { to: '/bills', icon: <FileTextOutlined />, label: 'Bills & payments' },
  { to: '/prescriptions', icon: <MedicineBoxOutlined />, label: 'Medicine records' },
  { to: '/lab-reports', icon: <ExperimentOutlined />, label: 'Lab reports' },
  { to: '/history', icon: <HistoryOutlined />, label: 'Treatment history' },
  { to: '/profile', icon: <UserOutlined />, label: 'My profile' },
  { to: '/settings', icon: <BellOutlined />, label: 'Notifications' },
  { to: '/change-password', icon: <LockOutlined />, label: 'Change password' },
];

/** Protected "My account" area inside the website (left sub-navigation on desktop, pill tabs on mobile). */
export default function AccountLayout() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="container" style={{ padding: 30 }}><Skeleton active paragraph={{ rows: 8 }} /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  const forced = user.mustChangePassword || user.is_temporary_password;
  if (forced && location.pathname !== '/change-password') return <Navigate to="/change-password" replace />;
  if (forced) return <div className="container" style={{ padding: '30px 20px' }}><Outlet /></div>;

  return (
    <div className="container">
      <div className="account-wrap">
        <aside className="account-side">
          <div className="who">
            <Avatar size={40} style={{ background: '#0e9f9a', fontWeight: 600, flexShrink: 0 }}>{initials(user.name) || <UserOutlined />}</Avatar>
            <div style={{ minWidth: 0 }}>
              <div className="text-ellipsis" style={{ fontWeight: 600 }}>{user.name}</div>
              <div className="text-ellipsis muted" style={{ fontSize: 12 }}>{user.email}</div>
            </div>
          </div>
          {ACCOUNT_MENU.map((m) => <NavLink key={m.to} to={m.to}>{m.icon}{m.label}</NavLink>)}
        </aside>
        <div style={{ minWidth: 0 }}>
          <nav className="account-tabs">{ACCOUNT_MENU.map((m) => <NavLink key={m.to} to={m.to}>{m.label}</NavLink>)}</nav>
          <Outlet />
        </div>
      </div>
    </div>
  );
}
