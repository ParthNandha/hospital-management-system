import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileSearchOutlined, MedicineBoxOutlined } from '@ant-design/icons';
import { IconAction } from '../../shared/components/common';
import { AppointmentsPage } from '../../modules/appointments';
import { PatientDrawer } from '../../modules/patients';

/** Icon actions added to every doctor appointment row: patient history + consultation (when In Progress). */
export function useDoctorRowActions() {
  const navigate = useNavigate();
  const [patientId, setPatientId] = useState(null);
  const openConsultation = (a) => navigate(`/consultation/${a.appointment_id}`);
  const extra = (a) => (
    <>
      <IconAction title="Patient history" icon={<FileSearchOutlined />} onClick={() => setPatientId(a.patient_id)} />
      {a.appointment_status === 'IN_PROGRESS' && (
        <IconAction title="Open consultation form" type="primary" icon={<MedicineBoxOutlined />} onClick={() => openConsultation(a)} />
      )}
    </>
  );
  const drawer = <PatientDrawer id={patientId} open={!!patientId} onClose={() => setPatientId(null)} />;
  return { extra, drawer, openConsultation };
}

export default function DoctorAppointments() {
  const { extra, drawer, openConsultation } = useDoctorRowActions();
  return (
    <>
      <AppointmentsPage title="My appointments" onComplete={openConsultation} extraActions={extra} />
      {drawer}
    </>
  );
}
