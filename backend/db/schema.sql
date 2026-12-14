SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS tbl_roles (
  role_id INT AUTO_INCREMENT PRIMARY KEY,
  role_name VARCHAR(50) NOT NULL UNIQUE,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tbl_super_admin (
  super_admin_id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  mobile_number VARCHAR(20) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  is_temporary_password TINYINT(1) DEFAULT 0,
  password_expires_at DATETIME NULL,
  otp VARCHAR(10) NULL, otp_expires_at DATETIME NULL, otp_used TINYINT(1) DEFAULT 0, otp_last_sent_at DATETIME NULL,
  role_id INT NOT NULL,
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES tbl_roles(role_id)
);

CREATE TABLE IF NOT EXISTS tbl_countries (
  country_id INT AUTO_INCREMENT PRIMARY KEY,
  country_name VARCHAR(100) NOT NULL UNIQUE,
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tbl_states (
  state_id INT AUTO_INCREMENT PRIMARY KEY,
  country_id INT NOT NULL,
  state_name VARCHAR(100) NOT NULL,
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_state (country_id, state_name),
  FOREIGN KEY (country_id) REFERENCES tbl_countries(country_id)
);

CREATE TABLE IF NOT EXISTS tbl_cities (
  city_id INT AUTO_INCREMENT PRIMARY KEY,
  state_id INT NOT NULL,
  city_name VARCHAR(100) NOT NULL,
  pincode VARCHAR(10) NULL,
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_city (state_id, city_name),
  FOREIGN KEY (state_id) REFERENCES tbl_states(state_id)
);

CREATE TABLE IF NOT EXISTS tbl_admin (
  admin_id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  mobile_number VARCHAR(20) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  is_temporary_password TINYINT(1) DEFAULT 1,
  otp_last_sent_at DATETIME NULL,
  password_expires_at DATETIME NULL,
  otp VARCHAR(10) NULL, otp_expires_at DATETIME NULL, otp_used TINYINT(1) DEFAULT 0,
  role_id INT NOT NULL,
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES tbl_roles(role_id),
  FOREIGN KEY (created_by) REFERENCES tbl_super_admin(super_admin_id)
);

CREATE TABLE IF NOT EXISTS tbl_hospitals (
  hospital_id INT AUTO_INCREMENT PRIMARY KEY,
  admin_id INT NULL UNIQUE,
  hospital_name VARCHAR(200) NOT NULL,
  hospital_address VARCHAR(500) NOT NULL,
  pincode VARCHAR(10) NOT NULL,
  city_id INT NOT NULL, state_id INT NOT NULL, country_id INT NOT NULL,
  contact_number VARCHAR(20) NOT NULL,
  admin_name VARCHAR(120) NOT NULL,
  admin_email VARCHAR(150) NOT NULL,
  qr_code VARCHAR(500) NULL,
  upi_id VARCHAR(100) NULL,
  working_hours JSON NULL,
  hospital_images JSON NULL,
  description TEXT NULL,
  cancellation_hours INT DEFAULT 4,
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (admin_id) REFERENCES tbl_admin(admin_id),
  FOREIGN KEY (city_id) REFERENCES tbl_cities(city_id),
  FOREIGN KEY (state_id) REFERENCES tbl_states(state_id),
  FOREIGN KEY (country_id) REFERENCES tbl_countries(country_id)
);

CREATE TABLE IF NOT EXISTS tbl_department_master (
  department_master_id INT AUTO_INCREMENT PRIMARY KEY,
  department_name VARCHAR(120) NOT NULL UNIQUE,
  description TEXT NULL,
  department_image VARCHAR(500) NULL,
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tbl_departments (
  department_id INT AUTO_INCREMENT PRIMARY KEY,
  admin_id INT NOT NULL,
  hospital_id INT NOT NULL,
  department_master_id INT NOT NULL,
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_hosp_dept (hospital_id, department_master_id),
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id),
  FOREIGN KEY (department_master_id) REFERENCES tbl_department_master(department_master_id),
  FOREIGN KEY (admin_id) REFERENCES tbl_admin(admin_id)
);

CREATE TABLE IF NOT EXISTS tbl_designation_master (
  designation_master_id INT AUTO_INCREMENT PRIMARY KEY,
  designation_name VARCHAR(120) NOT NULL UNIQUE,
  applies_to ENUM('DOCTOR','STAFF','BOTH') DEFAULT 'BOTH',
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tbl_doctors (
  doctor_id INT AUTO_INCREMENT PRIMARY KEY,
  doctor_name VARCHAR(120) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  mobile_number VARCHAR(20) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  is_temporary_password TINYINT(1) DEFAULT 1,
  otp_last_sent_at DATETIME NULL,
  device_token VARCHAR(500) NULL,
  device_type ENUM('ANDROID','IOS','WEB') NULL,
  password_expires_at DATETIME NULL,
  otp VARCHAR(10) NULL, otp_expires_at DATETIME NULL, otp_used TINYINT(1) DEFAULT 0,
  role_id INT NOT NULL,
  hospital_id INT NOT NULL,
  date_of_birth DATE NULL,
  profile_image VARCHAR(500) NULL,
  years_of_experience INT DEFAULT 0,
  department_id INT NOT NULL,
  designation_id INT NOT NULL,
  medical_licence_number VARCHAR(80) NOT NULL UNIQUE,
  languages_spoken JSON NULL,
  blood_group ENUM('A+','A-','B+','B-','O+','O-','AB+','AB-') NULL,
  gender ENUM('Male','Female','Others') NULL,
  bio TEXT NULL,
  address_line1 VARCHAR(255) NULL, address_line2 VARCHAR(255) NULL,
  pincode VARCHAR(10) NULL,
  city_id INT NULL, state_id INT NULL, country_id INT NULL,
  education JSON NULL,
  consultation_charges JSON NULL,
  slot_duration_minutes INT DEFAULT 15,
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES tbl_roles(role_id),
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id),
  FOREIGN KEY (department_id) REFERENCES tbl_departments(department_id),
  FOREIGN KEY (designation_id) REFERENCES tbl_designation_master(designation_master_id)
);

CREATE TABLE IF NOT EXISTS tbl_doctor_schedules (
  schedule_id INT AUTO_INCREMENT PRIMARY KEY,
  doctor_id INT NOT NULL,
  hospital_id INT NOT NULL,
  day_of_week TINYINT NOT NULL COMMENT '0=Sunday..6=Saturday',
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (doctor_id) REFERENCES tbl_doctors(doctor_id),
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id)
);

CREATE TABLE IF NOT EXISTS tbl_staffs (
  staff_id INT AUTO_INCREMENT PRIMARY KEY,
  hospital_id INT NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  mobile_number VARCHAR(20) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  is_temporary_password TINYINT(1) DEFAULT 1,
  otp_last_sent_at DATETIME NULL,
  device_token VARCHAR(500) NULL,
  device_type ENUM('ANDROID','IOS','WEB') NULL,
  password_expires_at DATETIME NULL,
  otp VARCHAR(10) NULL, otp_expires_at DATETIME NULL, otp_used TINYINT(1) DEFAULT 0,
  role_id INT NOT NULL,
  gender ENUM('Male','Female','Others') NULL,
  date_of_birth DATE NULL,
  blood_group ENUM('A+','A-','B+','B-','O+','O-','AB+','AB-') NULL,
  address VARCHAR(500) NULL,
  pincode VARCHAR(10) NULL,
  city_id INT NULL, state_id INT NULL, country_id INT NULL,
  profile_image VARCHAR(500) NULL,
  department_id INT NOT NULL,
  designation_id INT NOT NULL,
  shift_timing VARCHAR(60) NULL,
  employment_type ENUM('Full-Time','Part-Time') DEFAULT 'Full-Time',
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES tbl_roles(role_id),
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id),
  FOREIGN KEY (department_id) REFERENCES tbl_departments(department_id),
  FOREIGN KEY (designation_id) REFERENCES tbl_designation_master(designation_master_id)
);

