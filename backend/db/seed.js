require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const bcrypt = require('bcryptjs');
const { pool, query, one } = require('../src/config/db');

const DEPARTMENTS = [
  ['Cardiology', 'Heart and blood vessel care'], ['Physiotherapy', 'Physical rehabilitation and therapy'], ['Neurology', 'Brain, spine and nervous system'],
  ['Orthopedics', 'Bones, joints and muscles'], ['Pediatrics', 'Medical care for infants and children'], ['Gynecology', "Women's reproductive health"],
  ['Radiology', 'Medical imaging and diagnostics'], ['Oncology', 'Cancer diagnosis and treatment'], ['Dermatology', 'Skin, hair and nail care'],
  ['General Medicine', 'Primary adult medical care'], ['General Surgery', 'Surgical treatment of common conditions'], ['Pulmonology', 'Lungs and respiratory system'],
  ['Urology', 'Urinary tract and male reproductive health'], ['Nephrology', 'Kidney care'], ['Gastroenterology', 'Digestive system'], ['ENT', 'Ear, nose and throat'],
  ['Ophthalmology', 'Eye care'], ['Dentistry', 'Dental and oral health'], ['Psychiatry', 'Mental health'], ['Emergency Medicine', '24x7 emergency and trauma care'],
];
const DESIGNATIONS = [
  ['Senior Consultant', 'DOCTOR'], ['Junior Consultant', 'DOCTOR'], ['Senior Doctor', 'DOCTOR'], ['Junior Doctor', 'DOCTOR'], ['Resident Doctor', 'DOCTOR'], ['Surgeon', 'DOCTOR'],
  ['Receptionist', 'STAFF'], ['Front Desk Executive', 'STAFF'], ['Nurse', 'STAFF'], ['Pharmacist', 'STAFF'], ['Laboratory Technician', 'STAFF'], ['Accountant', 'STAFF'], ['Ward Assistant', 'STAFF'],
];
const LOCATIONS = {
  India: {
    Gujarat: [['Ahmedabad', '380001'], ['Surat', '395003'], ['Vadodara', '390001'], ['Rajkot', '360001'], ['Gandhinagar', '382010']],
    Maharashtra: [['Mumbai', '400001'], ['Pune', '411001'], ['Nagpur', '440001']],
    Karnataka: [['Bengaluru', '560001'], ['Mysuru', '570001']],
    Delhi: [['New Delhi', '110001']],
    'Tamil Nadu': [['Chennai', '600001'], ['Coimbatore', '641001']],
    Rajasthan: [['Jaipur', '302001'], ['Udaipur', '313001']],
  },
};
const LAB_TESTS = [
  ['Complete Blood Count (CBC)', 'CBC', 'Blood'], ['Liver Function Test (LFT)', 'LFT', 'Blood'], ['Kidney Function Test (KFT)', 'KFT', 'Blood'], ['Lipid Profile', 'LIPID', 'Blood'],
  ['Fasting Blood Sugar', 'FBS', 'Blood'], ['HbA1c', 'HBA1C', 'Blood'], ['Thyroid Profile (T3, T4, TSH)', 'THY', 'Blood'], ['Urine Routine', 'URINE', 'Urine'],
  ['Chest X-Ray', 'CXR', 'Imaging'], ['ECG', 'ECG', 'Cardiac'], ['2D Echo', 'ECHO', 'Cardiac'], ['MRI Brain', 'MRIB', 'Imaging'], ['CT Scan Abdomen', 'CTA', 'Imaging'], ['Vitamin D', 'VITD', 'Blood'],
];
const MED_CATEGORIES = [
  ['Analgesics', 'Pain relief medicines', 'MedSupply Pvt Ltd', 'orders@medsupply.example', '9876500001', 'Ahmedabad'],
  ['Antibiotics', 'Bacterial infection treatment', 'PharmaLink Distributors', 'sales@pharmalink.example', '9876500002', 'Mumbai'],
  ['Antacids', 'Acidity and digestion', 'MedSupply Pvt Ltd', 'orders@medsupply.example', '9876500001', 'Ahmedabad'],
  ['Antihistamines', 'Allergy relief', 'CareMed Wholesale', 'info@caremed.example', '9876500003', 'Pune'],
  ['Vitamins & Supplements', 'Nutritional supplements', 'NutriHealth Ltd', 'b2b@nutrihealth.example', '9876500004', 'Bengaluru'],
  ['Cardiac', 'Heart and blood pressure medicines', 'CardioPharm', 'sales@cardiopharm.example', '9876500005', 'Delhi'],
  ['Antidiabetic', 'Diabetes management', 'PharmaLink Distributors', 'sales@pharmalink.example', '9876500002', 'Mumbai'],
];

