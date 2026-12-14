import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { Spin } from 'antd';
import AppShell from './shared/components/AppShell';
import { CURRENT, PANEL } from './shared/config';

// Each port/mode loads only its own panel.
const PANEL_APPS = {
  patient: lazy(() => import('./panels/patient/PatientApp')),
  superadmin: lazy(() => import('./panels/superadmin/SuperAdminApp')),
  admin: lazy(() => import('./panels/admin/AdminApp')),
  doctor: lazy(() => import('./panels/doctor/DoctorApp')),
  staff: lazy(() => import('./panels/staff/StaffApp')),
};
const PanelApp = PANEL_APPS[PANEL];
document.title = `${CURRENT.subtitle} · ${CURRENT.title}`;

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppShell>
      <Suspense fallback={<div style={{ display: 'grid', placeItems: 'center', height: '100vh' }}><Spin size="large" /></div>}>
        <PanelApp />
      </Suspense>
    </AppShell>
  </StrictMode>,
);
