# PROGRESS.md — SSCD Quiz Portal (Sharnbasva University)

## Completed Functionality

1. **Project Architecture & Branding**
   - Modular React + Vite + Tailwind CSS application using Navy Blue & White university theme with optional Dark Mode.
   - Replaceable Sharnbasva University placeholder emblem (`public/assets/sharnbasva-logo-placeholder.svg`) prominently displayed across headers, exam screens, and PDF reports.

2. **Database Schema, RLS & Security RPCs (`supabase/migrations/`)**
   - `001_initial_schema.sql`: Complete PostgreSQL schema for `profiles`, `classes`, `sections`, `students`, `quizzes`, `questions`, `question_options`, `question_bank`, `quiz_assignments`, `quiz_attempts`, `student_answers`, `results`, `announcements`, `notifications`, `audit_logs`, and `app_settings` with foreign keys, unique USN index, and performance indexes.
   - `002_rls_and_security.sql`: Strict Row Level Security policies ensuring students cannot directly query `question_options.is_correct` or unreleased `results`.
   - `003_rpc_functions.sql`: Security-definer RPCs for roster verification, sanitized exam entry, server-timed answer saving, idempotent submission, deterministic ranking, quiz pause/resume synchronization, and re-evaluation.
   - `supabase/functions/`: Edge Functions (`student-exam-api`, `bulk-create-teacher`) for rate-limited exam endpoints and admin teacher provisioning.

3. **Admin & Teacher Management**
   - Dashboard with 10 KPI cards, Recharts section enrollment/average score bar chart, participation split chart, and recent audit activity.
   - Student Roster CRUD, search by name/USN, filter by class/section, pagination, CSV template download, bulk CSV import preview with duplicate USN detection & invalid row reporting, and CSV export.
   - Class & Section management (`CSE 5A`–`CSE 5D`) with student reassignment and section filtering.
   - Admin-only Teacher Account management, Application Settings, Announcements, and Audit Logs.

4. **Quiz Creation, PDF/OCR Import & Question Bank**
   - 3-step Quiz Wizard with full rules (duration, schedule, negative marking, randomization, max attempts, visibility toggles, unique access codes).
   - Multi-page PDF extraction (`pdfjs-dist`) and Image OCR (`tesseract.js`) with scanned-PDF OCR fallback, side-by-side page previews, editable draft question review, and mandatory verification gate before adding questions.
   - Reusable Question Bank organized by subject, module, topic, and difficulty.

5. **Student Portal & Online Examination Engine**
   - Student roster verification gate, available/upcoming/completed quizzes, announcements, quiz history, leaderboard modal, and answer-key review modal.
   - Exam engine with one-question-at-a-time display, 5-state navigation palette, server-controlled countdown timer, offline queue + reconnect sync, server-confirmed save status indicator, refresh recovery, tab-switch recording, and idempotent auto-submission.

6. **Live Monitoring, Results, Analytics & PDF/CSV/Excel Exports**
   - Live participation monitor with status counts, section filters, auto-refresh, and pause/resume controls.
   - Results dashboard with median/average/highest/lowest/pass%, section stats, score distribution, question difficulty breakdown, absent students view, and re-evaluation.
   - Individual Student Score Card PDF and Consolidated Teacher Report PDF (`jsPDF` + `jspdf-autotable`), plus CSV and Excel (`.xlsx`) exports.

## Known Limitations & Setup Requirements

- **Supabase Credentials:** Because live Supabase project credentials are not supplied in this workspace, the project ships with `.env.example` placeholders and defaults to **Local Sandbox Mode** (persisted in `localStorage`) for immediate offline evaluation. To connect a live PostgreSQL/Supabase instance, configure `.env` and run the SQL migrations in `supabase/migrations/`.
- **OCR Accuracy:** Client-side Tesseract.js OCR accuracy depends on scan resolution and layout clarity; teachers must review and confirm extracted questions and answer keys before publishing.
- **Browser Tab Monitoring:** Visibility tracking logs tab-switch events and warns students before leaving, which helps deter casual switching but cannot completely prevent external cheating on unmanaged devices.
- **PDF/OCR Bundle Size:** `pdfjs-dist` and `tesseract.js` are code-split into dedicated Vite chunks so initial portal load stays fast, loading PDF/OCR workers only when needed.