CREATE TABLE IF NOT EXISTS tbl_patients (
  patient_id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  mobile_number VARCHAR(20) NULL,
  password_hash VARCHAR(255) NULL,
  is_temporary_password TINYINT(1) DEFAULT 0,
  is_email_verified TINYINT(1) DEFAULT 0,
  otp_last_sent_at DATETIME NULL,
  device_token VARCHAR(500) NULL,
  device_type ENUM('ANDROID','IOS','WEB') NULL,
  profile_completed TINYINT(1) DEFAULT 0,
  password_expires_at DATETIME NULL,
  otp VARCHAR(10) NULL, otp_expires_at DATETIME NULL, otp_used TINYINT(1) DEFAULT 0,
  role_id INT NOT NULL,
  date_of_birth DATE NULL,
  gender ENUM('Male','Female','Other') NULL,
  blood_group VARCHAR(5) NULL,
  address_line1 VARCHAR(255) NULL, address_line2 VARCHAR(255) NULL,
  pincode VARCHAR(10) NULL,
  city_id INT NULL, state_id INT NULL, country_id INT NULL,
  emergency_contact_name VARCHAR(120) NULL,
  emergency_contact_number VARCHAR(20) NULL,
  allergies TEXT NULL, chronic_conditions TEXT NULL, current_medicines TEXT NULL,
  heart_rate VARCHAR(20) NULL, oxygen_saturation VARCHAR(20) NULL, blood_pressure VARCHAR(20) NULL, temperature VARCHAR(20) NULL,
  medical_conditions TEXT NULL, treatment_period VARCHAR(100) NULL, therapists VARCHAR(255) NULL,
  treatment_center VARCHAR(255) NULL, ptd TEXT NULL, last_visit DATETIME NULL, therapy_notes TEXT NULL,
  notification_preferences JSON NULL,
  created_by_id INT NULL, created_by_role ENUM('PATIENT','STAFF','ADMIN') DEFAULT 'PATIENT',
  updated_by_id INT NULL, updated_by_role ENUM('PATIENT','STAFF','ADMIN','DOCTOR') NULL,
  registered_hospital_id INT NULL,
  status_flag TINYINT(1) DEFAULT 1,
  login_type ENUM('LOCAL','GOOGLE') DEFAULT 'LOCAL',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES tbl_roles(role_id)
);

