import { useMemo } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import PanelLayout from '../../shared/components/PanelLayout';
import { ChangePasswordPage, LoginPage } from '../../shared/components/AuthPages';
import { useAuth } from '../../shared/auth';
import { AppointmentsPage } from '../../modules/appointments';
import { PatientsPage } from '../../modules/patients';
import { ConsultationBillsPage } from '../../modules/billing';
import { AdmissionsPage, BedsBoard } from '../../modules/wards';
import { LabTestsPage } from '../../modules/lab';
import {
  MedicineCategoriesPage, MedicinesPage, PharmacyDashboard, PharmacyTransactionsPage, PrescriptionQueuePage, StockMovementsPage,
} from '../../modules/pharmacy';
import StaffDashboard from './StaffDashboard';
import { staffAccess, staffMenu } from './staffMenu';

const DEMO = [
  ['reception@citycare.local', 'Staff@123'],
  ['pharmacy@citycare.local', 'Staff@123'],
  ['lab@citycare.local', 'Staff@123'],
  ['nurse@citycare.local', 'Staff@123'],
];

/** Route only when the staff designation allows it (API enforces it too). */
const allow = (ok, el) => (ok ? el : <Navigate to="/" replace />);

export default function StaffApp() {
  const { user } = useAuth();
  const menu = useMemo(() => staffMenu(user), [user]);
  const a = staffAccess(user);
  return (
    <Routes>
      <Route path="/login" element={<LoginPage demo={DEMO} />} />
      <Route path="/change-password" element={<ChangePasswordPage />} />
      <Route element={<PanelLayout menu={menu} />}>
        <Route index element={<StaffDashboard />} />
        <Route path="/appointments" element={allow(a.appointments, <AppointmentsPage canBook={a.canBook} title={a.canBook ? 'Appointments & Check-in' : 'Appointments'} />)} />
        <Route path="/patients" element={allow(a.patients, <PatientsPage />)} />
        <Route path="/consultation-bills" element={allow(a.consultationBills, <ConsultationBillsPage />)} />
        <Route path="/admissions" element={allow(a.wards, <AdmissionsPage />)} />
        <Route path="/beds" element={allow(a.wards, <BedsBoard />)} />
        <Route path="/lab-tests" element={allow(a.labTests, <LabTestsPage />)} />
        <Route path="/pharmacy" element={allow(a.pharmacist, <PharmacyDashboard basePath="/pharmacy" />)} />
        <Route path="/pharmacy/prescriptions" element={allow(a.pharmacist, <PrescriptionQueuePage />)} />
        <Route path="/pharmacy/transactions" element={allow(a.pharmacist, <PharmacyTransactionsPage />)} />
        <Route path="/pharmacy/medicines" element={allow(a.pharmacist, <MedicinesPage />)} />
        <Route path="/pharmacy/stock" element={allow(a.pharmacist, <StockMovementsPage />)} />
        <Route path="/pharmacy/categories" element={allow(a.pharmacist, <MedicineCategoriesPage />)} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
