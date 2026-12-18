# SSCD Quiz Portal — Sharnbasva University

Official examination and quiz management platform built for **Sharnbasva University** (**Subject:** SSCD • **Activity:** SSCD Quiz Activity), designed to support ~500+ students across multiple classes and sections (`CSE 5A`, `CSE 5B`, `CSE 5C`, `CSE 5D`, and future cohorts).

## Key Features

- **Role-Based Portals:** Administrator, Teacher, and Student portals with PostgreSQL Row Level Security (RLS) + Security Definer RPCs (and full Local Sandbox Mode when Supabase env vars are not configured).
- **PDF & Image Question Paper Import:** Client-side multi-page text extraction with `PDF.js` and optical character recognition with `Tesseract.js` (`.pdf`, `.jpg`, `.jpeg`, `.png`), side-by-side original document preview, and mandatory teacher verification before adding questions.
- **Quiz Creation Wizard:** Full configuration for duration, schedule window, negative marking, randomized questions/options, target class/sections, reusable Question Bank integration, preview, duplication, and pause/resume controls.
- **Online Examination Engine:** Server-controlled timer, 5-state question palette, auto-saving with server confirmation, offline answer queuing & automatic sync on reconnect, refresh recovery, tab-switch event logging, and automatic submission on expiry.
- **Live Monitoring & Results Analytics:** Real-time participation tracking, section-wise analytics, score distributions, hardest questions, teacher-controlled result & answer key release, and re-evaluation with audit logs.
- **Official Academic Exports:** Individual Student Score Card PDF, Separate Student Achievement Certificate PDF (featuring the university banner logo, activity name, and marks obtained), Consolidated Teacher Result PDF (with repeated headers and page numbers), CSV, and Excel (`.xlsx`) exports.

## Quick Start (Local Development)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the development server:
   ```bash
   npm run dev
   ```
3. Open `http://localhost:5173`.
   - **Sandbox Mode** is active automatically when `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are left as placeholders:
     - **Teacher Login:** `teacher@sharnbasvauniversity.edu.in` (any 4+ char password in sandbox)
     - **Admin Login:** `admin@sharnbasvauniversity.edu.in` (any 4+ char password in sandbox)
     - **Student Portal:** `Aarav Kulkarni` • USN: `3SG24CS001` • `CSE 5A` • Active Quiz Access Code: `SSCD-LIVE5`

## Scripts

- `npm run dev` — Start Vite development server
- `npm run build` — Build production bundle into `dist/`
- `npm run preview` — Preview production build locally
- `npm test` — Run Vitest automated test suite

## University Logos & Assets

- `public/assets/sharnbasva-emblem.jpg` — Official Sharnbasva University emblem used in portal headers, favicons, score cards, and consolidated PDFs.
- `public/assets/sharnbasva-banner.webp` — Official Sharnbasva University horizontal banner used at the top of Student Certificates.

## Documentation

- [Supabase Setup & Migrations](docs/SUPABASE_SETUP.md)
- [Deployment, Backup, Restore & Troubleshooting](docs/DEPLOYMENT_AND_OPERATIONS.md)
- [Build Progress & Architecture Notes](PROGRESS.md)
