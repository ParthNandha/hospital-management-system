import { Routes, Route, Navigate } from 'react-router-dom';
import {
  DashboardOutlined, BankOutlined, AppstoreOutlined, ApartmentOutlined, IdcardOutlined, GlobalOutlined,
  EnvironmentOutlined, AimOutlined, ExperimentOutlined, MedicineBoxOutlined,
} from '@ant-design/icons';
import PanelLayout from '../../shared/components/PanelLayout';
import { LoginPage, ChangePasswordPage } from '../../shared/components/AuthPages';
import Dashboard from './Dashboard';
import HospitalsPage from './hospitals/HospitalsPage';
import {
  DepartmentsPage, DesignationsPage, CountriesPage, StatesPage, CitiesPage, LabTestsPage, MedicineCategoriesPage,
} from './masters/MasterPages';

const MENU = [
  { key: '/', icon: <DashboardOutlined />, label: 'Dashboard' },
  { key: '/hospitals', icon: <BankOutlined />, label: 'Hospitals' },
  {
    key: 'masters',
    icon: <AppstoreOutlined />,
    label: 'Masters',
    children: [
      { key: '/masters/departments', icon: <ApartmentOutlined />, label: 'Department Master' },
      { key: '/masters/designations', icon: <IdcardOutlined />, label: 'Designation Master' },
      { key: '/masters/countries', icon: <GlobalOutlined />, label: 'Countries' },
      { key: '/masters/states', icon: <EnvironmentOutlined />, label: 'States' },
      { key: '/masters/cities', icon: <AimOutlined />, label: 'Cities' },
      { key: '/masters/lab-tests', icon: <ExperimentOutlined />, label: 'Master Lab Tests' },
      { key: '/masters/medicine-categories', icon: <MedicineBoxOutlined />, label: 'Medicine Categories' },
    ],
  },
];

export default function SuperAdminApp() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage demo={[['superadmin@hms.local', 'SuperAdmin@123']]} />} />
      <Route path="/change-password" element={<ChangePasswordPage />} />
      <Route element={<PanelLayout menu={MENU} />}>
        <Route index element={<Dashboard />} />
        <Route path="/hospitals" element={<HospitalsPage />} />
        <Route path="/masters/departments" element={<DepartmentsPage />} />
        <Route path="/masters/designations" element={<DesignationsPage />} />
        <Route path="/masters/countries" element={<CountriesPage />} />
        <Route path="/masters/states" element={<StatesPage />} />
        <Route path="/masters/cities" element={<CitiesPage />} />
        <Route path="/masters/lab-tests" element={<LabTestsPage />} />
        <Route path="/masters/medicine-categories" element={<MedicineCategoriesPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
