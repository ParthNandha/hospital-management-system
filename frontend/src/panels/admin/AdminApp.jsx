import { Routes, Route, Navigate } from 'react-router-dom';
import {
  AppstoreOutlined, BankOutlined, BarChartOutlined, CalendarOutlined, DashboardOutlined, ExperimentOutlined, FileTextOutlined, HomeOutlined,
  IdcardOutlined, MedicineBoxOutlined, MessageOutlined, SolutionOutlined, TeamOutlined,
} from '@ant-design/icons';
import PanelLayout from '../../shared/components/PanelLayout';
import { LoginPage, ChangePasswordPage } from '../../shared/components/AuthPages';
import { AppointmentsPage } from '../../modules/appointments';
import { PatientsPage } from '../../modules/patients';
import { ConsultationBillsPage } from '../../modules/billing';
import { WardsPage, BedsBoard, AdmissionsPage } from '../../modules/wards';
import { LabTestsPage } from '../../modules/lab';
import { PharmacyDashboard, MedicineCategoriesPage, MedicinesPage, PrescriptionQueuePage, PharmacyTransactionsPage, StockMovementsPage } from '../../modules/pharmacy';
import Dashboard from './Dashboard';
import DepartmentsPage from './DepartmentsPage';
import DoctorsPage from './DoctorsPage';
import StaffPage from './StaffPage';
import LabPricingPage from './LabPricingPage';
import ReportsPage from './ReportsPage';
import HospitalProfilePage from './HospitalProfilePage';
import SmsLogsPage from './SmsLogsPage';
import EmailLogsPage from './EmailLogsPage';

const MENU = [
  { key: '/', icon: <DashboardOutlined />, label: 'Dashboard' },
  { key: '/departments', icon: <AppstoreOutlined />, label: 'Departments' },
  { key: '/doctors', icon: <SolutionOutlined />, label: 'Doctors' },
  { key: '/staff', icon: <IdcardOutlined />, label: 'Staff' },
  { key: '/appointments', icon: <CalendarOutlined />, label: 'Appointments' },
  { key: '/patients', icon: <TeamOutlined />, label: 'Patients' },
  { key: '/bills', icon: <FileTextOutlined />, label: 'Consultation Bills' },
  {
    key: 'wards-group', icon: <HomeOutlined />, label: 'Wards & Beds', children: [
      { key: '/wards', label: 'Wards' },
      { key: '/beds', label: 'Bed Board' },
      { key: '/admissions', label: 'Admissions' },
    ],
  },
  {
    key: 'lab-group', icon: <ExperimentOutlined />, label: 'Laboratory', children: [
      { key: '/lab/tests', label: 'Lab Tests & Pricing' },
      { key: '/lab/orders', label: 'Lab Orders' },
    ],
  },
  {
    key: 'pharmacy-group', icon: <MedicineBoxOutlined />, label: 'Pharmacy', children: [
      { key: '/pharmacy', label: 'Pharmacy Dashboard' },
      { key: '/pharmacy/categories', label: 'Medicine Categories' },
      { key: '/pharmacy/medicines', label: 'Medicines' },
      { key: '/pharmacy/prescriptions', label: 'Prescription Queue' },
      { key: '/pharmacy/transactions', label: 'Transactions' },
      { key: '/pharmacy/stock', label: 'Stock Movements' },
    ],
  },
  { key: '/reports', icon: <BarChartOutlined />, label: 'Reports' },
  {
    key: 'comm-group', icon: <MessageOutlined />, label: 'Communication Logs', children: [
      { key: '/email-logs', label: 'Email Logs' },
      { key: '/sms-logs', label: 'SMS Logs' },
    ],
  },
  { key: '/profile', icon: <BankOutlined />, label: 'Hospital Profile' },
];


export default function AdminApp() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage demo={[['admin@citycare.local', 'Admin@123'], ['admin@sunrise.local', 'Admin@123']]} />} />
      <Route path="/change-password" element={<ChangePasswordPage />} />
      <Route element={<PanelLayout menu={MENU} />}>
        <Route index element={<Dashboard />} />
        <Route path="departments" element={<DepartmentsPage />} />
        <Route path="doctors" element={<DoctorsPage />} />
        <Route path="staff" element={<StaffPage />} />
        <Route path="appointments" element={<AppointmentsPage canBook />} />
        <Route path="patients" element={<PatientsPage />} />
        <Route path="bills" element={<ConsultationBillsPage />} />
        <Route path="wards" element={<WardsPage />} />
        <Route path="beds" element={<BedsBoard />} />
        <Route path="admissions" element={<AdmissionsPage />} />
        <Route path="lab/tests" element={<LabPricingPage />} />
        <Route path="lab/orders" element={<LabTestsPage />} />
        <Route path="pharmacy" element={<PharmacyDashboard />} />
        <Route path="pharmacy/categories" element={<MedicineCategoriesPage />} />
        <Route path="pharmacy/medicines" element={<MedicinesPage />} />
        <Route path="pharmacy/prescriptions" element={<PrescriptionQueuePage />} />
        <Route path="pharmacy/transactions" element={<PharmacyTransactionsPage />} />
        <Route path="pharmacy/stock" element={<StockMovementsPage />} />
        <Route path="sms-logs" element={<SmsLogsPage />} />
        <Route path="email-logs" element={<EmailLogsPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="profile" element={<HospitalProfilePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
