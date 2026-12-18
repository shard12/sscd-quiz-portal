# Supabase Setup & SQL Migration Guide

## 1. Create Supabase Project
1. Sign in to Supabase and create a new project (e.g., `sscd-quiz-portal`).
2. Copy **Project URL** and **anon public key** from **Project Settings → API**.

## 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your credentials:
```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

## 3. Run SQL Migrations (In Order)
In Supabase **SQL Editor** (or via Supabase CLI `supabase db push`), execute:
1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_rls_and_security.sql`
3. `supabase/migrations/003_rpc_functions.sql`
4. `supabase/seed.sql` (optional sample classes, CSE 5A–5D sections, students, and question bank)

## 4. Provision Initial Administrator User
1. In **Authentication → Users**, create an admin user (e.g., `admin@sharnbasvauniversity.edu.in`).
2. Copy the user's UUID and insert their profile in SQL Editor:
```sql
INSERT INTO public.profiles (id, full_name, email, role, department, employee_id, is_active)
VALUES (
  'PASTE_AUTH_USER_UUID_HERE',
  'Dr. Veeresh Kulkarni',
  'admin@sharnbasvauniversity.edu.in',
  'admin',
  'Computer Science & Engineering',
  'SU-ADM-001',
  true
);
```

## 5. Deploy Edge Functions (Optional)
Using the Supabase CLI:
```bash
supabase functions deploy student-exam-api
supabase functions deploy bulk-create-teacher
```