-- Pending patient registrations awaiting OTP verification
CREATE TABLE IF NOT EXISTS tbl_patient_registrations (
  registration_id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  mobile_number VARCHAR(20) NULL,
  password_hash VARCHAR(255) NOT NULL,
  otp VARCHAR(10) NOT NULL,
  otp_expires_at DATETIME NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tbl_appointments (
  appointment_id INT AUTO_INCREMENT PRIMARY KEY,
  appointment_no VARCHAR(30) NOT NULL UNIQUE,
  parent_appointment_id INT NULL,
  patient_id INT NOT NULL,
  doctor_id INT NOT NULL,
  hospital_id INT NOT NULL,
  department_id INT NOT NULL,
  appointment_type ENUM('ONLINE_CONSULTATION','VISIT_HOSPITAL','OTHERS') NOT NULL,
  appointment_date DATE NOT NULL,
  appointment_time TIME NOT NULL,
  appointment_reason TEXT NULL,
  payment_mode ENUM('CASH','UPI') NOT NULL,
  appointment_status ENUM('PENDING','CONFIRMED','REJECTED','IN_WAITING','IN_PROGRESS','COMPLETED','CANCELLED','ADMITTED') NOT NULL DEFAULT 'PENDING',
  is_follow_up TINYINT(1) DEFAULT 0,
  reschedule_count INT DEFAULT 0,
  confirmed_at DATETIME NULL,
  auto_cancelled TINYINT(1) DEFAULT 0,
  reminder_sent TINYINT(1) DEFAULT 0,
  follow_up_sent TINYINT(1) DEFAULT 0,
  thank_you_sent TINYINT(1) DEFAULT 0,
  cancelled_by_role ENUM('PATIENT','DOCTOR','STAFF','ADMIN','SYSTEM') NULL,
  cancelled_by INT NULL,
  cancel_reason VARCHAR(500) NULL,
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, created_by_role VARCHAR(20) NULL,
  updated_by INT NULL, updated_by_role VARCHAR(20) NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  -- one active booking per doctor/date/time; cancelled & rejected release the slot
  slot_lock TINYINT GENERATED ALWAYS AS (IF(appointment_status IN ('CANCELLED','REJECTED'), NULL, 1)) STORED,
  UNIQUE KEY uq_doctor_slot (doctor_id, appointment_date, appointment_time, slot_lock),
  KEY idx_appt_hosp_date (hospital_id, appointment_date),
  FOREIGN KEY (parent_appointment_id) REFERENCES tbl_appointments(appointment_id),
  FOREIGN KEY (patient_id) REFERENCES tbl_patients(patient_id),
  FOREIGN KEY (doctor_id) REFERENCES tbl_doctors(doctor_id),
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id),
  FOREIGN KEY (department_id) REFERENCES tbl_departments(department_id)
);