const hash = (p) => bcrypt.hash(p, 10);
const ins = async (sql, p) => (await query(sql, p)).insertId;
const future = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };

async function seedMasters() {
  for (const [i, r] of ['Super Admin', 'Hospital Admin', 'Doctor', 'Staff', 'Patient'].entries()) await query('INSERT IGNORE INTO tbl_roles (role_id, role_name) VALUES (?,?)', [i + 1, r]);
  if (!(await one('SELECT 1 x FROM tbl_super_admin LIMIT 1'))) {
    await query('INSERT INTO tbl_super_admin (full_name,email,mobile_number,password_hash,is_temporary_password,role_id) VALUES (?,?,?,?,0,1)',
      ['Platform Super Admin', 'superadmin@hms.local', '9000000000', await hash('SuperAdmin@123')]);
  }
  for (const [country, states] of Object.entries(LOCATIONS)) {
    await query('INSERT IGNORE INTO tbl_countries (country_name) VALUES (?)', [country]);
    const c = await one('SELECT country_id FROM tbl_countries WHERE country_name=?', [country]);
    for (const [state, cities] of Object.entries(states)) {
      await query('INSERT IGNORE INTO tbl_states (country_id, state_name) VALUES (?,?)', [c.country_id, state]);
      const s = await one('SELECT state_id FROM tbl_states WHERE country_id=? AND state_name=?', [c.country_id, state]);
      for (const [city, pin] of cities) await query('INSERT IGNORE INTO tbl_cities (state_id, city_name, pincode) VALUES (?,?,?)', [s.state_id, city, pin]);
    }
  }
  for (const [n, d] of DEPARTMENTS) await query('INSERT IGNORE INTO tbl_department_master (department_name, description, created_by) VALUES (?,?,1)', [n, d]);
  for (const [n, a] of DESIGNATIONS) await query('INSERT IGNORE INTO tbl_designation_master (designation_name, applies_to, created_by) VALUES (?,?,1)', [n, a]);
  for (const [n, c, s] of LAB_TESTS) await query('INSERT IGNORE INTO tbl_master_lab_test (test_name, test_code, sample_type, created_by) VALUES (?,?,?,1)', [n, c, s]);
  for (const c of MED_CATEGORIES) {
    if (!(await one('SELECT 1 x FROM tbl_medicine_categories WHERE hospital_id IS NULL AND category_name=?', [c[0]]))) {
      await query("INSERT INTO tbl_medicine_categories (category_name,description,supplier_name,supplier_email,supplier_phone,supplier_address,created_by,created_by_role) VALUES (?,?,?,?,?,?,1,'SUPER_ADMIN')", c);
    }
  }
  console.log('Masters seeded');
}

const loc = (city) => one(`SELECT c.city_id, c.pincode, s.state_id, s.country_id FROM tbl_cities c JOIN tbl_states s ON s.state_id=c.state_id WHERE c.city_name=?`, [city]);
const dm = async (name) => (await one('SELECT department_master_id FROM tbl_department_master WHERE department_name=?', [name])).department_master_id;
const des = async (name) => (await one('SELECT designation_master_id FROM tbl_designation_master WHERE designation_name=?', [name])).designation_master_id;
const WH = { mon: '09:00-21:00', tue: '09:00-21:00', wed: '09:00-21:00', thu: '09:00-21:00', fri: '09:00-21:00', sat: '09:00-18:00', sun: 'Emergency only' };

