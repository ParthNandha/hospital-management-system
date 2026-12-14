# CareConnect HMS — Hospital Management System

Multi-tenant hospital platform: a **Super Admin** onboards hospitals; every hospital has its own **Admin**, **Doctor**, **Staff** panels, and patients use a public **Patient website**.
Built from `C:\hospital\Nandha Parth.txt` and `Hospital Management Document 2.pdf` (see `PLAN.md`).

| App | URL | Port |
|---|---|---|
| Backend API (Express + MySQL) | http://localhost:5000/api | 5000 |
| Patient website | http://localhost:3000 | 3000 |
| Super Admin panel | http://localhost:3001 | 3001 |
| Hospital Admin panel | http://localhost:3002 | 3002 |
| Doctor panel | http://localhost:3003 | 3003 |
| Staff panel | http://localhost:3004 | 3004 |
| Dev email outbox (all emails) | http://localhost:5000/dev/outbox | — |
| Dev SMS outbox (all SMS) | http://localhost:5000/dev/sms | — |

## Run it

Prerequisites: Node.js 20+ and MySQL 8 (already installed on this machine).

```bash
cd C:\hospital\hms
npm run install:all      # first time only
npm run db:setup         # creates database hms_db, tables, master data + demo data
npm start                # API + all 5 panels   (or double-click start-hms.bat)
```
- `npm run db:reset` drops and re-creates `hms_db` with fresh demo data.
- `npm run test:e2e` runs the API end-to-end test (93 checks) against a running API. It adds test records, so run `db:reset` afterwards for clean demo data.
- DB credentials, JWT secret, SMTP and business-rule hours live in `backend/.env` (template: `backend/.env.example`).

## Demo accounts

| Panel | Email | Password |
|---|---|---|
| Super Admin | superadmin@hms.local | SuperAdmin@123 |
| Hospital Admin – CityCare (Ahmedabad) | admin@citycare.local | Admin@123 |
| Hospital Admin – Sunrise (Surat) | admin@sunrise.local | Admin@123 |
| Doctor (Cardiology / Pediatrics / Gen. Medicine) | amit@ / neha@ / rahul@citycare.local | Doctor@123 |
| Staff – Receptionist | reception@citycare.local | Staff@123 |
| Staff – Pharmacist | pharmacy@citycare.local | Staff@123 |
| Staff – Lab Technician | lab@citycare.local | Staff@123 |
| Staff – Nurse | nurse@citycare.local | Staff@123 |
| Patient | patient@demo.local | Patient@123 |

Accounts created through the app (hospital admins, doctors, staff, walk-in patients) get a **temporary password by email** and must change it on first login.

## Email
With `SMTP_HOST` empty (the default), every email is saved as HTML in `backend/outbox/` and listed at **http://localhost:5000/dev/outbox**. To send real email, fill in `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM` in `backend/.env` (for Gmail use an App Password) and restart the API.

- Patients control emails in **My account → Notifications**: "Email notifications" off stops booking/status/bill/lab emails, "Appointment reminders" off stops the 24 h reminder. OTP, password and login-credential emails are always sent. Skipped emails are logged in `tbl_email_logs` with status SKIPPED; in-app notifications still appear.

## Communication logs (Hospital Admin)
Admin panel → **Communication Logs → Email Logs / SMS Logs** lists every email and SMS sent for that hospital only (patients, doctors, staff), with status (Sent / Dev outbox / Failed / Skipped and why), search and filters by status, type and date. Stored emails can be previewed; emails containing login credentials or OTP codes are never viewable.

## SMS
Patients opt in with **My account → Notifications → SMS notifications** (off by default). They then get a text for booking, confirmation, rejection, cancellation, auto-cancellation, reschedule, 24 h reminder (also follows the reminders switch), consultation complete, follow-up, bills/refunds, lab payment and lab report ready. 10-digit numbers are sent as +91.
With the Twilio settings in `backend/.env` empty (the default), messages are logged as OUTBOX and listed at **http://localhost:5000/dev/sms**. To send real SMS, set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM` (or `TWILIO_MESSAGING_SERVICE_SID`) and restart the API. Every attempt is logged in `tbl_sms_logs` and Hospital Admins see their own hospital's messages under **SMS Logs** (search, filter by status, type and date).

## Key rules implemented
- **Booking:** future dates/times only, at most 3 months ahead, from the doctor's weekly schedule. One patient per doctor slot, enforced by a DB unique index.
- **Appointment lifecycle:** PENDING → (doctor only, within 4 h) CONFIRMED → IN WAITING (receptionist check-in) → IN PROGRESS (automatic at the scheduled time, or the doctor starts it) → COMPLETED (only by submitting the consultation) or ADMITTED. A booking not confirmed within 4 h is **auto-cancelled** and the patient is emailed. A reminder email goes out exactly 24 h before (scheduler runs every minute).
- **Reschedule:** patient ≥10 h before, staff ≥4 h before, only while Pending/Confirmed, and only to a free slot. **Patient cancel:** ≥4 h before. Each sends an email.
- **Consultation:** mandatory clinical details, lab tests, prescriptions (only active, in-stock, non-expired medicines), and a follow-up that is saved in the follow-ups and appointments tables as CONFIRMED.
- **Consultation bill:** doctor fee only. UPI is COMPLETED at booking. Cash stays PENDING and hidden from the patient until the receptionist confirms payment.
- **Pharmacy:** prescription → bill (prices, subtotal, **12% GST** and total all calculated on the server) → payment CASH/UPI/CARD → dispense in a DB transaction (row locks, never negative stock, no double dispensing, movement history) → invoice email. Supports refunds and the "outside pharmacy" option (no bill, no stock change).
- **Lab:** master tests → hospital tests with price → doctor orders → payment recorded → staff upload report (blocked until paid) (PDF/JPG/PNG ≤5 MB, one per test). Reports are stored privately and served only to the patient or the hospital.
- **Wards & beds:** department-wise wards. Bed status is Available/Occupied/Maintenance. Occupancy is unique at the DB level. Admit, transfer and discharge history is kept.
- **Isolation:** every hospital-side query is scoped to the user's hospital. Roles and staff designations (Receptionist, Pharmacist, Lab, Nurse) are enforced in the API.

## Project layout
```
backend/   src/routes (REST API), src/services (appointment engine, pharmacy, mailer, notify), src/jobs (scheduler)
           db/schema.sql, db/init.js, db/seed.js, tests/e2e.js
frontend/  one Vite + React + antd codebase; `vite --mode <panel>` picks the panel and port
           src/shared (API, auth, theme, layout, login), src/modules (appointments, patients, billing, pharmacy, lab, wards),
           src/panels/{patient,superadmin,admin,doctor,staff}
```