CREATE TABLE IF NOT EXISTS tbl_appointment_status_history (
  history_id INT AUTO_INCREMENT PRIMARY KEY,
  appointment_id INT NOT NULL,
  from_status VARCHAR(20) NULL,
  to_status VARCHAR(20) NOT NULL,
  action VARCHAR(40) NOT NULL,
  note VARCHAR(500) NULL,
  changed_by INT NULL,
  changed_by_role VARCHAR(20) NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (appointment_id) REFERENCES tbl_appointments(appointment_id)
);

CREATE TABLE IF NOT EXISTS tbl_admissions (
  admission_id INT AUTO_INCREMENT PRIMARY KEY,
  admission_no VARCHAR(30) NOT NULL UNIQUE,
  patient_id INT NOT NULL,
  hospital_id INT NOT NULL,
  doctor_id INT NOT NULL,
  department_id INT NOT NULL,
  appointment_id INT NULL,
  admission_datetime DATETIME NOT NULL,
  admission_reason TEXT NOT NULL,
  admission_type ENUM('EMERGENCY','PLANNED','FROM_APPOINTMENT') DEFAULT 'PLANNED',
  admission_status ENUM('ADMITTED','DISCHARGED','CANCELLED') DEFAULT 'ADMITTED',
  discharge_datetime DATETIME NULL,
  discharge_summary TEXT NULL,
  notes TEXT NULL,
  created_by INT NULL, created_by_role VARCHAR(20) NULL,
  updated_by INT NULL, updated_by_role VARCHAR(20) NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  -- one active admission per patient per hospital
  active_lock TINYINT GENERATED ALWAYS AS (IF(admission_status = 'ADMITTED', 1, NULL)) STORED,
  UNIQUE KEY uq_active_admission (patient_id, hospital_id, active_lock),
  FOREIGN KEY (patient_id) REFERENCES tbl_patients(patient_id),
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id),
  FOREIGN KEY (doctor_id) REFERENCES tbl_doctors(doctor_id),
  FOREIGN KEY (department_id) REFERENCES tbl_departments(department_id),
  FOREIGN KEY (appointment_id) REFERENCES tbl_appointments(appointment_id)
);

CREATE TABLE IF NOT EXISTS tbl_consultations (
  consultation_id INT AUTO_INCREMENT PRIMARY KEY,
  hospital_id INT NOT NULL,
  patient_id INT NOT NULL,
  doctor_id INT NOT NULL,
  appointment_id INT NULL UNIQUE,
  admission_id INT NULL,
  consultation_type ENUM('OPD','MORNING_ROUND','EVENING_VISIT','EMERGENCY_REVIEW','SPECIALIST_REVIEW','OTHER') NOT NULL DEFAULT 'OPD',
  visit_datetime DATETIME NOT NULL,
  blood_pressure VARCHAR(20) NOT NULL,
  temperature VARCHAR(20) NOT NULL,
  spo2 VARCHAR(20) NOT NULL,
  heart_rate VARCHAR(20) NOT NULL,
  chief_complaint TEXT NULL,
  diagnosis TEXT NULL,
  clinical_description TEXT NOT NULL,
  patient_condition ENUM('STABLE','CRITICAL','IMPROVING','READY_FOR_DISCHARGE') NULL,
  advice TEXT NULL,
  follow_up_required TINYINT(1) DEFAULT 0,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id),
  FOREIGN KEY (patient_id) REFERENCES tbl_patients(patient_id),
  FOREIGN KEY (doctor_id) REFERENCES tbl_doctors(doctor_id),
  FOREIGN KEY (appointment_id) REFERENCES tbl_appointments(appointment_id),
  FOREIGN KEY (admission_id) REFERENCES tbl_admissions(admission_id)
);

