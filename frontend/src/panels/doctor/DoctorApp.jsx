import { Navigate, Route, Routes } from 'react-router-dom';
import {
  CalendarOutlined, DashboardOutlined, ExperimentOutlined, HomeOutlined, IdcardOutlined, AccountBookOutlined, TeamOutlined,
} from '@ant-design/icons';
import PanelLayout from '../../shared/components/PanelLayout';
import { ChangePasswordPage, LoginPage } from '../../shared/components/AuthPages';
import { PatientsPage } from '../../modules/patients';
import { ConsultationBillsPage } from '../../modules/billing';
import Dashboard from './Dashboard';
import DoctorAppointments from './DoctorAppointments';
import ConsultationPage from './ConsultationPage';
import InPatientsPage from './InPatientsPage';
import AdmissionDetailPage from './AdmissionDetailPage';
import LabReportsPage from './LabReportsPage';
import ProfilePage from './ProfilePage';

const MENU = [
  { key: '/', icon: <DashboardOutlined />, label: 'Dashboard' },
  { key: '/appointments', icon: <CalendarOutlined />, label: 'Appointments' },
  { key: '/inpatients', icon: <HomeOutlined />, label: 'In-patients' },
  { key: '/patients', icon: <TeamOutlined />, label: 'Patients' },
  { key: '/lab-reports', icon: <ExperimentOutlined />, label: 'Lab Reports' },
  { key: '/bills', icon: <AccountBookOutlined />, label: 'Consultation Bills' },
  { key: '/profile', icon: <IdcardOutlined />, label: 'My Profile' },
];

const DEMO = [['amit@citycare.local', 'Doctor@123'], ['neha@citycare.local', 'Doctor@123'], ['rahul@citycare.local', 'Doctor@123']];

export default function DoctorApp() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage demo={DEMO} />} />
      <Route path="/change-password" element={<ChangePasswordPage homePath="/" />} />
      <Route element={<PanelLayout menu={MENU} />}>
        <Route index element={<Dashboard />} />
        <Route path="/appointments" element={<DoctorAppointments />} />
        <Route path="/consultation/:id" element={<ConsultationPage />} />
        <Route path="/inpatients" element={<InPatientsPage />} />
        <Route path="/inpatients/:id" element={<AdmissionDetailPage />} />
        <Route path="/admissions" element={<Navigate to="/inpatients" replace />} />
        <Route path="/patients" element={<PatientsPage />} />
        <Route path="/lab-reports" element={<LabReportsPage />} />
        <Route path="/bills" element={<ConsultationBillsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