async function seedHospital(cfg) {
  if (await one('SELECT 1 x FROM tbl_admin WHERE email=?', [cfg.admin.email])) { console.log(`${cfg.name} already exists – skipped`); return; }
  const l = await loc(cfg.city);
  const adminId = await ins('INSERT INTO tbl_admin (full_name,email,mobile_number,password_hash,is_temporary_password,role_id,created_by) VALUES (?,?,?,?,0,2,1)',
    [cfg.admin.name, cfg.admin.email, cfg.admin.mobile, await hash('Admin@123')]);
  const hid = await ins(`INSERT INTO tbl_hospitals (admin_id,hospital_name,hospital_address,pincode,city_id,state_id,country_id,contact_number,admin_name,admin_email,upi_id,working_hours,hospital_images,description,created_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`, [adminId, cfg.name, cfg.address, l.pincode, l.city_id, l.state_id, l.country_id, cfg.phone, cfg.admin.name, cfg.admin.email, cfg.upi, JSON.stringify(WH), '[]', cfg.description]);
  const dept = {};
  for (const d of cfg.departments) dept[d] = await ins('INSERT INTO tbl_departments (admin_id,hospital_id,department_master_id,created_by) VALUES (?,?,?,?)', [adminId, hid, await dm(d), adminId]);
  for (const doc of cfg.doctors) {
    const id = await ins(`INSERT INTO tbl_doctors (doctor_name,email,mobile_number,password_hash,is_temporary_password,role_id,hospital_id,years_of_experience,department_id,designation_id,
      medical_licence_number,languages_spoken,blood_group,gender,bio,education,consultation_charges,city_id,state_id,country_id,created_by) VALUES (?,?,?,?,0,3,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [doc.name, doc.email, doc.mobile, await hash('Doctor@123'), hid, doc.exp, dept[doc.dept], await des(doc.designation), doc.licence, JSON.stringify(['English', 'Hindi', 'Gujarati']),
      'B+', doc.gender, doc.bio, JSON.stringify([{ degree: 'MBBS', institute: 'B.J. Medical College', year: 2008 }, { degree: doc.pg, institute: 'AIIMS', year: 2012 }]),
      JSON.stringify({ VISIT_HOSPITAL: doc.fee, ONLINE_CONSULTATION: doc.fee - 100, OTHERS: doc.fee }), l.city_id, l.state_id, l.country_id, adminId]);
    for (let d = 1; d <= 6; d++) {
      await query('INSERT INTO tbl_doctor_schedules (doctor_id,hospital_id,day_of_week,start_time,end_time) VALUES (?,?,?,?,?)', [id, hid, d, '09:00', '13:00']);
      await query('INSERT INTO tbl_doctor_schedules (doctor_id,hospital_id,day_of_week,start_time,end_time) VALUES (?,?,?,?,?)', [id, hid, d, '16:00', '20:00']);
    }
  }
  for (const s of cfg.staff) {
    await query(`INSERT INTO tbl_staffs (hospital_id,full_name,email,mobile_number,password_hash,is_temporary_password,role_id,gender,department_id,designation_id,shift_timing,employment_type,city_id,state_id,country_id,created_by)
      VALUES (?,?,?,?,?,0,4,?,?,?,?,'Full-Time',?,?,?,?)`, [hid, s.name, s.email, s.mobile, await hash('Staff@123'), s.gender, dept[s.dept], await des(s.designation), s.shift, l.city_id, l.state_id, l.country_id, adminId]);
  }
  
  for (const [code, price] of cfg.labs) {
    const m = await one('SELECT master_lab_test_id FROM tbl_master_lab_test WHERE test_code=?', [code]);
    await query('INSERT INTO tbl_hospital_lab_test (hospital_id,master_lab_test_id,price,created_by) VALUES (?,?,?,?)', [hid, m.master_lab_test_id, price, adminId]);
  }
  
  for (const w of cfg.wards) {
    const wid = await ins('INSERT INTO tbl_wards (hospital_id,department_id,ward_name,ward_code,created_by) VALUES (?,?,?,?,?)', [hid, dept[w.dept], w.name, w.code, adminId]);
    for (let i = 1; i <= w.beds; i++) await query('INSERT INTO tbl_beds (hospital_id,department_id,ward_id,bed_number,created_by) VALUES (?,?,?,?,?)', [hid, dept[w.dept], wid, `${w.code}-${String(i).padStart(2, '0')}`, adminId]);
  }
  
  for (const m of cfg.medicines) {
    const c = await one('SELECT category_id FROM tbl_medicine_categories WHERE hospital_id IS NULL AND category_name=?', [m.cat]);
    const id = await ins(`INSERT INTO tbl_medicines (hospital_id,category_id,medicine_name,dosage,generic_name,sku_code,purchase_price,sale_price,discount_percent,expiry_date,available_quantity,min_stock_alert,created_by,created_by_role)
      VALUES (?,?,?,?,?,?,?,?,0,?,?,?,?,'ADMIN')`, [hid, c.category_id, m.name, m.dosage, m.generic, `${cfg.sku}-${m.sku}`, m.buy, m.sell, future(m.expDays), m.qty, m.min, adminId]);
    await query("INSERT INTO tbl_stock_movements (hospital_id,medicine_id,movement_type,quantity,balance_after,note,created_by,created_by_role) VALUES (?,?,'OPENING',?,?,'Opening stock',?,'ADMIN')", [hid, id, m.qty, m.qty, adminId]);
  }
  console.log(`Demo hospital created: ${cfg.name}`);
}

const MEDS = [
  { name: 'Paracetamol 500mg', dosage: '500 mg', generic: 'Paracetamol', cat: 'Analgesics', sku: 'PCM500', buy: 60, sell: 100, qty: 500, min: 50, expDays: 400 },
  { name: 'Ibuprofen 400mg', dosage: '400 mg', generic: 'Ibuprofen', cat: 'Analgesics', sku: 'IBU400', buy: 40, sell: 75, qty: 300, min: 40, expDays: 300 },
  { name: 'Amoxicillin 500mg', dosage: '500 mg', generic: 'Amoxicillin', cat: 'Antibiotics', sku: 'AMX500', buy: 90, sell: 150, qty: 200, min: 30, expDays: 365 },
  { name: 'Azithromycin 500mg', dosage: '500 mg', generic: 'Azithromycin', cat: 'Antibiotics', sku: 'AZI500', buy: 110, sell: 180, qty: 8, min: 20, expDays: 365 },
  { name: 'Pantoprazole 40mg', dosage: '40 mg', generic: 'Pantoprazole', cat: 'Antacids', sku: 'PAN40', buy: 55, sell: 95, qty: 250, min: 30, expDays: 500 },
  { name: 'Cetirizine 10mg', dosage: '10 mg', generic: 'Cetirizine', cat: 'Antihistamines', sku: 'CET10', buy: 15, sell: 35, qty: 400, min: 40, expDays: 600 },
  { name: 'Vitamin D3 60K', dosage: '60000 IU', generic: 'Cholecalciferol', cat: 'Vitamins & Supplements', sku: 'VITD60', buy: 80, sell: 130, qty: 150, min: 20, expDays: 450 },
  { name: 'Atorvastatin 10mg', dosage: '10 mg', generic: 'Atorvastatin', cat: 'Cardiac', sku: 'ATV10', buy: 70, sell: 120, qty: 180, min: 25, expDays: 420 },
  { name: 'Amlodipine 5mg', dosage: '5 mg', generic: 'Amlodipine', cat: 'Cardiac', sku: 'AML5', buy: 30, sell: 60, qty: 220, min: 25, expDays: 420 },
  { name: 'Metformin 500mg', dosage: '500 mg', generic: 'Metformin', cat: 'Antidiabetic', sku: 'MET500', buy: 25, sell: 50, qty: 350, min: 40, expDays: 480 },
  { name: 'Old Cough Syrup (expired demo)', dosage: '100 ml', generic: 'Dextromethorphan', cat: 'Antihistamines', sku: 'CSEXP', buy: 50, sell: 90, qty: 40, min: 5, expDays: -10 },
];

async function seedDemo() {
  await seedHospital({
    name: 'CityCare Multispeciality Hospital', city: 'Ahmedabad', address: '12, CG Road, Navrangpura, Ahmedabad', phone: '07926400001', upi: 'citycare@okaxis', sku: 'CC',
    description: 'A 200-bed multispeciality hospital offering 24x7 emergency, cardiac and pediatric care.',
    admin: { name: 'Ravi Mehta', email: 'admin@citycare.local', mobile: '9811111111' },
    departments: ['Cardiology', 'Pediatrics', 'ENT', 'General Medicine', 'Physiotherapy'],
    doctors: [
      { name: 'Dr. Amit Shah', email: 'amit@citycare.local', mobile: '9822222221', dept: 'Cardiology', designation: 'Senior Consultant', licence: 'GMC-CARD-1001', exp: 15, gender: 'Male', pg: 'MD (Cardiology)', fee: 800, bio: 'Interventional cardiologist with 15 years of experience.' },
      { name: 'Dr. Neha Patel', email: 'neha@citycare.local', mobile: '9822222222', dept: 'Pediatrics', designation: 'Junior Consultant', licence: 'GMC-PED-1002', exp: 8, gender: 'Female', pg: 'MD (Pediatrics)', fee: 600, bio: 'Pediatrician focused on newborn and child wellness.' },
      { name: 'Dr. Rahul Verma', email: 'rahul@citycare.local', mobile: '9822222223', dept: 'General Medicine', designation: 'Senior Doctor', licence: 'GMC-GM-1003', exp: 11, gender: 'Male', pg: 'MD (Medicine)', fee: 500, bio: 'Physician for fever, diabetes, BP and general health.' },
    ],
    staff: [
      { name: 'Pooja Desai', email: 'reception@citycare.local', mobile: '9833333331', dept: 'General Medicine', designation: 'Receptionist', shift: '08:00-16:00', gender: 'Female' },
      { name: 'Kiran Joshi', email: 'pharmacy@citycare.local', mobile: '9833333332', dept: 'General Medicine', designation: 'Pharmacist', shift: '09:00-21:00', gender: 'Male' },
      { name: 'Sneha Rao', email: 'lab@citycare.local', mobile: '9833333333', dept: 'General Medicine', designation: 'Laboratory Technician', shift: '08:00-20:00', gender: 'Female' },
      { name: 'Meera Nair', email: 'nurse@citycare.local', mobile: '9833333334', dept: 'Cardiology', designation: 'Nurse', shift: '20:00-08:00', gender: 'Female' },
    ],
    labs: [['CBC', 350], ['LFT', 700], ['KFT', 650], ['LIPID', 600], ['FBS', 120], ['HBA1C', 450], ['ECG', 300], ['ECHO', 1800], ['CXR', 500]],
    wards: [{ dept: 'Cardiology', name: 'CCU Ward', code: 'CCU', beds: 10 }, { dept: 'Cardiology', name: 'General Cardiology Ward', code: 'GCW', beds: 10 }, { dept: 'Physiotherapy', name: 'Physiotherapy Ward', code: 'PHY', beds: 5 }, { dept: 'Pediatrics', name: 'Pediatric Ward', code: 'PED', beds: 8 }],
    medicines: MEDS,
  });
  await seedHospital({
    name: 'Sunrise Hospital', city: 'Surat', address: '45, Ring Road, Athwa, Surat', phone: '02612400002', upi: 'sunrise@okicici', sku: 'SR',
    description: 'Community hospital known for orthopedic and neuro care.',
    admin: { name: 'Anita Sharma', email: 'admin@sunrise.local', mobile: '9844444444' },
    departments: ['Cardiology', 'Orthopedics', 'Neurology'],
    doctors: [
      { name: 'Dr. Karan Malhotra', email: 'karan@sunrise.local', mobile: '9855555551', dept: 'Orthopedics', designation: 'Senior Consultant', licence: 'GMC-ORTH-2001', exp: 18, gender: 'Male', pg: 'MS (Ortho)', fee: 900, bio: 'Joint replacement and sports injury specialist.' },
      { name: 'Dr. Priya Iyer', email: 'priya@sunrise.local', mobile: '9855555552', dept: 'Neurology', designation: 'Junior Consultant', licence: 'GMC-NEU-2002', exp: 7, gender: 'Female', pg: 'DM (Neurology)', fee: 1000, bio: 'Neurologist treating migraine, epilepsy and stroke.' },
    ],
    staff: [{ name: 'Vikas Gupta', email: 'reception@sunrise.local', mobile: '9866666661', dept: 'Orthopedics', designation: 'Front Desk Executive', shift: '09:00-17:00', gender: 'Male' }],
    labs: [['CBC', 300], ['CXR', 450], ['MRIB', 6500]],
    wards: [{ dept: 'Cardiology', name: 'Ward 1', code: 'W1', beds: 15 }, { dept: 'Orthopedics', name: 'Ortho Ward', code: 'ORT', beds: 8 }],
    medicines: MEDS.slice(0, 5),
  });
  if (!(await one('SELECT 1 x FROM tbl_patients WHERE email=?', ['patient@demo.local']))) {
    const l = await loc('Ahmedabad');
    await query(`INSERT INTO tbl_patients (full_name,email,mobile_number,password_hash,is_email_verified,profile_completed,role_id,date_of_birth,gender,blood_group,address_line1,pincode,city_id,state_id,country_id,
      emergency_contact_name,emergency_contact_number,allergies,notification_preferences) VALUES (?,?,?,?,1,1,5,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ['Rohan Kumar', 'patient@demo.local', '9877777777', await hash('Patient@123'), '1992-05-14', 'Male', 'O+', '22, Satellite Road', l.pincode, l.city_id, l.state_id, l.country_id,
      'Sunita Kumar', '9877777778', 'Penicillin', JSON.stringify({ email: true, appointment_reminders: true, sms: false })]);
    console.log('Demo patient created');
  }
}

(async () => {
  await seedMasters();
  if (!process.argv.includes('--no-demo')) await seedDemo();
  await pool.end();
  console.log('Seed complete');
})().catch(async (e) => { console.error(e); await pool.end(); process.exit(1); });