CREATE TABLE IF NOT EXISTS tbl_follow_ups (
  follow_up_id INT AUTO_INCREMENT PRIMARY KEY,
  hospital_id INT NOT NULL,
  patient_id INT NOT NULL,
  doctor_id INT NOT NULL,
  parent_appointment_id INT NOT NULL,
  follow_up_appointment_id INT NOT NULL UNIQUE,
  consultation_id INT NULL,
  follow_up_date DATE NOT NULL,
  follow_up_time TIME NOT NULL,
  notes TEXT NULL,
  created_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (parent_appointment_id) REFERENCES tbl_appointments(appointment_id),
  FOREIGN KEY (follow_up_appointment_id) REFERENCES tbl_appointments(appointment_id),
  FOREIGN KEY (consultation_id) REFERENCES tbl_consultations(consultation_id)
);

CREATE TABLE IF NOT EXISTS tbl_wards (
  ward_id INT AUTO_INCREMENT PRIMARY KEY,
  hospital_id INT NOT NULL,
  department_id INT NOT NULL,
  ward_name VARCHAR(120) NOT NULL,
  ward_code VARCHAR(30) NULL,
  description VARCHAR(500) NULL,
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ward_name (hospital_id, ward_name),
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id),
  FOREIGN KEY (department_id) REFERENCES tbl_departments(department_id)
);

CREATE TABLE IF NOT EXISTS tbl_beds (
  bed_id INT AUTO_INCREMENT PRIMARY KEY,
  hospital_id INT NOT NULL,
  department_id INT NOT NULL,
  ward_id INT NOT NULL,
  bed_number VARCHAR(30) NOT NULL,
  bed_status ENUM('AVAILABLE','OCCUPIED','MAINTENANCE') DEFAULT 'AVAILABLE',
  maintenance_note VARCHAR(500) NULL,
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_bed (ward_id, bed_number),
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id),
  FOREIGN KEY (department_id) REFERENCES tbl_departments(department_id),
  FOREIGN KEY (ward_id) REFERENCES tbl_wards(ward_id)
);

CREATE TABLE IF NOT EXISTS tbl_bed_assignments (
  assignment_id INT AUTO_INCREMENT PRIMARY KEY,
  hospital_id INT NOT NULL,
  bed_id INT NOT NULL,
  admission_id INT NOT NULL,
  patient_id INT NOT NULL,
  assigned_at DATETIME NOT NULL,
  released_at DATETIME NULL,
  release_reason VARCHAR(100) NULL,
  assigned_by INT NULL, assigned_by_role VARCHAR(20) NULL,
  released_by INT NULL, released_by_role VARCHAR(20) NULL,
  bed_lock TINYINT GENERATED ALWAYS AS (IF(released_at IS NULL, 1, NULL)) STORED,
  UNIQUE KEY uq_bed_active (bed_id, bed_lock),
  UNIQUE KEY uq_admission_active (admission_id, bed_lock),
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id),
  FOREIGN KEY (bed_id) REFERENCES tbl_beds(bed_id),
  FOREIGN KEY (admission_id) REFERENCES tbl_admissions(admission_id),
  FOREIGN KEY (patient_id) REFERENCES tbl_patients(patient_id)
);

CREATE TABLE IF NOT EXISTS tbl_bed_maintenance_logs (
  log_id INT AUTO_INCREMENT PRIMARY KEY,
  hospital_id INT NOT NULL,
  bed_id INT NOT NULL,
  from_status VARCHAR(20) NOT NULL,
  to_status VARCHAR(20) NOT NULL,
  note VARCHAR(500) NULL,
  changed_by INT NULL, changed_by_role VARCHAR(20) NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (bed_id) REFERENCES tbl_beds(bed_id)
);

CREATE TABLE IF NOT EXISTS tbl_medicine_categories (
  category_id INT AUTO_INCREMENT PRIMARY KEY,
  hospital_id INT NULL COMMENT 'NULL = global category created by Super Admin',
  category_name VARCHAR(120) NOT NULL,
  description VARCHAR(500) NULL,
  supplier_name VARCHAR(150) NULL,
  supplier_email VARCHAR(150) NULL,
  supplier_phone VARCHAR(20) NULL,
  supplier_address VARCHAR(500) NULL,
  status_flag TINYINT(1) DEFAULT 1,
  scope_key INT GENERATED ALWAYS AS (IFNULL(hospital_id, 0)) STORED,
  created_by INT NULL, created_by_role VARCHAR(20) NULL,
  updated_by INT NULL, updated_by_role VARCHAR(20) NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_cat_name (scope_key, category_name),
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id)
);

