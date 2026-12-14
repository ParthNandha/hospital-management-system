// Wards & Beds module (shared by Admin and Staff panels). Role-aware: see useWardPerms in wardsCommon.jsx.
export { default as WardsPage } from './WardsPage';
export { default as BedsBoard } from './BedsBoard';
export { default as AdmissionsPage, AdmissionDrawer } from './AdmissionsPage';
export { AdmitPatientModal, BedAssignModal, DischargeModal, PatientSearchSelect } from './AdmissionModals';
export { useWardPerms, BED_META } from './wardsCommon';
