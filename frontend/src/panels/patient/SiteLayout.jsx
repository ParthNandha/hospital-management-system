import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Avatar, Button, Drawer, Dropdown } from 'antd';
import {
  CalendarOutlined, DashboardOutlined, FileTextOutlined, LockOutlined, LoginOutlined, LogoutOutlined, MenuOutlined, PhoneOutlined, UserOutlined,
} from '@ant-design/icons';
import { useAuth } from '../../shared/auth';
import { NotificationBell } from '../../shared/components/PanelLayout';
import { CURRENT } from '../../shared/config';
import { initials } from './components';

const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/hospitals', label: 'Hospitals' },
  { to: '/doctors', label: 'Doctors' },
  { to: '/departments', label: 'Departments' },
];

export function SiteLogo() {
  return (
    <Link to="/" className="site-logo">
      <div className="mark">+</div>
      <div style={{ minWidth: 0 }}>
        <div className="name">{CURRENT.title}</div>
        <div className="tag">Find care · Book appointments</div>
      </div>
    </Link>
  );
}

function Header() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [location.pathname]);
  const doLogout = () => { logout(); navigate('/'); };
  const userMenu = {
    items: [
      { key: 'd', icon: <DashboardOutlined />, label: 'My dashboard', onClick: () => navigate('/dashboard') },
      { key: 'a', icon: <CalendarOutlined />, label: 'My appointments', onClick: () => navigate('/appointments') },
      { key: 'b', icon: <FileTextOutlined />, label: 'Bills & payments', onClick: () => navigate('/bills') },
      { key: 'p', icon: <UserOutlined />, label: 'My profile', onClick: () => navigate('/profile') },
      { key: 'c', icon: <LockOutlined />, label: 'Change password', onClick: () => navigate('/change-password') },
      { type: 'divider' },
      { key: 'o', icon: <LogoutOutlined />, label: 'Logout', danger: true, onClick: doLogout },
    ],
  };
  return (
    <header className="site-header">
      <div className="container">
        <SiteLogo />
        <nav className="site-nav">
          {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end}>{n.label}</NavLink>)}
          {user && <NavLink to="/dashboard">My account</NavLink>}
        </nav>
        <div className="site-actions">
          <Button type="primary" icon={<CalendarOutlined />} className="hide-mobile" onClick={() => navigate('/book')}>Book appointment</Button>
          {user ? (
            <>
              <NotificationBell />
              <Dropdown menu={userMenu} trigger={['click']} placement="bottomRight">
                <Avatar style={{ background: '#0e9f9a', cursor: 'pointer', fontWeight: 600 }} aria-label="Account menu">{initials(user.name) || <UserOutlined />}</Avatar>
              </Dropdown>
            </>
          ) : (
            <>
              <Button className="hide-mobile" icon={<LoginOutlined />} onClick={() => navigate('/login', { state: { from: location.pathname + location.search } })}>Login</Button>
              <Button className="hide-mobile" type="default" onClick={() => navigate('/register')}>Register</Button>
            </>
          )}
          <Button className="show-mobile" type="text" icon={<MenuOutlined style={{ fontSize: 18 }} />} onClick={() => setOpen(true)} aria-label="Open menu" />
        </div>
      </div>
      <Drawer open={open} onClose={() => setOpen(false)} placement="right" size={280} title={<SiteLogo />}>
        <nav className="mobile-nav">
          {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end}>{n.label}</NavLink>)}
          {user && <NavLink to="/dashboard">My account</NavLink>}
          {user && <NavLink to="/appointments">My appointments</NavLink>}
        </nav>
        <div style={{ display: 'grid', gap: 10, marginTop: 18 }}>
          <Button type="primary" block icon={<CalendarOutlined />} onClick={() => navigate('/book')}>Book appointment</Button>
          {user ? <Button block danger icon={<LogoutOutlined />} onClick={doLogout}>Logout</Button> : (
            <>
              <Button block icon={<LoginOutlined />} onClick={() => navigate('/login')}>Login</Button>
              <Button block onClick={() => navigate('/register')}>Create an account</Button>
            </>
          )}
        </div>
      </Drawer>
    </header>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <div className="brand-logo">+</div><strong style={{ color: '#fff', fontSize: 17 }}>{CURRENT.title}</strong>
            </div>
            <p style={{ fontSize: 13.5, lineHeight: 1.6, margin: 0, maxWidth: 320 }}>Find trusted hospitals and doctors near you, book appointments in minutes and keep your prescriptions, bills and reports in one place.</p>
          </div>
          <div>
            <h4>Explore</h4>
            <Link to="/hospitals">Hospitals</Link>
            <Link to="/doctors">Doctors</Link>
            <Link to="/departments">Departments</Link>
            <Link to="/book">Book appointment</Link>
          </div>
          <div>
            <h4>For patients</h4>
            <Link to="/dashboard">My account</Link>
            <Link to="/appointments">My appointments</Link>
            <Link to="/lab-reports">Lab reports</Link>
            <Link to="/bills">Bills & payments</Link>
          </div>
          <div>
            <h4>Need help?</h4>
            <p style={{ fontSize: 13.5, margin: '0 0 6px' }}><PhoneOutlined /> In an emergency, call <strong style={{ color: '#fff' }}>108</strong></p>
            <p style={{ fontSize: 13, margin: 0 }}>For appointment queries, please contact the hospital directly using the number on its page.</p>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} {CURRENT.title}. All rights reserved.</span>
          <span>Arrive 30 minutes before your appointment for check-in.</span>
        </div>
      </div>
    </footer>
  );
}

/** Public website shell: top navigation, page content, footer. */
export default function SiteLayout() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return (
    <div className="site">
      <Header />
      <main className="site-main"><Outlet /></main>
      <Footer />
    </div>
  );
}