CREATE TABLE IF NOT EXISTS tbl_medicines (
  medicine_id INT AUTO_INCREMENT PRIMARY KEY,
  hospital_id INT NOT NULL,
  category_id INT NOT NULL,
  medicine_name VARCHAR(150) NOT NULL,
  dosage VARCHAR(60) NULL,
  generic_name VARCHAR(150) NULL,
  sku_code VARCHAR(60) NOT NULL UNIQUE,
  purchase_price DECIMAL(10,2) NOT NULL,
  sale_price DECIMAL(10,2) NOT NULL,
  discount_percent DECIMAL(5,2) DEFAULT 0,
  expiry_date DATE NOT NULL,
  available_quantity INT NOT NULL DEFAULT 0,
  min_stock_alert INT NOT NULL DEFAULT 10,
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, created_by_role VARCHAR(20) NULL,
  updated_by INT NULL, updated_by_role VARCHAR(20) NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CHECK (available_quantity >= 0),
  CHECK (purchase_price >= 0 AND sale_price >= 0),
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id),
  FOREIGN KEY (category_id) REFERENCES tbl_medicine_categories(category_id)
);

CREATE TABLE IF NOT EXISTS tbl_stock_movements (
  movement_id INT AUTO_INCREMENT PRIMARY KEY,
  hospital_id INT NOT NULL,
  medicine_id INT NOT NULL,
  movement_type ENUM('OPENING','STOCK_IN','ADJUSTMENT','DISPENSE','REFUND_RETURN') NOT NULL,
  quantity INT NOT NULL,
  balance_after INT NOT NULL,
  reference_type VARCHAR(30) NULL,
  reference_id INT NULL,
  note VARCHAR(500) NULL,
  created_by INT NULL, created_by_role VARCHAR(20) NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (medicine_id) REFERENCES tbl_medicines(medicine_id)
);

CREATE TABLE IF NOT EXISTS tbl_prescriptions (
  prescription_id INT AUTO_INCREMENT PRIMARY KEY,
  prescription_no VARCHAR(30) NOT NULL UNIQUE,
  hospital_id INT NOT NULL,
  patient_id INT NOT NULL,
  doctor_id INT NOT NULL,
  appointment_id INT NULL,
  admission_id INT NULL,
  consultation_id INT NULL,
  prescription_status ENUM('DRAFT','ACTIVE','PARTIALLY_DISPENSED','DISPENSED','CANCELLED') DEFAULT 'ACTIVE',
  pharmacy_status ENUM('NOT_ARRIVED','COMPLETED','OUTSIDE_PHARMACY') DEFAULT 'NOT_ARRIVED',
  notes TEXT NULL,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id),
  FOREIGN KEY (patient_id) REFERENCES tbl_patients(patient_id),
  FOREIGN KEY (doctor_id) REFERENCES tbl_doctors(doctor_id),
  FOREIGN KEY (consultation_id) REFERENCES tbl_consultations(consultation_id)
);

CREATE TABLE IF NOT EXISTS tbl_prescription_items (
  prescription_item_id INT AUTO_INCREMENT PRIMARY KEY,
  prescription_id INT NOT NULL,
  medicine_id INT NOT NULL,
  dosage VARCHAR(60) NULL,
  frequency VARCHAR(40) NOT NULL,
  duration_days INT NOT NULL,
  meal_timing ENUM('BEFORE_MEAL','AFTER_MEAL') NOT NULL,
  quantity INT NOT NULL,
  dispensed_quantity INT NOT NULL DEFAULT 0,
  instructions VARCHAR(500) NULL,
  CHECK (quantity > 0),
  UNIQUE KEY uq_rx_med (prescription_id, medicine_id),
  FOREIGN KEY (prescription_id) REFERENCES tbl_prescriptions(prescription_id),
  FOREIGN KEY (medicine_id) REFERENCES tbl_medicines(medicine_id)
);

