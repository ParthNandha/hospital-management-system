import { Navigate, Route, Routes } from 'react-router-dom';
import { ChangePasswordPage } from '../../shared/components/AuthPages';
import SiteLayout from './SiteLayout';
import Home from './pages/Home';
import Hospitals from './pages/Hospitals';
import HospitalDetail from './pages/HospitalDetail';
import Doctors from './pages/Doctors';
import DoctorProfile from './pages/DoctorProfile';
import Departments from './pages/Departments';
import BookPage from './pages/Book';
import { LoginPage, RegisterPage } from './pages/Auth';
import AccountLayout from './account/AccountLayout';
import Dashboard from './account/Dashboard';
import MyAppointments from './account/Appointments';
import Bills from './account/Bills';
import Prescriptions from './account/Prescriptions';
import LabReports from './account/LabReports';
import History from './account/History';
import Profile from './account/Profile';
import Settings from './account/Settings';
import './site.css';

/** Patient website (public, website-style UI on port 3000) with a protected "My account" area. */
export default function PatientApp() {
  return (
    <Routes>
      <Route element={<SiteLayout />}>
        <Route index element={<Home />} />
        <Route path="/hospitals" element={<Hospitals />} />
        <Route path="/hospitals/:id" element={<HospitalDetail />} />
        <Route path="/doctors" element={<Doctors />} />
        <Route path="/doctors/:id" element={<DoctorProfile />} />
        <Route path="/departments" element={<Departments />} />
        <Route path="/book" element={<BookPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/verify-otp" element={<Navigate to="/register" replace />} />
        <Route element={<AccountLayout />}>
          <Route path="/account" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/appointments" element={<MyAppointments />} />
          <Route path="/bills" element={<Bills />} />
          <Route path="/prescriptions" element={<Prescriptions />} />
          <Route path="/lab-reports" element={<LabReports />} />
          <Route path="/history" element={<History />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/change-password" element={<ChangePasswordPage homePath="/dashboard" />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
