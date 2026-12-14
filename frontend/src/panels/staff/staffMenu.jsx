import {
  AppstoreOutlined, CalendarOutlined, DashboardOutlined, DollarOutlined, ExperimentOutlined, FileTextOutlined, HomeOutlined,
  MedicineBoxOutlined, ShopOutlined, SwapOutlined, TagsOutlined, TeamOutlined, ApartmentOutlined,
} from '@ant-design/icons';
import { isLabStaff, isPharmacist, isReceptionist, isWardStaff } from '../../shared/auth';

/** Designation → which staff features are available. */
export function staffAccess(user) {
  const reception = isReceptionist(user);
  const pharmacist = isPharmacist(user);
  const lab = isLabStaff(user);
  const general = !pharmacist && !lab; // nurse, front desk and other ward/OPD staff
  return {
    reception,
    pharmacist,
    lab,
    appointments: general,
    canBook: reception,
    patients: general,
    consultationBills: reception,
    wards: reception || isWardStaff(user),
    labTests: lab || reception,
  };
}

export function staffMenu(user) {
  const a = staffAccess(user);
  const m = [{ key: '/', icon: <DashboardOutlined />, label: 'Dashboard' }];
  if (a.appointments) m.push({ key: '/appointments', icon: <CalendarOutlined />, label: 'Appointments' });
  if (a.patients) m.push({ key: '/patients', icon: <TeamOutlined />, label: 'Patients' });
  if (a.consultationBills) m.push({ key: '/consultation-bills', icon: <DollarOutlined />, label: 'Consultation Bills' });
  if (a.wards) {
    m.push({ key: '/admissions', icon: <HomeOutlined />, label: 'Admissions' });
    m.push({ key: '/beds', icon: <ApartmentOutlined />, label: 'Bed Board' });
  }
  if (a.labTests) m.push({ key: '/lab-tests', icon: <ExperimentOutlined />, label: a.lab ? 'Lab Tests' : 'Lab Payments' });
  if (a.pharmacist) {
    m.push({
      key: 'pharmacy', icon: <MedicineBoxOutlined />, label: 'Pharmacy', children: [
        { key: '/pharmacy', icon: <AppstoreOutlined />, label: 'Pharmacy Dashboard' },
        { key: '/pharmacy/prescriptions', icon: <FileTextOutlined />, label: 'Prescriptions' },
        { key: '/pharmacy/transactions', icon: <DollarOutlined />, label: 'Bills & Transactions' },
        { key: '/pharmacy/medicines', icon: <ShopOutlined />, label: 'Medicines' },
        { key: '/pharmacy/stock', icon: <SwapOutlined />, label: 'Stock Movements' },
        { key: '/pharmacy/categories', icon: <TagsOutlined />, label: 'Categories' },
      ],
    });
  }
  return m;
}