CREATE TABLE IF NOT EXISTS tbl_pharmacy_bills (
  bill_id INT AUTO_INCREMENT PRIMARY KEY,
  bill_no VARCHAR(30) NOT NULL UNIQUE,
  hospital_id INT NOT NULL,
  prescription_id INT NOT NULL,
  patient_id INT NOT NULL,
  subtotal DECIMAL(12,2) NOT NULL,
  discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  gst_rate DECIMAL(5,2) NOT NULL DEFAULT 12.00,
  gst_amount DECIMAL(12,2) NOT NULL,
  total_amount DECIMAL(12,2) NOT NULL,
  payment_mode ENUM('CASH','UPI','CARD') NULL,
  payment_status ENUM('PENDING','COMPLETED','FAILED','REFUNDED') DEFAULT 'PENDING',
  payment_reference VARCHAR(120) NULL,
  paid_at DATETIME NULL,
  dispense_status ENUM('PENDING','DISPENSED','PARTIALLY_DISPENSED') DEFAULT 'PENDING',
  bill_status ENUM('NOT_ARRIVED','PENDING','COMPLETED','CANCELLED','REFUNDED') DEFAULT 'PENDING',
  dispensed_by INT NULL,
  dispensed_at DATETIME NULL,
  refunded_at DATETIME NULL, refund_reason VARCHAR(500) NULL,
  invoice_sent TINYINT(1) DEFAULT 0,
  created_by INT NULL, created_by_role VARCHAR(20) NULL,
  updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  -- one live bill per prescription (failed/refunded/cancelled bills release it)
  active_lock TINYINT GENERATED ALWAYS AS (IF(payment_status IN ('FAILED','REFUNDED') OR bill_status = 'CANCELLED', NULL, 1)) STORED,
  UNIQUE KEY uq_rx_bill (prescription_id, active_lock),
  CHECK (subtotal >= 0 AND gst_amount >= 0 AND total_amount >= 0),
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id),
  FOREIGN KEY (prescription_id) REFERENCES tbl_prescriptions(prescription_id),
  FOREIGN KEY (patient_id) REFERENCES tbl_patients(patient_id)
);

CREATE TABLE IF NOT EXISTS tbl_pharmacy_bill_items (
  bill_item_id INT AUTO_INCREMENT PRIMARY KEY,
  bill_id INT NOT NULL,
  prescription_item_id INT NOT NULL,
  medicine_id INT NOT NULL,
  quantity INT NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  discount_percent DECIMAL(5,2) DEFAULT 0,
  line_total DECIMAL(12,2) NOT NULL,
  dispensed_quantity INT NOT NULL DEFAULT 0,
  CHECK (quantity > 0 AND unit_price >= 0),
  UNIQUE KEY uq_bill_med (bill_id, medicine_id),
  FOREIGN KEY (bill_id) REFERENCES tbl_pharmacy_bills(bill_id),
  FOREIGN KEY (medicine_id) REFERENCES tbl_medicines(medicine_id),
  FOREIGN KEY (prescription_item_id) REFERENCES tbl_prescription_items(prescription_item_id)
);

CREATE TABLE IF NOT EXISTS tbl_master_lab_test (
  master_lab_test_id INT AUTO_INCREMENT PRIMARY KEY,
  test_name VARCHAR(150) NOT NULL UNIQUE,
  test_code VARCHAR(30) NULL UNIQUE,
  sample_type VARCHAR(60) NULL,
  description VARCHAR(500) NULL,
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tbl_hospital_lab_test (
  hospital_lab_test_id INT AUTO_INCREMENT PRIMARY KEY,
  hospital_id INT NOT NULL,
  master_lab_test_id INT NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  turnaround_hours INT DEFAULT 24,
  status_flag TINYINT(1) DEFAULT 1,
  created_by INT NULL, updated_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_hosp_test (hospital_id, master_lab_test_id),
  CHECK (price > 0),
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id),
  FOREIGN KEY (master_lab_test_id) REFERENCES tbl_master_lab_test(master_lab_test_id)
);

CREATE TABLE IF NOT EXISTS tbl_lab_tests (
  lab_test_id INT AUTO_INCREMENT PRIMARY KEY,
  hospital_id INT NOT NULL,
  hospital_lab_test_id INT NOT NULL,
  appointment_id INT NULL,
  admission_id INT NULL,
  consultation_id INT NULL,
  patient_id INT NOT NULL,
  doctor_id INT NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  test_status ENUM('PENDING','SAMPLE_COLLECTED','REPORTED','CANCELLED') DEFAULT 'PENDING',
  payment_status ENUM('UNPAID','PAID') DEFAULT 'UNPAID',
  payment_mode ENUM('CASH','UPI','CARD') NULL,
  paid_at DATETIME NULL,
  notes VARCHAR(500) NULL,
  created_by INT NULL, updated_by INT NULL, updated_by_role VARCHAR(20) NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_appt_test (appointment_id, hospital_lab_test_id),
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id),
  FOREIGN KEY (hospital_lab_test_id) REFERENCES tbl_hospital_lab_test(hospital_lab_test_id),
  FOREIGN KEY (patient_id) REFERENCES tbl_patients(patient_id),
  FOREIGN KEY (doctor_id) REFERENCES tbl_doctors(doctor_id)
);

