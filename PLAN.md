# Hospital Management System — Build Plan

Source requirements: `C:\hospital\Nandha Parth.txt` and `C:\hospital\Hospital Management Document 2.pdf`.

## 1. Stack & layout

| Part | Tech | Port |
|---|---|---|
| Backend API | Node 22 + Express, mysql2, JWT, bcrypt, multer, nodemailer, node-cron | **5000** |
| Patient website (public UI, not a panel) | React + Vite + Ant Design (light theme) | **3000** |
| Super Admin panel | same codebase, `--mode superadmin` | **3001** |
| Hospital Admin panel | `--mode admin` | **3002** |
| Doctor panel | `--mode doctor` | **3003** |
| Staff panel | `--mode staff` | **3004** |
| Database | MySQL 8, database `hms_db` | 3306 |

```
hms/
  backend/   src/{config,middleware,routes,services,jobs,utils}, db/schema.sql, db/seed.js
  frontend/  src/{shared,panels/{superadmin,admin,doctor,staff},patient}
```
One frontend codebase, five dev servers on five ports, so each panel has its own origin and its own login session.

## 2. Roles & access (enforced in the API, not only by hiding menus)
- **Super Admin**: hospitals (creates the hospital and its admin, sends a temp-password email), activate/deactivate hospitals, masters (Department, Designation, Country/State/City, Master Lab Tests, global Medicine Categories), platform statistics.
- **Hospital Admin** (own hospital only): select departments from the master list, doctors, staff, doctor schedules, wards/beds, medicine categories/medicines/stock, hospital lab tests and prices, view all appointments/patients/bills, reports, hospital profile.
- **Doctor**: only their own appointments; confirm/reject (within 4h), start/complete consultation, admit, inpatient daily rounds, prescriptions, lab test orders, follow-ups, patient history.
- **Staff** (permissions by designation):
  - Receptionist/Front Desk: register walk-in patients, book/reschedule/cancel appointments, In Waiting check-in, cash consultation payment.
  - Pharmacist: medicines/stock, pharmacy prescriptions, billing, dispensing, refunds, transactions.
  - Lab Technician: pending lab tests, report upload, lab payment status.
  - Nurse/others: view appointments, patients, queue, admissions.
- **Patient**: register (OTP email verification, optional Google sign-in), complete profile (required before booking), search hospitals/departments/doctors, book/reschedule/cancel appointments, bills and payments, prescriptions, lab reports, treatment history, notification preferences.

First login with a temporary password: the API blocks everything except change-password until the password is changed.

## 3. Database (tables from the docs, plus the required supporting tables)
roles, super_admin, admin, hospitals, countries, states, cities, department_master, departments, designation_master,
doctors, doctor_schedules, staffs, patients, appointments, appointment_status_history, follow_ups,
consultations (daily consultation / inpatient rounds), admissions, wards, beds, bed_assignments,
medicine_categories, medicines, stock_movements, prescriptions, prescription_items, pharmacy_bills, pharmacy_bill_items,
master_lab_test, hospital_lab_test, lab_tests, lab_reports, consultation_bills, notifications, email_logs.

Rules enforced in the database: unique emails, mobiles, license numbers and SKUs; one department per (hospital, master); one active booking per (doctor, date, time)
through a generated-column unique index; one active bed occupancy per bed and per admission; one report per lab test; unique bill numbers.

## 4. Appointment rules (as you confirmed)
- Booking: future date/time only, within the next 3 months, on a free slot from the doctor's schedule, one patient per doctor slot. Status starts **PENDING**.
- **The doctor alone** can confirm, and only within 4h of booking. After 4h the system **auto-cancels** and emails the patient.
- Lifecycle: PENDING → CONFIRMED | REJECTED | CANCELLED; CONFIRMED → IN_WAITING (receptionist check-in) → IN_PROGRESS (automatically at the scheduled time, or the doctor starts it) → COMPLETED (only by submitting the consultation) | ADMITTED.
  The status dropdown shows only the valid next statuses. Once In Progress, only Admit or Complete is available.
- Reschedule: patient up to 10h before, staff up to 4h before, only while PENDING/CONFIRMED, new slot validated. Sends an email.
- Patient cancel: up to 4h before. Sends an email.
- Reminder email exactly 24h before (cron every minute) for CONFIRMED appointments.
- Doctor follow-up: saved in follow_ups **and** appointments (parent_appointment_id), status CONFIRMED, with an email. The patient can reschedule or cancel it.
- Visibility: a doctor sees only their own appointments. Admin/staff see all hospital appointments, filterable by doctor and patient.

## 5. Consultation flow (Complete → consultation form)
Mandatory clinical details (BP, temperature, SpO2, heart rate, chief complaint, diagnosis, clinical notes), lab tests from the hospital lab-test list,
prescriptions from in-stock active medicines (frequency, duration, before/after meal, quantity), and an optional follow-up date.
Submitting it marks the appointment COMPLETED and sends the completion email (plus the follow-up email if one was set).

## 6. Billing
- **Consultation bill**: doctor fee only. UPI: the patient pays to the hospital UPI/QR and enters a transaction ref, and the bill is COMPLETED. CASH: PENDING, hidden from the patient, until the receptionist marks it paid (then an email is sent).
- **Pharmacy**: prescription (DRAFT/ACTIVE/PARTIALLY_DISPENSED/DISPENSED/CANCELLED) → pharmacist validates (active, active category, not expired, stock) → bill (server-side price, subtotal, **12% GST**, total, unique bill no.) → payment CASH/UPI/CARD (PENDING/COMPLETED/FAILED/REFUNDED) → dispense in a DB transaction (stock movement, no negative stock, no double dispensing) → invoice email and print. "Outside pharmacy" option: no bill and no stock change.
- **Lab**: test priced per hospital, payment status PAID/UNPAID, report upload (PDF/JPG/PNG, max 5 MB).

## 7. Wards & beds
Wards under the hospital's selected departments, unique per hospital. Bed count auto-creates beds. Bed status Available/Occupied/Maintenance.
Assignments are kept with timestamps and history, discharge frees the bed, and an occupied bed can't go to maintenance. Every query is scoped by `hospital_id`.

## 8. Emails
Standard branded, responsive HTML template with an appointment details box (ID, date, time, doctor, hospital, department) and the "arrive 30 minutes early" note.
Sent for: account credentials (hospital admin, doctor, staff, walk-in patient), OTP, password reset, appointment booked/confirmed/rejected/cancelled/auto-cancelled/rescheduled/reminder/completed/follow-up, consultation payment, medicine purchase invoice.
Dev mode: emails are saved to `backend/outbox/` and viewable at `http://localhost:5000/dev/outbox`. Set SMTP_* in `.env` to send real emails.

## 9. Build order
1. Backend: schema, seed (demo hospital and users), auth, masters, hospitals, users, schedules, appointments and jobs, consultation, wards/beds/admissions, medicines/pharmacy, lab, billing, emails.
2. Frontend shared kit (light theme, layout, auth, API client, status tags, icon actions with tooltips).
3. Panels: Super Admin, Hospital Admin, Doctor, Staff, Patient website.
4. End-to-end smoke tests of the main flows. Run scripts and README.

## 10. Open assumptions (tell me if any are wrong)
- No real UPI/card payment gateway. UPI is "pay to the hospital QR/UPI ID and enter the transaction reference"; card is recorded at the counter.
- Push notifications: device tokens are stored, and notifications appear in the panels. No FCM.
- Google sign-in is enabled only when `GOOGLE_CLIENT_ID` is set.
- Rescheduling keeps the current status (Pending/Confirmed) and records the change in the status history.