CREATE TABLE IF NOT EXISTS tbl_lab_reports (
  lab_report_id INT AUTO_INCREMENT PRIMARY KEY,
  lab_test_id INT NOT NULL UNIQUE,
  hospital_id INT NOT NULL,
  file_path VARCHAR(500) NOT NULL,
  original_name VARCHAR(255) NULL,
  mime_type VARCHAR(100) NULL,
  file_size INT NULL,
  result_summary TEXT NULL,
  uploaded_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (lab_test_id) REFERENCES tbl_lab_tests(lab_test_id)
);

CREATE TABLE IF NOT EXISTS tbl_consultation_bills (
  consultation_bill_id INT AUTO_INCREMENT PRIMARY KEY,
  bill_no VARCHAR(30) NOT NULL UNIQUE,
  hospital_id INT NOT NULL,
  appointment_id INT NOT NULL,
  patient_id INT NOT NULL,
  doctor_id INT NOT NULL,
  consultation_fee DECIMAL(10,2) NOT NULL,
  payment_method ENUM('CASH','UPI') NOT NULL,
  payment_status ENUM('PENDING','COMPLETED','CANCELLED') DEFAULT 'PENDING',
  payment_reference VARCHAR(120) NULL,
  paid_at DATETIME NULL,
  received_by INT NULL, received_by_role VARCHAR(20) NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  active_lock TINYINT GENERATED ALWAYS AS (IF(payment_status = 'CANCELLED', NULL, 1)) STORED,
  UNIQUE KEY uq_appt_bill (appointment_id, active_lock),
  CHECK (consultation_fee > 0),
  FOREIGN KEY (hospital_id) REFERENCES tbl_hospitals(hospital_id),
  FOREIGN KEY (appointment_id) REFERENCES tbl_appointments(appointment_id),
  FOREIGN KEY (patient_id) REFERENCES tbl_patients(patient_id),
  FOREIGN KEY (doctor_id) REFERENCES tbl_doctors(doctor_id)
);

CREATE TABLE IF NOT EXISTS tbl_notifications (
  notification_id INT AUTO_INCREMENT PRIMARY KEY,
  user_role VARCHAR(20) NOT NULL,
  user_id INT NOT NULL,
  hospital_id INT NULL,
  title VARCHAR(200) NOT NULL,
  message VARCHAR(1000) NOT NULL,
  link VARCHAR(255) NULL,
  is_read TINYINT(1) DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  KEY idx_user (user_role, user_id, is_read)
);

CREATE TABLE IF NOT EXISTS tbl_email_logs (
  email_log_id INT AUTO_INCREMENT PRIMARY KEY,
  hospital_id INT NULL,
  to_email VARCHAR(150) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  template VARCHAR(60) NULL,
  status ENUM('SENT','OUTBOX','FAILED','SKIPPED') NOT NULL,
  file_name VARCHAR(255) NULL,
  error VARCHAR(1000) NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  KEY idx_email_hospital (hospital_id, created_at)
);

CREATE TABLE IF NOT EXISTS tbl_sms_logs (
  sms_log_id INT AUTO_INCREMENT PRIMARY KEY,
  hospital_id INT NULL,
  patient_id INT NULL,
  to_mobile VARCHAR(20) NOT NULL,
  template VARCHAR(60) NULL,
  message VARCHAR(1000) NOT NULL,
  status ENUM('SENT','OUTBOX','FAILED','SKIPPED') NOT NULL,
  provider_ref VARCHAR(64) NULL,
  error VARCHAR(1000) NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  KEY idx_sms_patient (patient_id, created_at),
  KEY idx_sms_hospital (hospital_id, created_at)
);

SET FOREIGN_KEY_CHECKS = 1;
